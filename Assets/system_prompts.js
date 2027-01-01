class InstructionFavorites {
    constructor(...fields) {
        // Swarm intercepts selects on document capture and puts its menu behind native dialogs.
        for (const type of ['mousedown', 'mouseup', 'click']) {
            window.addEventListener(type, event => {
                if (event.target instanceof HTMLSelectElement && event.target.matches('.pp-favorite-picker, #pp_native select')) {
                    event.stopPropagation();
                }
            }, true);
        }
        this.pickers = fields.map(field => {
            const picker = document.createElement('select');
            picker.className = 'auto-dropdown pp-favorite-picker';
            picker.setAttribute('aria-label', translate('Instruction favorites'));
            picker.add(new Option(translate('Favorites'), ''));
            picker.disabled = true;
            field.previousElementSibling.append(picker);
            picker.onchange = () => {
                const action = picker.selectedOptions[0].dataset.action;
                const name = picker.value;
                picker.selectedIndex = 0;
                if (action === 'manage') {
                    this.manage(field.value);
                }
                else if (action === 'retry') {
                    this.load();
                }
                else if (name) {
                    field.value = this.entries[name];
                    triggerChangeFor(field);
                    field.focus();
                }
            };
            return picker;
        });
        this.load();
    }

    load() {
        for (const picker of this.pickers) {
            picker.disabled = true;
        }
        genericRequest('PromptPredictListFavorites', {}, data => this.populate(data.favorites), 0, error => {
            for (const picker of this.pickers) {
                picker.options.length = 1;
                const retry = new Option(translate('Retry loading favorites'), '');
                retry.dataset.action = 'retry';
                picker.add(retry);
                picker.disabled = false;
            }
            showError(error);
        });
    }

    populate(entries) {
        this.entries = entries;
        for (const picker of this.pickers) {
            picker.options.length = 1;
            if (permissions.hasPermission('prompt_predict_edit_presets')) {
                const manage = new Option(translate('Save or manage favorites...'), '');
                manage.dataset.action = 'manage';
                picker.add(manage);
            }
            for (const [name, text] of Object.entries(entries)) {
                const option = new Option(name, name);
                option.title = text;
                picker.add(option);
            }
            picker.disabled = picker.options.length === 1;
        }
    }

    manage(draft) {
        const dialog = document.createElement('dialog');
        dialog.id = 'pp_favorites';
        dialog.setAttribute('aria-labelledby', 'pp_favorites_title');
        dialog.innerHTML = `
            <form>
                <h5 id="pp_favorites_title">Instruction favorites</h5>
                <select class="pp-favorite-picker" aria-label="Favorite to edit"><option value="">New favorite from current instructions</option></select>
                <label>Name<input required maxlength="100" autocomplete="off"></label>
                <label>Instructions<textarea required rows="6" maxlength="8192"></textarea></label>
                <div role="alert"></div>
                <div class="pp-prompt-toolbar">
                    <button type="button" class="basic-button" disabled>Delete</button>
                    <button type="submit" class="basic-button">Save</button>
                    <button type="button" class="basic-button">Cancel</button>
                </div>
            </form>`;
        const list = dialog.querySelector('select');
        const name = dialog.querySelector('input');
        const text = dialog.querySelector('textarea');
        const error = dialog.querySelector('[role=alert]');
        const [remove, save, cancel] = dialog.querySelectorAll('button');
        for (const key of Object.keys(this.entries)) {
            list.add(new Option(key, key));
        }
        text.value = draft;
        list.onchange = () => {
            name.value = list.value;
            text.value = list.value ? this.entries[list.value] : draft;
            remove.disabled = !list.value;
            error.textContent = '';
        };
        const submit = (api, input) => {
            list.disabled = name.disabled = text.disabled = remove.disabled = save.disabled = cancel.disabled = true;
            dialog.oncancel = event => event.preventDefault();
            genericRequest(api, input, data => {
                this.populate(data.favorites);
                dialog.close();
            }, 0, message => {
                dialog.oncancel = null;
                list.disabled = name.disabled = text.disabled = save.disabled = cancel.disabled = false;
                remove.disabled = !list.value;
                error.textContent = message;
            });
        };
        dialog.querySelector('form').onsubmit = event => {
            event.preventDefault();
            submit('PromptPredictSaveFavorite', { name: name.value.trim(), text: text.value, oldName: list.value });
        };
        remove.onclick = () => {
            if (confirm(`Delete instruction favorite "${list.value}"?`)) {
                submit('PromptPredictDeleteFavorite', { name: list.value });
            }
        };
        cancel.onclick = () => dialog.close();
        dialog.onclose = () => dialog.remove();
        document.body.append(dialog);
        dialog.showModal();
        name.focus();
    }
}

