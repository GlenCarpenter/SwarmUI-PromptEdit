# SwarmUI-PromptEdit

Create or edit the Generate tab's positive prompt with natural-language instructions. Preview the result or apply it automatically. Optional inline suggestions and selection rewrites are available separately. Both features run on Swarm's configured ComfyUI backend, optionally guided by reference images. No external LLM server is needed.

## Setup

1. Install this folder under `SwarmUI/src/Extensions/SwarmUI-PromptEdit` and restart SwarmUI with recompilation. Reload the browser. If upgrading from Prompt Predict, update the existing installation in place rather than installing a second copy. Saved system prompts and suggestion presets are retained. SwarmUI derives parameter IDs from names, so reselect the **[PED]** fields in older SwarmUI presets that used **[PP]** and save them again.
2. Use a recent ComfyUI with `CLIPLoader`, `PrimitiveStringMultiline`, `TextGenerateV2` (or `TextGenerate` with system prompt support), and Swarm's `SwarmAddSaveMetadataWS` output node. For externally managed ComfyUI, install Swarm's common nodes there too. GGUF files additionally require `CLIPLoaderGGUF` from ComfyUI-GGUF.
3. Open **Generate → Bottom Bar → Prompt Edit**. Editing requires image generation and model parameter permissions, but does not require enabling **Suggestions**.
4. Under **Parameters**, **Model** defaults to **Same as the diffusion model**. This uses the selected base model's text encoder, including enabled text encoder overrides. The encoder must support text generation. Ordinary CLIP-only encoders cannot generate text.
5. Alternatively, choose a separate encoder in **Model** to edit without a diffusion checkpoint. The dropdown filters permitted filenames for `gemma`, `qwen`, or `ministral`; a matching name does not guarantee generation support.

## Edit prompt

SwarmUI remembers **Automatically apply edits**, both **Process Sub-Prompts** checkboxes independently, and **Re-segment after Quick Delete** in browser cookies for the configured parameter memory period. Prompt history stays in memory only.

- **Undo / Redo:** The Edit prompt card keeps up to 100 changes to the positive prompt in memory until you reload or close the page. With the positive prompt focused, press **Ctrl/Cmd+Z** to undo and **Ctrl/Cmd+Shift+Z** or **Ctrl+Y** to redo. Other fields keep their usual shortcuts. Continuous typing is grouped; pastes, cuts, accepted suggestions, applied edits and segment deletions are separate steps. A new change after undo replaces the redo branch. History restores text and segment highlights without calling the model. It does not store reference images or settings.
- **Describe an image:** Choose **Image-to-Text** under **Edit System Prompt**, add a reference image and click **Describe Image**. No instructions are required. Optionally specify a focus, such as `Describe the dog's markings in detail.`, or request a change, such as `Replace the dog's black cap with a red one.` This mode describes the image with your requested changes instead of editing the existing positive prompt. **Accept** replaces that prompt, so turn off **Automatically apply edits** if you want to review the description first.
- **Create from scratch:** Leave the positive prompt empty, type `Create a prompt about a dog riding a skateboard` in **Edit instructions**, then click **Generate Prompt** or press **Alt+Enter**. The result is prompt text, not an image.
- **Use a reference:** With a vision-capable model, drop one JPEG, PNG or WebP file into **Edit prompt** or click the dropzone to browse. For example, `Create a prompt showing this dog riding a skateboard. Describe the dog in detail.` Manual edits use only the reference shown in their dropzone. It is not attached to image generations or automatic suggestions.
- **Reference size:** Both **Edit prompt** and **Edit Selection** automatically shrink reference images larger than 1 megapixel (1,000,000 pixels) before upload. The browser preserves the aspect ratio without cropping and leaves smaller images and the original file unchanged.
- **Edit by instruction:** In the tab's **Edit prompt** section, enter a request under **Edit instructions** and click **Edit Prompt** or press **Alt+Enter**. For example, `Replace all mentions of "roller skates" with "a skateboard"`. By default, only the global text before the first Swarm section is edited, regardless of the cursor or selection.
- **Process Sub-Prompts:** Turn this on to apply the same instructions independently to each nonempty section (`<refiner>`, `<edit[0]>`, `<segment>`, `<segment:...>`, `<region:...>`, `<object:...>`, `<video>`, etc.). Each takes an extra model pass. You review or automatically apply one combined result. This option is off by default and does not apply to Edit Selection or Image-to-Text.
- **Prompt tags:** Tags such as `<peignore:...>`, `<lora:...>` and `<wd14tagger>` are not sections. The model never sees these tags or their contents, including nested functions. Leading tags stay before the edited text; other tags are reinserted unchanged after it within the same section. Unedited sections stay intact.
- **Edit Selection:** Select text in the positive prompt and click **Edit Selection** above it, even with Suggestions off. Enter instructions and click **Edit Selection** or press **Alt+Enter**. The model receives only the selected portion of the prompt, along with your instructions, current **Edit System Prompt** and optional selection reference. Review is always required. **Accept** replaces only the selection, leaving surrounding text and formatting unchanged. Selections inside or across tags are skipped.
- **Selection reference:** Drop a JPEG, PNG or WebP into **Edit Selection**, or click to browse. With a vision-capable model, try `Match the dog's markings to the reference.` The dialog starts with the current **Edit prompt** reference, if any. Replacing or removing it affects only this selection. **Regenerate** reuses the displayed image; closing the dialog discards local changes.
- **Review:** Compare the original and proposed text side by side, with deletions in red and additions in green. **Accept** is focused so you can press **Enter** to apply. **Regenerate** tries again from the original text with the same instructions. In **Edit Selection**, you can also revise the instructions and submit again. **Cancel**, **Escape**, or clicking outside the dialog keeps the original and ignores outstanding replies.
- **Automatically apply edits:** Enable this before submitting to skip review for whole-prompt requests only. SwarmUI remembers the setting.
- **During image generation:** Instruction-driven edits are discarded and editing is disabled until image generation finishes; submit again to retry.

