using Newtonsoft.Json.Linq;
using SwarmUI.Accounts;
using SwarmUI.Backends;
using SwarmUI.Builtin_ComfyUIBackend;
using SwarmUI.Core;
using SwarmUI.Text2Image;
using SwarmUI.Utils;

namespace PromptEdit;

internal sealed class NativeScheduling
{
    private readonly object sync = new();
    private T2IParamInput pending;
    private CancellationTokenSource suggestion;
    private bool held;

    // TryFind runs on Swarm's single dispatch thread. Close admission there, not after
    // awaiting the claim: Comfy's extra queue slots would leave a race in between.
    internal bool CanDispatch(BackendHandler.T2IBackendRequest request)
    {
        lock (sync)
        {
            if (pending is null)
            {
                return true;
            }
            if (request.UserInput != pending)
            {
                if (suggestion is not null)
                {
                    _ = suggestion.CancelAsync();
                }
                return !held;
            }
            if (request.Cancel.IsCancellationRequested || request.Handler.ModelRequests.Values.Any(p => p.IsLoading)
                || request.Handler.EnumerateT2IBackends.Any(b => b.CheckIsInUseAtAll || b.Backend.Reservations > 0)
                || request.Handler.T2IBackendRequests.Values.Any(r => r != request))
            {
                return false;
            }
            held = true;
            return true;
        }
    }

    internal async Task<T2IBackendAccess> Acquire(T2IParamInput input, NativeModels.Settings config, CancellationTokenSource stop, bool automatic)
    {
        if (!Program.Backends.AllBackends.TryGetValue(config.SharedBackend.Value, out var data)
            || data.AbstractBackend is not ComfyUIAPIAbstractBackend comfy)
        {
            throw new SwarmUserErrorException("Configure SharedBackend with the ID of the ComfyUI backend sharing the GPU.");
        }
        if (comfy is ComfyUISelfStartBackend local && config.Device.StartsWith("cuda:", StringComparison.Ordinal)
            && local.Settings.GPU_ID.Split(',')[0].Trim() != config.Device["cuda:".Length..])
        {
            throw new SwarmUserErrorException("The native CUDA device and the configured ComfyUI backend's primary GPU do not match.");
        }
        lock (sync)
        {
            pending = input;
            suggestion = automatic ? stop : null;
        }
        return await Program.Backends.GetNextT2IBackend(TimeSpan.FromSeconds(30), input: input,
            filter: b => b == data, session: input.SourceSession, cancel: stop.Token);
    }

    internal void Release()
    {
        lock (sync)
        {
            pending = null;
            suggestion = null;
            held = false;
        }
        Program.Backends.CheckBackendsSignal.Set();
    }

    internal static async Task Prepare(ComfyUIAPIAbstractBackend backend, long bytes, CancellationToken token, User user)
    {
        async Task<long> Available()
        {
            JObject queue = await backend.SendGet<JObject>("queue", token);
            if (queue?["queue_running"] is not JArray { Count: 0 } || queue["queue_pending"] is not JArray { Count: 0 }
                || backend.Reservations > 0)
            {
                throw new SwarmUserErrorException("ComfyUI is busy or reserved. Retry when the queue is empty.");
            }
            JObject stats = await backend.SendGet<JObject>("system_stats", token);
            if (stats?["devices"]?.First is not JObject device || device.Value<string>("type") == "cpu"
                || device["vram_free"] is null || device["torch_vram_free"] is null)
            {
                throw new SwarmUserErrorException("Cannot verify free GPU memory on the configured ComfyUI backend.");
            }
            if (device.Value<long?>("vram_total") < bytes)
            {
                throw new SwarmUserErrorException("The native model exceeds this GPU's memory budget. Choose a smaller GGUF or use CPU.");
            }
            // Comfy counts cached PyTorch blocks as free, but Hartsy cannot allocate them.
            return device.Value<long>("vram_free") - device.Value<long>("torch_vram_free");
        }

        long free = await Available();
        if (free >= bytes)
        {
            return;
        }
        if (!user.HasPermission(Permissions.ControlMemClean))
        {
            throw new SwarmUserErrorException("Not enough free VRAM. Ask an administrator to release ComfyUI models or grant memory cleanup permission.");
        }
        if (!await backend.FreeMemory(false))
        {
            throw new SwarmUserErrorException("ComfyUI could not release GPU memory.");
        }
        backend.CurrentModelName = null;
        // /free only queues an unload. Do not start inference on the HTTP acknowledgement.
        for (int i = 0; i < 12; i++)
        {
            await Task.Delay(500, token);
            if (await Available() >= bytes)
            {
                return;
            }
        }
        throw new SwarmUserErrorException("Insufficient free VRAM after ComfyUI unload. Choose a smaller GGUF or use CPU.");
    }
}
