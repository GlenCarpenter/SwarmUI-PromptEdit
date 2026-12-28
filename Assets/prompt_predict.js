/** Previews prompt edits without modifying the generation input until acceptance. */
class PromptPredict {
    static presets = {
        Short: { ppmaxtokens: 12, pptemperature: 0.35, pptopp: 0.85 },
        Medium: { ppmaxtokens: 24, pptemperature: 0.45, pptopp: 0.90 },
        Long: { ppmaxtokens: 64, pptemperature: 0.60, pptopp: 0.95 }
    };

    constructor() {
        this.box = getRequiredElementById('alt_prompt_textbox');
        this.revision = 0;
        this.pending = false;
        this.busy = false;
        this.composing = false;

        this.preview = document.createElement('button');
        this.preview.type = 'button';
        this.preview.className = 'basic-button prompt-predict-preview';
        this.preview.setAttribute('aria-live', 'polite');
        this.preview.addEventListener('pointerdown', e => e.preventDefault());
        this.preview.addEventListener('click', () => {
            if (this.suffix) {
                this.accept();
            }
            else if (this.start != this.end && this.eligible()) {
                this.showPreview('Rewriting...', true);
                this.pending = true;
                this.request();
            }
        });
        getRequiredElementById('alt_prompt_region').append(this.preview);
        this.ghost = createDiv(null, 'prompt-predict-ghost');
        this.ghost.setAttribute('aria-hidden', 'true');
        this.box.parentElement.append(this.ghost);
        this.box.addEventListener('focus', () => this.syncGeneration());
        this.statusObserver = new MutationObserver(() => this.syncGeneration());
        this.statusObserver.observe(getRequiredElementById('num_jobs_span'), { childList: true });
        this.box.addEventListener('scroll', () => this.render());
        new ResizeObserver(() => this.render()).observe(this.box);
        this.groupObserver = new MutationObserver(() => {
            if (!this.enabled) {
                this.clear();
            }
        });
        this.onSettingChange = () => {
            this.clear();
            this.syncGeneration();
        };
        this.imageObserver = new MutationObserver(() => {
            if (this.useImages?.checked) {
                this.onSettingChange();
            }
        });
        postParamBuildSteps.push(() => this.bindSettings());
        this.bindSettings();
        this.box.addEventListener('input', () => this.schedule());
        this.box.addEventListener('blur', () => this.clear());
        this.box.addEventListener('compositionstart', () => {
            this.composing = true;
            this.clear();
        });
        this.box.addEventListener('compositionend', () => {
            this.composing = false;
            this.schedule();
        });
        this.box.addEventListener('selectionchange', () => {
            if (this.enabled && !this.composing && !this.matchesEdit()) {
                this.schedule();
            }
        });
        this.box.addEventListener('keydown', e => {
            if (e.key == 'Escape') {
                this.clear();
            }
            if (e.key == 'Tab' && !e.defaultPrevented && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey
                && !e.isComposing && this.accept()) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        }, true);
    }

    /** Reconnect to the group when Swarm rebuilds the parameter panel. */
    bindSettings() {
        this.clear();
        this.groupObserver.disconnect();
        this.imageObserver.disconnect();
        this.group?.removeEventListener('change', this.onSettingChange);
        this.group = document.getElementById('input_group_content_promptpredict_toggle');
        if (!this.group) {
            return;
        }
        this.settings = gen_param_types.filter(p => (p.original_group || p.group)?.id == 'promptpredict');
        this.group.addEventListener('change', this.onSettingChange);
        this.encoderOverrides = gen_param_types.filter(p => p.type == 'model' && p.subtype == 'Clip');
        for (let id of ['model', 'ppmodel', ...this.encoderOverrides.map(p => p.id)]) {
            document.getElementById(`input_${id}`)?.addEventListener('change', this.onSettingChange);
            document.getElementById(`input_${id}_toggle`)?.addEventListener('change', this.onSettingChange);
        }
        this.useImages = document.getElementById('input_ppuseimages');
        this.useImages?.addEventListener('change', this.onSettingChange);
        for (let id of ['alt_prompt_image_area', 'input_initimage', 'input_videoendimage']) {
            let element = document.getElementById(id);
            if (element) {
                this.imageObserver.observe(element, { childList: true, subtree: true, attributeFilter: ['data-filedata'] });
            }
        }
        let panel = getRequiredElementById('input_group_content_promptpredict');
        this.bindPresets(panel);
        this.groupObserver.observe(panel, {
            attributes: true, attributeFilter: ['class']
        });
        this.syncGeneration();
    }

