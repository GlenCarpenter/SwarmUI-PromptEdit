/** A local word diff keeps prompt text out of HTML and preserves its exact spacing. */
function renderPromptDiff(left, right, original, proposed) {
    let tokenize = text => text.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\s]/gu) || [];
    let a = tokenize(original);
    let b = tokenize(proposed);
    let start = 0;
    while (start < a.length && a[start] == b[start]) {
        start++;
    }
    let endA = a.length, endB = b.length;
    while (endA > start && endB > start && a[endA - 1] == b[endB - 1]) {
        endA--;
        endB--;
    }
    let prefix = a.slice(0, start).join('');
    left.textContent = right.textContent = prefix;
    let width = endB - start + 1;
    let size = width * (endA - start + 1);
    // Bound the LCS table for punctuation-heavy prompts. Highlight the changed block if too large.
    let lengths = size <= 4000000 ? new Uint16Array(size) : null;
    if (lengths) {
        for (let i = endA - 1; i >= start; i--) {
            for (let j = endB - 1; j >= start; j--) {
                let k = (i - start) * width + j - start;
                lengths[k] = a[i] == b[j] ? 1 + lengths[k + width + 1] : Math.max(lengths[k + width], lengths[k + 1]);
            }
        }
    }
    function change(parent, tag, tokens, from, to) {
        if (from < to) {
            let mark = document.createElement(tag);
            mark.textContent = tokens.slice(from, to).join('');
            parent.append(mark);
        }
    }
    let i = start, j = start;
    while (i < endA || j < endB) {
        let oldI = i, oldJ = j;
        while (i < endA || j < endB) {
            if (lengths && i < endA && j < endB && a[i] == b[j]) {
                break;
            }
            let k = (i - start) * width + j - start;
            if (j == endB || (i < endA && (!lengths || lengths[k + width] >= lengths[k + 1]))) {
                i++;
            }
            else {
                j++;
            }
        }
        change(left, 'del', a, oldI, i);
        change(right, 'ins', b, oldJ, j);
        let match = i;
        while (i < endA && j < endB && a[i] == b[j]) {
            i++;
            j++;
        }
        let common = a.slice(match, i).join('');
        left.append(common);
        right.append(common);
    }
    let suffix = a.slice(endA).join('');
    left.append(suffix);
    right.append(suffix);
}

class PromptEditReview {
    constructor(editor) {
        let dialog = this.dialog = document.createElement('dialog');
        dialog.id = 'pp_review';
        dialog.setAttribute('aria-labelledby', 'pp_review_title');
        dialog.innerHTML = `
            <div class="pp-review-body">
                <h5 id="pp_review_title"></h5>
                <label><span></span>
                    <textarea class="auto-text auto-text-block" rows="2" maxlength="8192"
                        placeholder="Describe the change, then press Alt+Enter."></textarea>
                </label>
                <div id="pp_selection_reference" class="pp-reference" hidden></div>
                <div class="pp-diff">
                    <section><h6>− Original</h6><div id="pp_edit_original"></div></section>
                    <section><h6>+ Proposed</h6><div id="pp_edit_result"></div></section>
                </div>
                <section id="pp_review_segments" hidden>
                    <h6 id="pp_review_segments_title">Segments to include</h6>
                    <ul tabindex="0" aria-labelledby="pp_review_segments_title"></ul>
                    <small hidden>No chips remaining. Unlabeled text and Swarm tags are kept.</small>
                </section>
                <div role="status" aria-live="polite"></div>
                <div class="pp-prompt-toolbar">
                    <button type="button" class="basic-button" id="pp_review_submit">Edit Selection</button>
                    <button type="button" class="basic-button" id="pp_edit_apply">Accept</button>
                    <button type="button" class="basic-button" id="pp_review_cancel">Cancel</button>
                </div>
            </div>`;
        document.body.append(dialog);
        this.instruction = dialog.querySelector('textarea');
        this.original = dialog.querySelector('#pp_edit_original');
        this.result = dialog.querySelector('#pp_edit_result');
        this.segmentList = dialog.querySelector('#pp_review_segments ul');
        this.segmentList.before(editor.segmentation.key.cloneNode(true));
        this.categories = editor.segmentation.categories;
        this.status = dialog.querySelector('[role=status]');
        this.submit = dialog.querySelector('#pp_review_submit');
        this.accept = dialog.querySelector('#pp_edit_apply');
        this.result.hidden = this.accept.hidden = true;
        let cancel = () => editor.discardPromptEdit('Prompt edit cancelled.');
        dialog.querySelector('#pp_review_cancel').onclick = cancel;
        dialog.addEventListener('keydown', e => {
            if (e.key == 'Escape' && !e.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                cancel();
            }
        });
        dialog.addEventListener('cancel', e => {
            e.preventDefault();
            cancel();
        });
        dialog.addEventListener('click', e => {
            if (e.target == dialog) {
                cancel();
            }
        });
        this.accept.onclick = () => editor.applyPromptEdit();
        this.submit.onclick = () => editor.submitReview();
        let invalidate = () => {
            let edit = editor.promptEdit;
            edit.completion = null;
            this.render(edit);
        };
        this.instruction.oninput = () => {
            if (this.instructionParam.value !== this.instruction.value) {
                this.instructionParam.value = this.instruction.value;
                triggerChangeFor(this.instructionParam);
            }
            invalidate();
        };
        this.reference = editor.bindReferenceImage(dialog.querySelector('#pp_selection_reference'), invalidate);
        this.reference.container.title = 'Replacing or removing this reference affects only this selection, not the Edit prompt card.';
    }

