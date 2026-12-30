class SegmentFilter {
    constructor(list, categories, onChange) {
        this.list = list;
        this.bar = createDiv(null, 'pp-segment-filter');
        this.bar.hidden = true;
        this.bar.innerHTML = `
            <input type="search" class="auto-text" placeholder="Search segments" aria-label="Search segments">
            <details><summary>Categories</summary><div></div></details>
            <button type="button" class="basic-button" disabled>Reset</button>
            <small aria-live="polite"></small>`;
        list.before(this.bar);
        this.search = this.bar.querySelector('input');
        this.menu = this.bar.querySelector('details');
        this.reset = this.bar.querySelector('button');
        this.count = this.bar.querySelector('small');
        for (let category of categories.keys()) {
            let label = document.createElement('label');
            let box = document.createElement('input');
            box.type = 'checkbox';
            box.value = category;
            label.append(box, translate(category));
            this.menu.querySelector('div').append(label);
        }
        let refresh = () => {
            this.apply();
            onChange();
        };
        this.search.oninput = refresh;
        this.menu.onchange = refresh;
        document.addEventListener('pointerdown', e => {
            if (this.menu.open && !this.menu.contains(e.target)) {
                this.menu.open = false;
            }
        });
        this.reset.onclick = () => {
            this.clear();
            refresh();
        };
        this.menu.onkeydown = e => {
            if (e.key === 'Escape' && this.menu.open) {
                e.preventDefault();
                e.stopPropagation();
                this.menu.open = false;
                this.menu.querySelector('summary').focus();
            }
        };
    }

    clear() {
        this.search.value = '';
        this.menu.open = false;
        for (let box of this.menu.querySelectorAll('input')) {
            box.checked = false;
        }
        this.bar.hidden = true;
    }

    apply() {
        let query = this.search.value.toLowerCase();
        let categories = new Set([...this.menu.querySelectorAll(':checked')].map(box => box.value));
        this.menu.querySelector('summary').textContent = categories.size ? `Categories (${categories.size})` : 'Categories';
        this.reset.disabled = !query && !categories.size;
        let count = 0;
        for (let row of this.list.children) {
            row.hidden = (categories.size > 0 && !categories.has(row.dataset.category)) || !row.firstElementChild.textContent.toLowerCase().includes(query);
            if (!row.hidden) {
                count++;
            }
        }
        this.bar.hidden = !this.list.childElementCount;
        this.count.textContent = this.reset.disabled ? '' : count ? `${count} of ${this.list.childElementCount}` : 'No matches';
        this.list.scrollTop = 0;
    }

    visible(ranges) {
        return ranges.filter((_, index) => !this.list.children[index].hidden);
    }
}

