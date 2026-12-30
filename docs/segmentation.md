# Prompt Segmentation

[All guides](../README.md#tool-guides) · [Edit Selection](edit-selection.md) · [Options](options.md)

Click **Segment Prompt** in **Prompt Segmentation** to highlight editable phrases without changing the positive prompt. This runs the configured text model once, without images. Suggestions can stay off.

When there are matches, **Segments** appears inside **Prompt Segmentation**, to the right of the controls when space allows and below them otherwise. On medium-width tabs, the card expands across a full row so long phrases are easier to read. It contains the scrollable chip list, filters, and **Delete Selected**. Clearing the segments frees that space; filtering out all matches keeps the filters available.

By default, only the global prompt is analyzed. Enable **Process Sub-Prompts** here to include text after Swarm section markers in the same analysis. This is independent of the [Edit Prompt option](edit-prompt.md#swarm-tags-and-sub-prompts). Swarm tags and their contents are excluded from analysis.

## Choose how to edit

| Goal | Action | When the prompt changes |
| --- | --- | --- |
| Rewrite one phrase | Click a highlight or the pencil on a chip. | After you accept [Edit Selection](edit-selection.md). Other highlights shift with the text. |
| Remove phrases quickly | Click chips on the card, then **Delete Selected**. | Immediately after cleanup, without review. |
| Preview removals or reorganize the prompt | Open **Edit Segments**. | Only after you accept the rewrite. |

**Alt+click** a highlight to place the cursor without opening a dialog. Hover over a chip to emphasize its phrase, or hover over a phrase to find its chip. This also works in the **Original** pane of Edit Segments.

## Filter chips

The card and **Edit Segments** dialog have independent filters. Choose one or more **Categories** to show phrases in any of those categories. Leave all unchecked to show every category. **Search segments** matches any part of a phrase, ignoring case. For example, search `light` to find both `sunlight` and `streetlights`. **Reset** clears both filters.

Filtering only changes the chip list. It never edits the prompt, changes the model's context, or clears selections. Clicking a category in the color legend toggles **only visible matches**. **Delete Selected** still deletes all selected chips, including hidden ones. The button reports how many are hidden; reset the filters to review them first.

## Quick Delete

Click chips on the card or click a category in the legend to select all its visible phrases. Selected chips darken and gain a white border. A red strikethrough previews the deletion in the positive prompt without changing its text. Click again to deselect.

**Delete Selected** asks the model to smooth the wording in each affected Swarm section while keeping other details intact. One **Undo** restores the prompt and highlights.

Enable **Re-segment after Quick Delete** to refresh highlights after a successful deletion that leaves a nonempty prompt. This costs one extra model pass and is off by default.

## Rewrite several segments

1. Click **Edit Segments**. All chips start active. Unlike the card, clicking a chip here toggles whether the phrase is included in the rewrite.
2. Click individual chips or a category in the legend to omit visible phrases. They appear with a strikethrough on the chips and in **Original**. Click again to restore them. Inactive phrases and their labels are excluded from the model's input.
3. Enter an instruction such as `Organize the prompt into Markdown headings by category.` If you excluded phrases, you can leave instructions blank to smooth the remaining wording.
4. Click **Rewrite Segments** to preview. **Regenerate** keeps the exclusions. You can [edit the proposal or compare versions](edit-prompt.md#refine-and-compare-proposals). Changing exclusions resets those versions. **Cancel** discards the draft. **Accept** applies the combined result in one undo step and clears highlights.

Each highlighted Swarm section is rewritten independently using **Edit System Prompt** (or **Default** if **Image-to-Text** is selected). Unlabeled text stays in context, tags are protected, and sections without meaningful text skip generation.

## Refresh or customize highlights

**Clear Segments** removes highlights or discards a pending analysis without changing the prompt. Typing directly in the prompt also clears the analysis. Click **Segment Prompt** to refresh it.

Use **Segmentation System Prompt → Edit** to [customize the instructions](options.md#manage-system-prompts). Keep the legend's category names: Character, Clothing, Action, Background, Lighting, Style, Composition, Objects, Text, Dialogue, and Other.

**Character** includes physical traits such as hair, eyes, and fur. Prompt Edit maps both **Appearance** and **Physical trait** to **Character**. Category names ignore capitalization and surrounding spaces. Unknown, missing, or invalid labels become **Other**.

The default instructions distinguish words the viewer sees from words the viewer hears:

- **Text** (lime green): visible writing, typography, signage, labels, subtitles, and speech bubbles. Example: `a sign reading "OPEN"`.
- **Dialogue** (lavender blue): spoken lines, narration, and voiceovers. Example: `a voice saying "OPEN"`.

In **Edit Segments**, try `Translate the signs into French but leave the dialogue unchanged.` If you use a saved custom segmentation prompt, add both categories to its instructions or switch to **Default**.

**Default** and **None** request one phrase per line, for example `0|Character|a golden retriever`. The first number identifies the input part, starting at zero. Only the first two pipes are separators, so quoted text and pipes within phrases are preserved. Multiline descriptions are split into separate phrases. Malformed lines are skipped independently. Saved custom prompts still request the original JSON array; both response formats are accepted.

Phrases are matched in reading order, ignoring case but preserving the original text. If a model groups phrases by category instead, Prompt Edit also recovers unique matches that don't overlap other highlights. Ambiguous or rewritten phrases may remain unhighlighted. If results are missing, try **Default** and a model that follows structured instructions. The prompt limit is 8192 characters. Segmentation uses [fixed sampling settings](options.md#tune-sampling).

**Partial results** means the model started repeating a block of phrases beyond the occurrences in your prompt. Prompt Edit stops the segmentation request when it detects this in streamed output and keeps usable highlights. Backends without streaming are checked when generation finishes. Review the highlights before editing, or try another model and run **Segment Prompt** again.
