# Edit Selection

[All guides](../README.md#tool-guides) · [Edit Prompt](edit-prompt.md) · [Prompt Segmentation](segmentation.md)

Use **Edit Selection** when the rest of the prompt should stay exactly as written. You don't need to enable Suggestions or segment the prompt first.

1. Select text in the positive prompt. For example, select `at noon` in `A lighthouse at noon, watercolor`. Keep the selection outside Swarm tags. Selections inside or across tags are skipped.
2. Click **Edit Selection** above the prompt. If you've already segmented it, you can instead click a highlighted phrase or the pencil on its chip.
3. To replace the text yourself, choose [Edit Original](#edit-original-without-inference). For a model rewrite, enter an instruction such as `Change the time to dusk.`, then click **Edit Selection** or press **Alt+Enter**.
4. Compare the original and proposed wording. **Regenerate** retries with the same instructions, or you can revise them and submit again. [Edit the proposal or browse earlier versions](edit-prompt.md#refine-and-compare-proposals) before choosing **Accept** to replace only the selected text. **Cancel** or **Escape** leaves the prompt unchanged. Clicking outside the dialog does not dismiss it or discard your work.

The model receives the selected text, not the surrounding prompt. Supply any necessary context in the instructions. This tool uses **Edit System Prompt** and always requires review, even when automatic application is on. The dialog remembers its own last instructions separately from **Edit Segments**.

## Edit Original without inference

Click **Edit Original** beside **Original**. The **Proposed** text box starts with the exact selection. Type your replacement, then click **Preview** to compare it or **Accept** to apply it directly. No instructions or text model request are needed. **Cancel** leaves the prompt untouched.

The replacement must be nonempty and cannot contain Swarm tags. **Undo** restores the previous wording. If [Generate image after edit](options.md#generate-image-after-edit) is on, accepting a manual replacement still starts image generation.

## If the model returns the original selection

**No changes** means the model returned the same wording, ignoring surrounding whitespace. Nothing was applied. Choose **Try Again** to repeat the request, or revise the instructions first. For a theme change, name the details that should change and the ones to keep. For example:

> Replace every insect-themed storefront with a diner or cafe. Invent new names, neon slogans, logos, and window displays. Keep the street layout, sign colors, and wet pavement.

## Use a different reference for one edit

The dialog starts with the [Edit Prompt reference](edit-prompt.md#use-a-reference-image), if present. With a vision-capable model, drop a JPEG, PNG, or WebP into the dialog or paste an image with **Ctrl/Cmd+V** in its instruction box or focused dropzone. Try `Match the dog's markings to the reference.`

Adding, replacing, reordering or removing images affects only this selection. With a multi-image ComfyUI model, refer to the numbered images in your instructions. **Regenerate** reuses the displayed references in order. Closing the dialog discards local image changes.
