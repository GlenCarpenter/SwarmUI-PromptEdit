# Suggestions

[All guides](../README.md#tool-guides) · [Options and presets](options.md)

Turn on **Options → Suggestions** to reveal the inline completion settings. Turning it off hides the settings without resetting them or disabling manual edits.

## Complete a phrase

1. Type in the positive prompt or move the cursor where you want to insert text. For example, place it before `on` in `a lighthouse on a rocky coast, watercolor`.
2. Pause briefly. Suggestions prioritize the unfinished phrase on the current line and use other lines as context.
3. Press **Tab** or click the suggestion to accept it. Press **Escape** to dismiss it. Moving the cursor or changing the selection also dismisses the preview.

End-of-prompt suggestions appear inline when they fit. Other previews and touchscreen suggestions appear above the prompt. Swarm's built-in autocomplete takes priority. Overlap with text after the cursor is trimmed, and repeated-only suggestions are discarded.

## Adjust timing and style

- **Typing Delay (ms):** How long to wait after typing or moving the cursor. The default is 500 ms.
- **Max Tokens:** Limits the length of the suggestion, not the number of words. A token may be part of a word. The default is 24.
- **Suggestions System Prompt:** Choose **Default**, a [saved system prompt](options.md#manage-system-prompts), or **None** to omit the system message. Task instructions for insertions and image guidance still apply.
- **Additional Instructions:** Try `Focus on lighting and camera details. Avoid introducing new subjects.` This supplements the system prompt or precedes the prompt text when **None** is selected. Clear the field to remove the guidance.

## Suggestion presets

Choose **Suggestion Preset** to change completion length and sampling without affecting manual edits or segmentation.

| Preset | Max Tokens | Temperature | Top P |
| --- | ---: | ---: | ---: |
| Short | 12 | 0.35 | 0.85 |
| Medium (default) | 24 | 0.45 | 0.90 |
| Long | 64 | 0.60 | 0.95 |

Short, Medium, and Long also set the first line of **Additional Instructions** to suggest a few words, one short phrase, or several connected phrases. Switching between them keeps your other instructions.

Changing **Max Tokens** switches to **Custom** without modifying a saved preset. **Custom** uses the current limit and global sampling. Named presets override Temperature and Top P for suggestions only.

Click **Edit** beside **Suggestion Preset** to create, rename, delete, or reset presets. **New** starts with current Max Tokens and global Temperature and Top P. User-created presets store only these three numbers. They are private to your SwarmUI account and require **[Prompt Edit] Edit Presets** to modify.

## Use images as context

Enable **Use Images** only with a vision-capable model, such as Qwen3-VL, and a backend you trust with your images. Each request sends attached prompt images in order, then the enabled **Init Image** (the editor canvas when active) and **Video End Image**. It skips audio, video clips, masks, and [manual edit references](edit-prompt.md#use-a-reference-image). Without images, the request is text-only.

This option is off by default. It requires `SwarmLoadImageB64` and supports up to 50 still images. `TextGenerateV2` receives separate images; legacy `TextGenerate` uses `ImageBatch` for multiple images. Swarm's **Text Encoded Image** sizing applies, with **None** treated as **Automatic**. Images can increase latency and VRAM use.

## If suggestions stop

- Requests use the full plain prompt and prediction settings. Prompt tags are omitted. Above 8192 characters including tags, predictions pause rather than truncating the prompt. Shorten it to resume.
- Suggestions pause during queued or running image jobs and resume after the last job finishes. The pause notice appears while the prompt has focus.
- A failed prediction turns off Suggestions. Check the browser console for the reason, then turn Suggestions back on to retry.
