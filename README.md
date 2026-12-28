# SwarmUI Prompt Predict

Suggests insertions and rewrites anywhere in the Generate tab's main positive prompt. It runs a separate text generation job on Swarm's configured ComfyUI backend, optionally guided by reference images. No external LLM server is needed.

## Setup

1. Install this folder under `SwarmUI/src/Extensions/SwarmUI-PromptPredict` and restart SwarmUI with recompilation. Reload the browser.
2. Use a recent ComfyUI with `CLIPLoader`, `PrimitiveStringMultiline`, `TextGenerateV2` (or `TextGenerate` with system prompt support), and Swarm's `SwarmAddSaveMetadataWS` output node. For externally managed ComfyUI, install Swarm's common nodes there too. GGUF files additionally require `CLIPLoaderGGUF` from ComfyUI-GGUF.
3. **[PP] Model** defaults to **Same as the diffusion model**. This uses the selected base model's text encoder, including enabled text encoder overrides. The encoder must support text generation. Ordinary CLIP-only encoders cannot generate suggestions.
4. Alternatively, choose a separate encoder in **[PP] Model** to predict without a diffusion checkpoint. The dropdown filters permitted filenames for `gemma`, `qwen`, or `ministral`; a matching name does not guarantee generation support.
5. Open **Generate → Bottom Bar → Prompt Predict** and turn on the toggle at the top. The tab replaces the left sidebar group and keeps your saved settings. Predictions remain enabled when you switch tabs. Requires image generation and model parameter permissions.

- **Insert:** Type or move the cursor, then pause. Suggestions prioritize the unfinished phrase on the current line and use other lines as background. For example, place the cursor before `on` in `a lighthouse on a rocky coast, watercolor` to suggest a detail that fits the scene. If a suggestion runs into the existing words after the cursor, Prompt Predict trims the overlap before previewing it. A suggestion containing only repeated text is dismissed.
- **Rewrite:** Select text and click **Rewrite** above the prompt. The model suggests a replacement for just that selection. Selecting text alone does not request a rewrite.
- **Edit by instruction:** In the tab's **Edit prompt** section, enter a request under **Edit instructions** and click **Submit** or press **Alt+Enter**. This shortcut only applies in that box. For example, `Replace all mentions of "roller skates" with "a skateboard"` or `Add a section describing the background as a colorful sunset`. The edit covers the whole positive prompt, regardless of the cursor or selection.
- **Review or auto-apply:** By default, the edited prompt appears as a preview with **Apply** focused. Press **Enter** to apply it or click **Discard** to keep the original. Check **Automatically apply edits** before submitting to replace the prompt without a preview. This option resets when you reload the page.
- **Review:** Press **Tab** or click the suggestion to accept, or **Escape** to dismiss. End-of-prompt suggestions appear inline when they fit. Other edits and touchscreen suggestions appear above the prompt. Moving the cursor or changing the selection discards the preview. Swarm's built-in autocomplete takes priority.
- **During image generation:** Predictions and rewrites pause while your session has queued or running images. A gray notice appears only while the prompt box has focus. The group stays enabled and resumes automatically after the last image job finishes. Instruction-driven edits are discarded and Submit is disabled until image generation finishes; submit again to retry.

## Controls

The tab groups controls into **Edit prompt**, **Model**, **Suggestions**, and **Sampling**. Under **Sampling**, choose **[PP] Preset** to apply these three editable controls. SwarmUI remembers the selection like other parameters.

| Preset | Max Tokens | Temperature | Top P |
| --- | ---: | ---: | ---: |
| Short | 12 | 0.35 | 0.85 |
| Medium (default) | 24 | 0.45 | 0.90 |
| Long | 64 | 0.60 | 0.95 |

Adjusting any of these controls switches to **Custom** without changing a saved preset. To capture your current values, click **Edit** beside **[PP] Preset**, choose **New**, enter a name, and **Save**. The editor also lets you change or rename a preset, delete a custom preset, or reset Short, Medium or Long to the values above. Presets are private to your SwarmUI user. Editing requires the **[Prompt Predict] Edit Presets** permission.

Short, Medium and Long also put editable length guidance in **Additional Instructions**: a few words, one short phrase or several connected phrases. Switching between them replaces the preset's first line and keeps your other instructions. Custom presets store only the three numeric settings. Max Tokens is a limit, not a guaranteed output length.

