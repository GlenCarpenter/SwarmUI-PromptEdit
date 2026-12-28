/** Register before Swarm initializes its movable tabs and restores the selected tab. */
function addPromptPredictTab() {
    let item = document.createElement('li');
    item.className = 'nav-item';
    item.setAttribute('role', 'presentation');
    item.innerHTML = `<a class="nav-link translate" id="pp_tab_link" data-bs-toggle="tab" href="#Prompt-Predict-Tab"
        aria-selected="false" tabindex="-1" role="tab">Prompt Predict</a>`;
    let tab = createDiv('Prompt-Predict-Tab', 'tab-pane genpage-bottom-tab');
    tab.setAttribute('role', 'tabpanel');
    tab.setAttribute('aria-labelledby', 'pp_tab_link');
    getRequiredElementById('bottombartabcollection').append(item);
    getRequiredElementById('t2i_bottom_bar_content').append(tab);
    genTabLayout.managedTabs.push(new MovableGenTab(item.firstElementChild, genTabLayout));

    // A parameter rebuild replaces the sidebar, but not the bottom bar. Retire the old
    // controls before Swarm binds the new inputs and the preset editors look up their IDs.
    hideParamCallbacks.push(groups => {
        let group = document.querySelector('#main_inputs_area #auto-group-promptpredict');
        if (group) {
            tab.replaceChildren(group);
        }
        if (groups.promptpredict) {
            groups.promptpredict.visible = 1;
        }
        else {
            tab.replaceChildren();
        }
        item.hidden = !groups.promptpredict;
    });
}

addPromptPredictTab();

