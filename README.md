# SwarmUI Prompt Predict

Suggests insertions and rewrites anywhere in the Generate tab's main positive prompt. It runs a separate text generation job on Swarm's configured ComfyUI backend, optionally guided by reference images. No Prompt Enhancer installation, external LLM server, or diffusion checkpoint is needed for predictions.

## Setup

1. Install this folder under `SwarmUI/src/Extensions/SwarmUI-PromptPredict` and restart SwarmUI with recompilation. Reload the browser.
2. Use a recent ComfyUI with `CLIPLoader`, `PrimitiveStringMultiline`, `TextGenerateV2` (or `TextGenerate` with system prompt support), and Swarm's `SwarmAddSaveMetadataWS` output node. For externally managed ComfyUI, install Swarm's common nodes there too. GGUF files additionally require `CLIPLoaderGGUF` from ComfyUI-GGUF.
3. Install a compatible generative text encoder in the text encoder folder accessible to both Swarm and ComfyUI. Refresh the model list. The dropdown filters permitted filenames for `gemma`, `qwen`, or `ministral`; a matching name does not guarantee generation support.
4. Expand **Prompt Predict** on Generate and select **[PP] Model**. Use the parameter group toggle to turn predictions on or off. Requires image generation and model parameter permissions.

- **Insert:** Type or move the cursor, then pause. Suggestions use the text on both sides of the cursor. For example, place the cursor before `on` in `a lighthouse on a rocky coast, watercolor` to suggest a detail that fits the scene.
- **Rewrite:** Select text and click **Rewrite** above the prompt. The model suggests a replacement for just that selection. Selecting text alone does not request a rewrite.
- **Review:** Press **Tab** or click the suggestion to accept, or **Escape** to dismiss. End-of-prompt suggestions appear inline when they fit. Other edits and touchscreen suggestions appear above the prompt. Moving the cursor or changing the selection discards the preview. Swarm's built-in autocomplete takes priority.

## Controls

- **Encoder Type:** Auto uses ComfyUI's default `stable_diffusion` loader mode for weight detection. Choose a specific loader type if the model requires it.
- **Use Images** (off by default): With a vision-capable model such as Qwen3-VL, use reference images for insertions and rewrites. Each request sends attached prompt images in order, then the enabled **Init Image** (the current image editor canvas when active) and **Video End Image**. Audio, video clips and masks are not included. Without images, predictions remain text-only.
- **System Prompt:** choose **Default** for the original continuation instructions, a saved prompt, or **None** to use the model's own template without a system message. Prompt Predict still supplies task instructions for middle insertions, rewrites and image guidance.
- **Temperature** 0.45, **Top K** 40, **Top P** 0.90, **Min P** 0.05, **Repetition Penalty** 1.05.
- **Max Tokens:** 24 output tokens. **Thinking** is off; reasoning can consume the output budget.
- **Typing Delay:** 500 ms after the last edit or cursor move, before inference time.

### Managing system prompts

Click **Edit** beside **[PP] System Prompt**. Choose **New** to start blank, or select a prompt to edit it. Enter a name and up to 8192 characters of instructions, then **Save** to select it for predictions. Changing the name renames a custom prompt. **Delete** removes a custom prompt; **Reset** restores the built-in **Default** after edits. Renaming **Default** saves the edited version under the new name and restores the original **Default**.

Prompts are stored per SwarmUI user, separately from Prompt Enhancer. Editing requires the **[Prompt Predict] Edit System Prompts** permission. The previous free-text setting is not automatically saved to the library.

**Prompt context:** Each request sends the full plain prompt and prediction settings to the configured backend. Prompt tags are omitted, and edits inside tags or across tags are skipped. The previous Context Length setting no longer applies. Above 8192 characters (including tags), a notice appears and predictions pause rather than truncating the prompt. Shorten the prompt to resume.

**Image context:** Enable Use Images only if you trust the configured backend with your images, including for automatic suggestions. Requires `SwarmLoadImageB64`. Up to 50 still images total are supported; `TextGenerateV2` receives individual images, while legacy `TextGenerate` uses `ImageBatch` for multiple images. Swarm's **Text Encoded Image** sizing applies, with **None** treated as **Automatic**. Images may increase latency and VRAM use.

Settings follow Swarm's normal parameter memory and are hidden from generation metadata. Only accepted text becomes part of the prompt. ComfyUI manages VRAM; loading a different encoder may still evict other models. One prediction runs at a time per page. Editing or disabling discards obsolete responses without interrupting image jobs. A prediction error turns the group off until re-enabled.

To uninstall, remove the extension folder and restart SwarmUI.
