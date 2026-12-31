/** Register before Swarm initializes its movable tabs and restores the selected tab. */
function addPromptEditTab() {
    let item = document.createElement('li');
    item.className = 'nav-item';
    item.setAttribute('role', 'presentation');
    item.innerHTML = `<a class="nav-link translate" id="pp_tab_link" data-bs-toggle="tab" href="#Prompt-Edit-Tab"
        aria-selected="false" tabindex="-1" role="tab">Prompt Edit</a>`;
    let tab = createDiv('Prompt-Edit-Tab', 'tab-pane genpage-bottom-tab');
    tab.setAttribute('role', 'tabpanel');
    tab.setAttribute('aria-labelledby', 'pp_tab_link');
    getRequiredElementById('bottombartabcollection').append(item);
    getRequiredElementById('t2i_bottom_bar_content').append(tab);
    genTabLayout.managedTabs.push(new MovableGenTab(item.firstElementChild, genTabLayout));

    // Wrapped Swarm tab headers can push the bottom of the scroll pane below the viewport.
    const fitTab = () => {
        const bounds = tab.getBoundingClientRect();
        const clipped = tab.scrollHeight > tab.clientHeight
            ? Math.max(0, Math.min(bounds.height, bounds.bottom - window.innerHeight)) : 0;
        tab.style.setProperty('--pp-clipped', `${clipped}px`);
    };
    const tabObserver = new ResizeObserver(fitTab);
    tabObserver.observe(tab);
    tabObserver.observe(getRequiredElementById('bottombartabcollection'));
    window.addEventListener('resize', fitTab);

    // A parameter rebuild replaces the sidebar, but not the bottom bar. Retire the old
    // controls before Swarm binds the new inputs and the preset editors look up their IDs.
    hideParamCallbacks.push(groups => {
        let group = document.querySelector('#main_inputs_area #auto-group-promptedit');
        if (group) {
            tab.replaceChildren(group);
        }
        if (groups.promptedit) {
            groups.promptedit.visible = 1;
            // Swarm resets this flag on every filter pass. Only our text requests need these values.
            for (let box of tab.querySelectorAll('.auto-input')) {
                box.dataset.disabled = 'true';
            }
        }
        else {
            tab.replaceChildren();
        }
        item.hidden = !groups.promptedit;
    });
}

addPromptEditTab();

/** Page-local positive prompt history. Never retain DOM nodes or image data in snapshots. */
class PromptEditHistory {
    constructor(editor) {
        this.editor = editor;
        this.box = editor.box;
        this.states = [this.snapshot()];
        this.index = 0;
        this.box.addEventListener('beforeinput', e => {
            if (!editor.editPanel?.isConnected || this.restoring) {
                return;
            }
            if (e.cancelable && (e.inputType == 'historyUndo' || e.inputType == 'historyRedo')) {
                e.preventDefault();
                this.move(e.inputType == 'historyUndo' ? -1 : 1);
                return;
            }
            this.record();
            let state = this.states[this.index];
            if (state.start != this.box.selectionStart || state.end != this.box.selectionEnd) {
                this.typing = null;
                state.start = this.box.selectionStart;
                state.end = this.box.selectionEnd;
            }
        });
        this.box.addEventListener('blur', () => this.typing = null);
        this.box.addEventListener('compositionstart', () => this.typing = null);
        this.box.addEventListener('compositionend', () => this.typing = null);
        this.box.addEventListener('keydown', e => {
            if (!editor.editPanel?.isConnected || e.defaultPrevented || e.isComposing || editor.composing
                || e.altKey || !(e.ctrlKey || e.metaKey)) {
                return;
            }
            let key = e.key.toLowerCase();
            if (key == 'z' || (key == 'y' && e.ctrlKey && !e.shiftKey)) {
                e.preventDefault();
                e.stopImmediatePropagation();
                this.move(key == 'z' && !e.shiftKey ? -1 : 1);
            }
        }, true);
    }

    snapshot() {
        return { text: this.box.value, start: this.box.selectionStart, end: this.box.selectionEnd };
    }

    saveHighlights() {
        let state = this.states[this.index];
        let segmentation = this.editor.segmentation;
        state.segments = segmentation.original === state.text ? segmentation.snapshot() : [];
    }

    record(type) {
        if (this.restoring || this.states[this.index].text === this.box.value) {
            return;
        }
        let now = performance.now();
        let typing = ['insertText', 'deleteContentBackward', 'deleteContentForward', 'insertCompositionText'].includes(type);
        let merge = typing && type == this.typing && (this.editor.composing || now - this.lastInput < 750);
        if (!merge) {
            this.saveHighlights();
            this.states.length = ++this.index;
        }
        this.states[this.index] = this.snapshot();
        if (this.index > 100) {
            this.states.shift();
            this.index--;
        }
        this.typing = typing ? type : null;
        this.lastInput = now;
        this.update();
    }

    move(direction) {
        if (this.editor.composing || this.restoring) {
            return;
        }
        this.record();
        let target = this.states[this.index + direction];
        if (!target) {
            return;
        }
        this.typing = null;
        this.saveHighlights();
        this.index += direction;
        let editor = this.editor;
        editor.clear();
        editor.discardPromptEdit('Prompt edit discarded because the prompt changed.');
        editor.segmentation.clear();
        this.restoring = true;
        try {
            this.box.value = target.text;
            this.box.setSelectionRange(target.start, target.end);
            editor.original = target.text;
            editor.start = target.start;
            editor.end = target.end;
            if (target.segments.length) {
                editor.segmentation.original = target.text;
                editor.segmentation.show(target.segments);
            }
            triggerChangeFor(this.box);
        }
        finally {
            this.restoring = false;
            this.update();
        }
        editor.editStatus.textContent = direction < 0 ? 'Prompt change undone.' : 'Prompt change redone.';
        editor.updateEditControls();
    }

    update() {
        this.editor.undo.disabled = this.index == 0;
        this.editor.redo.disabled = this.index == this.states.length - 1;
    }
}