    addChip(edit, segment) {
        let chip = document.createElement('li');
        chip.className = 'pp-segment-chip';
        chip.style.backgroundColor = this.categories.get(segment.category);
        chip.title = translate(segment.category);
        let text = edit.original.slice(segment.start, segment.end);
        let phrase = document.createElement('span');
        phrase.textContent = text;
        let trash = PromptSegmentation.deleteButton('Exclude this phrase from the rewrite', `${chip.title}: ${text}`);
        trash.onclick = () => {
            segment.removed = true;
            edit.completion = null;
            let neighbor = chip.nextElementSibling || chip.previousElementSibling;
            chip.remove();
            this.render(edit, 'Phrase excluded. Choose Rewrite Segments to preview the result.');
            neighbor?.querySelector('button').focus({ preventScroll: true });
        };
        chip.append(phrase, trash);
        this.segmentList.append(chip);
    }

    render(edit, message = '') {
        let selection = edit.selection;
        let interactive = !!(selection || edit.segments);
        if (interactive && !this.dialog.open) {
            this.instructionParam = getRequiredElementById(selection ? 'input_pededitselectioninstructions' : 'input_pededitsegmentsinstructions');
            this.instruction.value = this.instructionParam.value;
        }
        let original = selection ? edit.original.slice(selection.start, selection.end) : edit.original;
        let ready = edit.completion != null;
        let busy = !!(edit.pending || edit.running);
        this.dialog.querySelector('h5').textContent = edit.segments ? 'Edit Segments' : selection ? 'Edit Selection' : 'Review prompt';
        this.instruction.parentElement.hidden = !interactive;
        this.instruction.parentElement.querySelector('span').textContent = edit.segments
            ? 'Describe a change or remove chips below. Leave instructions blank after removing chips to smooth out the remaining text.'
            : 'How should this selection change?';
        this.instruction.placeholder = edit.segments
            ? 'Remove the background, or organize the prompt into Markdown headings by category.'
            : 'Describe the change, then press Alt+Enter.';
        this.instruction.disabled = busy;
        this.reference.container.hidden = !selection;
        this.reference.drop.disabled = this.reference.remove.disabled = busy;
        this.submit.textContent = ready || !interactive ? 'Regenerate' : edit.segments ? 'Rewrite Segments' : 'Edit Selection';
        this.status.classList.toggle('pp-busy', busy);
        this.submit.disabled = busy || (interactive && !this.instruction.value.trim() && !edit.segments?.some(s => s.removed)) || !!this.reference.reader;
        this.accept.hidden = this.result.hidden = !ready;
        this.status.textContent = ready && edit.completion === '' ? 'Accepting this change will clear the positive prompt.' : message;
        if (ready) {
            renderPromptDiff(this.original, this.result, original, edit.completion);
            this.original.closest('.pp-diff').scrollTop = 0;
        }
        else {
            this.original.textContent = original;
            this.result.textContent = '';
        }
        if (!this.dialog.open) {
            this.segmentList.parentElement.hidden = !edit.segments;
            for (let segment of edit.segments || []) {
                this.addChip(edit, segment);
            }
            this.dialog.showModal();
            this.segmentList.scrollTop = 0;
        }
        for (let button of this.segmentList.querySelectorAll('button')) {
            button.disabled = busy;
        }
        this.segmentList.hidden = !!edit.segments && !this.segmentList.childElementCount;
        this.segmentList.nextElementSibling.hidden = !this.segmentList.hidden;
        if (ready) {
            this.accept.focus();
        }
        else if (interactive && !busy) {
            this.instruction.focus();
        }
    }

    close() {
        this.reference.set();
        this.segmentList.replaceChildren();
        this.dialog.close();
        this.instruction.value = this.original.textContent = this.result.textContent = '';
        this.result.hidden = this.accept.hidden = true;
    }
}
