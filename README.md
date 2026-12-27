# SwarmUI Prompt Predict

Suggests a short continuation at the end of the Generate tab's main positive prompt. It runs a separate text-only job on Swarm's configured ComfyUI backend. No Prompt Enhancer installation, external LLM server, or diffusion checkpoint is needed for predictions.

## Setup

1. Install this folder under `SwarmUI/src/Extensions/SwarmUI-PromptPredict` and restart SwarmUI with recompilation. Reload the browser.
2. Use a recent ComfyUI with `CLIPLoader`, `PrimitiveStringMultiline`, `TextGenerateV2` (or `TextGenerate` with system prompt support), and Swarm's `SwarmAddSaveMetadataWS` output node. For externally managed ComfyUI, install Swarm's common nodes there too. GGUF files additionally require `CLIPLoaderGGUF` from ComfyUI-GGUF.
3. Install a compatible generative text encoder in the text encoder folder accessible to both Swarm and ComfyUI. Refresh the model list. The dropdown filters permitted filenames for `gemma`, `qwen`, or `ministral`; a matching name does not guarantee generation support.
4. Expand **Prompt Predict** on Generate and select **[PP] Model**. Use the parameter group toggle to turn predictions on or off. Requires image generation and model parameter permissions.

Type `a lighthouse on a rocky coast,` and pause. **Tab** accepts the faded suggestion, **Escape** dismisses it. If it won't fit or you're using a touchscreen, a tappable preview appears above the prompt instead. Swarm's built-in autocomplete takes priority.

## Controls

- **Encoder Type:** Auto uses ComfyUI's default `stable_diffusion` loader mode for weight detection. Choose a specific loader type if the model requires it.
- **System Prompt:** editable instructions for returning only a continuation.
- **Temperature** 0.45, **Top K** 40, **Top P** 0.90, **Min P** 0.05, **Repetition Penalty** 1.05.
- **Max Tokens:** 24 output tokens. **Thinking** is off; reasoning can consume the output budget.
- **Context Length:** last 512 characters by default, excluding prompt tags. **Typing Delay:** 500 ms after the last edit, before inference time.

Settings follow Swarm's normal parameter memory and are hidden from generation metadata. Only accepted text becomes part of the prompt. Predictions send recent text and settings, not attachments, to the selected backend. ComfyUI manages VRAM; loading a different encoder may still evict other models. One prediction runs at a time per page. Editing or disabling discards obsolete responses without interrupting image jobs. A prediction error turns the group off until re-enabled.

To uninstall, remove the extension folder and restart SwarmUI.