class PromptLibraryEditor {
    constructor(kind, scope = 'suggestions') {
        this.presets = kind == 'Preset';
        let editing = scope == 'edit';
        let segmenting = scope == 'segmentation';
        this.library = editing ? { editing: true } : segmenting ? { segmenting: true } : {};
        this.title = this.presets ? 'Suggestion Presets' : editing ? 'Edit System Prompts'
            : segmenting ? 'Segmentation System Prompts' : 'Suggestions System Prompts';
        this.kind = kind;
        this.key = this.presets ? 'presets' : 'prompts';
        this.prefix = this.presets ? 'pp_preset' : scope == 'suggestions' ? 'pp_prompt' : `pp_${scope}_prompt`;
        this.dropdownId = this.presets ? 'input_pedsuggestionspreset' : `input_ped${scope}systemprompt`;
        this.builtins = this.presets ? ['Short', 'Medium', 'Long'] : [];
        postParamBuildSteps.push(() => this.attach());
    }

    attach() {
        let dropdown = document.getElementById(this.dropdownId);
        if (!dropdown || document.getElementById(`${this.prefix}_edit`)) {
            return;
        }
        if (this.presets) {
            this.bindPresets(dropdown);
        }
        let edit = document.createElement('button');
        edit.id = `${this.prefix}_edit`;
        edit.type = 'button';
        edit.className = 'basic-button';
        edit.textContent = 'Edit';
        edit.disabled = !permissions.hasPermission(this.presets ? 'prompt_predict_edit_presets' : 'prompt_predict_edit_system_prompts');
        if (edit.disabled) {
            edit.title = `You do not have permission to edit ${this.presets ? 'presets' : 'system prompts'}.`;
        }
        edit.addEventListener('click', () => {
            genericRequest(`PromptPredictList${this.kind}s`, { ...this.library }, data => {
                if (!this.presets) {
                    this.builtins = data.builtins;
                }
                if (!this.modal) {
                    this.build();
                }
                this.load(data[this.key], dropdown.value);
                $(this.modal).modal('show');
            }, 0, error => this.reportError(error));
        });
        dropdown.after(edit);
    }