## Suggestions

Use the switch in **Suggestions** to enable inline completions. It remembers the previous prediction toggle. Turning it off stops suggestions without disabling full-prompt or selection edits.

- **Insert:** Type or move the cursor, then pause. Suggestions prioritize the unfinished phrase on the current line and use other lines as background. For example, place the cursor before `on` in `a lighthouse on a rocky coast, watercolor` to suggest a detail that fits the scene. Overlap with the existing words after the cursor is trimmed. A suggestion containing only repeated text is dismissed.
- **Review:** Press **Tab** or click the suggestion to accept, or **Escape** to dismiss. End-of-prompt suggestions appear inline when they fit. Other edits and touchscreen suggestions appear above the prompt. Moving the cursor or changing the selection discards the preview. Swarm's built-in autocomplete takes priority.
- **During image generation:** Suggestions pause while your session has queued or running images and resume after the last image job finishes. A gray notice appears only while the prompt box has focus.

## Prompt Segmentation

Click **Segment Prompt** in the **Prompt Segmentation** card to highlight editable phrases in the positive prompt. This runs the configured text model once, without using images or generating a new prompt. Suggestions can stay off. No separate model is required.

- **Edit a phrase:** Click a highlight or choose a phrase from the card's list to open **Edit Selection**. For example, click `walking along the shore` and ask for `running along the shore`. Review and accept the change as usual. The other highlights shift to match the new text. **Alt+click** places the cursor without opening the dialog.
- **Quick Delete:** Click the trash icon beside a phrase in the Segmentation card to remove it. The model smooths only the affected Swarm section. The result applies immediately without review, even when automatic edits are off. **Undo** restores the prompt and highlights.
- **Delete Selected:** Check multiple phrases beside their trash icons, then click **Delete Selected** above the list. Each affected Swarm section is cleaned up separately and the combined result is applied in one undo step. A row's trash icon still deletes only that phrase.
- **Re-segment after Quick Delete:** Enable this option to refresh highlights and the phrase list after each successful Quick Delete. It uses one extra model pass with the current segmentation settings and is off by default.
- **Edit Segments:** After segmenting, click **Edit Segments**. The colored chips below the comparison show the phrases to include. Use the legend or hover over a chip to identify its category. Enter an instruction such as `Organize the prompt into Markdown headings by category`, remove chips, or both.
- **Exclude phrases:** Click a chip's trash icon to omit its text and label from the model's input. Leave instructions blank after removing chips to have the model smooth out the remaining wording. Each highlighted Swarm section is processed independently using **Edit System Prompt** (Default instead of Image-to-Text). Unlabeled text stays in context, tags are protected, and sections without meaningful text skip generation.
- **Review the rewrite:** **Rewrite Segments** previews the result. **Regenerate** keeps the same exclusions. **Cancel** discards the draft, including chip removals. **Accept** applies the combined result as one undo step and clears highlights, even if automatic application is enabled for ordinary edits. **Undo** restores both the original text and highlights.
- **Categories:** Character, Clothing, Action, Background, Lighting, Style, Composition, Objects and Other. The legend shows their colors. Choose a **Segmentation System Prompt** or click **Edit** to customize how the model groups phrases. Keep the category names as shown. Select **Default** to restore the original instructions.
- **Process Sub-Prompts:** Off by default. Enable it here to include text after Swarm section markers in the same analysis. This is independent of the edit option. Swarm tags and their contents are never sent to the segmentation model.
- **Clear Segments** removes the highlights or discards a pending result. It never modifies the prompt. Typing directly in the prompt clears the analysis; click **Segment Prompt** again to refresh it.

