# Edit Prompt

[All guides](../README.md#tool-guides) · [Edit Selection](edit-selection.md) · [Options](options.md)

Open **Generate → Bottom Bar → Prompt Edit**. Use the **Edit prompt** card to change the positive prompt or create one from scratch. The result is text, not a generated image.

For a complete illustrated walkthrough, follow the [step-by-step tutorial](tutorial.md).

## Rewrite or create a prompt

1. Choose **Default** under **Edit System Prompt** to start.
2. Enter a request in **Edit instructions**:
   - With an existing prompt, try `Replace all mentions of roller skates with a skateboard.`
   - With an empty positive prompt, try `Create a prompt about a dog riding a skateboard.`
3. Click **Edit Prompt** or **Generate Prompt**, or press **Alt+Enter**.
4. Compare **Original** and **Proposed**. Red indicates deletions and green indicates additions. Press **Enter** while **Accept** is focused to apply the result. **Regenerate** retries from the original. **Cancel** or **Escape** keeps the original and ignores outstanding replies. Clicking outside the dialog does not dismiss it or discard your work.

Check **Create new prompt** to generate fresh main text every time, even when the positive prompt is already filled. **Generate Prompt** and **Regenerate** use your instructions and optional reference, not the previous wording. Protected tags and sub-prompts are kept. **Process Sub-Prompts** is temporarily disabled; uncheck **Create new prompt** to return to editing. **Image-to-Text** has its own creation mode.

**Automatically apply edits** skips review for whole-prompt requests, including image descriptions. [Edit Selection](edit-selection.md) and [Edit Segments](segmentation.md#rewrite-several-segments) always require review.

## Instruction favorites

Use **Favorites** beside the instructions in **Edit Prompt**, **Edit Selection**, or **Edit Segments**. Choosing a favorite replaces just that draft. You can modify it before submitting; picking it does not run the model or change a request already in progress.

Choose **Favorites → Save or manage favorites...** to name and save the current instructions. Select an existing entry in the dialog to edit, rename, or delete it, including any of the seven starters. Saving the library does not change your current draft.

For a creative theme change, choose **Replace theme creatively** and fill in `[old theme]` and `[new theme]`. Previously saved libraries are left unchanged. To add this starter manually, save:

> Replace [old theme] with [new theme]. Invent suitable names, quoted wording and visual details for the new theme. Preserve unrelated details.

Favorites are stored on the SwarmUI server for your user account, independently of generation presets. Reload another browser to see changes. Managing favorites requires the **[Prompt Edit] Edit Presets** permission and persistent storage.

## Refine and compare proposals

While an edit or segmentation request is running, the status shows elapsed time in seconds. In any review dialog:

- Click **Edit** beside **Proposed** to change the wording yourself. **Preview** refreshes the comparison without calling the model. You can also **Accept** directly from the text box. Keep protected tags intact and the resulting prompt within 8192 characters.
- **Regenerate** requests another version from the original, not from your manual revision. Use the arrows beside **Proposed** to compare versions. Manual changes stay with their version. Only the version you accept changes the prompt.
- Closing the dialog clears the proposal history. Changing the reference image or which segments are included also resets the proposals. This history is separate from [Undo and Redo](#undo-and-redo).

## Use a reference image

With a vision-capable model, drop JPEG, PNG, or WebP files into the card or click the dropzone to browse. You can also paste a copied image with **Ctrl/Cmd+V** while the instruction box or dropzone has focus. Pasting plain text into the instructions still works normally.

With a multi-image ComfyUI model, try `Describe the person in Image 1 wearing the outfit from Image 2.` New images are appended. Drag a thumbnail onto another or use the arrows to reorder them. Numbers update automatically; check the numbers in your instructions after moving or removing images. **Replace** keeps a reference in the same position. **Clear references** removes the whole set. Queued edits keep the images and order from submission.

Prompt Edit accepts up to 50 references, but your model and available memory may limit how many work together. ComfyUI's **TextGenerateV2** receives separate inputs; older **TextGenerate** nodes receive a batch. Native Hartsy models accept one reference only.

Enabled reference dropzones highlight on hover or while dragging a file over them, including in **Edit Selection**. Single-frame WebP files are supported, including when dragged from a browser. Animated image inputs are not supported.

- **Use the image as input:** Leave **Edit instructions** empty and click **Generate Prompt** or **Edit Prompt**. The selected **Edit System Prompt** directs the request; no default edit instructions are added. An existing positive prompt is included for editing. To use just the system prompt and image, leave the positive prompt empty or check **Create new prompt**.
- **Guide an edit:** Keep **Default** selected and try `Show this dog riding a skateboard. Describe its markings in detail.`
- **Describe the image instead:** Select **Image-to-Text** and click **Describe Image**. Instructions are optional. Try `Replace the dog's black cap with a red one.` This mode replaces the positive prompt rather than editing it. Turn off automatic application to preview the description first.

The browser scales images larger than 1,000,000 pixels down proportionally without cropping. Smaller images and the original file stay unchanged. The reference is not attached to image generations or [inline suggestions](suggestions.md).

## Swarm tags and sub-prompts

By default, **Edit Prompt** changes only the global text before the first Swarm section, regardless of cursor position or selection. Enable **Process Sub-Prompts** to apply the same instructions independently to each nonempty section, including `<refiner>`, `<edit[0]>`, `<segment>`, `<segment:...>`, `<region:...>`, `<object:...>`, and `<video>`. Each additional section takes another model pass. You receive one combined result.

Tags such as `<peignore:...>`, `<lora:...>`, and `<wd14tagger>` are not sections. The model does not see these tags or nested functions. Leading tags stay before the edited text. Other protected tags are reinserted unchanged after the edited text within their section. Untouched sections stay intact.

This option does not affect **Edit Selection**, **Image-to-Text**, or the independent [segmentation setting](segmentation.md).

## Undo and redo

Use **Undo** and **Redo** at the top of **Options**, or focus the positive prompt and press **Ctrl/Cmd+Z** to undo and **Ctrl/Cmd+Shift+Z** or **Ctrl+Y** to redo. Other fields keep their normal shortcuts.

History keeps up to 100 changes until you reload or close the page. Continuous typing is grouped. Pasting, cutting, accepting suggestions, applying edits, and deleting segments create separate steps. Editing after Undo discards the redo branch. History restores text and highlights without calling the model, not images or settings.

## If an edit doesn't finish

## Queue whole-prompt edits

While images are generating or another edit is running, enter the next instruction and click the **Queue** button or press **Alt+Enter**. This also works for **Create new prompt** and **Describe Image**. Each submission keeps its own instructions, model settings, reference image and automatic-apply choice. Drafting alone does not queue anything.

Edits run in order after image generation finishes. **Accept** applies the result before the next edit starts. **Cancel** in the review skips that result and continues from the unchanged prompt. **Regenerate** retries the current instruction before moving on. Automatic application advances without a review.

This page includes pending edits in Swarm's generation and queue counts and the browser tab total. **Options → Cancel** clears the entire edit queue without interrupting image generation. Reloading the page loses pending edits.

Changing the positive prompt manually clears pending edits so results cannot overwrite your changes. Changing settings or replacing the reference image affects future submissions only. Inline suggestions stay paused during image generation.

Instructions can contain up to 8192 characters. Manual edits have an 8192-token budget per pass, independent of suggestion length. Results over 8192 characters or with changed, missing, or reordered protected tags are rejected. Review the result for missed instructions or incomplete text.
