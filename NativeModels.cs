using HartsyInference.Core.Exceptions;
using HartsyInference.ModelAssets.Gguf;
using Newtonsoft.Json;
using SwarmUI.Accounts;
using SwarmUI.Core;
using SwarmUI.Utils;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace PromptEdit;

internal sealed class NativeModels
{
    internal const string Prefix = "hartsy:";
    internal sealed class Settings
    {
        public string Device { get; init; } = "cpu";
        public int? SharedBackend { get; init; }
        public string[] AdditionalDirectories { get; init; }
    }
    internal sealed record Model(string Id, string Source, string Relative, string[] Files, string[] Projectors, bool Mixed)
    {
        public string Group => Id.Split(':')[1];
        public string Label => $"{Source} / {Relative}";
        public string ProjectorId(string file) => $"{Group}:{Key(Path.GetFileName(file))}";
        public bool Allowed(User user) => user is null || Files.All(f => user.IsAllowedModel(RelativeFor(f)));
        public string RelativeFor(string sibling) => Relative[..(Relative.LastIndexOf('/') + 1)] + Path.GetFileName(sibling);
        public string SelectProjector(User user, string choice, bool images)
        {
            if (!images)
            {
                return null;
            }
            string file = choice == "Auto" ? !Mixed && Projectors.Length == 1 ? Projectors[0] : null
                : Projectors.FirstOrDefault(p => ProjectorId(p) == choice);
            if (file is null || !user.IsAllowedModel(RelativeFor(file)))
            {
                throw new SwarmUserErrorException("Select a compatible mmproj from the model's folder for image input.");
            }
            ValidateProjector(file);
            return file;
        }
    }

    private static void ValidateProjector(string file)
    {
        string type;
        try
        {
            using GgufLoader header = new();
            header.Load(file, reuseHeaders: true);
            type = header.Metadata.GetString("clip.projector_type");
        }
        catch (Exception ex) when (ex is HartsyInferenceException or IOException or UnauthorizedAccessException
            or InvalidDataException or ArgumentException or OverflowException)
        {
            Logs.Warning($"[Prompt Edit] Cannot read vision projector {file}: {ex.Message}");
            throw new SwarmUserErrorException("Cannot read the selected vision projector. Check the mmproj file and refresh models.");
        }
        // Hartsy routes Pixtral to SigLIP, which expects learned position embeddings.
        if (string.Equals(type, "pixtral", StringComparison.OrdinalIgnoreCase))
        {
            throw new SwarmUserErrorException("This Hartsy version does not support Pixtral vision projectors. Remove the reference image for text-only use or choose a different vision model.");
        }
    }

    private static readonly Regex Split = new(@"^(.*)-(\d{5})-of-(\d{5})\.gguf$", RegexOptions.IgnoreCase);
    private static readonly Regex Quant = new(@"[._-](?:I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)$", RegexOptions.IgnoreCase);
    private static string Key(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..20];
    internal Settings Config { get; private init; } = new();
    internal Dictionary<string, Model> Models { get; } = [];
    private static string ConfigPath => Path.Combine(Program.DataDir, "PromptEdit.json");
    internal static IEnumerable<string> DefaultDirectories => Program.ServerSettings.Paths.ActualModelRoots.Select(r => Path.Combine(r, "llm"));

    internal static Settings ReadSettings() => File.Exists(ConfigPath)
        ? JsonConvert.DeserializeObject<Settings>(File.ReadAllText(ConfigPath), new JsonSerializerSettings { MissingMemberHandling = MissingMemberHandling.Error })
            ?? throw new InvalidDataException("Empty configuration.")
        : new();

    internal static NativeModels Load()
    {
        try
        {
            return Build(ReadSettings());
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or ArgumentException or InvalidDataException)
        {
            Logs.Error($"[Prompt Edit] Native models disabled. Check {ConfigPath}: {ex.Message}");
            return new();
        }
    }

