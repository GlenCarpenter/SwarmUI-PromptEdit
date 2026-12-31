using HartsyInference.Core.Configuration;
using HartsyInference.Engine;
using HartsyInference.Engine.Dispatch;
using HartsyInference.Engine.Requests;
using HartsyInference.Engine.Services;
using ImageMagick;
using Newtonsoft.Json.Linq;
using SwarmUI.Accounts;
using SwarmUI.Backends;
using SwarmUI.Builtin_ComfyUIBackend;
using SwarmUI.Core;
using SwarmUI.Text2Image;
using SwarmUI.Utils;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;

namespace PromptEdit;

public partial class PromptEditExtension
{
    private volatile NativeModels nativeModels;
    private T2IRegisteredParam<string> projector;
    private readonly NativeScheduling nativeScheduling = new();
    private readonly SemaphoreSlim nativeSlot = new(1, 1);

    private static string NativeFailure(Exception fault) =>
        fault is InvalidOperationException && fault.Message.Contains("ChatML template not applicable", StringComparison.Ordinal)
            ? "Hartsy cannot render this model's chat template and its tokenizer does not support ChatML. Choose a different GGUF."
            : "Hartsy generation failed. Check model compatibility, available memory and the server log.";

    private static string NativeAnswer(string text)
    {
        const string end = "</think>";
        int close = text.LastIndexOf(end, StringComparison.OrdinalIgnoreCase);
        if (close >= 0)
        {
            text = text[(close + end.Length)..].TrimStart();
        }
        // A truncated reasoning block has no final answer yet.
        return text.Contains("<think>", StringComparison.OrdinalIgnoreCase) ? "" : text;
    }