    bindPresets(panel) {
        if (panel.querySelector('.prompt-predict-presets')) {
            return;
        }
        let row = createDiv(null, 'prompt-predict-presets');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', 'Prediction length');
        let ids = Object.keys(PromptPredict.presets.Medium);
        let update = () => {
            let active = this.matchPreset(Object.fromEntries(ids.map(id => [id, getRequiredElementById(`input_${id}`).value])));
            for (let button of row.children) {
                button.setAttribute('aria-pressed', button.textContent == active);
            }
        };
        for (let id of ids) {
            let element = getRequiredElementById(`input_${id}`);
            element.addEventListener('input', update);
            element.addEventListener('change', update);
        }
        for (let [name, values] of Object.entries(PromptPredict.presets)) {
            let button = document.createElement('button');
            button.type = 'button';
            button.className = 'basic-button';
            button.textContent = name;
            button.title = `${values.ppmaxtokens} max tokens, temperature ${values.pptemperature}, top P ${values.pptopp}`;
            button.addEventListener('click', () => {
                this.onSettingChange();
                for (let [id, value] of Object.entries(values)) {
                    let element = getRequiredElementById(`input_${id}`);
                    element.value = value;
                    triggerChangeFor(element);
                }
            });
            row.append(button);
        }
        panel.prepend(row);
        update();
    }

    matchPreset(input) {
        return Object.keys(PromptPredict.presets).find(name =>
            Object.entries(PromptPredict.presets[name]).every(([id, value]) => Number(input[id]) == value));
    }

    /** Keep the group as the single source of truth, including Swarm's saved toggle. */
    get enabled() {
        return this.group?.isConnected && this.group.checked && !this.group.disabled;
    }

    /** Invalidates pending timers, replies and the current preview, not another Swarm job. */
    clear() {
        clearTimeout(this.timer);
        this.paused = false;
        this.revision++;
        this.pending = false;
        this.suffix = '';
        this.preview.hidden = true;
        this.ghost.hidden = true;
    }

    syncGeneration() {
        if (!this.enabled || document.activeElement != this.box) {
            return;
        }
        if (num_waiting_gens > 0) {
            if (!this.paused) {
                this.pauseForGeneration();
            }
        }
        else if (this.paused) {
            this.schedule();
        }
    }

    pauseForGeneration() {
        this.clear();
        this.paused = true;
        this.showPreview('Prompt predictions paused during image generation.', true);
    }

    matchesEdit() {
        return this.original == this.box.value && this.start == this.box.selectionStart && this.end == this.box.selectionEnd;
    }

    eligible() {
        return this.enabled && !this.composing && !promptTabComplete.popover && document.activeElement == this.box
            && this.matchesEdit();
    }

    /** Debounces typing, keeping only the most recent eligible edit while the LLM is busy. */
    schedule() {
        this.clear();
        this.original = this.box.value;
        this.start = this.box.selectionStart;
        this.end = this.box.selectionEnd;
        if (!this.enabled || this.composing || document.activeElement != this.box) {
            return;
        }
        if (num_waiting_gens > 0) {
            this.pauseForGeneration();
            return;
        }
        if (this.original.length > 8192) {
            this.showPreview('Prompt Predict paused: prompt exceeds 8192 characters.', true);
            return;
        }
        let selected = this.original.slice(this.start, this.end);
        if (/<[^>]*$/.test(this.original.slice(0, this.start)) || /[<>]/.test(selected)) {
            return;
        }
        if (selected) {
            if (selected.trim() && !promptTabComplete.popover) {
                this.showPreview('Rewrite');
            }
            return;
        }
        this.timer = setTimeout(() => {
            this.pending = true;
            this.request();
        }, Number(getRequiredElementById('input_pptypingdelayms').value));
    }