    bindPresets(dropdown) {
        let tokens = getRequiredElementById('input_pedsuggestionsmaxtokens');
        let instructions = getRequiredElementById('input_pedsuggestionsadditionalinstructions');
        let lengths = new Map([
            ['Short', 'Use just a few descriptive words.'],
            ['Medium', 'Use one short descriptive phrase.'],
            ['Long', 'Use several connected descriptive phrases with specific visual details on one line.']
        ]);
        let matches = values => Number(tokens.value) == values.ppmaxtokens;
        let apply = (initial = false) => {
            let values = this.entries?.[dropdown.value];
            if (lengths.has(dropdown.value) && (!initial || !instructions.value)) {
                let lines = instructions.value.split('\n');
                if ([...lengths.values()].includes(lines[0])) {
                    lines.shift();
                }
                let next = lengths.get(dropdown.value) + (lines.join('\n') ? `\n${lines.join('\n')}` : '');
                if (next != instructions.value) {
                    instructions.value = next;
                    triggerChangeFor(instructions);
                }
            }
            if (!values || dropdown.value == 'Custom' || matches(values)) {
                return;
            }
            tokens.value = values.ppmaxtokens;
            triggerChangeFor(tokens);
        };
        dropdown.addEventListener('change', () => apply());
        let manual = () => {
            if (dropdown.value != 'Custom' && !matches(this.entries?.[dropdown.value] ?? {})) {
                dropdown.value = 'Custom';
                triggerChangeFor(dropdown);
            }
        };
        tokens.addEventListener('input', manual);
        tokens.addEventListener('change', manual);
        genericRequest('PromptPredictListPresets', {}, data => {
            if (!dropdown.isConnected) {
                return;
            }
            this.entries = data.presets;
            // Preserve numeric settings remembered before the dropdown existed.
            if (dropdown.value == 'Medium' && !getCookie('lastparam_input_pedsuggestionspreset')
                && getCookie('lastparam_input_pedsuggestionsmaxtokens') && !matches(this.entries.Medium)) {
                dropdown.value = Object.keys(this.entries).find(name => matches(this.entries[name])) ?? 'Custom';
                triggerChangeFor(dropdown);
            }
            else {
                apply(true);
            }
        }, 0, error => this.reportError(error));
    }

    reportError(error) {
        showError(error);
    }

    build() {
        this.modal = document.createElement('div');
        let id = this.prefix;
        let title = this.title;
        this.modal.id = `${id}_modal`;
        this.modal.className = this.presets ? 'modal' : 'modal pp-system-prompt-modal';
        this.modal.tabIndex = -1;
        this.modal.setAttribute('aria-labelledby', `${id}_title`);
        this.modal.innerHTML = `
            <div class="modal-dialog">
                <div class="modal-content">
                    <div class="modal-header">
                        <h5 class="modal-title" id="${id}_title">Prompt Edit: ${title}</h5>
                    </div>
                    <div class="modal-body">
                        <div class="pp-prompt-toolbar">
                            <select class="auto-dropdown" aria-label="Saved ${title}"></select>
                            <button type="button" class="basic-button" id="${id}_new">New</button>
                            <input class="auto-text" placeholder="Name" aria-label="Name" autocomplete="off">
                        </div>
                        ${this.presets ? `
                            <p>These values apply only to suggestions. Choose Custom to use the global Temperature and Top P.</p>
                            <label>Max Tokens <input class="auto-text" name="ppmaxtokens" type="number" min="1" max="512" required></label>
                            <label>Temperature <input class="auto-text" name="pptemperature" type="number" min="0.01" max="2" step="0.01" required></label>
                            <label>Top P <input class="auto-text" name="pptopp" type="number" min="0" max="1" step="0.01" required></label>`
                            : '<textarea class="auto-text auto-text-block" aria-label="System prompt" placeholder="System prompt..." maxlength="8192"></textarea>'}
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="basic-button btn btn-primary" id="${id}_save">Save</button>
                        <button type="button" class="basic-button btn btn-secondary" id="${id}_delete"></button>
                        <button type="button" class="basic-button btn btn-secondary" id="${id}_close">Close</button>
                    </div>
                </div>
            </div>`;
        document.body.append(this.modal);
        this.list = this.modal.querySelector('select');
        this.name = this.modal.querySelector('input');
        this.inputs = this.modal.querySelectorAll('textarea, input[type=number]');
        this.remove = this.modal.querySelector(`#${id}_delete`);
        this.list.addEventListener('change', () => {
            if (this.canDiscard()) {
                this.select(this.list.value);
            }
            else {
                this.list.value = this.selected;
            }
        });
        this.modal.querySelector(`#${id}_new`).onclick = () => {
            if (this.canDiscard()) {
                this.select('');
                this.name.focus();
            }
        };
        this.save = this.modal.querySelector(`#${id}_save`);
        this.save.onclick = () => {
            if (this.name.readOnly) {
                let text = this.entries[this.selected];
                this.select('');
                this.inputs[0].value = text;
                this.name.focus();
                return;
            }
            let name = this.name.value.trim();
            if (!this.presets && this.builtins.includes(name)) {
                this.reportError(`${name} is read-only. Enter a different name.`);
                return;
            }
            if (![...this.inputs].every(input => input.reportValidity())) {
                return;
            }
            if (name != this.selected && Object.hasOwn(this.entries, name) && !confirm(`Overwrite '${name}'?`)) {
                return;
            }
            let values = Object.fromEntries([...this.inputs].map(input => [input.name || 'text', input.value]));
            this.update(`PromptPredictSave${this.kind}`, { name, ...values, oldName: this.selected });
        };
        this.remove.onclick = () => {
            let name = this.selected;
            if (confirm(this.builtins.includes(name) ? `Restore the original '${name}'?` : `Delete '${name}'?`)) {
                this.update(`PromptPredictDelete${this.kind}`, { name });
            }
        };
        this.modal.querySelector(`#${id}_close`).onclick = () => $(this.modal).modal('hide');
        this.modal.addEventListener('hide.bs.modal', event => {
            if (this.saving || !this.canDiscard()) {
                event.preventDefault();
            }
        });
    }

