/** Semantic ranges belong to one exact textarea value, never to the generated image parameters. */
class PromptSegmentation {
    constructor(editor) {
        this.editor = editor;
        this.ranges = [];
        this.categories = new Map([
            ['Character', '#b28aff'], ['Clothing', '#ff9a42'], ['Action', '#509cff'],
            ['Background', '#4bc97d'], ['Lighting', '#f3cd39'], ['Style', '#fa6262'],
            ['Composition', '#f788ca'], ['Objects', '#37cad6'], ['Other', '#a0a5af']
        ]);
        this.card = document.createElement('section');
        this.card.className = 'pp-section';
        this.card.id = 'pp_segmentation';
        this.card.innerHTML = `
            <h6>Prompt Segmentation</h6>
            <small>Highlight phrases without changing the prompt. Click a highlight to edit it, or hold Alt while clicking to place the cursor.</small>
            <div class="pp-segment-key"></div>
            <label title="Include the text after Swarm section markers. Tags themselves are always skipped.">
                <input type="checkbox" autocomplete="off"> Process Sub-Prompts
            </label>
            <details>
                <summary>Segmentation System Prompt</summary>
                <textarea class="auto-text auto-text-block" rows="5" maxlength="8192" aria-label="Segmentation System Prompt"></textarea>
                <button type="button" class="basic-button">Reset to default</button>
            </details>
            <div class="pp-prompt-toolbar">
                <button type="button" class="basic-button" id="pp_segment">Segment Prompt</button>
                <button type="button" class="basic-button" id="pp_edit_segments"
                    title="Ask the model to rewrite sections using their highlighted phrases and categories. Review before applying.">Edit Segments</button>
                <button type="button" class="basic-button" id="pp_clear_segments">Clear Segments</button>
            </div>
            <small role="status" aria-live="polite"></small>
            <div class="pp-segment-list"></div>`;
        this.run = this.card.querySelector('#pp_segment');
        this.edit = this.card.querySelector('#pp_edit_segments');
        this.clearButton = this.card.querySelector('#pp_clear_segments');
        this.include = this.card.querySelector('input');
        this.instructions = this.card.querySelector('textarea');
        this.status = this.card.querySelector('[role=status]');
        this.list = this.card.querySelector('.pp-segment-list');
        let key = this.card.querySelector('.pp-segment-key');
        for (let [name, color] of this.categories) {
            let label = createSpan(null, 'pp-category');
            label.style.setProperty('--pp-color', color);
            label.textContent = translate(name);
            key.append(label);
        }
        let defaultPrompt = 'Split this image prompt into meaningful phrases that can be edited independently. '
            + 'Keep modifiers with their subjects. Separate physical appearance, clothing, actions and surroundings. '
            + 'Classify camera angle and framing as Composition, artistic medium as Style and props as Objects. '
            + `Use only these categories: ${[...this.categories.keys()].join(', ')}. Skip punctuation and connectors between phrases.`;
        this.instructions.value = defaultPrompt;
        this.card.querySelector('details button').onclick = () => {
            this.instructions.value = defaultPrompt;
            this.clear();
        };
        this.instructions.oninput = this.include.onchange = () => this.clear();
        this.run.onclick = () => this.start();
        this.edit.onclick = () => {
            this.update();
            if (this.edit.disabled) {
                return;
            }
            editor.clear();
            editor.promptEdit = { original: this.original, segments: this.snapshot(), instruction: '' };
            editor.review.render(editor.promptEdit);
            editor.updateEditControls();
        };
        this.clearButton.onclick = () => this.clear();
        this.layer = createDiv(null, 'pp-segment-layer');
        this.layer.setAttribute('aria-hidden', 'true');
        this.layer.hidden = true;
        editor.box.parentElement.append(this.layer);
        editor.box.addEventListener('click', e => {
            let box = editor.box;
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || box.selectionStart != box.selectionEnd
                || this.original !== box.value || this.layer.hidden) {
                return;
            }
            // The last wrapped line's empty space can have the same caret offset as the last word.
            let hit = this.ranges.find(range => [...range.mark.getClientRects()].some(rect =>
                e.clientX >= rect.left && e.clientX < rect.right && e.clientY >= rect.top && e.clientY < rect.bottom));
            if (hit) {
                this.open(hit);
            }
        });
    }

    snapshot() {
        return this.ranges.map(({ start, end, category }) => ({ start, end, category }));
    }

    open(range) {
        if (this.original === this.editor.box.value && this.ranges.includes(range)) {
            this.editor.openSelection(range.start, range.end);
        }
    }

    remove(range) {
        let box = this.editor.box;
        if (this.original !== box.value || !this.ranges.includes(range) || this.editor.promptEdit) {
            return;
        }
        let start = range.start;
        while (start > 0 && /[ \t]/.test(this.original[start - 1])) {
            start--;
        }
        this.editor.replacePrompt('', start, range.end, range);
    }

    clear(message = '') {
        this.job = null;
        this.original = null;
        this.ranges = [];
        this.layer.hidden = true;
        this.layer.replaceChildren();
        this.list.replaceChildren();
        this.status.textContent = message;
        this.update();
    }

    update() {
        if (this.original != null && this.original !== this.editor.box.value) {
            this.clear('Prompt changed. Segment again to refresh highlights.');
            return;
        }
        if (this.job && num_waiting_gens > 0) {
            this.clear('Segmentation stopped during image generation.');
            return;
        }
        this.run.disabled = !!this.job || !!this.editor.promptEdit || num_waiting_gens > 0;
        this.edit.disabled = this.run.disabled || !this.ranges.length;
        this.clearButton.disabled = !this.job && !this.ranges.length;
        for (let range of this.ranges) {
            range.trash.disabled = !!this.editor.promptEdit;
        }
    }

    start() {
        let text = this.editor.box.value;
        let instructions = this.instructions.value.trim();
        if (!text.trim() || text.length > 8192 || !instructions) {
            this.status.textContent = 'Enter a prompt of up to 8192 characters and a segmentation system prompt.';
            return;
        }
        this.editor.clear();
        this.clear('Waiting for the current request...');
        this.original = text;
        this.job = { context: text, segmentationPrompt: instructions, processSubPrompts: this.include.checked };
        this.update();
        this.editor.request();
    }

    request() {
        let editor = this.editor;
        let job = this.job;
        let input = editor.predictionInput(error => this.clear(error));
        if (!input) {
            return;
        }
        editor.busy = true;
        this.status.textContent = 'Segmenting prompt...';
        let finish = (data, error) => {
            editor.busy = false;
            editor.syncGeneration();
            if (this.job === job) {
                this.job = null;
                if (error || data.generation_active || data.interrupted) {
                    this.clear(error || 'Segmentation interrupted. Try again when generation finishes.');
                }
                else {
                    this.show(data.segments);
                }
            }
            editor.request();
        };
        genericRequest('PromptPredictComplete', { ...input, ppuseimages: false, ...job },
            data => finish(data), 0, error => finish(null, error));
    }

    show(segments) {
        let cursor = 0;
        let scrollTop = this.list.scrollTop;
        this.layer.replaceChildren();
        this.list.replaceChildren();
        this.ranges = [];
        for (let item of Array.isArray(segments) ? segments : []) {
            if (!item || !this.categories.has(item.category) || !Number.isInteger(item.start) || !Number.isInteger(item.end)
                || item.start < cursor || item.end <= item.start || item.end > this.original.length) {
                continue;
            }
            let { start, end, category } = item;
            let text = this.original.slice(start, end);
            if (!text.trim() || /[<>]/.test(text)) {
                continue;
            }
            let mark = document.createElement('span');
            let color = this.categories.get(category);
            mark.style.backgroundColor = `${color}55`;
            mark.textContent = text;
            this.layer.append(this.original.slice(cursor, start), mark);
            let trash = document.createElement('button');
            let range = { start, end, category, mark, trash };
            this.ranges.push(range);
            let button = document.createElement('button');
            button.type = 'button';
            button.className = 'basic-button pp-category';
            button.style.setProperty('--pp-color', color);
            button.textContent = `${translate(category)}: ${text}`;
            button.title = button.textContent;
            button.onclick = () => this.open(range);
            trash.type = 'button';
            trash.className = 'basic-button pp-segment-delete';
            trash.title = translate('Delete this section and its leading spaces from the prompt');
            trash.setAttribute('aria-label', `${trash.title}: ${text}`);
            trash.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>
            </svg>`;
            trash.onclick = () => this.remove(range);
            let row = createDiv(null, 'pp-segment-row');
            row.append(button, trash);
            this.list.append(row);
            cursor = end;
        }
        if (!this.ranges.length) {
            this.clear('No matching segments. Try again or adjust the segmentation prompt.');
            return;
        }
        this.layer.append(this.original.slice(cursor));
        this.layer.hidden = false;
        this.list.scrollTop = scrollTop;
        this.status.textContent = `Segments: ${this.ranges.length}. Choose a phrase to edit.`;
        this.update();
        this.render();
    }

    replace({ start, end }, text) {
        if (!this.ranges.some(range => range.start == start && range.end == end)) {
            return;
        }
        let remaining = text ? this.ranges : this.ranges.filter(range => range.start !== start);
        if (!remaining.length) {
            this.clear('Section deleted from the prompt.');
            return;
        }
        let delta = this.editor.box.value.length - this.original.length;
        this.original = this.editor.box.value;
        this.show(remaining.map(range => ({
            category: range.category,
            start: range.start >= end ? range.start + delta : range.start,
            end: range.end >= end ? range.end + delta : range.end
        })));
    }

    render() {
        if (!this.layer.hidden) {
            this.editor.alignMirror(this.layer);
            this.layer.scrollTop = this.editor.box.scrollTop;
            this.layer.scrollLeft = this.editor.box.scrollLeft;
        }
    }
}