Phrases are matched in reading order, ignoring case but preserving the original text. If the model numbers phrases instead of input sections, matching still skips tags and excluded sections. Ambiguous or rewritten phrases are left unhighlighted. If the response isn't usable, try the default segmentation instructions or a model that follows JSON output instructions. The prompt limit is 8192 characters.

## Controls

The cards appear in this order:

- **Edit prompt** contains manual edit instructions, reference images and review options.
- **Prompt Segmentation** contains the analysis controls, category legend and clickable phrase list.
- **Suggestions** contains the switch, suggestion preset, system prompt, additional instructions, **Use Images**, **Max Tokens** and **Typing Delay**. These do not affect manual edits, which have a separate budget of 8192 tokens per pass.
- **Parameters** controls the model, thinking and sampling for edits, suggestions and segmentation. Expand **Advanced Settings** for Temperature, Top K, Top P, Min P and Repetition Penalty. These values still apply when collapsed.

In SwarmUI's **Presets → Create New Preset**, expand **Prompt Edit** and enable the settings to include. All switches and instruction fields are registered, including separate **Edit Selection Instructions** and **Edit Segments Instructions**. Each dialog remembers its own last instructions, even after Cancel. Remove SwarmUI's `{value}` placeholder if the preset should replace rather than append to existing instructions.

### Suggestion presets

Existing presets are now under **Suggestions → Suggestion Preset**. Named presets override Temperature and Top P **only for inline suggestions**. Edits and segmentation always use the global sampling settings. **Custom** uses global sampling and the current Max Tokens.

| Preset | Max Tokens (Suggestions Only) | Temperature | Top P |
| --- | ---: | ---: | ---: |
| Short | 12 | 0.35 | 0.85 |
| Medium (default) | 24 | 0.45 | 0.90 |
| Long | 64 | 0.60 | 0.95 |

Changing Max Tokens switches to **Custom** without modifying a saved preset. Click **Edit** beside **Suggestion Preset** to create, rename or delete suggestion presets or reset Short, Medium or Long. **New** starts with the current Max Tokens and global Temperature and Top P. Suggestion presets are private to your SwarmUI user and require **[Prompt Edit] Edit Presets** to modify.

Short, Medium and Long also put editable length guidance in **Additional Instructions**: a few words, one short phrase or several connected phrases. Switching between them replaces the preset's first line and keeps your other instructions. Custom presets store only the three numeric settings. Max Tokens is a limit, not a guaranteed output length.

