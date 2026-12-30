# Tutorial: build and refine a prompt

[All guides](../README.md#tool-guides) | [Edit Prompt](edit-prompt.md) | [Options](options.md)

Start with a dog riding a skateboard, then add sunglasses, replace the dog with an alien, give the scene a cinematic look, and change several details at once. Use segmentation to revise the lighting, then edit one segment with guidance from a reference image. These 24 screenshots follow one editing session from the first instruction to the final image.

You will learn eight core concepts:

1. [Generate a new prompt from scratch](#1-generate-a-new-prompt-from-scratch).
2. [View the diff](#2-view-the-diff) before accepting changes.
3. [Generate images](#3-generate-images) from the accepted prompt.
4. [Edit the prompt](#4-edit-the-prompt) without starting over.
5. [Use Thinking for more complicated edits](#5-use-thinking-for-more-complicated-edits).
6. [Use Favorites](#6-use-favorites) to reuse common instructions.
7. [Use segmentation to remove and add details together](#7-use-segmentation-to-remove-and-add-details-together).
8. [Use a reference image to edit one segment](#8-use-a-reference-image-to-edit-one-segment).

**Prompt Edit changes text, not image pixels.** After accepting each prompt, use SwarmUI's **Generate** button to make a new image. Your wording and images will vary with your models, seed, and settings.

## Before you start

1. Complete [Setup](../README.md#setup), then open **Generate > Bottom Bar > Prompt Edit**.
2. Under **Options > Parameters**, choose a text-generation-capable model. **Same as the diffusion model**, shown in the screenshots, requires a compatible text encoder; ordinary CLIP-only encoders cannot generate text. You can instead [choose a separate encoder](options.md#choose-a-model).
3. Start with an empty positive prompt and **Default** selected under **Edit System Prompt**. Leave **Create new prompt**, **Process Sub-Prompts**, and **Automatically apply edits** unchecked.
4. Leave **Generate image after edit** off so you can review the accepted text before generating each image. **Suggestions** can stay off.
5. Steps 1-7 are text-only. For the [final reference-image step](#8-use-a-reference-image-to-edit-one-segment), you need a text-generation-capable model that also supports vision and one JPEG, PNG, or WebP reference image.

Use image-generation settings appropriate for your diffusion model; you do not need to copy the screenshot settings.

## 1. Generate a new prompt from scratch

In the **Edit prompt** card, enter this in **Edit instructions**:

```text
a dog riding a skateboard
```

Click **Generate Prompt**, or press **Alt+Enter**. With an empty positive prompt, this creates a new description from your instructions.

If you already have a positive prompt but want fresh main text instead of a revision, use [Create new prompt](edit-prompt.md#rewrite-or-create-a-prompt). Leave it unchecked for the later editing steps in this tutorial.

![Screenshot 1: Empty positive prompt with "a dog riding a skateboard" in Edit instructions and Generate Prompt outlined in red.](../images/001.png)

## 2. View the diff

The **Review prompt** dialog shows a *diff*: a comparison of the text before and after the requested change.

- **Original**, on the left, is the positive prompt before the request. Red highlights mark text that would be removed.
- **Proposed**, on the right, is the suggested result. Green highlights mark text that would be added.

Here, Original is empty because you started from scratch, so the proposed description is entirely highlighted as an addition. Later edits show additions and deletions together. Nothing changes in the positive prompt until you accept.

Use the review controls to decide what happens next:

- **Regenerate** requests another version without applying the current one.
- **Edit** beside **Proposed** lets you adjust the wording yourself before accepting.
- **Accept** puts the proposed text into the positive prompt.
- **Cancel** leaves the positive prompt unchanged.

Click **Accept** when you have a description you want to try.

![Screenshot 2: Review prompt dialog with an empty Original pane, a proposed golden retriever scene, and Regenerate and Accept outlined.](../images/002.png)

## 3. Generate images

The positive prompt now contains the expanded scene. The card's button changes to **Edit Prompt** because there is existing text to revise. Accepting the text has not generated an image yet.

![Screenshot 3: Accepted golden retriever description in the positive prompt, outlined in red.](../images/003.png)

**Generate Prompt** creates text; SwarmUI's main **Generate** button creates images from that text.

Click SwarmUI's main **Generate** button next to the positive prompt. Once generation finishes, open the result to inspect it. This example produces a golden retriever on a black skateboard with red wheels.

![Screenshot 4: Generated golden retriever riding a black skateboard with red wheels on a sunny city street.](../images/004.png)

## 4. Edit the prompt

Keep the accepted positive prompt. Replace the contents of **Edit instructions** with:

```text
give the dog cool sunglasses
```

Leave **Create new prompt** unchecked and click **Edit Prompt**. This asks the model to revise the current scene rather than invent a fresh one.

![Screenshot 5: Existing dog prompt with "give the dog cool sunglasses" in Edit instructions and Edit Prompt outlined.](../images/005.png)

Compare the proposal with the original. Green highlights show additions; red highlights show deletions. In this example, the model adds sunglasses and adjusts some surrounding wording.

Read the whole proposal, not just the requested detail. You can use **Edit** beside **Proposed** to refine it yourself, or **Regenerate** to try again. Click **Accept** to apply the version you want.

![Screenshot 6: Side-by-side review highlighting the new sunglasses description and changes to the scene's wording.](../images/006.png)

Click **Generate** again. The new image shows the dog wearing sunglasses while keeping the skateboard and sunny street theme. This is a new generation, not a pixel-preserving edit of the previous image.

![Screenshot 7: Generated golden retriever wearing dark sunglasses while riding the skateboard.](../images/007.png)

## 5. Use Thinking for more complicated edits

A small addition, such as sunglasses, is a straightforward edit. Replacing the main character is more involved: the model needs to change the subject and its physical traits while keeping the skateboard, accessories, and setting consistent.

For edits with several related requirements, try **Thinking** with a text model that supports reasoning. Under **Options > Parameters**, enable **Thinking** before submitting this instruction:

```text
remove the dog and replace him with a scaly green alien with a Hawaiian shirt
```

Thinking lets a compatible model reason through the request before producing the revised text. It is optional and off by default, and reasoning can consume part of the output budget. It does not guarantee that every detail will be correct, so still review the diff.

Click **Edit Prompt**.

![Screenshot 8: Instructions to replace the dog with a scaly green alien in a Hawaiian shirt, with Thinking enabled.](../images/008.png)

Review how the model changes the character description while retaining details such as the skateboard, sunglasses, and street. Check for leftover wording from the old subject: this proposal still mentions "front paws" and "back legs." Use **Edit** if you want different anatomy or phrasing before accepting.

![Screenshot 9: Review replacing golden retriever traits with a scaly green alien, a Hawaiian shirt, and large expressive eyes.](../images/009.png)

Click **Accept**, then **Generate**. The example now features a green, reptile-like alien in a floral shirt, still wearing sunglasses and riding the skateboard.

![Screenshot 10: Generated green alien in sunglasses and a Hawaiian shirt riding the skateboard on the city street.](../images/010.png)

## 6. Use Favorites

**Favorites** are reusable editing instructions, not saved image-generation settings. Use them for changes you make often instead of typing the same request each time.

Open **Favorites** beside **Edit instructions** and choose **Make cinematic**. It fills the instruction box with:

```text
Give the scene a cinematic look with intentional framing, dramatic lighting and a cohesive color palette.
```

Choosing a favorite only replaces the instruction draft. It does not run the model or change the positive prompt. You can adjust the instructions first, then click **Edit Prompt**.

![Screenshot 11: Favorites menu open with Make cinematic selected and its instruction shown in the tooltip.](../images/011.png)

Review the proposed style changes. This example adds dramatic backlighting, stronger contrast, a coordinated color palette, a low camera angle, and lens flare while retaining the alien and skateboard.

![Screenshot 12: Review highlighting an added paragraph describing cinematic composition, lighting, colors, and camera angle.](../images/012.png)

Click **Accept**, then **Generate** to see how your image model interprets the new direction.

![Screenshot 13: Generated skateboarding alien with dramatic backlighting, long shadows, lens flare, and a low camera angle.](../images/013.png)

To reuse your own instructions, choose **Favorites > Save or manage favorites...**. See [Instruction favorites](edit-prompt.md#instruction-favorites) for saving and managing the library.

## Put it together: combine several changes in one edit

Now combine the concepts: edit the existing prompt, use **Thinking** for a multi-part request, review the diff, accept the result, and generate another image. Replace **Edit instructions** with:

```text
Replace the background with a suburban neighborhood. add a flying saucer in the sky in the background.

Make the alien a purple, slimy monster with fangs.
```

Keep **Create new prompt** unchecked and click **Edit Prompt** so the request builds on the current cinematic scene.

![Screenshot 14: Multiline instructions requesting a suburban neighborhood, a flying saucer, and a purple slimy monster with fangs.](../images/014.png)

Before accepting, check that the proposal includes all three changes:

- A suburban neighborhood instead of the city street.
- A flying saucer in the sky.
- A purple, slimy monster with fangs instead of the green alien.

Also check that details you still want, such as the sunglasses, shirt, skateboard, and cinematic direction, remain. If anything is missed or inconsistent, edit the proposal or regenerate it before accepting.

![Screenshot 15: Review highlighting the purple monster, suburban houses and lawns, and a flying saucer in the revised prompt.](../images/015.png)

Click **Accept**, then **Generate**. This result combines the new character and setting with the earlier clothing, accessories, and visual style.

![Screenshot 16: Generated purple monster in sunglasses and a Hawaiian shirt, skateboarding through a suburban neighborhood beneath a flying saucer.](../images/016.png)

## 7. Use segmentation to remove and add details together

At this point, I didn't like the lighting in the previous result. I knew there were specific things I wanted to remove from the prompt: dramatic backlighting, long shadows, and deep contrast. At the same time, I wanted to add a new direction: a warm, sunny day. I chose segmentation because it let me do both in one edit while keeping the monster, skateboard, and suburban scene in context.

**Edit Segments** combines explicit exclusions with new instructions: turn off the phrases you no longer want, describe what to add or change, and review one combined rewrite. **Prompt Segmentation** identifies phrases in the prompt, not regions of the generated image.

### Find the editable phrases

Keep the positive prompt from the previous step. In **Prompt Segmentation**, leave **Segmentation System Prompt** set to **Default** and click **Segment Prompt**. This analyzes the text without changing it or generating an image.

![Screenshot 17: The existing purple monster prompt with Segment Prompt outlined in the Prompt Segmentation card.](../images/seg-001.png)

The positive prompt gains color-coded highlights, and matching chips appear under **Segments**. Colors identify categories such as Character, Clothing, Background, and Lighting. This example has 30 segments; your model may identify different phrases.

![Screenshot 18: Color-coded phrases in the positive prompt and matching categorized chips in the expanded Segments panel.](../images/seg-002.png)

### Open Edit Segments

Click **Edit Segments** to work with the phrases and review a rewrite before applying it. Use this rather than **Delete Selected**, which applies removals after cleanup without a review dialog.

![Screenshot 19: Edit Segments outlined above the categorized phrase chips.](../images/seg-003.png)

The dialog opens with the highlighted **Original** prompt and an empty **Proposed** pane. All chips under **Segments to include** start active. Clicking a chip excludes that phrase from the rewrite; clicking it again restores it.

![Screenshot 20: Edit Segments dialog before rewriting, with all phrase chips active and the Proposed pane empty.](../images/seg-004.png)

### Exclude unwanted details and add new instructions

With no filters active, click **Lighting** in the dialog's color legend to exclude the lighting chips together. In this example, that removes:

- `dramatic backlighting`
- `casts long shadows`
- `deep contrast highlights the alien's silhouette`

The excluded chips and their phrases in **Original** appear crossed out. Leave the other chips active so the model still has the character, action, setting, and style as context. If you use filters, the legend only toggles visible matches; clear the filters to check the whole category.

In the dialog's instruction box, enter:

```text
relight the scene as a warm, sunny day
```

Click **Rewrite Segments**. The model receives the remaining text and your new instruction, rather than being asked to preserve the excluded lighting phrases.

Review the diff. Here, the old lighting phrases are removed, and the proposal adds warm sunlight, golden reflections, and a warmer color palette. The rewrite can adjust related wording elsewhere in the prompt, so check the whole result rather than just the excluded phrases.

![Screenshot 21: Lighting chips crossed out and a reviewed proposal adding warm lighting after the instruction "relight the scene as a warm, sunny day".](../images/seg-005.png)

Use **Edit** beside **Proposed** to refine the wording, or **Regenerate** to try another version. Click **Accept** when satisfied; **Cancel** leaves the positive prompt unchanged.

### Generate the relit scene

After accepting, click SwarmUI's main **Generate** button. The new example has warm, golden lighting while retaining the purple monster, sunglasses, Hawaiian shirt, skateboard, neighborhood, and flying saucer.

![Screenshot 22: Newly generated purple monster skateboarding in a suburban scene with warm golden sunlight and a flying saucer overhead.](../images/seg-006.png)

This is still a new image generation, so the pose and framing can change too. Accepting the segment rewrite clears the old highlights; click **Segment Prompt** again if you want to work on another part of the revised prompt.

## 8. Use a reference image to edit one segment

Next, keep the warm-lit scene but replace the generic `cool sunglasses` phrase with a description based on a reference photo. Rather than rewriting the whole prompt, use **Edit Selection** to change just that segment.

### Open the selection and attach a reference

1. Make sure the model under **Options > Parameters** supports vision as well as text generation. You can [choose a separate encoder](options.md#choose-a-model) if needed.
2. Click **Segment Prompt** again to analyze the revised prompt.
3. Click the highlighted `cool sunglasses` phrase in the positive prompt, or the pencil on its chip. This opens **Edit Selection**, not the multi-phrase **Edit Segments** dialog used in the previous step.
4. Drop a reference photo into the dialog. You can also paste an image with **Ctrl/Cmd+V** while its instruction box or dropzone has focus. Use your own reference; this example shows a man wearing reflective purple sunglasses.

In **How should this selection change?**, enter:

```text
describe the sunglasses the man is wearing. do not describe the man.
```

The model receives the selected text and reference image, not the surrounding prompt. Naming the exact detail you want helps keep the replacement focused on the glasses rather than introducing the person from the photo into your scene.

Click **Edit Selection**, or press **Alt+Enter**, to request the replacement.

### Review the replacement

Compare **Original** and **Proposed**. Here, `cool sunglasses` becomes a more specific description of large, futuristic sunglasses with a reflective purple lens and metallic silver frame. The proposal also includes a logo detail; use **Edit** beside **Proposed** to remove it or refine any other wording you do not want.

![Screenshot 23: Edit Selection with a reference photo of sunglasses, instructions to describe only the glasses, and a proposed replacement for "cool sunglasses".](../images/seg-007.png)

If you see the message **Choose one JPEG, PNG or WebP reference image**, attach a single file in one of those formats and confirm its thumbnail appears before submitting.

**Regenerate** retries with the displayed reference. **Accept** replaces only the selected phrase, leaving the rest of the prompt unchanged; **Cancel** keeps the original text. Reference changes made inside this dialog affect only this selection edit.

### Generate with the new description

Click **Accept**, then SwarmUI's main **Generate** button. The new example shows the purple monster wearing large, reflective purple sunglasses while retaining the warm lighting and other scene details.

![Screenshot 24: Generated purple monster wearing large purple-lensed sunglasses inspired by the reference, skateboarding beneath a flying saucer in warm sunlight.](../images/seg-008.png)

The reference guides a **text description**; it is not a direct transfer of image pixels or a guarantee of an exact visual match. The image model interprets the revised prompt when you generate. See [selection-specific references](edit-selection.md#use-a-different-reference-for-one-edit) for more details.

## Keep experimenting

The workflow is **instruct, review, accept, generate**. Each accepted edit becomes the starting point for the next request.

- Use **Options > Undo** to restore an earlier prompt, or **Redo** to move forward again. [Undo history](edit-prompt.md#undo-and-redo) restores text, not generated images.
- Use [Edit Selection](edit-selection.md) when only a specific phrase should change, or [Prompt Segmentation](segmentation.md) to work with highlighted phrases.
- Once you are comfortable with review, enable [Generate image after edit](options.md#generate-image-after-edit) to start image generation automatically after accepting a change. This is separate from **Automatically apply edits**, which skips whole-prompt review.