/** Previews prompt edits without modifying the generation input until acceptance. */
class PromptPredict {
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
                this.discardPromptEdit('Prompt edit discarded because Prompt Predict was disabled.');
            }
            this.updateEditControls();
        });
        this.onSettingChange = () => {
            this.clear();
            this.discardPromptEdit('Prompt edit discarded because settings changed.');
            this.syncGeneration();
        };
        this.imageObserver = new MutationObserver(() => {
            if (this.useImages?.checked) {
                this.onSettingChange();
            }
        });
        postParamBuildSteps.push(() => this.bindSettings());
        this.bindSettings();
        this.box.addEventListener('input', () => {
            if (this.promptEdit && this.promptEdit.original != this.box.value) {
                this.discardPromptEdit('Prompt edit discarded because the original prompt changed.');
            }
            this.schedule();
        });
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
        this.discardPromptEdit('Prompt edit discarded because the parameter panel was rebuilt.');
        this.groupObserver.disconnect();
        this.imageObserver.disconnect();
        this.group?.removeEventListener('change', this.onSettingChange);
        this.group = document.getElementById('input_group_content_promptpredict_toggle');
        if (!this.group) {
            return;
        }
        this.settings = gen_param_types.filter(p => (p.original_group || p.group)?.id == 'promptpredict');
        this.group.addEventListener('change', this.onSettingChange);
        document.getElementById('input_ppadditionalinstructions')?.addEventListener('input', this.onSettingChange);
        this.encoderOverrides = gen_param_types.filter(p => p.type == 'model' && p.subtype == 'Clip');
        for (let id of ['model', ...this.settings.map(p => p.id), ...this.encoderOverrides.map(p => p.id)]) {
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
        this.layoutTab(panel);
        this.groupObserver.observe(panel, {
            attributes: true, attributeFilter: ['class']
        });
        this.syncGeneration();
    }

    layoutTab(panel) {
        let header = getRequiredElementById('input_group_promptpredict');
        header.classList.add('input-group-noshrink');
        this.group.setAttribute('aria-label', 'Enable Prompt Predict');
        if (!panel.querySelector('.pp-section')) {
            let sections = [
                ['Edit prompt', ['ppeditsystemprompt']],
                ['Model', ['ppmodel', 'ppencodertype', 'ppuseimages', 'ppthinking']],
                ['Suggestions', ['ppsystemprompt', 'ppadditionalinstructions', 'pptypingdelayms']],
                ['Sampling', ['pppreset', 'ppmaxtokens', 'pptemperature', 'pptopk', 'pptopp', 'ppminp', 'pprepetitionpenalty']]
            ];
            for (let [title, ids] of sections) {
                let section = document.createElement('section');
                section.className = 'pp-section';
                let heading = document.createElement('h6');
                heading.textContent = title;
                section.append(heading);
                for (let id of ids) {
                    let box = panel.querySelector(`#input_${id}`)?.closest('.auto-input');
                    if (box) {
                        box.dataset.visible_controlled = 'true';
                        box.style.display = '';
                        section.append(box);
                    }
                }
                panel.append(section);
            }
        }
        this.buildEditControls(panel.querySelector('.pp-section'));
    }

    buildEditControls(section) {
        if (!this.editPanel) {
            this.editPanel = createDiv('pp_edit_panel', 'auto-input prompt-predict-editor');
            this.editPanel.innerHTML = `
                <label for="pp_edit_instruction">Edit instructions (Alt+Enter to submit)</label>
                <textarea id="pp_edit_instruction" class="auto-text auto-text-block" rows="3" maxlength="8192"
                    placeholder="Instructions for modifying the text of the current prompt."
                    aria-describedby="pp_edit_status"></textarea>
                <label><input type="checkbox" id="pp_edit_auto_apply" autocomplete="off"> Automatically apply edits</label>
                <div class="pp-prompt-toolbar">
                    <button type="button" class="basic-button" id="pp_edit_submit">Submit</button>
                    <button type="button" class="basic-button" id="pp_edit_apply" hidden>Apply</button>
                    <button type="button" class="basic-button" id="pp_edit_discard" hidden>Discard</button>
                </div>
                <span id="pp_edit_status" role="status" aria-live="polite"></span>
                <textarea id="pp_edit_result" class="auto-text auto-text-block" rows="8" readonly hidden
                    aria-label="Edited prompt preview"></textarea>`;
            this.editInstruction = this.editPanel.querySelector('#pp_edit_instruction');
            this.editAutoApply = this.editPanel.querySelector('#pp_edit_auto_apply');
            this.editSubmit = this.editPanel.querySelector('#pp_edit_submit');
            this.editApply = this.editPanel.querySelector('#pp_edit_apply');
            this.editDiscard = this.editPanel.querySelector('#pp_edit_discard');
            this.editStatus = this.editPanel.querySelector('#pp_edit_status');
            this.editResult = this.editPanel.querySelector('#pp_edit_result');
            this.editInstruction.addEventListener('input', () => {
                this.discardPromptEdit('Prompt edit discarded because edit instructions changed.');
                this.updateEditControls();
            });
            window.addEventListener('keydown', e => {
                if (e.target != this.editInstruction || document.activeElement != this.editInstruction
                    || e.key != 'Enter' || !e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.isComposing) {
                    return;
                }
                e.preventDefault();
                e.stopImmediatePropagation();
                if (!e.repeat) {
                    this.editSubmit.click();
                }
            }, true);
            this.editSubmit.addEventListener('click', () => this.submitPromptEdit());
            this.editDiscard.addEventListener('click', () => this.discardPromptEdit('Prompt edit discarded.'));
            this.editApply.addEventListener('click', () => this.applyPromptEdit());
        }
        section.append(this.editPanel);
        this.updateEditControls();
    }

    applyPromptEdit() {
        if (!this.promptEditIsCurrent() || !this.promptEdit.completion) {
            this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            return;
        }
        let text = this.promptEdit.completion;
        this.discardPromptEdit('Edited prompt applied.');
        this.clear();
        this.box.setRangeText(text, 0, this.box.value.length, 'end');
        triggerChangeFor(this.box);
    }

    updateEditControls() {
        if (!this.editPanel) {
            return;
        }
        this.editInstruction.disabled = !this.enabled;
        this.editAutoApply.disabled = !!this.promptEdit;
        this.editSubmit.disabled = !this.enabled || num_waiting_gens > 0 || !!this.promptEdit || !this.editInstruction.value.trim();
        this.editApply.hidden = !this.promptEdit?.completion;
        this.editDiscard.hidden = !this.promptEdit;
        this.editResult.hidden = !this.promptEdit?.completion;
    }

    discardPromptEdit(message) {
        if (this.promptEdit) {
            this.promptEdit = null;
            this.editResult.value = '';
            this.editStatus.textContent = message;
        }
        this.updateEditControls();
    }

    promptEditIsCurrent() {
        return this.promptEdit && this.enabled && num_waiting_gens == 0
            && this.promptEdit.original == this.box.value && this.promptEdit.instruction == this.editInstruction.value.trim();
    }

    reportEditError(error) {
        this.discardPromptEdit(error);
        this.editStatus.textContent = error;
        showError(error);
    }

    submitPromptEdit() {
        if (!this.enabled || num_waiting_gens > 0 || this.promptEdit) {
            return;
        }
        let instruction = this.editInstruction.value.trim();
        if (!instruction || instruction.length > 8192 || !this.box.value.trim() || this.box.value.length > 8192) {
            this.reportEditError('Enter a prompt and edit instructions, each from 1 to 8192 characters.');
            return;
        }
        this.clear();
        this.promptEdit = { original: this.box.value, instruction, pending: true };
        this.editStatus.textContent = this.busy ? 'Waiting for the current suggestion...' : 'Editing prompt...';
        this.updateEditControls();
        this.request();
    }

    requestPromptEdit() {
        let edit = this.promptEdit;
        if (!this.promptEditIsCurrent()) {
            this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            return;
        }
        let input = this.predictionInput(error => this.reportEditError(error));
        if (!input) {
            return;
        }
        edit.pending = false;
        this.busy = true;
        this.editStatus.textContent = 'Editing prompt...';
        genericRequest('PromptPredictComplete', { ...input, context: edit.original, editInstruction: edit.instruction }, data => {
            this.busy = false;
            this.syncGeneration();
            if (this.promptEdit == edit && this.promptEditIsCurrent()) {
                if (data.generation_active) {
                    this.discardPromptEdit('Prompt editing paused during image generation. Submit again when it finishes.');
                    reviseStatusBar();
                }
                else if (data.interrupted) {
                    this.discardPromptEdit('Prompt editing interrupted. Submit again to retry.');
                }
                else {
                    let text = data.completion?.trim();
                    let tags = value => JSON.stringify(value.match(/<[^>]*>/g) || []);
                    if (!text || text.length > 8192 || tags(text) != tags(edit.original)) {
                        this.reportEditError('The edited prompt is empty, exceeds 8192 characters, or changes prompt tags. Try different edit instructions.');
                    }
                    else if (text == edit.original.trim()) {
                        this.discardPromptEdit('No changes returned. Try different edit instructions.');
                    }
                    else {
                        edit.completion = text;
                        if (this.editAutoApply.checked) {
                            this.applyPromptEdit();
                        }
                        else {
                            this.editResult.value = text;
                            this.editStatus.textContent = 'Review the edited prompt, then Apply or Discard.';
                            this.updateEditControls();
                            this.editApply.focus();
                        }
                    }
                }
            }
            else if (this.promptEdit == edit) {
                this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            }
            this.request();
        }, 0, error => {
            this.busy = false;
            this.syncGeneration();
            if (this.promptEdit == edit && this.promptEditIsCurrent()) {
                this.reportEditError(error);
            }
            this.request();
        });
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
        if (num_waiting_gens > 0 || !this.enabled) {
            this.discardPromptEdit(num_waiting_gens > 0
                ? 'Prompt editing paused during image generation. Submit again when it finishes.'
                : 'Prompt edit discarded because Prompt Predict was disabled.');
        }
        this.updateEditControls();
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
        if (!this.enabled || this.composing || this.promptEdit || document.activeElement != this.box) {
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

    predictionInput(onError) {
        let input = {};
        for (let param of this.settings) {
            input[param.id] = getInputVal(getRequiredElementById(`input_${param.id}`), true);
        }
        if (!input.ppmodel || input.ppmodel == '(None)' || input.ppmodel == 'default') {
            input.ppmodel = 'default';
            input.model = document.getElementById('input_model')?.value;
            if (!input.model) {
                onError('Select a diffusion model or choose a separate Prompt Predict encoder.');
                return null;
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
        if (input.ppuseimages === true) {
            this.addImageContext(input);
        }
        return input;
    }

    /** Send only prediction controls, the plain prompt and explicitly enabled image context. */
    request() {
        this.syncGeneration();
        if (this.busy) {
            return;
        }
        if (this.promptEdit?.pending) {
            this.requestPromptEdit();
            return;
        }
        if (!this.pending || !this.eligible()) {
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
        let input = this.predictionInput(error => this.fail(error));
        if (!input) {
            return;
        }
        input.context = context;
        input.selected = selected;
        input.after = following;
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