- **Encoder Type:** Applies only to separate encoders. Auto uses ComfyUI's default `stable_diffusion` loader mode for weight detection. The diffusion model option uses Swarm's own loader.
- **Use Images** (off by default): With a vision-capable model such as Qwen3-VL, use reference images for insertions and rewrites. Each request sends attached prompt images in order, then the enabled **Init Image** (the current image editor canvas when active) and **Video End Image**. Audio, video clips and masks are not included. Without images, predictions remain text-only.
- **System Prompt:** choose **Default** for the original continuation instructions, a saved prompt, or **None** to use the model's own template without a system message. Prompt Predict still supplies task instructions for middle insertions, rewrites and image guidance.
- **Edit System Prompt:** a separate system prompt for **Edit Prompt** submissions only. **Default** treats requested edits as authoritative, updates affected scenes fully and leaves unaffected scenes unchanged. Choose a custom editing prompt or **None** to omit the system message. This selection and its saved prompt library are independent of **System Prompt**.
- **Additional Instructions:** optional multiline guidance for continuations, insertions and rewrites. For example, `Focus on lighting and camera details. Avoid introducing new subjects.` It supplements the selected system prompt, or goes before the prompt text when **None** is selected. SwarmUI remembers this field separately from saved system prompts and prediction presets. Clear it to remove the extra guidance.
- **Temperature** 0.45, **Top K** 40, **Top P** 0.90, **Min P** 0.05, **Repetition Penalty** 1.05.
- **Max Tokens:** 24 output tokens. **Thinking** is off; reasoning can consume the output budget.
- **Typing Delay:** 500 ms after the last edit or cursor move, before inference time.

### Managing system prompts

Click **Edit** beside **[PP] System Prompt** or **[PP] Edit System Prompt** to manage that library. Each has its own read-only **Default** with no length guidance. Choose **Edit Copy** to customize it under a different name, or **New** to start blank. Enter a name and up to 8192 characters of instructions, then **Save** to select it. Changing the name renames a custom prompt. **Delete** removes a custom prompt. If you previously customized Default, look for **Previous Default** in the list. Editing prompts and autocomplete prompts can share a name without overwriting each other.

Prompts are stored per SwarmUI user. Editing requires the **[Prompt Predict] Edit System Prompts** permission. The previous free-text setting is not automatically saved to the library.

**Automatic prediction context:** Each request sends the full plain prompt and prediction settings to the configured backend. Prompt tags are omitted, and edits inside tags or across tags are skipped. The previous Context Length setting no longer applies. Above 8192 characters (including tags), a notice appears and predictions pause rather than truncating the prompt. Shorten the prompt to resume.

**Instruction-driven edits:** These send the entire positive prompt, including tags, and up to 8192 characters of edit instructions. They reuse the selected model, sampling settings and optional image context, but use **Edit System Prompt** instead of **System Prompt** and **Additional Instructions**. Task guidance always requests a complete edited prompt with tags preserved, including when **None** is selected. The output budget is 8192 tokens rather than the short suggestion **Max Tokens** setting. Review the result carefully: a model can miss an instruction or produce an incomplete rewrite. Results above 8192 characters or with changed, missing or reordered prompt tags are rejected. Changing the original prompt, edit instructions, prediction settings or enabled image context discards pending edits and previews. Moving the cursor or changing focus does not. One-off edit instructions and previews stay only in the current page and are not saved as parameters; the edit system prompt selection and library are saved.

**Image context:** Enable Use Images only if you trust the configured backend with your images, including for automatic suggestions. Requires `SwarmLoadImageB64`. Up to 50 still images total are supported; `TextGenerateV2` receives individual images, while legacy `TextGenerate` uses `ImageBatch` for multiple images. Swarm's **Text Encoded Image** sizing applies, with **None** treated as **Automatic**. Images may increase latency and VRAM use.

Settings follow Swarm's normal parameter memory and are hidden from generation metadata. Only accepted text becomes part of the prompt. ComfyUI manages VRAM; loading a different encoder may still evict other models. One prediction or instruction-driven edit runs at a time per page. Editing or disabling discards obsolete responses without interrupting image jobs. An active automatic prediction failure switches the group off and logs the reason to the browser console without a popup. Re-enable the group to retry. Instruction-driven edit failures display an error without changing the prompt or disabling the group.

To uninstall, remove the extension folder and restart SwarmUI.