    private static JObject NativeCompletion(string output, bool editing, string context)
    {
        string text = NativeAnswer(output);
        if (string.IsNullOrWhiteSpace(text) || text.Trim() is "<end_of_turn>" or "<|im_end|>" or "<|endoftext|>")
        {
            return new() { ["error"] = "Hartsy returned no final answer. Check the model, Thinking and token limit." };
        }
        if (editing && context.Contains("\"edit_instruction\":", StringComparison.Ordinal) && text.Contains(context, StringComparison.Ordinal))
        {
            return new() { ["error"] = "The model repeated the edit request instead of returning an edited prompt. Try rephrasing the instruction or switching models." };
        }
        if (editing && text.Length > 8192)
        {
            return new() { ["error"] = "The edited prompt exceeds 8192 characters. Ask for a shorter edit." };
        }
        return new() { ["completion"] = text };
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern bool CreateHardLinkW(string link, string target, IntPtr reserved);

    private static void LinkWeight(string directory, string file)
    {
        string link = Path.Combine(directory, Path.GetFileName(file));
        // Windows normally restricts symlink creation. NTFS hard links need no elevation.
        if (OperatingSystem.IsWindows() && CreateHardLinkW(link, file, IntPtr.Zero))
        {
            return;
        }
        File.CreateSymbolicLink(link, file);
    }

    private static ImageData NativeImage(SwarmUI.Utils.Image image, string sizing)
    {
        using var frame = image.ToMagick.Clone();
        int target = sizing == "small" ? 384 : 1024;
        double scale = target / Math.Sqrt((double)frame.Width * frame.Height);
        if (scale < 1)
        {
            frame.Resize((uint)Math.Max(1, frame.Width * scale), (uint)Math.Max(1, frame.Height * scale));
        }
        frame.ColorSpace = ColorSpace.sRGB;
        using var pixels = frame.GetPixels();
        return new() { Rgb = pixels.ToByteArray(PixelMapping.RGB), Width = (int)frame.Width, Height = (int)frame.Height };
    }

    private async Task<JObject> CompleteNative(NativeModels.Settings config, NativeModels.Model entry, T2IParamInput input,
        string system, string context, bool editing, string segmentationSource, int imageCount, CancellationToken cancellation)
    {
        Session session = input.SourceSession;
        bool automatic = !editing && segmentationSource is null;
        if (imageCount > 1)
        {
            return new() { ["error"] = "Native GGUF vision accepts one reference image. Remove extra images or select a ComfyUI encoder." };
        }
        string sidecar = entry.SelectProjector(session.User, input.Get(projector, "Auto"), imageCount > 0);
        using Session.GenClaim claim = session.Claim(backendWaits: 1);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation, claim.InterruptToken, Program.GlobalProgramCancel);
        CancellationToken token = stop.Token;
        if (automatic && Program.Backends.QueuedRequests > 0)
        {
            return new() { ["generation_active"] = true };
        }
        bool acquired = false;
        DirectoryInfo staging = null;
        try
        {
            acquired = await nativeSlot.WaitAsync(automatic ? 0 : 30000, token);
            if (!acquired)
            {
                return automatic ? new() { ["generation_active"] = true } : new() { ["error"] = "Native Prompt Edit is busy. Try again." };
            }
            string path = entry.Files[0];
            // Hartsy searches beside the model and takes the first mmproj. Give it an
            // isolated view when that would pick an unselected or unrelated projector.
            if (entry.Projectors.Length > 1 || (sidecar is null && entry.Projectors.Length != 0))
            {
                staging = OperatingSystem.IsWindows() && !string.Equals(Path.GetPathRoot(path), Path.GetPathRoot(Path.GetTempPath()), StringComparison.OrdinalIgnoreCase)
                    ? Directory.CreateDirectory(Path.Combine(Path.GetDirectoryName(path), $".prompt-edit-{Guid.NewGuid():N}"))
                    : Directory.CreateTempSubdirectory("prompt-edit-");
                foreach (string file in entry.Files.Append(sidecar).Where(f => f is not null))
                {
                    LinkWeight(staging.FullName, file);
                }
                path = Path.Combine(staging.FullName, Path.GetFileName(path));
            }
            if (imageCount > 0 && !TextService.InputCapabilities(path).Images)
            {
                return new() { ["error"] = "Hartsy cannot use this GGUF and projector for image input. Check the model and mmproj." };
            }
            TextRequest request = new()
            {
                SystemPrompt = system,
                Messages = [new TextMessage
                {
                    Role = TextRole.User, Content = context,
                    Images = imageCount == 0 ? null : [NativeImage(input.Get(T2IParamTypes.PromptImages)[0],
                        input.Get(ComfyUIBackendExtension.TextEncodedImage, "auto"))]
                }],
                MaxTokens = automatic ? input.Get(maxTokens) : 8192,
                Temperature = input.Get(temperature), TopK = input.Get(topK), TopP = input.Get(topP),
                MinP = input.Get(minP), RepetitionPenalty = input.Get(repetitionPenalty),
                Memory = config.Device == "cpu" ? null : new() { Devices = [config.Device], MultiGpu = "off" },
                EnableThinking = input.Get(thinking), AlwaysFreeMemory = true, Seed = Random.Shared.NextInt64()
            };
            using T2IBackendAccess access = config.Device == "cpu" ? null
                : await nativeScheduling.Acquire(input, config, stop, automatic);
            token.ThrowIfCancellationRequested();
            if (session.WaitingGenerations > 0 || (access is null && config.Device != "cpu"))
            {
                return new() { ["generation_active"] = true };
            }
            // A prompt edit must not download model assets or provision cuDNN on the server.
            KnobStore.Set(EngineKnobs.SideModelAutofetch, false);
            KnobStore.Set(EngineKnobs.CudnnAutofetch, false);
            using InferenceEngine engine = new(config.Device);
            ModelSpec spec = new() { Requested = entry.Relative, Modality = Modality.Text, LocalPath = path };
            if (access is not null)
            {
                long weights = entry.Files.Sum(file => new FileInfo(file).Length) + (sidecar is null ? 0 : new FileInfo(sidecar).Length);
                var fit = await engine.MemoryEstimation.AssessAsync(spec, new(0, 0) { Text = request }, token);
                long required = Math.Max(weights + (1L << 30), fit.Placement?.RequiredBytes ?? 0);
                await NativeScheduling.Prepare((ComfyUIAPIAbstractBackend)access.Backend, required, token, session.User);
            }
            claim.Complete(backendWaits: 1);
            claim.Extend(liveGens: 1);
            token.ThrowIfCancellationRequested();
            StringBuilder streamed = new();
            string text = null;
            int nextCheck = 128;
            await foreach (TextChunk chunk in engine.Text.StreamAsync(spec, request, token))
            {
                token.ThrowIfCancellationRequested();
                if (chunk.Stop == StopReason.Error)
                {
                    Logs.Error($"[Prompt Edit] Hartsy generation failed: {chunk.Fault ?? (object)chunk.Text}");
                    return new() { ["error"] = NativeFailure(chunk.Fault) };
                }
                if (chunk.Kind == TextChunkKind.Result)
                {
                    text = chunk.Text;
                }
                else if (chunk.Kind == TextChunkKind.Chunk)
                {
                    streamed.Append(chunk.Text);
                    if (segmentationSource is not null && streamed.Length >= nextCheck)
                    {
                        nextCheck = streamed.Length + Math.Max(128, streamed.Length / 10);
                        string answer = NativeAnswer(streamed.ToString());
                        if (answer.Length > 0 && RecoverSegmentLoop(answer, segmentationSource, streaming: true) is JArray recovered)
                        {
                            stop.Cancel();
                            return new() { ["recovered"] = recovered };
                        }
                    }
                }
            }
            token.ThrowIfCancellationRequested();
            return NativeCompletion(text ?? streamed.ToString(), editing, context);
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
            return new() { [automatic && !cancellation.IsCancellationRequested ? "generation_active" : "interrupted"] = true };
        }
        catch (TimeoutException)
        {
            return new() { ["error"] = "Timed out waiting for the shared GPU. Check the ComfyUI queue." };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or NotSupportedException
            or ArgumentException or InvalidDataException or HttpRequestException or DllNotFoundException)
        {
            Logs.Error($"[Prompt Edit] Native inference failed: {ex.ReadableString()}");
            return new() { ["error"] = NativeFailure(ex) };
        }
        finally
        {
            if (acquired)
            {
                if (config.Device != "cpu")
                {
                    nativeScheduling.Release();
                }
                nativeSlot.Release();
            }
            staging?.Delete(true);
        }
    }
}
