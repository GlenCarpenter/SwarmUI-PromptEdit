# SwarmUI-PromptEdit

Write and revise SwarmUI's positive prompt using natural-language instructions, reference images, highlighted phrases, or inline suggestions. Prompt Edit runs on your configured ComfyUI backend. No separate LLM server is required.

## Setup

1. Install this folder under `SwarmUI/src/Extensions/SwarmUI-PromptEdit`. Restart SwarmUI with recompilation and reload the browser.
2. Open **Generate → Bottom Bar → Prompt Edit**. You need image generation and model parameter permissions.
3. Under **Options → Parameters**, choose a model that supports text generation. **Same as the diffusion model** uses the current checkpoint's text encoder and enabled overrides. Ordinary CLIP-only encoders cannot generate text. You can also [choose a separate encoder](docs/options.md).

Use a recent ComfyUI with `CLIPLoader`, `PrimitiveStringMultiline`, `TextGenerateV2` (or `TextGenerate` with system prompt support), and `SwarmAddSaveMetadataWS`. Install Swarm's common nodes on externally managed backends. GGUF files also require `CLIPLoaderGGUF` from ComfyUI-GGUF.

## Try a first edit

Enter `A lighthouse on a rocky coast at noon` in the positive prompt. In **Edit prompt**, type `Change the time to dusk and add a warm glow to the windows.` Click **Edit Prompt**, compare the result, then choose **Accept** or **Cancel**. Suggestions can stay off.

## Tool guides

| Guide | What you can do |
| --- | --- |
| [Step-by-step tutorial](docs/tutorial.md) | Learn prompt creation, diff review, image generation, editing, Thinking, Favorites, and segmentation through 22 screenshots. |
| [Edit Prompt](docs/edit-prompt.md) | Create or rewrite a prompt, describe an image, process sub-prompts, and undo changes. |
| [Edit Selection](docs/edit-selection.md) | Rewrite just the words you select, optionally using a reference image. |
| [Prompt Segmentation](docs/segmentation.md) | Highlight phrases, edit individual segments, or remove several at once. |
| [Suggestions](docs/suggestions.md) | Get inline completions and customize their length, style, and image context. |
| [Options and presets](docs/options.md) | Choose a model, tune sampling, manage system prompts, and save SwarmUI presets. |

**Upgrading from Prompt Predict:** Update the existing installation in place. Saved system prompts and suggestion presets are retained. In older SwarmUI presets, reselect the **[PED]** fields that replaced **[PP]** and save again.

**Uninstall:** Remove the extension folder and restart SwarmUI.