- **Encoder Type:** Applies only to separate encoders. Auto uses ComfyUI's default `stable_diffusion` loader mode for weight detection. The diffusion model option uses Swarm's own loader.
- **Use Images** (off by default): With a vision-capable model such as Qwen3-VL, each inline suggestion request sends attached prompt images in order, then the enabled **Init Image** (the current image editor canvas when active) and **Video End Image**. Audio, video clips and masks are not included. Without images, predictions remain text-only.
- **Suggestions System Prompt:** choose **Default** for the original continuation instructions, a saved prompt, or **None** to use the model's own template without a system message. Prompt Edit still supplies task instructions for middle insertions and image guidance.
- **Edit System Prompt:** a separate system prompt for **Edit prompt** and **Edit Selection**. **Default** treats requested edits as authoritative, updates affected scenes fully and leaves unaffected scenes unchanged. Choose a custom editing prompt or **None** to omit the system message. This selection and its saved prompt library are independent of **Suggestions System Prompt**.
- **Additional Instructions:** optional multiline guidance for continuations and insertions. For example, `Focus on lighting and camera details. Avoid introducing new subjects.` It supplements the selected system prompt, or goes before the prompt text when **None** is selected. Clear it to remove the extra guidance.
- **Temperature** 0.45, **Top K** 40, **Top P** 0.90, **Min P** 0.05, **Repetition Penalty** 1.05.
- **Thinking** is off by default. Reasoning can consume part of the output budget for both edits and suggestions.
- **Max Tokens:** up to 24 tokens per inline suggestion by default. A token may be only part of a word.
- **Typing Delay (ms):** by default, wait 500 ms after the last edit or cursor move before requesting a suggestion.

### Managing system prompts

**Image-to-Text** is a read-only built-in in the editing library only. Use **Edit Copy** to save a customized version. Only the built-in accepts a blank instruction box. If you already had an editing prompt with that name, look for **Previous Image-to-Text**.

Click **Edit** beside **Suggestions System Prompt**, **Edit System Prompt** or **Segmentation System Prompt** to manage that library. SwarmUI presets store the selected dropdown name, not the prompt text. Each request uses the latest saved text for that name. **None** omits the system message. The three libraries are independent, so prompts can share a name without overwriting each other.

Each library has its own read-only **Default**. Choose **Edit Copy** to customize it under a different name, or **New** to start blank. Enter a name and up to 8192 characters of instructions, then **Save** to select it. Changing the name renames a custom prompt. **Delete** removes a custom prompt. If you previously customized Default, look for **Previous Default** in the list.

Prompts are stored per SwarmUI user. Editing requires the **[Prompt Edit] Edit System Prompts** permission. The previous free-text setting is not automatically saved to the library.

**Automatic prediction context:** Each request sends the full plain prompt and prediction settings to the configured backend. Prompt tags are omitted, and edits inside tags or across tags are skipped. The previous Context Length setting no longer applies. Above 8192 characters (including tags), a notice appears and predictions pause rather than truncating the prompt. Shorten the prompt to resume.

**Instruction-driven edits:** Swarm separates the positive prompt into plain text and protected tags before sending text to the model. Selection edits send only the selected text. Both accept up to 8192 characters of edit instructions. They reuse the selected model, sampling settings and optional image context, but use **Edit System Prompt** instead of **Suggestions System Prompt** and **Additional Instructions**. Task guidance requests a complete replacement for the submitted text, including when **None** is selected. The output budget is 8192 tokens per pass rather than the short suggestion **Max Tokens** setting. Review the result carefully: a model can miss an instruction or produce an incomplete rewrite. Results above 8192 characters or with changed, missing or reordered prompt tags are rejected. Changing the original prompt, edit instructions, shared settings or enabled image context discards pending edits and previews. Moving the cursor, changing focus or adjusting Suggestions does not. Instructions are SwarmUI parameters; previews remain local to the current page.

**Suggestion image context:** Enable **Use Images** only if you trust the configured backend with your images. Requires `SwarmLoadImageB64`. Up to 50 still images total are supported; `TextGenerateV2` receives individual images, while legacy `TextGenerate` uses `ImageBatch` for multiple images. Swarm's **Text Encoded Image** sizing applies, with **None** treated as **Automatic**. Images may increase latency and VRAM use.

Settings follow Swarm's normal parameter memory and are hidden from generation metadata. Only accepted text becomes part of the prompt. ComfyUI manages VRAM; loading a different encoder may still evict other models. One prediction or instruction-driven edit runs at a time per page. A suggestion failure turns off Suggestions and logs the reason to the browser console. Re-enable Suggestions to retry. Instruction-driven edit failures display an error without changing the prompt or disabling Suggestions.

To uninstall, remove the extension folder and restart SwarmUI.
