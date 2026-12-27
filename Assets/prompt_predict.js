/** Offers append-only continuations without putting speculative text in the generation input. */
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
        this.preview.addEventListener('click', () => this.accept());
        getRequiredElementById('alt_prompt_region').append(this.preview);
        this.ghost = createDiv(null, 'prompt-predict-ghost');
        this.ghost.setAttribute('aria-hidden', 'true');
        this.box.parentElement.append(this.ghost);
        this.box.addEventListener('scroll', () => this.render());
        new ResizeObserver(() => this.render()).observe(this.box);
        this.groupObserver = new MutationObserver(() => {
            if (!this.enabled) {
                this.clear();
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
        document.addEventListener('selectionchange', () => {
            if (this.enabled && !this.eligible()) {
                this.clear();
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
        this.group = document.getElementById('input_group_content_promptpredict_toggle');
        if (!this.group) {
            return;
        }
        this.settings = gen_param_types.filter(p => (p.original_group || p.group)?.id == 'promptpredict');
        this.groupObserver.observe(getRequiredElementById('input_group_content_promptpredict'), {
            attributes: true, attributeFilter: ['class']
        });
    }

    /** Keep the group as the single source of truth, including Swarm's saved toggle. */
    get enabled() {
        return this.group?.checked ?? false;
    }

    /** Invalidates pending timers, replies and the current preview, not another Swarm job. */
    clear() {
        clearTimeout(this.timer);
        this.revision++;
        this.pending = false;
        this.suffix = '';
        this.preview.hidden = true;
        this.ghost.hidden = true;
    }

    /** Swarm's syntax/word completion and normal focus navigation take precedence. */
    eligible() {
        return this.enabled && !this.composing && !promptTabComplete.popover && document.activeElement == this.box
            && this.box.selectionStart == this.box.value.length && this.box.selectionEnd == this.box.value.length
            && this.box.value.trim().length > 0 && !/<[^>]*$/.test(this.box.value);
    }

    /** Debounces typing, keeping only the most recent eligible edit while the LLM is busy. */
    schedule() {
        this.clear();
        if (this.enabled && !this.composing) {
            this.timer = setTimeout(() => {
                this.pending = true;
                this.request();
            }, Number(getRequiredElementById('input_pptypingdelayms').value));
        }
    }

    /** Send only the extension's controls and recent text, never generation settings or attachments. */
    request() {
        if (this.busy || !this.pending || !this.eligible()) {
            return;
        }
        this.pending = false;
        let input = {};
        for (let param of this.settings) {
            input[param.id] = getInputVal(getRequiredElementById(`input_${param.id}`), true);
        }
        if (!input.ppmodel || input.ppmodel == '(None)') {
            this.fail('Select a text-generating model in Prompt Predict.');
            return;
        }
        let prefix = this.box.value;
        let context = prefix.replace(/<[^>]*>/g, ' ').trim().slice(-Number(input.ppcontextlength)).replace(/^[\uDC00-\uDFFF]/, '');
        if (!context) {
            return;
        }
        input.context = context;
        let revision = this.revision;
        this.busy = true;
        genericRequest('PromptPredictComplete', input, data => {
            this.busy = false;
            if (revision == this.revision && prefix == this.box.value && this.eligible() && !data.interrupted) {
                let text = data.completion.trim().split(/\r?\n/)[0];
                if (text.startsWith(context) && /^[\s,.;:!?]/.test(text.slice(context.length))) {
                    text = text.slice(context.length).trim();
                }
                if (text && text != context && !/[<>]/.test(text)) {
                    this.prefix = prefix;
                    this.suffix = (/\s$/.test(prefix) || /^[,.;:!?)]/.test(text) ? '' : ' ') + text;
                    this.render();
                }
            }
            this.request();
        }, 0, error => {
            this.busy = false;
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
        ghost.textContent = this.prefix;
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
        this.preview.textContent = `Tab to accept: ${this.suffix}`;
        this.preview.hidden = !useButton;
    }

    /** Stops automatic requests after an error until explicitly re-enabled. */
    fail(error) {
        if (this.enabled) {
            this.group.click();
        }
        showError(`Prompt predictions turned off: ${error}`);
    }

    /** Applies only a visible suggestion for exactly the text and caret it was generated for. */
    accept() {
        if (!this.suffix || (this.preview.hidden && this.ghost.hidden) || this.box.value != this.prefix || !this.eligible()) {
            return false;
        }
        let suffix = this.suffix;
        this.clear();
        this.box.setRangeText(suffix, this.box.value.length, this.box.value.length, 'end');
        triggerChangeFor(this.box);
        return true;
    }
}

sessionReadyCallbacks.push(() => new PromptPredict());
