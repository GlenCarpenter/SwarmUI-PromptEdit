# SwarmUI-PromptEdit

![SwarmUI Prompt Edit showing editing controls, color-coded prompt segments, and generated image previews.](images/extension.png)

Write and revise SwarmUI's positive prompt using natural-language instructions, reference images, highlighted phrases, or inline suggestions. Prompt Edit uses ComfyUI by default or runs a local GGUF directly in SwarmUI with HartsyInference. No separate LLM server is required.

## What does this do?

Text-to-image models use a **text encoder** to turn your prompt into numerical representations that guide image generation. Some newer models use a **large language model (LLM)** or **vision-language model (VLM)** for this job. When that encoder also supports text generation, it can do more than interpret your prompt: it can help write and revise it.

Prompt Edit brings that capability directly into SwarmUI, using your configured ComfyUI backend. Instead of rewriting a long prompt by hand or copying it into a separate chat application, describe the change you want in plain language. The model uses your instructions and the existing prompt to propose new wording.

You can:

- **Start from an idea.** Enter `a dog riding a skateboard` and generate a complete positive prompt from scratch.
- **Develop the scene through edits.** Ask for sunglasses, a different character, or warmer lighting without having to rewrite the whole description yourself.
- **Remove and add details together.** Use segmentation to exclude specific phrases you no longer want, then provide instructions for their replacement in the same rewrite.
- **Use reference images.** Describe an image or guide an edit. With a multi-image ComfyUI model, combine details from numbered references.

The goal is not simply to make prompts longer. It is to make them easier to build, revise, and control. By default, whole-prompt edits show a highlighted diff so you can inspect what changed, adjust the proposal, and accept or cancel it. **These are edits to the prompt, not to image pixels.** Generate a new image from the accepted text to see the result.

Not every text encoder supports this. Ordinary CLIP-only encoders cannot generate text. You can reuse the diffusion model's encoder when it is compatible, or [choose a separate text-generation-capable encoder](docs/options.md#choose-a-model). A vision-capable model is only needed for features that use image input.

## Setup

1. Install this folder under `SwarmUI/src/Extensions/SwarmUI-PromptEdit`. Restart SwarmUI with recompilation and reload the browser.
2. Open **Generate → Bottom Bar → Prompt Edit**. You need image generation and model parameter permissions.
3. Under **Options → Parameters**, choose a model that supports text generation. **Same as the diffusion model** uses the current checkpoint's text encoder and enabled overrides. Ordinary CLIP-only encoders cannot generate text. You can also [choose a separate encoder](docs/options.md) or [configure native GGUF models and GPU sharing](docs/options.md#native-gguf-models).

For ComfyUI inference, use a recent ComfyUI with `CLIPLoader`, `PrimitiveStringMultiline`, `TextGenerateV2` (or `TextGenerate` with system prompt support), and `SwarmAddSaveMetadataWS`. Install Swarm's common nodes on externally managed backends. ComfyUI GGUF encoders also require `CLIPLoaderGGUF` from ComfyUI-GGUF. Native GGUF inference does not require these nodes.

## Try a first edit

Enter `A lighthouse on a rocky coast at noon` in the positive prompt. In **Edit prompt**, type `Change the time to dusk and add a warm glow to the windows.` Click **Edit Prompt**, compare the result, then choose **Accept** or **Cancel**. Suggestions can stay off.

## Tool guides

| Guide | What you can do |
| --- | --- |
| [Step-by-step tutorial](docs/tutorial.md) | Learn prompt creation, diff review, image generation, editing, Thinking, Favorites, segmentation, and reference-guided selection edits through 24 screenshots. |
| [Edit Prompt](docs/edit-prompt.md) | Create or rewrite a prompt, describe an image, process sub-prompts, and undo changes. |
| [Edit Selection](docs/edit-selection.md) | Rewrite just the words you select, optionally using a reference image. |
| [Prompt Segmentation](docs/segmentation.md) | Highlight phrases, edit individual segments, or remove several at once. |
| [Suggestions](docs/suggestions.md) | Get inline completions and customize their length, style, and image context. |
| [Options and presets](docs/options.md) | Choose a model, tune sampling, manage system prompts, and save SwarmUI presets. |

**Upgrading from Prompt Predict:** Update the existing installation in place. Saved system prompts and suggestion presets are retained. In older SwarmUI presets, reselect the **[PED]** fields that replaced **[PP]** and save again.

**Uninstall:** Remove the extension folder and restart SwarmUI.
