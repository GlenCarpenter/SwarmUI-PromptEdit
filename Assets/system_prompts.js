class PromptPredictSystemPrompts {
    constructor() {
        postParamBuildSteps.push(() => this.attach());
    }

    attach() {
        let dropdown = document.getElementById('input_ppsystemprompt');
        if (!dropdown || document.getElementById('pp_prompt_edit')) {
            return;
        }
        let edit = document.createElement('button');
        edit.id = 'pp_prompt_edit';
        edit.type = 'button';
        edit.className = 'basic-button';
        edit.textContent = 'Edit';
        edit.disabled = !permissions.hasPermission('prompt_predict_edit_system_prompts');
        if (edit.disabled) {
            edit.title = 'You do not have permission to edit system prompts.';
        }
        edit.addEventListener('click', () => {
            genericRequest('PromptPredictListSystemPrompts', {}, data => {
                if (!this.modal) {
                    this.build();
                }
                this.load(data.prompts, dropdown.value);
                $(this.modal).modal('show');
            }, 0, error => this.reportError(error));
        });
        dropdown.after(edit);
    }

    reportError(error) {
        let group = document.getElementById('input_group_content_promptpredict_toggle');
        if (group?.checked && !group.disabled) {
            showError(error);
        }
        else {
            console.warn(`Prompt Predict system prompts: ${error}`);
        }
    }

    build() {
        this.modal = document.createElement('div');
        this.modal.id = 'pp_prompt_modal';
        this.modal.className = 'modal';
        this.modal.tabIndex = -1;
        this.modal.setAttribute('aria-labelledby', 'pp_prompt_title');
        this.modal.innerHTML = `
            <div class="modal-dialog">
                <div class="modal-content">
                    <div class="modal-header">
                        <h5 class="modal-title" id="pp_prompt_title">Prompt Predict System Prompts</h5>
                    </div>
                    <div class="modal-body">
                        <div class="pp-prompt-toolbar">
                            <select class="auto-dropdown" aria-label="Saved system prompts"></select>
                            <button type="button" class="basic-button" id="pp_prompt_new">New</button>
                            <input class="auto-text" placeholder="Name" aria-label="Name" autocomplete="off">
                        </div>
                        <textarea class="auto-text auto-text-block" aria-label="System prompt" placeholder="System prompt..." maxlength="8192"></textarea>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="basic-button btn btn-primary" id="pp_prompt_save">Save</button>
                        <button type="button" class="basic-button btn btn-secondary" id="pp_prompt_delete"></button>
                        <button type="button" class="basic-button btn btn-secondary" id="pp_prompt_close">Close</button>
                    </div>
                </div>
            </div>`;
        document.body.append(this.modal);
        this.list = this.modal.querySelector('select');
        this.name = this.modal.querySelector('input');
        this.text = this.modal.querySelector('textarea');
        this.remove = this.modal.querySelector('#pp_prompt_delete');
        this.list.addEventListener('change', () => {
            if (this.canDiscard()) {
                this.select(this.list.value);
            }
            else {
                this.list.value = this.selected;
            }
        });
        this.modal.querySelector('#pp_prompt_new').onclick = () => {
            if (this.canDiscard()) {
                this.select('');
                this.name.focus();
            }
        };
        this.modal.querySelector('#pp_prompt_save').onclick = () => {
            let name = this.name.value.trim();
            if (name != this.selected && Object.hasOwn(this.prompts, name) && !confirm(`Overwrite '${name}'?`)) {
                return;
            }
            this.update('PromptPredictSaveSystemPrompt', { name, text: this.text.value, oldName: this.selected });
        };
        this.remove.onclick = () => {
            let name = this.selected;
            if (confirm(name == 'Default' ? 'Restore the original Default system prompt?' : `Delete '${name}'?`)) {
                this.update('PromptPredictDeleteSystemPrompt', { name });
            }
        };
        this.modal.querySelector('#pp_prompt_close').onclick = () => $(this.modal).modal('hide');
        this.modal.addEventListener('hide.bs.modal', event => {
            if (this.saving || !this.canDiscard()) {
                event.preventDefault();
            }
        });
    }

    canDiscard() {
        return (this.name.value.trim() == this.selected && this.text.value == this.originalText)
            || confirm('Discard your unsaved changes to this system prompt?');
    }

    load(prompts, name) {
        this.prompts = prompts;
        let placeholder = new Option('(new)', '');
        placeholder.hidden = placeholder.disabled = true;
        this.list.replaceChildren(placeholder);
        for (let key of Object.keys(prompts).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))) {
            this.list.add(new Option(key, key));
        }
        this.select(Object.hasOwn(prompts, name) ? name : 'Default');
    }

    select(name) {
        this.selected = this.list.value = this.name.value = name;
        this.text.value = this.prompts[name] ?? '';
        this.originalText = this.text.value;
        this.remove.disabled = !name;
        this.remove.textContent = name == 'Default' ? 'Reset' : 'Delete';
    }

    update(api, input) {
        this.saving = true;
        let content = this.modal.querySelector('.modal-content');
        content.inert = true;
        let finish = () => {
            content.inert = false;
            this.saving = false;
        };
        genericRequest(api, input, data => {
            this.load(data.prompts, input.name);
            finish();
            let name = this.selected;
            refreshParameterValues(false, null, () => {
                let dropdown = document.getElementById('input_ppsystemprompt');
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

new PromptPredictSystemPrompts();
