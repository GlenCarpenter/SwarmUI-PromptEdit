function openPromptEditNativeSettings(button) {
    button.disabled = true;
    genericRequest('PromptEditNativeSettings', {}, data => {
        button.disabled = false;
        const dialog = document.createElement('dialog');
        dialog.id = 'pp_native';
        dialog.setAttribute('aria-labelledby', 'pp_native_title');
        dialog.innerHTML = `
            <form>
                <h5 id="pp_native_title">Native Model Settings</h5>
                <small>These settings apply to everyone on this SwarmUI server. Model files stay in their original folders.</small>
                <fieldset>
                    <strong>Model directories</strong>
                    <div class="pp-directories"></div>
                    <button type="button" class="basic-button" id="pp_add_directory">Add models directory...</button>
                    <div id="pp_folder_picker" hidden>
                        <label>Server location<select id="pp_locations"><option value="">Choose a location...</option></select></label>
                        <div class="pp-prompt-toolbar">
                            <button type="button" class="basic-button" id="pp_folder_up" disabled>Up</button>
                            <input id="pp_folder_path" aria-label="Server folder path" placeholder="Paste an absolute server path" autocomplete="off">
                            <button type="button" class="basic-button" id="pp_folder_go">Open</button>
                        </div>
                        <div id="pp_folders" aria-label="Subdirectories"></div>
                        <div class="pp-prompt-toolbar">
                            <button type="button" class="basic-button" id="pp_folder_use">Add this folder</button>
                            <button type="button" class="basic-button" id="pp_folder_cancel">Back</button>
                        </div>
                    </div>
                    <label>Inference device<select id="pp_device">
                        <option value="cpu">CPU</option><option value="cuda">CUDA</option><option value="vulkan">Vulkan</option>
                    </select></label>
                    <div id="pp_gpu_options">
                        <label>GPU number<input id="pp_gpu" type="number" min="0" step="1" required></label>
                        <label>Shared ComfyUI backend<select id="pp_backend" required><option value="">Choose a backend...</option></select></label>
                        <small>Select the ComfyUI instance using this GPU. Native inference pauses Swarm image dispatch and may unload ComfyUI models.</small>
                    </div>
                </fieldset>
                <div role="alert"></div>
                <div class="pp-prompt-toolbar">
                    <button class="basic-button" type="submit">Save and rescan</button>
                    <button class="basic-button" type="button" id="pp_native_cancel">Cancel</button>
                </div>
            </form>`;
        const find = selector => dialog.querySelector(selector);
        const form = find('form');
        const error = find('[role=alert]');
        const save = find('[type=submit]');
        const cancel = find('#pp_native_cancel');
        const device = find('#pp_device');
        const gpu = find('#pp_gpu');
        const backend = find('#pp_backend');
        const add = find('#pp_add_directory');
        const picker = find('#pp_folder_picker');
        const path = find('#pp_folder_path');
        const locations = find('#pp_locations');
        const folders = find('#pp_folders');
        const up = find('#pp_folder_up');
        const directories = new Set(data.directories);
        const [kind, ordinal] = data.device.split(':');
        device.value = kind;
        gpu.value = ordinal || '0';
        for (const item of data.backends) {
            backend.add(new Option(`#${item.id} ${item.title || 'ComfyUI'}`, item.id));
        }
        backend.value = data.backend ?? '';
        device.onchange = () => {
            find('#pp_gpu_options').hidden = gpu.disabled = backend.disabled = device.value == 'cpu';
        };
        device.onchange();

        function renderDirectories() {
            const list = find('.pp-directories');
            list.replaceChildren();
            for (const directory of [...data.defaults, ...directories]) {
                const row = createDiv(null, 'pp-prompt-toolbar');
                const label = document.createElement('span');
                label.textContent = directory;
                row.append(label);
                if (data.defaults.includes(directory)) {
                    row.append(translate('Default'));
                }
                else {
                    const remove = document.createElement('button');
                    remove.type = 'button';
                    remove.className = 'basic-button';
                    remove.textContent = translate('Remove');
                    remove.onclick = () => {
                        directories.delete(directory);
                        renderDirectories();
                    };
                    row.append(remove);
                }
                list.append(row);
            }
        }
        renderDirectories();
        for (const location of data.locations) {
            locations.add(new Option(location, location));
        }
        function togglePicker(open) {
            error.textContent = '';
            picker.hidden = !open;
            add.hidden = save.disabled = open;
            (open ? path : add).focus();
        }
        function browse(directory, select = false) {
            error.textContent = '';
            if (!directory) {
                error.textContent = translate('Choose a location or enter an absolute path.');
                return;
            }
            find('fieldset').disabled = true;
            genericRequest('PromptEditBrowseFolders', { path: directory }, result => {
                find('fieldset').disabled = false;
                if (select) {
                    if (directories.has(result.path) || data.defaults.includes(result.path)) {
                        error.textContent = translate('This folder is already included.');
                        return;
                    }
                    directories.add(result.path);
                    renderDirectories();
                    togglePicker(false);
                    return;
                }
                path.value = result.path;
                up.disabled = !result.parent;
                up.onclick = () => browse(result.parent);
                folders.replaceChildren();
                for (const folder of result.folders) {
                    const child = document.createElement('button');
                    child.type = 'button';
                    child.className = 'basic-button';
                    child.textContent = folder.name;
                    child.onclick = () => browse(folder.path);
                    folders.append(child);
                }
                if (!result.folders.length) {
                    folders.textContent = translate('No subfolders. Only folders are shown.');
                }
                folders.scrollTop = 0;
                path.focus();
            }, 0, message => {
                find('fieldset').disabled = false;
                error.textContent = message;
            });
        }
        add.onclick = () => togglePicker(true);
        locations.onchange = () => {
            browse(locations.value);
            locations.value = '';
        };
        find('#pp_folder_go').onclick = () => browse(path.value.trim());
        path.onkeydown = event => {
            if (event.key == 'Enter') {
                event.preventDefault();
                browse(path.value.trim());
            }
        };
        find('#pp_folder_use').onclick = () => browse(path.value.trim(), true);
        find('#pp_folder_cancel').onclick = () => togglePicker(false);
        cancel.onclick = () => dialog.close();
        dialog.onclose = () => dialog.remove();
        form.onsubmit = event => {
            event.preventDefault();
            if (save.disabled) {
                return;
            }
            const cpu = device.value == 'cpu';
            const input = {
                directories: [...directories],
                device: cpu ? 'cpu' : `${device.value}:${gpu.valueAsNumber}`,
                backend: cpu ? null : Number(backend.value)
            };
            save.disabled = cancel.disabled = find('fieldset').disabled = true;
            dialog.oncancel = event => event.preventDefault();
            error.textContent = translate('Scanning models...');
            genericRequest('PromptEditSaveNativeSettings', input, () => {
                dialog.close();
                refreshParameterValues(false, null, () => {});
            }, 0, message => {
                save.disabled = cancel.disabled = find('fieldset').disabled = false;
                dialog.oncancel = null;
                error.textContent = message;
            });
        };
        document.body.append(dialog);
        dialog.showModal();
    }, 0, message => {
        button.disabled = false;
        showError(message);
    });
}