    showPreview(label, disabled = false) {
        this.preview.textContent = label;
        this.preview.disabled = disabled;
        this.preview.hidden = false;
        this.ghost.hidden = true;
    }

    addImageContext(input) {
        let images = [...getRequiredElementById('alt_prompt_image_area').querySelectorAll('img.alt-prompt-image')]
            .map(image => image.dataset.filedata).filter(Boolean);
        if (images.length) {
            input.promptimages = images;
        }
        for (let param of gen_param_types) {
            if (!['initimage', 'videoendimage', 'textencodedimage'].includes(param.id) || !isParamEnabled(param)) {
                continue;
            }
            let value = getInputVal(getRequiredElementById(`input_${param.id}`), true);
            if (value && (param.id == 'textencodedimage' || getMediaType(value) == 'image')) {
                input[param.id] = value;
            }
        }
        if (typeof imageEditor != 'undefined' && imageEditor.active) {
            input.initimage = imageEditor.getFinalImageData();
        }
    }

    /** Cut off a continuation that runs into text already present after the caret. */
    trimUpcomingText(text, following) {
        let words = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
        let matches = [...text.matchAll(words)];
        let output = matches.map(match => match[0].toLowerCase());
        let upcoming = (following.match(words) || []).map(word => word.toLowerCase());
        for (let i = 0; i < output.length; i++) {
            for (let j = upcoming.indexOf(output[i]); j >= 0; j = upcoming.indexOf(output[i], j + 1)) {
                let count = 1;
                while (count < 4 && output[i + count] && output[i + count] == upcoming[j + count]) {
                    count++;
                }
                // A token limit can cut off the last copied word. Don't treat a shared opening like "in a" alone as a repeat.
                let end = i + count;
                let truncated = count >= 2 && end == output.length - 1 && upcoming[j + count]?.startsWith(output[end]);
                let atBoundary = end == output.length || truncated;
                if (count >= 4 || (atBoundary && (j == 0 || count >= 3))) {
                    return i == 0 ? '' : text.slice(0, matches[i].index).replace(/[\s,;:]+$/, '');
                }
            }
        }
        return text;
    }

