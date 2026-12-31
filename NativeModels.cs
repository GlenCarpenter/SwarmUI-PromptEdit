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
            return file;
        }
    }

    private static readonly Regex Split = new(@"^(.*)-(\d{5})-of-(\d{5})\.gguf$", RegexOptions.IgnoreCase);
    private static readonly Regex Quant = new(@"[._-](?:I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)$", RegexOptions.IgnoreCase);
    private static string Key(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..20];
    internal Settings Config { get; private init; } = new();
    internal Dictionary<string, Model> Models { get; } = [];

    internal static NativeModels Load()
    {
        string path = Path.Combine(Program.DataDir, "PromptEdit.json");
        try
        {
            Settings config = File.Exists(path)
                ? JsonConvert.DeserializeObject<Settings>(File.ReadAllText(path), new JsonSerializerSettings { MissingMemberHandling = MissingMemberHandling.Error })
                    ?? throw new InvalidDataException("Empty configuration.")
                : new();
            if (config.Device is null || !Regex.IsMatch(config.Device, @"^(cpu|(?:cuda|vulkan):\d+)$")
                || (config.Device != "cpu" && config.SharedBackend is null))
            {
                throw new InvalidDataException("Use cpu, or cuda:N / vulkan:N with a SharedBackend ID.");
            }
            string[] extra = config.AdditionalDirectories ?? [];
            if (extra.Any(folder => string.IsNullOrWhiteSpace(folder) || !Path.IsPathFullyQualified(folder)))
            {
                throw new InvalidDataException("AdditionalDirectories requires absolute paths.");
            }
            NativeModels catalog = new() { Config = config };
            int index = 0;
            foreach (string root in Program.ServerSettings.Paths.ActualModelRoots.Select(r => Path.Combine(r, "llm")).Concat(extra).Distinct())
            {
                index++;
                if (Directory.Exists(root))
                {
                    string source = extra.Contains(root) ? $"External {Array.IndexOf(extra, root) + 1}" : $"SwarmUI {index}";
                    catalog.Scan(Path.TrimEndingDirectorySeparator(Path.GetFullPath(root)), source);
                }
                else if (extra.Contains(root))
                {
                    Logs.Warning($"[Prompt Edit] Cannot access model directory: {root}");
                }
            }
            return catalog;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or ArgumentException or InvalidDataException)
        {
            Logs.Error($"[Prompt Edit] Native models disabled. Check {path}: {ex.Message}");
            return new();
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
                weights.Add(files);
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