/** Previews prompt edits without modifying the generation input until acceptance. */
class PromptEditor {
    constructor() {
        this.box = getRequiredElementById('alt_prompt_textbox');
        this.revision = 0;
        this.pending = false;
        this.busy = false;
        this.editQueue = [];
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
            else if (this.start != this.end && this.matchesEdit()) {
                this.openSelection(this.start, this.end);
            }
        });
        getRequiredElementById('alt_prompt_region').append(this.preview);
        this.ghost = createDiv(null, 'prompt-predict-ghost');
        this.ghost.setAttribute('aria-hidden', 'true');
        this.box.parentElement.append(this.ghost);
        this.segmentation = new PromptSegmentation(this);
        this.history = new PromptEditHistory(this);
        this.box.addEventListener('focus', () => this.syncGeneration());
        this.statusObserver = new MutationObserver(() => this.syncGeneration());
        this.jobs = getRequiredElementById('num_jobs_span');
        this.statusObserver.observe(this.jobs, { childList: true });
        this.box.addEventListener('scroll', () => this.render());
        new ResizeObserver(() => this.render()).observe(this.box);
        this.suggestions = document.createElement('input');
        this.suggestions.type = 'checkbox';
        this.suggestions.id = 'pp_suggestions_enabled';
        this.suggestions.className = 'form-check-input';
        this.suggestions.setAttribute('role', 'switch');
        this.suggestions.setAttribute('aria-label', 'Enable suggestions');
        this.suggestions.title = 'Show inline completions as you type. Turning this off does not disable manual edits.';
        this.suggestions.addEventListener('change', () => {
            this.clear();
            this.syncGeneration();
        });
        this.onSuggestionChange = () => this.clear();
        this.onSettingChange = () => {
            this.clear();
            this.syncGeneration();
        };
        this.imageObserver = new MutationObserver(() => {
            if (this.useImages?.checked) {
                this.onSuggestionChange();
            }
        });
        postParamBuildSteps.push(() => this.bindSettings());
        this.bindSettings();
        this.box.addEventListener('input', e => {
            if (this.history.restoring || !this.editPanel?.isConnected) {
                return;
            }
            this.history.record(e.inputType);
            this.updateEditControls();
            if (this.promptEdit && this.promptEdit.original != this.box.value) {
                this.discardPromptEdit('Prompt edit discarded because the original prompt changed.');
            }
            this.schedule();
        });
        this.box.addEventListener('change', () => {
            if (this.editPanel?.isConnected) {
                this.history.record();
            }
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
            if (!this.composing && !this.matchesEdit()) {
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

    openSelection(start, end) {
        if (!this.editPanel?.isConnected || this.promptEdit || num_waiting_gens || promptTabComplete.popover || this.composing) {
            return;
        }
        this.clear();
        this.promptEdit = { original: this.box.value, selection: { start, end }, instruction: '' };
        this.review.reference.set(this.reference.images);
        this.review.render(this.promptEdit);
        this.updateEditControls();
    }

    /** Reconnect to the group when Swarm rebuilds the parameter panel. */
    bindSettings() {
        this.clear();
        this.imageObserver.disconnect();
        let panel = document.getElementById('input_group_content_promptedit');
        if (!panel) {
            return;
        }
        let params = gen_param_types.filter(p => (p.original_group || p.group)?.id == 'promptedit');
        this.migrateParameterMemory(params);
        this.editSystemPrompt = getRequiredElementById('input_pededitsystemprompt');
        this.generateAfterEdit = getRequiredElementById('input_pedgenerateimageafteredit');
        this.layoutTab(panel);
        this.bindCardParameters(params);
        const model = document.getElementById('input_pedmodel');
        const projector = document.getElementById('input_pedvisionprojector');
        const syncProvider = () => {
            const native = model.value.startsWith('hartsy:');
            document.getElementById('input_pedencodertype').closest('.auto-input').hidden = native;
            projector.closest('.auto-input').hidden = !native;
            const folder = model.value.split(':')[1];
            for (const option of projector.options) {
                option.hidden = option.value != 'Auto' && !option.value.startsWith(`${folder}:`);
            }
            if (projector.selectedOptions[0]?.hidden) {
                projector.value = 'Auto';
                triggerChangeFor(projector);
            }
        };
        model.addEventListener('change', syncProvider, { signal: this.cardBindings.signal });
        // A model refresh can replace the options without changing the selected ID.
        const refreshed = new MutationObserver(syncProvider);
        refreshed.observe(projector, { childList: true });
        this.cardBindings.signal.addEventListener('abort', () => refreshed.disconnect(), { once: true });
        syncProvider();
        document.getElementById('input_pedsuggestionsadditionalinstructions')?.addEventListener('input', this.onSuggestionChange);
        this.encoderOverrides = gen_param_types.filter(p => p.type == 'model' && p.subtype == 'Clip');
        for (let id of ['model', ...this.settings.map(p => p.id), ...this.encoderOverrides.map(p => p.id)]) {
            let suggestionOnly = ['pedsuggestionspreset', 'pedsuggestionssystemprompt', 'pedsuggestionsadditionalinstructions', 'pedsuggestionstypingdelayms', 'pedsuggestionsmaxtokens', 'pedsuggestionsuseimages'].includes(id);
            document.getElementById(`input_${id}`)?.addEventListener('change', suggestionOnly ? this.onSuggestionChange : this.onSettingChange);
            document.getElementById(`input_${id}_toggle`)?.addEventListener('change', this.onSettingChange);
        }
        this.useImages = document.getElementById('input_pedsuggestionsuseimages');
        for (let id of ['alt_prompt_image_area', 'input_initimage', 'input_videoendimage']) {
            let element = document.getElementById(id);
            if (element) {
                this.imageObserver.observe(element, { childList: true, subtree: true, attributeFilter: ['data-filedata'] });
            }
        }
        this.syncGeneration();
    }

    migrateParameterMemory(params) {
        let oldSwitches = {
            pedenablesuggestions: 'group_toggle_promptpredict',
            pededitprocesssubprompts: 'pp_edit_sub_prompts',
            pedautomaticallyapplyedits: 'pp_edit_auto_apply',
            pedsegmentationprocesssubprompts: 'pp_segment_subprompts',
            pedresegmentafterquickdelete: 'pp_resegment_after_delete'
        };
        for (let param of params) {
            let oldKeys = [`lastparam_input_${param.id.replace(/^ped/, 'pp')}`];
            if (param.id.startsWith('pedsuggestions')) {
                oldKeys.push(`lastparam_input_${param.id.replace('pedsuggestions', 'pp')}`);
            }
            else if (oldSwitches[param.id]) {
                oldKeys.push(oldSwitches[param.id]);
            }
            let value = oldKeys.map(key => getCookie(key)).find(Boolean);
            if (!value) {
                continue;
            }
            let input = getRequiredElementById(`input_${param.id}`);
            if (!getCookie(`lastparam_${input.id}`)) {
                if (input.type == 'checkbox') {
                    input.checked = value == 'yes' || value == 'true';
                }
                else if (!input.options || [...input.options].some(option => option.value == value)) {
                    input.value = value;
                }
                triggerChangeFor(input);
            }
            for (let key of oldKeys) {
                deleteCookie(key);
            }
        }
    }

    bindCardParameters(params) {
        // Keep Swarm's inputs in their generated wrappers for preset capture, reset and parameter memory.
        this.cardBindings?.abort();
        this.cardBindings = new AbortController();
        let options = { signal: this.cardBindings.signal };
        let cards = new Map([
            ['pedenablesuggestions', this.suggestions],
            ['pededitinstructions', this.editInstruction],
            ['pedcreatenewprompt', this.createNewPrompt],
            ['pededitprocesssubprompts', this.editSubPrompts],
            ['pedautomaticallyapplyedits', this.editAutoApply],
            ['pedsegmentationprocesssubprompts', this.segmentation.include],
            ['pedresegmentafterquickdelete', this.segmentation.resegmentAfterDelete],
            ['pededitselectioninstructions', null],
            ['pededitsegmentsinstructions', null]
        ]);
        // Do not include unrelated drafts or dialog instructions in prediction requests.
        this.settings = params.filter(param => !cards.has(param.id) && param.id != 'pedsegmentationsystemprompt' && param.id != 'pedgenerateimageafteredit');
        for (let [id, field] of cards) {
            let native = getRequiredElementById(`input_${id}`);
            native.closest('.auto-input').hidden = true;
            if (this.review.dialog.open && this.review.instructionParam?.id === native.id) {
                this.review.instructionParam = native;
            }
            if (!field) {
                continue;
            }
            let property = field.type == 'checkbox' ? 'checked' : 'value';
            field[property] = native[property];
            let sync = (from, to) => {
                if (from[property] !== to[property]) {
                    to[property] = from[property];
                    triggerChangeFor(to);
                }
            };
            field.addEventListener('input', () => sync(field, native), options);
            field.addEventListener('change', () => sync(field, native), options);
            native.addEventListener('change', () => sync(native, field), options);
        }
    }

    layoutTab(panel) {
        if (!panel.querySelector('.pp-section')) {
            let displayNames = {
                pedsuggestionspreset: 'Suggestion Preset',
                pedgenerateimageafteredit: 'Generate image after edit',
                pedsegmentationsystemprompt: 'Segmentation System Prompt',
                pedsuggestionssystemprompt: 'Suggestions System Prompt',
                pedsuggestionsadditionalinstructions: 'Additional Instructions',
                pedsuggestionsmaxtokens: 'Max Tokens',
                pedsuggestionstypingdelayms: 'Typing Delay (ms)',
                pedsuggestionsuseimages: 'Use Images'
            };
            let addCard = title => {
                let section = document.createElement('section');
                section.className = 'pp-section';
                let heading = document.createElement('h6');
                heading.textContent = translate(title);
                section.append(heading);
                panel.append(section);
                return section;
            };
            let addControls = (container, help, ids) => {
                let description = document.createElement('small');
                description.textContent = translate(help);
                container.append(description);
                this.addParameterControls(panel, container, ids, displayNames);
            };
            let options = addCard('Options');
            options.classList.add('pp-options');
            if (!this.toolbar) {
                this.toolbar = createDiv(null, 'pp-prompt-toolbar');
                this.toolbar.innerHTML = `
                    <button type="button" class="basic-button" id="pp_undo" title="Undo a positive prompt change (Ctrl/Cmd+Z)">Undo</button>
                    <button type="button" class="basic-button" id="pp_redo" title="Redo a positive prompt change (Ctrl/Cmd+Shift+Z or Ctrl+Y)">Redo</button>
                    <button type="button" class="basic-button" id="pp_edit_discard" title="Cancel pending edits and segmentation" disabled>Cancel</button>`;
                this.undo = this.toolbar.querySelector('#pp_undo');
                this.redo = this.toolbar.querySelector('#pp_redo');
                this.undo.onclick = () => this.history.move(-1);
                this.redo.onclick = () => this.history.move(1);
                this.editDiscard = this.toolbar.querySelector('#pp_edit_discard');
                this.editDiscard.onclick = () => this.cancelRequests();
            }
            options.append(this.toolbar);
            let parameters = document.createElement('strong');
            parameters.textContent = translate('Parameters');
            options.append(parameters);
            addControls(options, 'Shared model. Segment Prompt uses fixed sampling with Thinking off.',
                ['pedmodel', 'pedencodertype', 'pedvisionprojector', 'pedthinking', 'pedgenerateimageafteredit']);
            let advanced = document.createElement('details');
            advanced.innerHTML = '<summary>Advanced Settings</summary>';
            let controls = createDiv(null, 'pp-sampling');
            this.addParameterControls(panel, controls, ['pedtemperature', 'pedtopk', 'pedtopp', 'pedminp', 'pedrepetitionpenalty'], displayNames);
            advanced.append(controls);
            if (permissions.hasPermission('edit_server_settings')) {
                const settings = document.createElement('button');
                settings.type = 'button';
                settings.className = 'basic-button';
                settings.id = 'pp_native_settings';
                settings.textContent = translate('Native Model Settings...');
                settings.onclick = () => openPromptEditNativeSettings(settings);
                controls.append(settings);
            }
            options.append(advanced);

            let label = document.createElement('label');
            label.className = 'pp-suggestions-toggle';
            let toggle = createSpan(null, 'form-check form-switch');
            toggle.append(this.suggestions);
            label.append(translate('Suggestions'), toggle);
            let suggestions = createDiv('pp_suggestion_settings', 'pp-suggestion-settings');
            this.suggestions.setAttribute('aria-controls', suggestions.id);
            addControls(suggestions, 'Press Tab to accept an inline suggestion or Escape to dismiss. These settings do not affect manual edits.',
                ['pedsuggestionspreset', 'pedsuggestionssystemprompt', 'pedsuggestionsadditionalinstructions', 'pedsuggestionsuseimages', 'pedsuggestionsmaxtokens', 'pedsuggestionstypingdelayms']);
            options.append(label, suggestions);

            let editor = addCard('Edit prompt');
            editor.classList.add('pp-editor');
            addControls(editor, 'Describe a change to the positive prompt or create a new one from instructions.',
                ['pededitsystemprompt']);

            this.segmentation.promptContainer.replaceChildren();
            this.addParameterControls(panel, this.segmentation.promptContainer, ['pedsegmentationsystemprompt'], displayNames);
            this.segmentation.systemPrompt = this.segmentation.promptContainer.querySelector('select');
            panel.append(this.segmentation.card);
        }
        this.buildEditControls(panel.querySelector('.pp-editor'));
    }

    addParameterControls(panel, container, ids, displayNames) {
        for (let id of ids) {
            let control = panel.querySelector(`#input_${id}`);
            let box = control?.closest('.auto-input');
            if (!box) {
                continue;
            }
            let label = box.querySelector('.auto-input-name .translate');
            let registered = label?.dataset.pretranslated || control.dataset.name;
            let name = displayNames[id] || registered?.replace(/^\[PED\] /, '');
            if (name) {
                control.dataset.name = name;
                for (let target of [label, panel.querySelector(`#popover_input_${id} b`)]) {
                    if (target) {
                        target.dataset.pretranslated = name;
                        target.textContent = translate(name);
                    }
                }
            }
            box.dataset.visible_controlled = 'true';
            box.style.display = '';
            container.append(box);
        }
    }

    buildEditControls(section) {
        if (!this.editPanel) {
            this.editPanel = createDiv('pp_edit_panel', 'auto-input prompt-predict-editor');
            this.editPanel.innerHTML = `
                <div class="pp-instruction-heading"><label for="pp_edit_instruction">Edit instructions (Alt+Enter to submit)</label></div>
                <textarea id="pp_edit_instruction" class="auto-text auto-text-block" rows="3" maxlength="8192"
                    placeholder="Describe a new prompt if the positive prompt is empty, or request changes to it."
                    aria-describedby="pp_edit_status"></textarea>
                <div id="pp_reference" class="pp-reference"></div>
                <div class="pp-edit-options">
                    <label title="Generate fresh main text each time. Keep protected tags and sub-prompts unchanged.">
                        <input type="checkbox" id="pp_create_new_prompt" autocomplete="off"> Create new prompt
                    </label>
                    <label title="Also edit each nonempty Swarm section independently, with one extra model pass per section.">
                        <input type="checkbox" id="pp_edit_sub_prompts" autocomplete="off"> Process Sub-Prompts
                    </label>
                    <label title="Skip review for whole-prompt edits. Edit Selection and Edit Segments still require review. Quick Delete always applies immediately.">
                        <input type="checkbox" id="pp_edit_auto_apply" autocomplete="off"> Automatically apply edits
                    </label>
                </div>
                <div class="pp-prompt-toolbar">
                    <button type="button" class="basic-button" id="pp_edit_submit">Edit Prompt</button>
                </div>
                <span id="pp_edit_status" role="status" aria-live="polite"></span>`;
            this.editInstruction = this.editPanel.querySelector('#pp_edit_instruction');
            this.createNewPrompt = this.editPanel.querySelector('#pp_create_new_prompt');
            this.createNewPrompt.addEventListener('change', () => this.updateEditControls());
            this.editSubPrompts = this.editPanel.querySelector('#pp_edit_sub_prompts');
            this.editAutoApply = this.editPanel.querySelector('#pp_edit_auto_apply');
            this.editSubmit = this.editPanel.querySelector('#pp_edit_submit');
            this.review = new PromptEditReview(this);
            this.favorites = new InstructionFavorites(this.editInstruction, this.review.instruction);
            this.editStatus = this.editPanel.querySelector('#pp_edit_status');
            this.reference = this.bindReferenceImage(this.editPanel.querySelector('#pp_reference'), this.editInstruction, () => this.updateEditControls());
            this.editInstruction.addEventListener('input', () => this.updateEditControls());
            window.addEventListener('keydown', e => {
                if ((e.target != this.editInstruction && e.target != this.review.instruction) || document.activeElement != e.target
                    || e.key != 'Enter' || !e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.isComposing) {
                    return;
                }
                e.preventDefault();
                e.stopImmediatePropagation();
                if (!e.repeat) {
                    (e.target == this.editInstruction ? this.editSubmit : this.review.submit).click();
                }
            }, true);
            this.editSubmit.addEventListener('click', () => this.submitPromptEdit());
        }
        section.append(this.editPanel);
        this.history.update();
        this.updateEditControls();
    }

    resizeReferenceImage(image, type) {
        const maxPixels = 1_000_000;
        let { naturalWidth: width, naturalHeight: height } = image;
        if (width * height <= maxPixels) {
            return image.src;
        }
        let scale = Math.sqrt(maxPixels / (width * height));
        let canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(width * scale));
        canvas.height = Math.max(1, Math.floor(height * scale));
        let context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not create a canvas for the reference image.');
        }
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let data = canvas.toDataURL(type, 0.95);
        if (data === 'data:,') {
            throw new Error('Could not encode the resized reference image.');
        }
        return data;
    }

    bindReferenceImage(container, instruction, onChange) {
        container.innerHTML = `
            <input type="file" id="${container.id}_file" accept="image/jpeg,image/png,image/webp" multiple hidden>
            <fieldset class="pp-reference-gallery" aria-label="Ordered reference images"></fieldset>
            <button type="button" id="${container.id}_drop" class="basic-button pp-reference-drop">
                <span>Drop images, paste into instructions, or click to browse (vision model required)</span>
            </button>
            <button type="button" class="basic-button" id="${container.id}_remove" hidden>Clear references</button>`;
        let file = container.querySelector('input');
        let drop = container.querySelector('.pp-reference-drop');
        let remove = container.querySelector(`#${container.id}_remove`);
        let gallery = container.querySelector('fieldset');
        let label = drop.querySelector('span');
        let placeholder = label.textContent;
        let dragDepth = 0;
        let replaceIndex = -1;
        let dragged = null;
        let reference = { container, drop, remove, gallery, reader: null, images: [] };
        let browse = (index = -1) => {
            replaceIndex = index;
            file.multiple = index < 0;
            file.click();
        };
        let change = images => {
            reference.set(images);
            onChange();
        };
        let move = (from, to) => {
            if (from === to || gallery.disabled) {
                return;
            }
            let images = [...reference.images];
            images.splice(to, 0, ...images.splice(from, 1));
            change(images);
        };
        reference.set = (images = []) => {
            dragDepth = 0;
            dragged = null;
            drop.classList.remove('pp-dragover');
            if (reference.reader) {
                reference.reader.abort();
                drop.disabled = false;
            }
            reference.reader = null;
            reference.images = images;
            gallery.disabled = drop.disabled;
            gallery.replaceChildren();
            images.forEach((image, index) => {
                let card = document.createElement('div');
                let number = `Image ${index + 1}`;
                card.innerHTML = `<strong>${number}</strong><img draggable="false"><span></span>`;
                card.querySelector('img').src = image.data;
                card.querySelector('img').alt = number;
                card.querySelector('span').textContent = card.title = image.name;
                card.draggable = true;
                card.ondragstart = e => {
                    if (gallery.disabled) {
                        e.preventDefault();
                        return;
                    }
                    dragged = index;
                    e.dataTransfer.setData('application/x-promptedit-reference', String(index));
                    e.dataTransfer.effectAllowed = 'move';
                };
                card.ondragend = () => dragged = null;
                card.ondragover = e => {
                    if (dragged !== null && !gallery.disabled) {
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'move';
                    }
                };
                card.ondrop = e => {
                    if (dragged !== null) {
                        e.preventDefault();
                        e.stopPropagation();
                        move(dragged, index);
                    }
                };
                let action = (text, title, click, disabled = false) => {
                    let button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'basic-button';
                    button.textContent = text;
                    button.title = `${title} ${number}`;
                    button.setAttribute('aria-label', button.title);
                    button.disabled = disabled;
                    button.onclick = click;
                    card.append(button);
                };
                action('←', 'Move earlier:', () => move(index, index - 1), index === 0);
                action('→', 'Move later:', () => move(index, index + 1), index === images.length - 1);
                action('Replace', 'Replace', () => browse(index));
                action('Remove', 'Remove', () => change(images.filter((_, i) => i !== index)));
                gallery.append(card);
            });
            remove.hidden = !images.length;
            label.textContent = images.length ? 'Add images · Refer to Image 1, Image 2, etc. in your instructions' : placeholder;
            file.value = '';
        };
        let load = async (files, index = -1) => {
            if (drop.disabled || reference.reader || !files.length) {
                return;
            }
            let batch = Array.from(files);
            file.value = '';
            if (batch.some(image => !['image/jpeg', 'image/png', 'image/webp'].includes(image.type))) {
                showError('Choose JPEG, PNG or WebP reference images.');
                return;
            }
            if (reference.images.length + batch.length - (index < 0 ? 0 : 1) > 50) {
                showError('Choose up to 50 reference images.');
                return;
            }
            let images = [...reference.images];
            let reader = reference.reader = new FileReader();
            gallery.disabled = drop.disabled = true;
            remove.hidden = false;
            onChange();
            try {
                for (let [i, image] of batch.entries()) {
                    label.textContent = `Loading reference ${i + 1} of ${batch.length}...`;
                    let preview = new Image();
                    preview.src = await new Promise((resolve, reject) => {
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = reader.onabort = reject;
                        reader.readAsDataURL(image);
                    });
                    await preview.decode();
                    if (reader !== reference.reader) {
                        return;
                    }
                    images[index < 0 ? images.length : index] = { data: this.resizeReferenceImage(preview, image.type), name: image.name };
                }
            }
            catch (error) {
                if (reader === reference.reader) {
                    change(reference.images);
                    showError('Could not read or resize the reference image.');
                }
                return;
            }
            change(images);
        };
        remove.addEventListener('click', () => {
            reference.set();
            onChange();
        });
        drop.addEventListener('click', () => browse());
        let paste = e => {
            if (e.clipboardData?.files.length && !container.hidden) {
                e.preventDefault();
                e.stopPropagation();
                load(e.clipboardData.files);
            }
        };
        drop.addEventListener('paste', paste);
        instruction.addEventListener('paste', paste);
        file.addEventListener('change', () => {
            if (file.files.length) {
                load(file.files, replaceIndex);
            }
        });
        let dragOver = e => {
            e.preventDefault();
            e.stopPropagation();
            let ready = !drop.disabled && Array.from(e.dataTransfer.types).includes('Files');
            e.dataTransfer.dropEffect = ready ? 'copy' : 'none';
            drop.classList.toggle('pp-dragover', ready);
        };
        drop.addEventListener('dragenter', e => {
            dragDepth++;
            dragOver(e);
        });
        drop.addEventListener('dragover', dragOver);
        drop.addEventListener('dragleave', e => {
            e.preventDefault();
            e.stopPropagation();
            dragDepth = Math.max(0, dragDepth - 1);
            if (!dragDepth) {
                drop.classList.remove('pp-dragover');
            }
        });
        drop.addEventListener('drop', e => {
            e.preventDefault();
            e.stopPropagation();
            dragDepth = 0;
            drop.classList.remove('pp-dragover');
            load(e.dataTransfer.files);
        });
        return reference;
    }

    applyPromptEdit() {
        if (!this.promptEditIsCurrent() || this.promptEdit.completion == null) {
            this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            return;
        }
        let { completion, selection, quickDelete } = this.promptEdit;
        this.discardPromptEdit('Edited prompt applied.', true);
        this.replacePrompt(completion, selection?.start ?? 0, selection?.end ?? this.box.value.length, selection);
        if (this.generateAfterEdit.checked) {
            mainGenHandler.doGenerate();
        }
        if (quickDelete) {
            if (this.segmentation.resegmentAfterDelete.checked && this.box.value.trim()) {
                this.segmentation.start(true);
            }
            else {
                this.segmentation.status.textContent = 'Quick Delete applied. Use Undo to restore the original prompt.';
            }
        }
        this.nextPromptEdit();
    }

    replacePrompt(text, start, end, selection) {
        this.clear();
        this.history.record();
        this.box.setRangeText(text, start, end, 'end');
        this.history.record();
        if (selection) {
            this.segmentation.replace(selection);
        }
        triggerChangeFor(this.box);
    }

    get describingImage() {
        return this.editSystemPrompt.value == 'Image-to-Text';
    }

    updateEditControls() {
        this.segmentation.update();
        if (!this.editPanel) {
            return;
        }
        this.updateQueueTotals();
        this.createNewPrompt.disabled = this.describingImage;
        this.editSubPrompts.disabled = this.describingImage || this.createNewPrompt.checked;
        let creating = this.createNewPrompt.checked || !this.box.value.trim();
        let action = this.describingImage ? 'Describe Image' : creating ? 'Generate Prompt' : 'Edit Prompt';
        if (this.promptEdit || num_waiting_gens > 0) {
            action = `Queue: ${action}`;
        }
        if (this.editSubmit.textContent !== action) {
            this.editSubmit.textContent = action;
        }
        setPromptEditBusy(this.editStatus, !!(this.promptEdit?.pending || this.promptEdit?.running));
        let ready = this.reference.images.length || (!this.describingImage && this.editInstruction.value.trim());
        this.editSubmit.disabled = !!this.promptEdit?.segments || !!this.promptEdit?.selection || !!this.reference.reader || !ready;
        this.editInstruction.placeholder = this.describingImage
            ? 'Add a reference image. Optional: specify details to focus on.'
            : this.reference.images.length ? 'Optional: add instructions, or use the system prompt and reference images.'
            : creating ? 'Describe the new prompt to create.' : 'Describe the changes to make.';
    }

    // Only change the display: Swarm's image counters gate suggestions and image scheduling.
    updateQueueTotals() {
        const edit = this.promptEdit;
        const whole = edit && !edit.selection && !edit.segments;
        const pending = this.editQueue.length + (whole && edit.pending ? 1 : 0);
        const total = pending + (whole && edit.running ? 1 : 0);
        // Swarm's normal idle refresh can take a minute. Poll for image completion
        // and the backend's own running count, which already includes active edits.
        if (whole && (edit.running || edit.pending)) {
            this.queuePoll ??= setInterval(reviseStatusBar, 2000);
        }
        else if (this.queuePoll) {
            clearInterval(this.queuePoll);
            this.queuePoll = null;
        }
        if (!total) {
            if (this.queueDisplay) {
                this.queueDisplay = null;
                updateGenCount();
            }
            return;
        }
        const current = num_waiting_gens + total;
        const queued = num_backends_waiting + pending;
        const counts = currentGenString(current, num_models_loading, num_live_gens, queued);
        if (this.queueDisplay?.counts === counts && this.queueDisplay.node === this.jobs.firstChild) {
            return;
        }
        const suffix = this.jobs.lastChild?.nodeType === Node.TEXT_NODE ? this.jobs.lastChild.textContent : '';
        this.jobs.innerHTML = counts;
        this.jobs.append(suffix.includes('...') ? suffix.trimStart() : '...');
        this.queueDisplay = { counts, node: this.jobs.firstChild };
        const max = Math.max(current, num_models_loading, num_live_gens, queued);
        setPageTitle(`(${max} ${generatingText.get()}) ${curAutoTitle}`);
    }

    sendManualRequest(job, input, success, failure) {
        job.requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
        genericRequest('PromptPredictComplete', { ...input, requestId: job.requestId }, data => {
            delete job.requestId;
            success(data);
        }, 0, error => {
            delete job.requestId;
            failure(error);
        });
    }

    cancelRequest(job) {
        if (job?.requestId) {
            genericRequest('PromptPredictCancel', { requestId: job.requestId }, () => {}, 0, showError);
        }
    }

    cancelEdit() {
        this.cancelRequest(this.promptEdit);
        this.discardPromptEdit('Prompt edit cancelled.', true);
        this.nextPromptEdit();
    }

    cancelRequests() {
        this.editQueue.length = 0;
        if (this.segmentation.job || this.segmentation.waitingAfterDelete) {
            this.segmentation.cancel();
        }
        if (this.promptEdit) {
            this.cancelEdit();
        }
    }

    discardPromptEdit(message, keepQueue = false) {
        if (!keepQueue) {
            this.editQueue.length = 0;
        }
        if (this.promptEdit) {
            clearTimeout(this.promptEdit.retryTimer);
            if (this.promptEdit.quickDelete) {
                this.segmentation.status.textContent = message;
            }
            this.promptEdit = null;
            this.review.close();
            this.editStatus.textContent = message;
        }
        this.updateEditControls();
    }

    promptEditIsCurrent() {
        return this.promptEdit && this.editPanel.isConnected
            && this.promptEdit.original == this.box.value;
    }

    reportEditError(error) {
        if (this.review?.dialog.open && this.promptEdit) {
            this.promptEdit.running = this.promptEdit.pending = false;
            this.editStatus.textContent = error;
            this.updateEditControls();
            this.review.render(this.promptEdit, error);
            return;
        }
        this.discardPromptEdit(error, true);
        this.editStatus.textContent = error;
        showError(error);
        this.nextPromptEdit();
    }

    submitReview() {
        let edit = this.promptEdit;
        if (!this.promptEditIsCurrent()) {
            this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            return;
        }
        if (edit.selection || edit.segments) {
            edit.instruction = this.review.instruction.value.trim();
            if (!edit.instruction && edit.segments?.some(s => s.removed)) {
                edit.instruction = 'Smooth out the remaining text. Repair grammar, punctuation and transitions without adding new details.';
            }
            if (!edit.instruction) {
                return;
            }
        }
        edit.pending = true;
        edit.completion = null;
        this.review.render(edit, edit.segments ? 'Rewriting segments...' : edit.selection ? 'Editing selection...' : 'Regenerating prompt...');
        this.queuePromptEdit();
    }

    submitPromptEdit() {
        if (!this.editPanel.isConnected || this.editSubmit.disabled) {
            return;
        }
        let instruction = this.editInstruction.value.trim();
        if ((!instruction && !this.reference.images.length) || instruction.length > 8192 || this.box.value.length > 8192) {
            showError('Enter instructions or add a reference image. The prompt and instructions can each contain up to 8192 characters.');
            return;
        }
        const input = this.predictionInput(showError);
        if (!input) {
            return;
        }
        this.editQueue.push({ input, images: this.reference.images, instruction, pending: true, createNew: this.createNewPrompt.checked && !this.describingImage,
            autoApply: this.editAutoApply.checked, processSubPrompts: this.editSubPrompts.checked });
        this.nextPromptEdit();
    }

    nextPromptEdit() {
        if (!this.editQueue.length) {
            return;
        }
        if (this.promptEdit) {
            this.updateEditControls();
            return;
        }
        this.clear();
        this.promptEdit = this.editQueue.shift();
        this.promptEdit.original = this.box.value;
        this.editStatus.textContent = num_waiting_gens ? 'Waiting for image generation...' : 'Waiting for the current request...';
        this.updateEditControls();
        this.request();
    }

    promptTags(value) {
        let tags = [];
        let depth = 0, start = 0;
        for (let i = 0; i < value.length; i++) {
            if (value[i] == '<' && depth++ == 0) {
                start = i;
            }
            else if (value[i] == '>' && depth && --depth == 0) {
                tags.push(value.slice(start, i + 1));
            }
        }
        return depth ? null : JSON.stringify(tags);
    }

    proposalError(edit, text, allowEmpty) {
        let original = edit.original;
        let replaced = edit.selection ? edit.selection.end - edit.selection.start : original.length;
        if ((!text.trim() && !(allowEmpty && text === '')) || original.length - replaced + text.length > 8192
            || (edit.selection ? /[<>]/.test(text) : this.promptTags(text) != this.promptTags(original))) {
            return 'The edited prompt is empty, exceeds 8192 characters, or changes prompt tags. Try different edit instructions.';
        }
        return '';
    }

    queuePromptEdit() {
        const input = this.predictionInput(error => this.reportEditError(error));
        if (input) {
            this.promptEdit.input = input;
            this.request();
        }
    }

    requestPromptEdit() {
        let edit = this.promptEdit;
        if (!this.promptEditIsCurrent()) {
            this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            return;
        }
        let input = edit.input;
        let images = edit.selection ? this.review.reference.images : edit.images ?? [];
        if (images.length > 1 && input.pedmodel.startsWith('hartsy:')) {
            this.reportEditError('Native GGUF vision accepts one reference image. Remove extra images or select a ComfyUI encoder.');
            return;
        }
        input.pedsuggestionsuseimages = images.length > 0;
        if (images.length) {
            input.promptimages = images.map(image => image.data);
        }
        else {
            delete input.promptimages;
        }
        let describing = !edit.selection && !edit.segments && input.pededitsystemprompt === 'Image-to-Text';
        if (describing && !images.length) {
            this.reportEditError('Image-to-Text requires a reference image.');
            return;
        }
        edit.pending = false;
        edit.running = true;
        this.busy = true;
        this.updateEditControls();
        this.editStatus.textContent = edit.quickDelete ? `Removing ${edit.segments.length === 1 ? 'one phrase' : `${edit.segments.length} phrases`} and cleaning up...`
            : edit.segments ? 'Rewriting segments...' : edit.selection ? 'Editing selection...'
            : describing ? 'Describing image...' : edit.createNew || !edit.original.trim() ? 'Creating prompt...' : 'Editing prompt...';
        if (edit.quickDelete) {
            this.segmentation.status.textContent = this.editStatus.textContent;
        }
        let context = edit.selection || ((describing || edit.createNew) && !edit.original.includes('<')) ? '' : edit.original;
        if (edit.segments) {
            input.editsegments = edit.segments;
        }
        else if (edit.createNew) {
            input.pedcreatenewprompt = true;
        }
        else if (!edit.selection && !describing && edit.processSubPrompts) {
            input.processSubPrompts = true;
        }
        let original = edit.original;
        if (edit.selection) {
            let { start, end } = edit.selection;
            original = edit.original.slice(start, end);
            input.selected = original;
        }
        this.sendManualRequest(edit, { ...input, context, editInstruction: edit.instruction, editing: true }, data => {
            this.busy = false;
            edit.running = false;
            this.syncGeneration();
            if (this.promptEdit == edit && this.promptEditIsCurrent()) {
                if (data.generation_active) {
                    edit.pending = true;
                    this.editStatus.textContent = 'Waiting for image generation...';
                    edit.retryTimer = setTimeout(() => {
                        edit.retryTimer = null;
                        this.request();
                    }, 1000);
                    reviseStatusBar();
                }
                else if (data.interrupted) {
                    this.retryOrDismiss('Prompt editing interrupted. Submit again to retry.');
                }
                else {
                    let text = data.completion?.trim();
                    if (text && !edit.selection && original.includes('<')) {
                        text = data.completion;
                    }
                    if (text && edit.selection) {
                        text = original.match(/^\s*/)[0] + text + original.match(/\s*$/)[0];
                    }
                    let cleared = edit.segments?.some(s => s.removed) && data.cleared === true && text === '';
                    let error = this.proposalError(edit, text ?? '', cleared);
                    if (error) {
                        this.reportEditError(error);
                    }
                    else if (text.trim() == original.trim()) {
                        this.retryOrDismiss(edit.selection
                            ? 'No changes: the model returned the original selection. Try again or specify what to replace and what to use instead.'
                            : 'No changes returned. Try different edit instructions.');
                    }
                    else {
                        edit.completion = text;
                        if (edit.quickDelete || edit.autoApply) {
                            this.applyPromptEdit();
                        }
                        else {
                            this.editStatus.textContent = 'Review the proposed changes.';
                            this.review.addCandidate(edit);
                            this.updateEditControls();
                        }
                    }
                }
            }
            else if (this.promptEdit == edit) {
                this.discardPromptEdit('Prompt edit is no longer current. Submit again.');
            }
            this.request();
        }, error => {
            this.busy = false;
            this.syncGeneration();
            if (this.promptEdit == edit && this.promptEditIsCurrent()) {
                this.reportEditError(error);
            }
            this.request();
        });
    }

    retryOrDismiss(message) {
        if (this.review.dialog.open) {
            this.editStatus.textContent = message;
            this.review.render(this.promptEdit, message);
            this.updateEditControls();
        }
        else {
            this.discardPromptEdit(message, true);
            this.nextPromptEdit();
        }
    }

    get enabled() {
        return this.suggestions.isConnected && this.suggestions.checked;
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
        const edit = this.promptEdit;
        if (num_waiting_gens > 0 && (edit?.selection || edit?.segments)) {
            this.discardPromptEdit('Prompt editing paused during image generation. Submit again when it finishes.');
        }
        else if (num_waiting_gens > 0 && edit?.pending) {
            clearTimeout(edit.retryTimer);
            edit.retryTimer = null;
            this.editStatus.textContent = 'Waiting for image generation...';
        }
        else if (!this.busy && edit?.pending && edit.input && !edit.retryTimer) {
            this.requestPromptEdit();
        }
        this.updateEditControls();
        if (this.segmentation.waitingAfterDelete && num_waiting_gens === 0) {
            this.segmentation.start(true);
        }
        if ((!this.enabled && this.box.selectionStart == this.box.selectionEnd) || document.activeElement != this.box) {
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
        if (!this.editPanel?.isConnected || (!this.enabled && this.start == this.end)
            || this.composing || this.promptEdit || document.activeElement != this.box) {
            return;
        }
        if (num_waiting_gens > 0) {
            this.pauseForGeneration();
            return;
        }
        if (this.original.length > 8192) {
            this.showPreview('Suggestions paused: prompt exceeds 8192 characters.', true);
            return;
        }
        let selected = this.original.slice(this.start, this.end);
        if (/<[^>]*$/.test(this.original.slice(0, this.start)) || /[<>]/.test(selected)) {
            return;
        }
        if (selected) {
            if (selected.trim() && !promptTabComplete.popover) {
                this.showPreview('Edit Selection');
            }
            return;
        }
        this.timer = setTimeout(() => {
            this.pending = true;
            this.request();
        }, Number(getRequiredElementById('input_pedsuggestionstypingdelayms').value));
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
        if (!input.pedmodel || input.pedmodel == '(None)' || input.pedmodel == 'default') {
            input.pedmodel = 'default';
            input.model = document.getElementById('input_model')?.value;
            if (!input.model) {
                onError('Select a diffusion model or choose a separate Prompt Edit encoder.');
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
        return input;
    }

    /** Send only prediction controls, the plain prompt and explicitly enabled image context. */
    request() {
        this.syncGeneration();
        if (this.busy || this.promptEdit?.pending) {
            return;
        }
        if (this.segmentation.job) {
            this.segmentation.request();
            return;
        }
        if (!this.pending || !this.eligible()) {
            return;
        }
        this.pending = false;
        let before = this.original.slice(0, this.start);
        let after = this.original.slice(this.end);
        let context = before.replace(/<[^>]*>/g, ' ');
        let following = after.replace(/<[^>]*>/g, ' ');
        if (!context.trim() && !following.trim()) {
            return;
        }
        let input = this.predictionInput(error => this.fail(error));
        if (!input) {
            return;
        }
        if (input.pedsuggestionsuseimages === true) {
            this.addImageContext(input);
        }
        input.context = context;
        input.selected = '';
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
                if (ending) {
                    text = this.trimUpcomingText(text, ending);
                }
                if (text && text != prefix && text != ending && !/[<>]/.test(text)) {
                    let left = !before || /[\s([{]$/.test(before) || /^[,.;:!?)]/.test(text) ? '' : ' ';
                    let right = !after || /^[\s,.;:!?)\]}]/.test(after) ? '' : ' ';
                    this.suffix = left + text + right;
                    this.render();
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
    alignMirror(mirror) {
        let box = this.box;
        let style = getComputedStyle(box);
        for (let key of ['font', 'lineHeight', 'letterSpacing', 'wordSpacing', 'padding', 'whiteSpace', 'overflowWrap', 'wordBreak', 'tabSize', 'direction', 'textAlign']) {
            mirror.style[key] = style[key];
        }
        Object.assign(mirror.style, {
            left: `${box.offsetLeft + box.clientLeft}px`, top: `${box.offsetTop + box.clientTop}px`,
            width: `${box.clientWidth}px`, height: `${box.clientHeight}px`
        });
    }

    render() {
        this.segmentation.render();
        if (!this.suffix) {
            return;
        }
        if (this.start != this.original.length) {
            this.showPreview(`Tab to insert: ${this.suffix}`);
            return;
        }
        let box = this.box;
        let ghost = this.ghost;
        this.alignMirror(ghost);
        ghost.style.color = getComputedStyle(box).color;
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
        this.suggestions.click();
    }

    /** Applies only a visible suggestion for exactly the text and caret it was generated for. */
    accept() {
        this.syncGeneration();
        if (!this.suffix || (this.preview.hidden && this.ghost.hidden) || !this.eligible()) {
            return false;
        }
        this.replacePrompt(this.suffix, this.start, this.end);
        return true;
    }
}

sessionReadyCallbacks.push(() => new PromptEditor());
