using Newtonsoft.Json.Linq;
using SwarmUI.Accounts;
using SwarmUI.Backends;
using SwarmUI.Builtin_ComfyUIBackend;
using SwarmUI.Core;
using SwarmUI.Text2Image;
using SwarmUI.Utils;
using SwarmUI.WebAPI;

namespace PromptPredict;

/// <summary>Adds optional local LLM continuations to the Generate prompt box.</summary>
[API.APIClass("Standalone ComfyUI prompt completions.")]
public class PromptPredictExtension : Extension
{
    /// <summary>Only these settings may enter a prediction request.</summary>
    private readonly List<T2IParamType> settings = [];

    /// <summary>Loader types advertised by connected ComfyUI backends.</summary>
    private readonly ConcurrentDictionary<string, bool> encoderTypes = new();

    /// <summary>Text model and instructions, independent of the image model.</summary>
    private T2IRegisteredParam<string> model, encoderType, systemPrompt;

    /// <summary>Sampling limits. Context is measured in characters, output in tokens.</summary>
    private T2IRegisteredParam<int> topK, maxTokens, contextLength;

    /// <summary>Text sampling controls.</summary>
    private T2IRegisteredParam<double> temperature, topP, minP, repetitionPenalty;

    /// <summary>Request reasoning from encoders that support it.</summary>
    private T2IRegisteredParam<bool> thinking;

    public override void OnInit()
    {
        ScriptFiles.Add("Assets/prompt_predict.js");
        StyleSheetFiles.Add("Assets/prompt_predict.css");
        API.RegisterAPICall(PromptPredictComplete, false, Permissions.BasicImageGeneration);
        ComfyUIBackendExtension.RawObjectInfoParsers.Add(raw =>
        {
            if (ComfyUIBackendExtension.TryGetRequiredInputs(raw, "CLIPLoader", "type", out JToken types))
            {
                foreach (JToken type in types)
                {
                    encoderTypes.TryAdd($"{type}", true);
                }
            }
        });
        T2IParamGroup group = new("Prompt Predict", Toggles: true, Open: false);
        T2IRegisteredParam<T> Register<T>(T2IParamType type)
        {
            T2IRegisteredParam<T> param = T2IParamTypes.Register<T>(type with
            {
                Group = group, OrderPriority = settings.Count + 1, Permission = Permissions.ModelParams,
                HideFromMetadata = true, IntentionalUnused = true
            });
            settings.Add(param.Type);
            return param;
        }
        model = Register<string>(new("[PP] Model", "", "(None)", GetValues: session => ["(None)", .. ModelsFor(session)]));
        encoderType = Register<string>(new("[PP] Encoder Type", "", "Auto", GetValues: _ => ["Auto", .. encoderTypes.Keys.Order()]));
        systemPrompt = Register<string>(new("[PP] System Prompt", "",
            "Continue the unfinished image prompt with one short descriptive phrase in the same language and style. Return only the words to append, without repeating the prompt, quotes, tags or commentary."));
        temperature = Register<double>(new("[PP] Temperature", "", "0.45", Min: 0.01, Max: 2, Step: 0.01));
        topK = Register<int>(new("[PP] Top K", "", "40", Min: 0, Max: 1000));
        topP = Register<double>(new("[PP] Top P", "", "0.9", Min: 0, Max: 1, Step: 0.01));
        minP = Register<double>(new("[PP] Min P", "", "0.05", Min: 0, Max: 1, Step: 0.01));
        repetitionPenalty = Register<double>(new("[PP] Repetition Penalty", "", "1.05", Min: 0.01, Max: 5, Step: 0.01));
        maxTokens = Register<int>(new("[PP] Max Tokens", "", "24", Min: 1, Max: 512));
        contextLength = Register<int>(new("[PP] Context Length", "", "512", Min: 1, Max: 8192));
        Register<int>(new("[PP] Typing Delay (ms)", "", "500", Min: 100, Max: 5000));
        thinking = Register<bool>(new("[PP] Thinking", "", "false"));
    }

    private static IEnumerable<string> ModelsFor(Session session)
    {
        // ComfyUI lists encoders and generative LLMs together without a generation capability flag.
        return Program.T2IModelSets["Clip"].ListModelNamesFor(session)
            .Where(name => name.Contains("gemma", StringComparison.OrdinalIgnoreCase)
                || name.Contains("qwen", StringComparison.OrdinalIgnoreCase)
                || name.Contains("ministral", StringComparison.OrdinalIgnoreCase))
            .Order(StringComparer.OrdinalIgnoreCase);
    }