    /** Send only prediction controls, the plain prompt and explicitly enabled image context. */
    request() {
        this.syncGeneration();
        if (this.busy || !this.pending || !this.eligible()) {
            return;
        }
        this.pending = false;
        let before = this.original.slice(0, this.start);
        let after = this.original.slice(this.end);
        let selected = this.original.slice(this.start, this.end);
        let context = before.replace(/<[^>]*>/g, ' ');
        let following = after.replace(/<[^>]*>/g, ' ');
        if (!context.trim() && !following.trim() && !selected.trim()) {
            return;
        }
        let input = {};
        for (let param of this.settings) {
            input[param.id] = getInputVal(getRequiredElementById(`input_${param.id}`), true);
        }
        input.predictionLength = this.matchPreset(input);
        if (!input.ppmodel || input.ppmodel == '(None)' || input.ppmodel == 'default') {
            input.ppmodel = 'default';
            input.model = document.getElementById('input_model')?.value;
            if (!input.model) {
                this.fail('Select a diffusion model or choose a separate Prompt Predict encoder.');
                return;
            }
            for (let param of this.encoderOverrides) {
                if (isParamEnabled(param)) {
                    let value = getInputVal(getRequiredElementById(`input_${param.id}`), true);
                    if (value) {
                        input[param.id] = value;
                    }
                }
            }
        }
        input.context = context;
        input.selected = selected;
        input.after = following;
        if (input.ppuseimages === true) {
            this.addImageContext(input);
        }
        let revision = this.revision;
        this.busy = true;
        genericRequest('PromptPredictComplete', input, data => {
            this.busy = false;
            this.syncGeneration();
            if (revision == this.revision && this.eligible()) {
                if (data.generation_active) {
                    this.pauseForGeneration();
                    // The server may have received the image job before the browser's next status update.
                    reviseStatusBar();
                    this.timer = setTimeout(() => this.syncGeneration(), 1000);
                    return;
                }
                let text = data.interrupted ? '' : data.completion.trim().split(/\r?\n/)[0];
                let prefix = context.trim();
                let ending = following.trim();
                if (prefix && text.startsWith(prefix) && /^[\s,.;:!?]/.test(text.slice(prefix.length))) {
                    text = text.slice(prefix.length).trim();
                }
                if (ending && !selected) {
                    text = this.trimUpcomingText(text, ending);
                }
                else if (ending && text.endsWith(ending) && /[\s,.;:!?]$/.test(text.slice(0, -ending.length))) {
                    text = text.slice(0, -ending.length).trim();
                }
                if (text && text != prefix && text != ending && text != selected.trim() && !/[<>]/.test(text)) {
                    if (selected) {
                        this.suffix = selected.match(/^\s*/)[0] + text + selected.match(/\s*$/)[0];
                    }
                    else {
                        let left = !before || /[\s([{]$/.test(before) || /^[,.;:!?)]/.test(text) ? '' : ' ';
                        let right = !after || /^[\s,.;:!?)\]}]/.test(after) ? '' : ' ';
                        this.suffix = left + text + right;
                    }
                    this.render();
                }
                else if (selected) {
                    this.showPreview(data.interrupted ? 'Rewrite' : 'No new wording. Retry rewrite');
                }
            }
            this.request();
        }, 0, error => {
            this.busy = false;
            this.syncGeneration();
            if (revision == this.revision && this.enabled) {
                this.fail(error);
            }
            else {
                this.request();
            }
        });
    }

    /** Mirror the textarea's layout without modifying its value, selection or scroll height. */
    render() {
        if (!this.suffix) {
            return;
        }
        if (this.start != this.original.length) {
            this.showPreview(`Tab to ${this.start == this.end ? 'insert' : 'replace'}: ${this.suffix}`);
            return;
        }
        let box = this.box;
        let style = getComputedStyle(box);
        let ghost = this.ghost;
        for (let key of ['font', 'lineHeight', 'letterSpacing', 'wordSpacing', 'padding', 'whiteSpace', 'overflowWrap', 'wordBreak', 'tabSize', 'direction', 'textAlign']) {
            ghost.style[key] = style[key];
        }
        Object.assign(ghost.style, {
            left: `${box.offsetLeft + box.clientLeft}px`, top: `${box.offsetTop + box.clientTop}px`,
            width: `${box.clientWidth}px`, height: `${box.clientHeight}px`, color: style.color
        });
        ghost.textContent = this.original;
        let tail = createSpan(null, 'prompt-predict-tail');
        tail.textContent = this.suffix;
        ghost.append(tail);
        ghost.hidden = false;
        ghost.scrollTop = box.scrollTop;
        ghost.scrollLeft = box.scrollLeft;
        let rect = tail.getBoundingClientRect();
        let bounds = ghost.getBoundingClientRect();
        // Never accept a partially clipped suggestion. A button also supports touch keyboards.
        let useButton = rect.bottom > bounds.bottom || rect.top < bounds.top || matchMedia('(pointer: coarse)').matches;
        ghost.hidden = useButton;
        if (useButton) {
            this.showPreview(`Tab to accept: ${this.suffix}`);
        }
        else {
            this.preview.hidden = true;
        }
    }

    /** Stops automatic requests after an error until explicitly re-enabled. */
    fail(error) {
        if (!this.enabled) {
            return;
        }
        console.warn(`Prompt predictions turned off: ${error}`);
        this.clear();
        this.group.click();
    }

    /** Applies only a visible suggestion for exactly the text and caret it was generated for. */
    accept() {
        this.syncGeneration();
        if (!this.suffix || (this.preview.hidden && this.ghost.hidden) || !this.eligible()) {
            return false;
        }
        let suffix = this.suffix;
        this.clear();
        this.box.setRangeText(suffix, this.start, this.end, 'end');
        triggerChangeFor(this.box);
        return true;
    }
}

sessionReadyCallbacks.push(() => new PromptPredict());
