# Tutorial: build and refine a prompt

[All guides](../README.md#tool-guides) | [Edit Prompt](edit-prompt.md) | [Options](options.md)

Start with a dog riding a skateboard, then add sunglasses, replace the dog with an alien, give the scene a cinematic look, and change several details at once. These 16 screenshots follow one editing session from the first instruction to the final image.

You will learn six core concepts:

1. [Generate a new prompt from scratch](#1-generate-a-new-prompt-from-scratch).
2. [View the diff](#2-view-the-diff) before accepting changes.
3. [Generate images](#3-generate-images) from the accepted prompt.
4. [Edit the prompt](#4-edit-the-prompt) without starting over.
5. [Use Thinking for more complicated edits](#5-use-thinking-for-more-complicated-edits).
6. [Use Favorites](#6-use-favorites) to reuse common instructions.

**Prompt Edit changes text, not image pixels.** After accepting each prompt, use SwarmUI's **Generate** button to make a new image. Your wording and images will vary with your models, seed, and settings.

## Before you start

1. Complete [Setup](../README.md#setup), then open **Generate > Bottom Bar > Prompt Edit**.
2. Under **Options > Parameters**, choose a text-generation-capable model. **Same as the diffusion model**, shown in the screenshots, requires a compatible text encoder; ordinary CLIP-only encoders cannot generate text. You can instead [choose a separate encoder](options.md#choose-a-model).
3. Start with an empty positive prompt and **Default** selected under **Edit System Prompt**. Leave **Create new prompt**, **Process Sub-Prompts**, and **Automatically apply edits** unchecked.
4. Leave **Generate image after edit** off so you can review the accepted text before generating each image. **Suggestions** can stay off. No reference image or vision model is needed for this walkthrough.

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

Click **Accept**, then **Generate**. The final example combines the new character and setting with the earlier clothing, accessories, and visual style.

![Screenshot 16: Final generated purple monster in sunglasses and a Hawaiian shirt, skateboarding through a suburban neighborhood beneath a flying saucer.](../images/016.png)

## Keep experimenting

The workflow is **instruct, review, accept, generate**. Each accepted edit becomes the starting point for the next request.

- Use **Options > Undo** to restore an earlier prompt, or **Redo** to move forward again. [Undo history](edit-prompt.md#undo-and-redo) restores text, not generated images.
- Use [Edit Selection](edit-selection.md) when only a specific phrase should change, or [Prompt Segmentation](segmentation.md) to work with highlighted phrases.
- Once you are comfortable with review, enable [Generate image after edit](options.md#generate-image-after-edit) to start image generation automatically after accepting a change. This is separate from **Automatically apply edits**, which skips whole-prompt review.