/** Semantic ranges belong to one exact textarea value, never to the generated image parameters. */
class PromptSegmentation {
    constructor(editor) {
        this.editor = editor;
        this.ranges = [];
        this.categories = new Map([
            ['Character', '#b28aff'], ['Clothing', '#ff9a42'], ['Action', '#509cff'],
            ['Background', '#4bc97d'], ['Lighting', '#f3cd39'], ['Style', '#fa6262'],
            ['Composition', '#f788ca'], ['Objects', '#37cad6'], ['Text', '#b8e34b'],
            ['Dialogue', '#8795ff'], ['Other', '#a0a5af']
        ]);
        this.card = createDiv('pp_segmentation', 'pp-section pp-segment-group');
        this.card.innerHTML = `
            <h6>Prompt Segmentation</h6>
            <section class="pp-segment-controls">
                <div class="pp-prompt-toolbar">
                    <button type="button" class="basic-button" id="pp_segment">Segment Prompt</button>
                    <button type="button" class="basic-button" id="pp_edit_segments"
                        title="Ask the model to rewrite sections using their highlighted phrases and categories. Review before applying.">Edit Segments</button>
                    <button type="button" class="basic-button" id="pp_clear_segments">Clear Segments</button>
                </div>
                <small role="status" aria-live="polite"></small>
                <small>Click a category to select matching chips. Click a highlight to edit or Alt-click to place the cursor.</small>
                <div class="pp-segment-key"></div>
                <label title="Include the text after Swarm section markers. Tags themselves are always skipped.">
                    <input type="checkbox" id="pp_segment_subprompts" autocomplete="off"> Process Sub-Prompts
                </label>
                <label title="Run Segment Prompt again after Quick Delete applies. This uses one extra model pass to refresh highlights and the phrase list.">
                    <input type="checkbox" id="pp_resegment_after_delete" autocomplete="off"> Re-segment after Quick Delete
                </label>
                <div class="pp-segmentation-prompt"></div>
            </section>
            <section class="pp-segment-results">
                <div class="pp-prompt-toolbar pp-segment-header">
                    <h6>Segments</h6>
                    <button type="button" class="basic-button" id="pp_delete_selected" hidden disabled
                        title="Quick Delete selected phrases and apply the cleanup without review.">Delete Selected</button>
                </div>
                <div class="pp-segment-list" aria-label="Select phrases for deletion or use the pencil to edit" role="group"></div>
            </section>`;
        this.run = this.card.querySelector('#pp_segment');
        this.edit = this.card.querySelector('#pp_edit_segments');
        this.clearButton = this.card.querySelector('#pp_clear_segments');
        this.deleteSelected = this.card.querySelector('#pp_delete_selected');
        this.deleteSelected.onclick = () => this.quickDelete();
        this.include = this.card.querySelector('#pp_segment_subprompts');
        this.resegmentAfterDelete = this.card.querySelector('#pp_resegment_after_delete');
        this.promptContainer = this.card.querySelector('.pp-segmentation-prompt');
        this.status = this.card.querySelector('[role=status]');
        this.list = this.card.querySelector('.pp-segment-list');
        this.filter = new SegmentFilter(this.list, this.categories, () => {
            this.hover(null);
            this.update();
        });
        this.key = this.card.querySelector('.pp-segment-key');
        this.buildKey(this.key, 'Select or deselect for deletion', (category, pressed) => {
            for (let range of this.filter.visible(this.ranges)) {
                if (range.category === category) {
                    range.button.ariaPressed = String(pressed);
                }
            }
            this.update();
        });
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
        this.clearButton.onclick = () => this.cancel();
        this.layer = createDiv(null, 'pp-segment-layer');
        this.layer.setAttribute('aria-hidden', 'true');
        this.layer.hidden = true;
        editor.box.parentElement.append(this.layer);
        editor.box.addEventListener('pointermove', e => {
            if (!this.layer.hidden) {
                this.hover(this.hitTest(e));
            }
        });
        editor.box.addEventListener('pointerleave', () => this.hover(null));
        editor.box.addEventListener('click', e => {
            let box = editor.box;
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || box.selectionStart != box.selectionEnd
                || this.original !== box.value || this.layer.hidden) {
                return;
            }
            let hit = this.hitTest(e);
            if (hit) {
                this.open(hit);
            }
        });
    }

    buildKey(key, action, toggle) {
        for (let [name, color] of this.categories) {
            let label = document.createElement('button');
            label.type = 'button';
            label.className = 'pp-category';
            label.dataset.category = name;
            label.style.setProperty('--pp-color', color);
            label.textContent = translate(name);
            label.title = `${translate(action)}: ${label.textContent}`;
            label.onclick = () => toggle(name, label.ariaPressed !== 'true');
            key.append(label);
        }
    }

    static updateKey(key, ranges, isPressed, busy) {
        let counts = new Map();
        for (let range of ranges) {
            let count = counts.get(range.category) || { total: 0, pressed: 0 };
            count.total++;
            if (isPressed(range)) {
                count.pressed++;
            }
            counts.set(range.category, count);
        }
        for (let label of key.children) {
            let count = counts.get(label.dataset.category);
            label.disabled = busy || !count;
            label.ariaPressed = !count?.pressed ? 'false' : count.pressed === count.total ? 'true' : 'mixed';
        }
    }

    hitTest(e) {
        // The last wrapped line's empty space can have the same caret offset as the last word.
        return this.ranges.find(range => [...range.mark.getClientRects()].some(rect =>
            e.clientX >= rect.left && e.clientX < rect.right && e.clientY >= rect.top && e.clientY < rect.bottom));
    }

    hover(range) {
        if (this.hovered === range) {
            return;
        }
        for (let item of [this.hovered, range]) {
            if (item) {
                item.mark.classList.toggle('pp-linked', item === range);
                item.button.parentElement.classList.toggle('pp-linked', item === range);
            }
        }
        this.hovered = range;
    }

    quickDelete() {
        this.update();
        if (this.edit.disabled) {
            return;
        }
        let segments = this.ranges.filter(range => range.button.ariaPressed === 'true')
            .map(({ start, end, category }) => ({ start, end, category, removed: true }));
        if (!segments.length) {
            return;
        }
        this.editor.clear();
        this.status.textContent = 'Quick Delete queued...';
        this.editor.promptEdit = {
            original: this.original, pending: true, quickDelete: true,
            segments,
            instruction: 'One or more phrases were already removed. Fix only the grammar, punctuation and transitions needed after deletion. Keep all remaining details, wording, order and formatting unchanged wherever possible.'
        };
        this.editor.updateEditControls();
        this.editor.queuePromptEdit();
    }

    snapshot() {
        return this.ranges.map(({ start, end, category }) => ({ start, end, category }));
    }

    open(range) {
        if (this.original === this.editor.box.value && this.ranges.includes(range)) {
            this.editor.openSelection(range.start, range.end);
        }
    }

    cancel() {
        this.editor.cancelRequest(this.job);
        this.clear(this.job || this.waitingAfterDelete ? 'Segmentation cancelled.' : '');
    }

    clear(message = '') {
        this.hover(null);
        this.job = null;
        this.waitingAfterDelete = false;
        this.original = null;
        this.ranges = [];
        this.layer.hidden = true;
        this.layer.replaceChildren();
        this.list.replaceChildren();
        this.filter.clear();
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
        setPromptEditBusy(this.status, !!this.job || !!this.editor.promptEdit?.quickDelete);
        this.edit.disabled = this.run.disabled || !this.ranges.length;
        PromptSegmentation.updateKey(this.key, this.filter.visible(this.ranges), range => range.button.ariaPressed === 'true', this.edit.disabled);
        let count = 0, hidden = 0;
        for (let { button, pencil, mark } of this.ranges) {
            mark.classList.toggle('pp-omitted', button.ariaPressed === 'true');
            if (button.ariaPressed === 'true') {
                count++;
                if (button.parentElement.hidden) {
                    hidden++;
                }
            }
            if (button.disabled !== this.edit.disabled) {
                button.disabled = pencil.disabled = this.edit.disabled;
            }
        }
        this.deleteSelected.hidden = !this.ranges.length;
        this.deleteSelected.disabled = this.edit.disabled || !count;
        let label = count ? `Delete Selected (${count})` : 'Delete Selected';
        if (hidden) {
            label += ` · ${hidden} hidden`;
        }
        if (this.deleteSelected.textContent !== label) {
            this.deleteSelected.textContent = label;
        }
        this.clearButton.disabled = !this.job && !this.waitingAfterDelete && !this.ranges.length;
        if (this.editor.editDiscard) {
            this.editor.editDiscard.disabled = !this.job && !this.waitingAfterDelete && !this.editor.promptEdit;
        }
    }

    start(afterDelete = false) {
        let text = this.editor.box.value;
        let choice = this.systemPrompt.value;
        if (!text.trim() || text.length > 8192 || !choice) {
            this.status.textContent = 'Enter a prompt of up to 8192 characters and select a segmentation system prompt.';
            return;
        }
        this.editor.clear();
        this.afterDelete = afterDelete;
        this.clear('Waiting for the current request...');
        this.original = text;
        if (afterDelete && num_waiting_gens > 0) {
            this.waitingAfterDelete = true;
            this.status.textContent = 'Waiting for image generation before re-segmenting...';
            this.update();
            return;
        }
        const input = this.editor.predictionInput(error => this.clear(error));
        if (!input) {
            return;
        }
        this.job = { ...input, context: text, segmenting: true, pedsegmentationsystemprompt: choice, processSubPrompts: this.include.checked };
        this.update();
        this.editor.request();
    }

    request() {
        let editor = this.editor;
        let job = this.job;
        editor.busy = true;
        this.status.textContent = this.afterDelete ? 'Re-segmenting after Quick Delete...' : 'Segmenting prompt...';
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
                    if (data.partial) {
                        this.status.textContent = this.ranges.length
                            ? `Partial results: ${this.ranges.length} segments. The model repeated itself.`
                            : 'The model repeated itself without usable segments. Try a different model or segmentation prompt.';
                    }
                    const tab = this.card.closest('#Prompt-Edit-Tab');
                    if (this.ranges.length && !this.afterDelete && tab?.clientHeight
                        && (document.activeElement === document.body || this.card.contains(document.activeElement))) {
                        const panel = tab.getBoundingClientRect();
                        const results = this.list.parentElement.getBoundingClientRect();
                        if (results.top < panel.top || this.list.firstElementChild.getBoundingClientRect().bottom > Math.min(panel.bottom, window.innerHeight)) {
                            tab.scrollTop += results.top - panel.top;
                        }
                    }
                }
            }
            editor.request();
        };
        editor.sendManualRequest(job, { ...job, pedsuggestionsuseimages: false },
            data => finish(data), error => finish(null, error));
    }

    static highlight(text, color) {
        let mark = document.createElement('span');
        mark.style.backgroundColor = `${color}55`;
        mark.textContent = text;
        return mark;
    }

    show(segments) {
        this.hover(null);
        let cursor = 0;
        let scrollTop = this.list.scrollTop;
        this.layer.replaceChildren();
        this.list.replaceChildren();
        this.ranges = [];
        for (let item of Array.isArray(segments) ? segments : []) {
            if (!item || !Number.isInteger(item.start) || !Number.isInteger(item.end)
                || item.start < cursor || item.end <= item.start || item.end > this.original.length) {
                continue;
            }
            let { start, end } = item;
            const category = this.categories.has(item.category) ? item.category : 'Other';
            let text = this.original.slice(start, end);
            if (!text.trim() || /[<>]/.test(text)) {
                continue;
            }
            let color = this.categories.get(category);
            let mark = PromptSegmentation.highlight(text, color);
            this.layer.append(this.original.slice(cursor, start), mark);
            let button = document.createElement('button');
            button.type = 'button';
            button.className = 'pp-segment-phrase';
            button.textContent = text;
            button.title = `${translate(category)}: ${text}`;
            button.setAttribute('aria-label', button.title);
            button.ariaPressed = 'false';
            button.onclick = () => {
                button.ariaPressed = button.ariaPressed === 'true' ? 'false' : 'true';
                this.update();
            };
            let pencil = document.createElement('button');
            pencil.type = 'button';
            pencil.className = 'pp-segment-edit';
            pencil.title = translate('Edit this phrase');
            pencil.setAttribute('aria-label', `${pencil.title}: ${button.title}`);
            pencil.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4"/>
            </svg>`;
            let range = { start, end, category, mark, button, pencil };
            this.ranges.push(range);
            pencil.onclick = () => this.open(range);
            let row = createDiv(null, 'pp-segment-chip pp-segment-row');
            row.dataset.category = category;
            row.onpointerenter = () => this.hover(range);
            row.onpointerleave = () => this.hover(null);
            row.style.backgroundColor = color;
            row.append(button, pencil);
            this.list.append(row);
            cursor = end;
        }
        if (!this.ranges.length) {
            this.clear('No matching segments. Try again or adjust the segmentation prompt.');
            return;
        }
        this.layer.append(this.original.slice(cursor));
        this.layer.hidden = false;
        this.filter.apply();
        this.list.scrollTop = scrollTop;
        this.status.textContent = `Segments: ${this.ranges.length}`;
        this.update();
        this.render();
    }

    replace({ start, end }) {
        if (!this.ranges.some(range => range.start == start && range.end == end)) {
            return;
        }
        let delta = this.editor.box.value.length - this.original.length;
        this.original = this.editor.box.value;
        this.show(this.ranges.map(range => ({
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