    [API.APIDescription("Suggests a continuation without generating an image.", "\"completion\": \"in soft morning light\" or \"interrupted\": true")]
    public async Task<JObject> PromptPredictComplete(Session session,
        [API.APIParameter("Recent plain prompt text, up to the configured context length.")] string context,
        [API.APIParameter("Prompt Predict parameters by ID, including ppmodel.")] JObject raw)
    {
        if (!session.User.HasPermission(Permissions.ModelParams))
        {
            return new() { ["error"] = "Prompt Predict requires permission to select models." };
        }
        if (WorkflowGenerator.RestrictCustomNodes)
        {
            return new() { ["error"] = "Prompt Predict needs Swarm's ComfyUI output nodes enabled." };
        }
        try
        {
            T2IParamInput input = new(session);
            foreach (T2IParamType type in settings)
            {
                if (raw.TryGetValue(type.ID, out JToken value))
                {
                    T2IParamTypes.ApplyParameter(type.ID, value.ToString(), input);
                }
            }
            string name = input.Get(model);
            if (!ModelsFor(session).Contains(name))
            {
                return new() { ["error"] = "Select a text-generating model in Prompt Predict." };
            }
            if (string.IsNullOrWhiteSpace(context) || context.Length > input.Get(contextLength)
                || string.IsNullOrWhiteSpace(input.Get(systemPrompt)) || input.Get(systemPrompt).Length > 8192)
            {
                return new() { ["error"] = "Check the prompt context and enter a system prompt of 1 to 8192 characters." };
            }
            string loader = name.EndsWith(".gguf", StringComparison.OrdinalIgnoreCase) ? "CLIPLoaderGGUF" : "CLIPLoader";
            string typeName = input.Get(encoderType);
            if (typeName == "Auto")
            {
                // The default CLIPLoader mode detects the encoder architecture from its weights.
                typeName = "stable_diffusion";
            }
            Func<BackendHandler.T2IBackendData, bool> matches = T2IEngine.BackendMatcherFor(input);
            string EncoderFile(ComfyUIAPIAbstractBackend comfy)
            {
                // The encoder folder can be the only folder containing subdirectories.
                return ComfyUIBackendExtension.TryGetRequiredInputs(comfy.RawObjectInfo, loader, "clip_name", out JToken names)
                    ? names.Values<string>().FirstOrDefault(file => file.Replace('\\', '/') == name)
                    : null;
            }
            bool Compatible(BackendHandler.T2IBackendData data)
            {
                return matches(data) && data.Backend is ComfyUIAPIAbstractBackend comfy
                    && comfy.NodeTypes.Contains("SwarmAddSaveMetadataWS") && comfy.NodeTypes.Contains("PrimitiveStringMultiline")
                    && (comfy.NodeTypes.Contains("TextGenerateV2") || comfy.NodeTypes.Contains("TextGenerate"))
                    && ComfyUIBackendExtension.TryGetRequiredInputs(comfy.RawObjectInfo, loader, "type", out JToken types)
                    && types.Values<string>().Contains(typeName) && EncoderFile(comfy) is not null;
            }
            using Session.GenClaim claim = session.Claim(gens: 1);
            claim.Extend(backendWaits: 1);
            using T2IBackendAccess access = await Program.Backends.GetNextT2IBackend(TimeSpan.FromSeconds(10), null, input,
                filter: Compatible, session: session, cancel: claim.InterruptToken);
            claim.Complete(backendWaits: 1);
            if (claim.ShouldCancel || access is null)
            {
                return new() { ["interrupted"] = true };
            }
            ComfyUIAPIAbstractBackend backend = (ComfyUIAPIAbstractBackend)access.Backend;
            WorkflowGenerator graph = new() { UserInput = input, Workflow = [], Features = [.. backend.SupportedFeatures] };
            string clip = graph.CreateNode(loader, new JObject()
            {
                ["clip_name"] = EncoderFile(backend), ["type"] = typeName
            });
            string instruction = graph.CreateNode("PrimitiveStringMultiline", new JObject() { ["value"] = input.Get(systemPrompt) });
            JObject sampling = new()
            {
                ["clip"] = new JArray(clip, 0), ["prompt"] = context, ["system_prompt"] = new JArray(instruction, 0),
                ["use_default_template"] = true, ["thinking"] = input.Get(thinking), ["max_length"] = input.Get(maxTokens),
                ["sampling_mode"] = "on", ["sampling_mode.temperature"] = input.Get(temperature),
                ["sampling_mode.top_k"] = input.Get(topK), ["sampling_mode.top_p"] = input.Get(topP),
                ["sampling_mode.min_p"] = input.Get(minP), ["sampling_mode.repetition_penalty"] = input.Get(repetitionPenalty),
                ["sampling_mode.seed"] = Random.Shared.NextInt64()
            };
            bool v2 = backend.NodeTypes.Contains("TextGenerateV2");
            if (v2)
            {
                sampling["sampling_mode.presence_penalty"] = 0.0;
            }
            string generated = graph.CreateNode(v2 ? "TextGenerateV2" : "TextGenerate", sampling);
            // Swarm's text output is scoped to this request; it never enters an image's parameter input.
            graph.CreateNode("SwarmAddSaveMetadataWS", new JObject() { ["key"] = "promptpredict", ["value"] = new JArray(generated, 0) });
            claim.Extend(liveGens: 1);
            await backend.AwaitJobLive(graph.Workflow.ToString(), "0", _ => { }, input, claim.InterruptToken);
            if (claim.ShouldCancel)
            {
                return new() { ["interrupted"] = true };
            }
            if (input.ExtraMeta.GetValueOrDefault("custom_promptpredict") is not string text || string.IsNullOrWhiteSpace(text))
            {
                return new() { ["error"] = "No completion returned. Try disabling Thinking or increasing Max Tokens." };
            }
            return new() { ["completion"] = text };
        }
        catch (TimeoutException)
        {
            return new() { ["error"] = "No compatible ComfyUI backend became available. Check the model, encoder type and text generation nodes." };
        }
        catch (SwarmReadableErrorException ex)
        {
            return new() { ["error"] = ex.Message };
        }
    }
}
