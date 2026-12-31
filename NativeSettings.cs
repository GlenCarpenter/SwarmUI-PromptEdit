using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SwarmUI.Accounts;
using SwarmUI.Builtin_ComfyUIBackend;
using SwarmUI.Core;
using SwarmUI.WebAPI;
using System.IO;

namespace PromptEdit;

public partial class PromptEditExtension
{
    private readonly object nativeSettingsLock = new();

    private void RefreshNativeModels()
    {
        lock (nativeSettingsLock)
        {
            nativeModels = NativeModels.Load();
        }
    }

    private static Task<JObject> NativeSettingsRequest(Session session, Func<JObject> action)
    {
        if (Program.LockSettings || !session.User.HasPermission(Permissions.EditServerSettings))
        {
            return Task.FromResult(new JObject { ["error"] = "Server settings are locked or you do not have permission to edit them." });
        }
        try
        {
            return Task.FromResult(action());
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException or ArgumentException or JsonException)
        {
            return Task.FromResult(new JObject { ["error"] = ex.Message });
        }
    }

    [API.APIDescription("Get server-wide Prompt Edit model directories and inference settings.", "\"device\":\"cpu\", \"directories\":[], \"backends\":[]")]
    public static Task<JObject> PromptEditNativeSettings(Session session) => NativeSettingsRequest(session, () =>
    {
        var config = NativeModels.ReadSettings();
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var locations = new List<string>(Directory.GetLogicalDrives());
        if (!string.IsNullOrEmpty(home))
        {
            locations.Add(home);
            string lmStudio = Path.Combine(home, ".lmstudio", "models");
            if (Directory.Exists(lmStudio))
            {
                locations.Add(lmStudio);
            }
        }
        return new()
        {
            ["directories"] = new JArray(config.AdditionalDirectories ?? []),
            ["defaults"] = new JArray(NativeModels.DefaultDirectories),
            ["locations"] = new JArray(locations),
            ["device"] = config.Device,
            ["backend"] = config.SharedBackend,
            ["backends"] = new JArray(Program.Backends.EnumerateT2IBackends
                .Where(b => b.Backend is ComfyUIAPIAbstractBackend).OrderBy(b => b.ID)
                .Select(b => new JObject { ["id"] = b.ID, ["title"] = b.Backend.Title }))
        };
    });

    [API.APIDescription("List immediate subdirectories of a server folder, without reading files.", "\"path\":\"...\", \"parent\":\"...\", \"folders\":[]")]
    public static Task<JObject> PromptEditBrowseFolders(Session session,
        [API.APIParameter("Absolute directory on the SwarmUI server.")] string path) => NativeSettingsRequest(session, () =>
    {
        string directory = NativeModels.DirectoryPath(path);
        return new()
        {
            ["path"] = directory,
            ["parent"] = Directory.GetParent(directory)?.FullName,
            ["folders"] = new JArray(Directory.EnumerateDirectories(directory).Order(StringComparer.OrdinalIgnoreCase)
                .Select(folder => new JObject { ["path"] = folder, ["name"] = Path.GetFileName(folder) }))
        };
    });

    [API.APIDescription("Validate, save and rescan server-wide native Prompt Edit settings.", "\"models\":3")]
    public Task<JObject> PromptEditSaveNativeSettings(Session session,
        [API.APIParameter("Absolute model directories, device and optional shared ComfyUI backend ID.")] JObject raw) =>
        NativeSettingsRequest(session, () =>
        {
            if (Program.NoPersist)
            {
                return new() { ["error"] = "SwarmUI is running without persistence." };
            }
            if (raw["directories"] is not JArray directories || directories.Any(d => d.Type != JTokenType.String)
                || raw["device"]?.Type != JTokenType.String)
            {
                return new() { ["error"] = "Provide a device and a list of model directories." };
            }
            string device = raw.Value<string>("device");
            int? backend = null;
            if (device != "cpu")
            {
                if (!int.TryParse(raw["backend"]?.ToString(), out int id)
                    || !Program.Backends.AllBackends.TryGetValue(id, out var data) || data.AbstractBackend is not ComfyUIAPIAbstractBackend)
                {
                    return new() { ["error"] = "Choose the ComfyUI backend sharing this GPU." };
                }
                backend = id;
            }
            lock (nativeSettingsLock)
            {
                nativeModels = NativeModels.Save(new()
                {
                    Device = device, SharedBackend = backend, AdditionalDirectories = directories.Values<string>().ToArray()
                });
                return new() { ["models"] = nativeModels.Models.Count };
            }
        });
}