    internal static string DirectoryPath(string path)
    {
        if (string.IsNullOrWhiteSpace(path) || !Path.IsPathFullyQualified(path))
        {
            throw new InvalidDataException("Enter an absolute server directory path.");
        }
        return Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));
    }

    private static NativeModels Build(Settings config, bool saving = false)
    {
        if (config.Device is null || !Regex.IsMatch(config.Device, @"\A(cpu|(?:cuda|vulkan):[0-9]+)\z")
            || (config.Device != "cpu" && config.SharedBackend is null))
        {
            throw new InvalidDataException("Use cpu, or cuda:N / vulkan:N with a SharedBackend ID.");
        }
        var comparer = OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
        string[] defaults = [.. DefaultDirectories.Select(DirectoryPath).Distinct(comparer)];
        string[] extra = [.. (config.AdditionalDirectories ?? []).Select(DirectoryPath).Except(defaults, comparer)];
        NativeModels catalog = new() { Config = new() { Device = config.Device, SharedBackend = config.SharedBackend, AdditionalDirectories = extra } };
        int index = 0;
        foreach (string root in defaults.Concat(extra))
        {
            bool external = index >= defaults.Length;
            index++;
            if (Directory.Exists(root))
            {
                catalog.Scan(root, external ? $"External {index - defaults.Length}" : $"SwarmUI {index}");
            }
            else if (external)
            {
                if (saving)
                {
                    throw new InvalidDataException($"Cannot access model directory: {root}");
                }
                Logs.Warning($"[Prompt Edit] Cannot access model directory: {root}");
            }
        }
        return catalog;
    }

    internal static NativeModels Save(Settings config)
    {
        NativeModels catalog = Build(config, saving: true);
        string temporary = $"{ConfigPath}.{Guid.NewGuid():N}.tmp";
        try
        {
            File.WriteAllText(temporary, JsonConvert.SerializeObject(catalog.Config, Formatting.Indented));
            File.Move(temporary, ConfigPath, overwrite: true);
            return catalog;
        }
        finally
        {
            File.Delete(temporary);
        }
    }

    private static string Architecture(string path)
    {
        // Most GGUF writers put general.architecture first. Avoid parsing large tokenizer
        // arrays for every model during Swarm's synchronous refresh.
        using (BinaryReader reader = new(File.OpenRead(path)))
        {
            ReadOnlySpan<byte> key = "general.architecture"u8;
            if (reader.ReadBytes(4).AsSpan().SequenceEqual("GGUF"u8) && reader.ReadUInt32() is 2 or 3)
            {
                reader.ReadUInt64(); // tensor count
                if (reader.ReadUInt64() > 0 && reader.ReadUInt64() == (ulong)key.Length
                    && reader.ReadBytes(key.Length).AsSpan().SequenceEqual(key) && reader.ReadUInt32() == 8) // GGUF string
                {
                    ulong length = reader.ReadUInt64();
                    if (length is > 0 and <= 256)
                    {
                        Span<byte> value = stackalloc byte[(int)length];
                        reader.BaseStream.ReadExactly(value);
                        return Encoding.UTF8.GetString(value);
                    }
                }
            }
        }
        using GgufLoader header = new();
        header.Load(path, reuseHeaders: true);
        return header.Metadata.GetString("general.architecture");
    }

    private static bool IsModelCandidate(string path)
    {
        try
        {
            // DFlash drafts declare general.type=model but borrow the target model's embeddings.
            string architecture = Architecture(path);
            if (string.Equals(architecture, "dflash", StringComparison.OrdinalIgnoreCase))
            {
                Logs.Debug($"[Prompt Edit] Skipping DFlash draft GGUF: {path}");
                return false;
            }
            if (string.Equals(architecture, "inkling2_loop", StringComparison.OrdinalIgnoreCase))
            {
                Logs.Warning($"[Prompt Edit] Skipping {path}: this Hartsy version does not support the Inkling 2 loop architecture and chat template.");
                return false;
            }
            return true;
        }
        catch (Exception ex) when (ex is HartsyInferenceException or IOException or UnauthorizedAccessException
            or InvalidDataException or ArgumentException or OverflowException)
        {
            Logs.Warning($"[Prompt Edit] Skipping unreadable GGUF {path}: {ex.Message}");
            return false;
        }
    }

    internal void Scan(string root, string source = "SwarmUI")
    {
        EnumerationOptions options = new() { RecurseSubdirectories = true, IgnoreInaccessible = false,
            AttributesToSkip = FileAttributes.ReparsePoint, MatchCasing = MatchCasing.CaseInsensitive };
        foreach (var folder in Directory.EnumerateFiles(root, "*.gguf", options)
            .Where(f => !Path.GetRelativePath(root, f).Split(Path.DirectorySeparatorChar)
                .Any(part => part == "_gguf-cache" || part.StartsWith(".prompt-edit-", StringComparison.OrdinalIgnoreCase)))
            .GroupBy(f => Path.GetDirectoryName(f)))
        {
            string[] projectors = [.. folder.Where(f => Path.GetFileName(f).Contains("mmproj", StringComparison.OrdinalIgnoreCase)).Order()];
            List<string[]> weights = [];
            foreach (var group in folder.Except(projectors).GroupBy(f => Split.Replace(Path.GetFileName(f), "$1-of-$3")))
            {
                string[] files = [.. group.Order(StringComparer.Ordinal)];
                Match split = Split.Match(Path.GetFileName(files[0]));
                if (split.Success && (int.Parse(split.Groups[3].Value) != files.Length
                    || files.Where((f, i) => int.Parse(Split.Match(Path.GetFileName(f)).Groups[2].Value) != i + 1).Any()))
                {
                    Logs.Warning($"[Prompt Edit] Skipping incomplete GGUF: {files[0]}");
                    continue;
                }
                if (IsModelCandidate(files[0]))
                {
                    weights.Add(files);
                }
            }
            bool mixed = weights.Select(w => Quant.Replace(Path.GetFileNameWithoutExtension(Split.Replace(Path.GetFileName(w[0]), "$1.gguf")), ""))
                .Distinct(StringComparer.OrdinalIgnoreCase).Count() > 1;
            foreach (string[] files in weights)
            {
                string relative = Path.GetRelativePath(root, files[0]).Replace('\\', '/');
                string id = $"{Prefix}{Key(folder.Key)}:{Key(files[0])}";
                Models.TryAdd(id, new(id, source, relative, files, projectors, mixed));
            }
        }
    }

    internal IEnumerable<string> Choices(Session session) => Models.Values.Where(m => m.Allowed(session?.User))
        .OrderBy(m => m.Relative, StringComparer.OrdinalIgnoreCase).Select(m => $"{m.Id}///Hartsy / {m.Label}");

    internal IEnumerable<string> Projectors(Session session) => Models.Values.Where(m => m.Allowed(session?.User))
        .DistinctBy(m => m.Group).SelectMany(m => m.Projectors.Where(p => session is null || session.User.IsAllowedModel(m.RelativeFor(p)))
            .Select(p => $"{m.ProjectorId(p)}///{m.RelativeFor(p)}"));
}