    canDiscard() {
        return (this.name.value.trim() == this.selected && [...this.inputs].every(input => input.value == input.defaultValue))
            || confirm('Discard your unsaved changes?');
    }

    load(entries, name) {
        this.entries = entries;
        let placeholder = new Option('(new)', '');
        placeholder.hidden = placeholder.disabled = true;
        this.list.replaceChildren(placeholder);
        let names = Object.keys(entries);
        if (!this.presets) {
            names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        }
        for (let key of names) {
            this.list.add(new Option(key, key));
        }
        this.select(Object.hasOwn(entries, name) ? name : this.presets ? (name == 'Custom' ? '' : 'Medium') : 'Default');
    }

    select(name) {
        this.selected = this.list.value = this.name.value = name;
        let readOnly = !this.presets && this.builtins.includes(name);
        this.name.readOnly = readOnly;
        this.save.textContent = readOnly ? 'Edit Copy' : 'Save';
        for (let input of this.inputs) {
            input.readOnly = readOnly;
            let paramId = input.name == 'ppmaxtokens' ? 'pedsuggestionsmaxtokens' : input.name.replace(/^pp/, 'ped');
            let value = this.presets ? this.entries[name]?.[input.name] ?? getRequiredElementById(`input_${paramId}`).value : this.entries[name] ?? '';
            input.value = value;
            input.defaultValue = input.value;
        }
        this.remove.hidden = readOnly;
        this.remove.disabled = !name || readOnly;
        this.remove.textContent = this.builtins.includes(name) ? 'Reset' : 'Delete';
    }

    update(api, input) {
        this.saving = true;
        let content = this.modal.querySelector('.modal-content');
        content.inert = true;
        let finish = () => {
            content.inert = false;
            this.saving = false;
        };
        genericRequest(api, { ...input, ...this.library }, data => {
            this.load(data[this.key], input.name);
            finish();
            let name = this.selected;
            refreshParameterValues(false, null, () => {
                let dropdown = document.getElementById(this.dropdownId);
                if (dropdown) {
                    dropdown.value = name;
                    triggerChangeFor(dropdown);
                }
            });
        }, 0, error => {
            finish();
            this.reportError(error);
        });
    }
}

new PromptLibraryEditor('SystemPrompt');
new PromptLibraryEditor('SystemPrompt', 'edit');
new PromptLibraryEditor('SystemPrompt', 'segmentation');
new PromptLibraryEditor('Preset');
