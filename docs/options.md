# Options and presets

[All guides](../README.md#tool-guides) · [Suggestions](suggestions.md)

Open **Generate → Bottom Bar → Prompt Edit → Options**. **Parameters** applies to editing, segmentation, and suggestions. The **Suggestions** switch below it reveals [inline completion settings](suggestions.md) only when enabled.

## Prompt controls

**Undo** and **Redo** navigate [positive prompt history](edit-prompt.md#undo-and-redo). **Cancel** stops queued edits and segmentation, requests interruption of active text generation, and ignores late results. It does not interrupt image generation or inline suggestions. Use the dialog's **Cancel** button when reviewing an edit.

Changing model, sampling, or system prompt settings does not discard a submitted edit or segmentation. New requests use the updated settings. Changing the positive prompt still invalidates results based on the previous text.

## Generate image after edit

Enable **Generate image after edit** under **Parameters** to start a SwarmUI generation with your current settings, including image count, whenever an edit is applied. This is off by default. It works with new prompts, whole-prompt edits (including automatic application), Edit Selection, Edit Segments, and Quick Delete.

Previewing, regenerating a text draft, cancelling, accepting inline suggestions, typing, and using Undo or Redo do not start image generation. If **Re-segment after Quick Delete** is also enabled, the highlights refresh after generation finishes unless you change the prompt or clear the segments first.

## Choose a model

- **Same as the diffusion model** uses Swarm's loader, the selected checkpoint's text encoder, and enabled text encoder overrides. The encoder must support text generation. Ordinary CLIP-only encoders cannot generate text.
- **Separate encoder:** Select a file under **Model** to work without a diffusion checkpoint. The list filters permitted filenames for `gemma`, `qwen`, or `ministral`. A matching name does not guarantee text generation or vision support.
- **Encoder Type** applies only to separate encoders. **Auto** uses ComfyUI's default `stable_diffusion` loader mode for weight detection.
- **Thinking** is off by default. Reasoning can consume part of the output budget. Native GGUF responses omit `<think>` blocks even if the model emits them with Thinking off. If the model stops before answering, Prompt Edit reports an error instead of inserting the reasoning.

ComfyUI manages VRAM for its encoders. Loading a different encoder may evict other models. Only one prediction or instruction-driven edit runs at a time per page.

## Native GGUF models

Choose a **Hartsy** entry in **Model** for local inference instead of a ComfyUI workflow. This uses the [HartsyInference engine](https://github.com/HartsyAI/HartsyInference) NuGet package, not the separate Hartsy backend extension. Native models require **Basic Text Generation** in addition to the usual Prompt Edit permissions. CPU is the default.

Put GGUF files under `llm` in any SwarmUI model root. Use one directory per model, keeping quantizations, any split parts and the matching vision projector together. For example:

```text
Models\llm\Qwen\Qwen3-VL-8B-Instruct\
    Qwen3-VL-8B-Instruct-Q4_K_M.gguf
    Qwen3-VL-8B-Instruct-Q8_0.gguf
    mmproj-F16.gguf
```

The model picker shows the source, subfolders and filename. Choose the desired quantization by filename. A complete `-00001-of-00002.gguf` set appears once, by its first file. A matching extension does not guarantee support for a particular architecture or quantization.

Download the **main model GGUF** even if the repository also offers `dflash` and `mmproj` files. DFlash is a speculative decoding assistant, not a standalone model. Prompt Edit excludes DFlash drafts from the picker and ignores them when matching projectors. A folder containing only a draft and a projector will not appear.

The bundled Hartsy version does not support `inkling2_loop` models such as Inkling 2 Mini. Their chat template uses a Jinja `float` filter Hartsy cannot render, and their tokenizer cannot use the ChatML fallback. Prompt Edit skips this architecture during discovery.

For one reference image, **Vision Projector** defaults to **Auto** when the directory has one `mmproj` and one apparent model family. Otherwise choose the matching projector manually. The engine checks vision support; use a projector from the exact model release. Use ComfyUI for multiple reference images. Prompt Edit may create temporary links to isolate the selected weights and projector. On Windows, keep files on a writable NTFS volume if symbolic links are unavailable.

The bundled Hartsy version cannot process Pixtral projectors, including those shipped with Ministral 3. Prompt Edit checks the selected projector before loading the model. For text-only requests, leave the `mmproj` in place and omit the reference image.

### Additional folders and shared GPU

With **Edit Server Settings** permission, open **Options → Advanced Settings → Native Model Settings**. Changes apply to everyone on the SwarmUI server.

1. Click **Add models directory**. Pick a drive, your server account's home folder or its LM Studio models folder if detected. Open subfolders, or paste an absolute server path and click **Open**. This picker shows folders, not files on the browser's computer.
2. Click **Add this folder**. Repeat for additional libraries. **Remove** stops scanning a directory without deleting files. SwarmUI's default `llm` folders stay included.
3. Leave **Inference device** on **CPU**, or select **CUDA** or **Vulkan**, enter the **GPU number** and choose the **Shared ComfyUI backend** running on that GPU. A remote machine's GPU cannot be shared this way.
4. Click **Save and rescan**. Prompt Edit updates the model picker and saves the settings in SwarmUI's data directory automatically. Existing `PromptEdit.json` settings are read when you open the dialog. Use **Refresh Models** after adding more files.

Only include trusted directories. SwarmUI model allow/deny rules apply to relative filenames. LM Studio does not need to run. Ollama's manifest/blob storage is not scanned.

**GPU sharing**
- This mode targets a single shared GPU. It waits for Swarm image work to drain and pauses new Swarm image dispatch across the server during native inference. Queued image work takes priority over automatic suggestions. It also checks the configured ComfyUI queue and available driver memory. If necessary, it requests model unloading (requires **Control Memory Cleaning**) and waits for enough memory before proceeding. The VRAM estimate is not a guarantee that every model fits.
- Native weights are released after each request, including on cancellation, before image dispatch resumes. This favors memory safety over warm suggestion latency. The scheduler cannot prevent jobs sent directly to ComfyUI or other applications from starting. Do not run independent GPU clients on the shared card during inference.

## Tune sampling

Expand **Advanced Settings** to adjust sampling for edits and suggestions. The values still apply when collapsed.

**Segment Prompt** and automatic re-segmentation use fixed settings for extracting phrases: Temperature 0.15, Top K 20, Top P 0.90, Min P 0.05, Repetition Penalty 1.05, and Thinking off. This does not change your saved settings. **Edit Segments** and **Quick Delete** still use your editing settings.

| Parameter | Default |
| --- | ---: |
| Temperature | 0.45 |
| Top K | 40 |
| Top P | 0.90 |
| Min P | 0.05 |
| Repetition Penalty | 1.05 |

[Named suggestion presets](suggestions.md#suggestion-presets) override Temperature and Top P for inline completions only. Manual edits use a separate budget of 8192 tokens per pass.

## Manage system prompts

Choose the library for the task you want to change:

| Dropdown | Location | Controls |
| --- | --- | --- |
| **Edit System Prompt** | Edit prompt | Whole-prompt, selection, and segment rewrites |
| **Segmentation System Prompt** | Prompt Segmentation | Identification and classification of phrases |
| **Suggestions System Prompt** | Options → Suggestions | Inline completions |

Each library has its own read-only **Default**. **None** omits the system message, not task-specific instructions. The libraries are independent, so the same name can appear in different libraries.

The default editor preserves unrelated details and writing style unless you ask otherwise. Choose another built-in for more direction:

- **Semantic Editor** matches by meaning, including synonyms and indirect references.
- **Creative Rewrite** adapts related details to keep a changed scene consistent.
- **Reference-Guided Editor** carries distinguishing features from reference images into your requested scene.
- **Image-to-Text** describes the reference instead of editing the current prompt.

For inline suggestions, **Default** matches the prompt's language and style. **Strict Continuation** also asks the model to finish incomplete phrases and stay on topic.

1. Click **Edit** beside the dropdown.
2. Choose **Edit Copy** to customize a built-in or **New** to start blank.
3. Enter a name and up to 8192 characters of instructions. Click **Save** to select the prompt.

Change a custom prompt's name to rename it, or use **Delete** to remove it. Prompts are stored per SwarmUI user. Editing requires **[Prompt Edit] Edit System Prompts**.

Whole-prompt requests with a reference image accept blank instructions with any selected Edit System Prompt; see [reference images](edit-prompt.md#use-a-reference-image). If you previously used a built-in name, look for **Previous** followed by that name. Older free-text settings are not automatically saved to the library.

## Save settings in a SwarmUI preset

1. Open **Presets → Create New Preset** in SwarmUI.
2. Expand **Prompt Edit** and select the **[PED]** parameters to save. You can include switches, model settings, system prompt names, and instruction fields.
3. Remove `{value}` from an instruction field to replace existing instructions instead of appending to them. Save the preset.

SwarmUI stores system prompt names, not copies of their text. Each request uses the latest saved version. **Edit Selection Instructions** and **Edit Segments Instructions** are independent. Each dialog remembers its last instructions even after **Cancel**.

Settings follow Swarm's parameter memory period and are hidden from generation metadata. The two **Process Sub-Prompts** switches are remembered independently. Previews and [undo history](edit-prompt.md#undo-and-redo) stay local to the page.
