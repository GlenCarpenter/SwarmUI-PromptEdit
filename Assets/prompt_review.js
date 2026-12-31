function setPromptEditBusy(status, busy) {
    if (status.classList.contains('pp-busy') === busy) {
        return;
    }
    status.classList.toggle('pp-busy', busy);
    if (busy) {
        let start = performance.now();
        let tick = () => status.dataset.elapsed = `${((performance.now() - start) / 1000).toFixed(1)}s`;
        tick();
        status.elapsedTimer = setInterval(tick, 100);
    }
    else {
        clearInterval(status.elapsedTimer);
        delete status.dataset.elapsed;
    }
}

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
                <div>
                    <div class="pp-instruction-heading"><label for="pp_review_instruction"></label></div>
                    <textarea id="pp_review_instruction" class="auto-text auto-text-block" rows="2" maxlength="8192"
                        placeholder="Describe the change, then press Alt+Enter."></textarea>
                </div>
                <div id="pp_selection_reference" class="pp-reference" hidden></div>
                <div class="pp-diff">
                    <section>
                        <h6>− Original
                            <button type="button" class="basic-button" id="pp_edit_original_button" hidden>Edit Original</button>
                        </h6>
                        <div id="pp_edit_original"></div>
                    </section>
                    <section>
                        <h6>+ Proposed
                            <span class="pp-candidates" hidden>
                                <button type="button" class="basic-button" id="pp_previous" aria-label="Previous proposal">&#8592;</button>
                                <span aria-live="polite"></span>
                                <button type="button" class="basic-button" id="pp_next" aria-label="Next proposal">&#8594;</button>
                            </span>
                            <button type="button" class="basic-button" id="pp_edit_proposal" hidden>Edit</button>
                        </h6>
                        <div id="pp_edit_result"></div>
                        <textarea id="pp_proposal" aria-label="Edit proposed text" rows="8" hidden></textarea>
                    </section>
                </div>
                <section id="pp_review_segments" hidden>
                    <h6 id="pp_review_segments_title">Segments to include</h6>
                    <ul tabindex="0" aria-labelledby="pp_review_segments_title"></ul>
                    <small hidden>All phrases are inactive. Unlabeled text and Swarm tags are kept.</small>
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
        this.key = createDiv(null, 'pp-segment-key');
        this.segmentList.before(this.key);
        this.filter = new SegmentFilter(this.segmentList, editor.segmentation.categories, () => this.updateKey(editor.promptEdit));
        editor.segmentation.buildKey(this.key, 'Exclude or restore category', (category, excluded) => {
            let edit = editor.promptEdit;
            for (let segment of this.filter.visible(edit.segments)) {
                if (segment.category === category) {
                    segment.removed = excluded;
                }
            }
            this.invalidate(edit);
        });
        this.categories = editor.segmentation.categories;
        this.status = dialog.querySelector('[role=status]');
        this.submit = dialog.querySelector('#pp_review_submit');
        this.accept = dialog.querySelector('#pp_edit_apply');
        this.proposal = dialog.querySelector('#pp_proposal');
        this.editOriginal = dialog.querySelector('#pp_edit_original_button');
        this.editProposal = dialog.querySelector('#pp_edit_proposal');
        this.navigation = dialog.querySelector('.pp-candidates');
        this.previous = dialog.querySelector('#pp_previous');
        this.next = dialog.querySelector('#pp_next');
        this.previous.onclick = () => this.choose(editor.promptEdit, this.index - 1);
        this.next.onclick = () => this.choose(editor.promptEdit, this.index + 1);
        this.candidates = [];
        this.index = 0;
        this.editOriginal.onclick = () => {
            let edit = editor.promptEdit;
            this.beforeManual = this.index;
            edit.completion = this.original.textContent;
            this.addCandidate(edit, true);
            this.openProposal(edit.completion);
            this.accept.disabled = this.submit.disabled = this.previous.disabled = true;
            this.editProposal.textContent = 'Discard changes';
            this.status.textContent = 'Edit the proposed text directly. No model request is needed.';
        };
        this.editProposal.onclick = () => {
            let edit = editor.promptEdit;
            if (!this.proposal.hidden) {
                if (this.accept.disabled && edit.completion === this.original.textContent) {
                    this.candidates.pop();
                    this.index = this.beforeManual;
                    edit.completion = this.candidates[this.index]?.text ?? null;
                }
                this.render(edit);
                return;
            }
            this.openProposal(edit.completion);
        };
        this.proposal.oninput = () => {
            let edit = editor.promptEdit;
            let candidate = this.candidates[this.index];
            let text = this.proposal.value;
            let error = editor.proposalError(edit, text, candidate.allowEmpty);
            if (!error && text === this.original.textContent) {
                error = 'The proposal matches the original. Make a change before accepting.';
            }
            this.accept.disabled = !!error;
            this.submit.disabled = !!error || !this.canSubmit(edit);
            this.previous.disabled = !!error || this.index === 0;
            this.next.disabled = !!error || this.index === this.candidates.length - 1;
            this.status.textContent = error || (text === '' ? 'Accepting this change will clear the positive prompt.' : '');
            this.editProposal.textContent = error ? 'Discard changes' : 'Preview';
            candidate.text = edit.completion = error ? this.proposal.defaultValue : text;
        };
        this.result.hidden = this.accept.hidden = true;
        let cancel = () => editor.cancelEdit();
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
        this.instruction.oninput = () => {
            if (this.instructionParam.value !== this.instruction.value) {
                this.instructionParam.value = this.instruction.value;
                triggerChangeFor(this.instructionParam);
            }
            let edit = editor.promptEdit;
            if (!edit.pending && !edit.running) {
                this.submit.disabled = this.accept.disabled || !this.canSubmit(edit);
                this.submit.textContent = edit.segments ? 'Rewrite Segments' : 'Edit Selection';
            }
        };
        this.reference = editor.bindReferenceImage(dialog.querySelector('#pp_selection_reference'), this.instruction, () => this.invalidate(editor.promptEdit));
        this.reference.container.title = 'Reference changes affect only this selection, not the Edit Prompt card.';
    }

    invalidate(edit) {
        this.candidates = [];
        this.index = 0;
        edit.completion = null;
        this.render(edit);
    }

    updateKey(edit) {
        PromptSegmentation.updateKey(this.key, this.filter.visible(edit.segments), segment => segment.removed, !!(edit.pending || edit.running));
    }

    canSubmit(edit) {
        let needsInstructions = (edit.selection || edit.segments) && !edit.segments?.some(s => s.removed);
        return !this.reference.reader && (!needsInstructions || this.instruction.value.trim().length > 0);
    }

    openProposal(text) {
        this.editOriginal.hidden = true;
        this.result.hidden = true;
        this.proposal.hidden = false;
        this.proposal.defaultValue = this.proposal.value = text;
        this.editProposal.textContent = 'Preview';
        this.proposal.focus();
    }

    addCandidate(edit, manual = false) {
        this.candidates.push({ text: edit.completion, allowEmpty: edit.completion === '', manual });
        this.choose(edit, this.candidates.length - 1);
    }

    choose(edit, index) {
        this.index = index;
        edit.completion = this.candidates[index].text;
        this.render(edit);
    }

    linkSegment(index, active) {
        this.segmentList.children[index].firstElementChild.classList.toggle('pp-linked', active);
        for (let mark of this.original.querySelectorAll(`[data-segment="${index}"]`)) {
            mark.classList.toggle('pp-linked', active);
        }
    }

    addChip(edit, segment) {
        let item = document.createElement('li');
        item.dataset.category = segment.category;
        let chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'pp-segment-chip';
        chip.style.backgroundColor = this.categories.get(segment.category);
        chip.title = translate(segment.category);
        chip.textContent = edit.original.slice(segment.start, segment.end);
        chip.setAttribute('aria-label', `${chip.title}: ${chip.textContent}`);
        let index = this.segmentList.childElementCount;
        chip.onpointerenter = () => this.linkSegment(index, true);
        chip.onpointerleave = () => this.linkSegment(index, false);
        chip.onclick = () => {
            segment.removed = !segment.removed;
            this.invalidate(edit);
        };
        item.append(chip);
        this.segmentList.append(item);
    }

    highlightOriginal(segments) {
        // A segment can cross several unchanged and deleted runs in the word diff.
        let offset = 0, index = 0;
        for (let run of [...this.original.childNodes]) {
            let node = run.nodeType === Node.TEXT_NODE ? run : run.firstChild;
            let end = offset + node.length;
            while (index < segments.length && segments[index].start < end) {
                let segment = segments[index];
                if (segment.start > offset) {
                    node = node.splitText(segment.start - offset);
                    offset = segment.start;
                }
                let stop = Math.min(end, segment.end);
                let rest = stop < end ? node.splitText(stop - offset) : null;
                let mark = PromptSegmentation.highlight(node.data, this.categories.get(segment.category));
                mark.title = translate(segment.category);
                mark.dataset.segment = index;
                mark.onpointerenter = () => this.linkSegment(mark.dataset.segment, true);
                mark.onpointerleave = () => this.linkSegment(mark.dataset.segment, false);
                mark.classList.toggle('pp-omitted', !!segment.removed);
                node.replaceWith(mark);
                node = rest;
                offset = stop;
                if (stop === segment.end) {
                    index++;
                }
                if (!rest) {
                    break;
                }
            }
            offset = end;
        }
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
        this.instruction.parentElement.querySelector('label').textContent = edit.segments
            ? 'Describe a change or click chips to exclude or restore phrases. Leave instructions blank to smooth the remaining text after exclusions.'
            : 'How should this selection change?';
        this.instruction.placeholder = edit.segments
            ? 'Remove the background, or organize the prompt into Markdown headings by category.'
            : 'Describe the change, then press Alt+Enter.';
        this.reference.container.hidden = !selection;
        this.reference.gallery.disabled = this.reference.drop.disabled = busy || !!this.reference.reader;
        this.reference.remove.disabled = busy;
        let retrySelection = selection && !busy && !ready && message;
        this.submit.textContent = retrySelection ? 'Try Again' : !interactive || (ready && !this.candidates[this.index].manual)
            ? 'Regenerate' : edit.segments ? 'Rewrite Segments' : 'Edit Selection';
        setPromptEditBusy(this.status, busy);
        this.submit.disabled = busy || !this.canSubmit(edit);
        this.accept.hidden = this.result.hidden = !ready;
        this.accept.disabled = false;
        this.proposal.hidden = true;
        this.editOriginal.hidden = !selection || busy || !!this.reference.reader;
        this.editProposal.hidden = !ready;
        this.editProposal.textContent = 'Edit';
        if (!ready) {
            this.index = this.candidates.length;
        }
        this.navigation.hidden = busy || this.candidates.length < (ready ? 2 : 1);
        this.navigation.querySelector('span').textContent = ready ? `${this.index + 1} of ${this.candidates.length}` : 'Previous';
        this.previous.disabled = this.index === 0;
        this.next.disabled = this.index >= this.candidates.length - 1;
        this.status.textContent = ready && edit.completion === '' ? 'Accepting this change will clear the positive prompt.' : message;
        if (ready) {
            renderPromptDiff(this.original, this.result, original, edit.completion);
            this.original.closest('.pp-diff').scrollTop = 0;
        }
        else {
            this.original.textContent = original;
            this.result.textContent = '';
        }
        if (edit.segments) {
            this.highlightOriginal(edit.segments);
        }
        if (!this.dialog.open) {
            this.segmentList.parentElement.hidden = !edit.segments;
            for (let segment of edit.segments || []) {
                this.addChip(edit, segment);
            }
            this.filter.apply();
            this.dialog.showModal();
            this.segmentList.scrollTop = 0;
        }
        if (edit.segments) {
            this.updateKey(edit);
            for (let [index, item] of [...this.segmentList.children].entries()) {
                let chip = item.firstElementChild;
                chip.disabled = busy;
                chip.ariaPressed = String(!edit.segments[index].removed);
                chip.classList.remove('pp-linked');
            }
        }
        this.segmentList.nextElementSibling.hidden = !edit.segments?.every(s => s.removed);
        if (interactive && document.activeElement === this.instruction && this.instruction.value.trim() !== edit.instruction) {
            return;
        }
        if (ready) {
            this.accept.focus();
        }
        else if (retrySelection) {
            this.submit.focus();
        }
        else if (interactive && !busy && !this.segmentList.contains(document.activeElement)) {
            this.instruction.focus();
        }
    }

    close() {
        setPromptEditBusy(this.status, false);
        this.candidates = [];
        this.index = 0;
        this.proposal.defaultValue = this.proposal.value = '';
        this.reference.set();
        this.filter.clear();
        this.segmentList.replaceChildren();
        this.dialog.close();
        this.instruction.value = this.original.textContent = this.result.textContent = '';
        this.result.hidden = this.accept.hidden = true;
    }
}
