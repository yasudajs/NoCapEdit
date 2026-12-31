import { t } from '../../i18n.js';
import { elements, savedEditorCursor, setSavedEditorCursor } from '../state.js';
import { invoke } from '../core/tauri.js';
import { getSelection, setSelection, focusEditor } from './codemirror.js';
import { openExistingFile } from '../core/fileSystem.js';
import { showConfirmDialog } from './dialogs.js';
import { closeSettingsDialog } from './settings.js';

let allRecentFiles = [];
let filteredRecentFiles = [];
let selectedIndex = -1;

function splitFilePath(fullPath) {
    if (!fullPath || typeof fullPath !== 'string') {
        return { fileName: '', dirPath: '' };
    }
    const lastSep = Math.max(fullPath.lastIndexOf('\\'), fullPath.lastIndexOf('/'));
    if (lastSep < 0) {
        return { fileName: fullPath, dirPath: '' };
    }
    const fileName = fullPath.slice(lastSep + 1);
    const dirPath = fullPath.slice(0, lastSep);
    return { fileName, dirPath };
}

function normalizeForCompare(path) {
    return (path || '').replace(/\//g, '\\').toLowerCase();
}

export function isRecentFilesDialogOpen() {
    return !!(elements.recentFilesDialog && !elements.recentFilesDialog.classList.contains('hidden'));
}

export function toggleRecentFilesDialog() {
    if (isRecentFilesDialogOpen()) {
        closeRecentFilesDialog();
    } else {
        openRecentFilesDialog();
    }
}

export function closeRecentFilesDialog(options = { restoreFocus: true }) {
    if (!elements.recentFilesDialog) return;
    elements.recentFilesDialog.classList.add('hidden');

    if (options.restoreFocus !== false) {
        focusEditor();
        if (savedEditorCursor !== null) {
            setSelection(savedEditorCursor.selectionStart, savedEditorCursor.selectionEnd);
            setSavedEditorCursor(null);
        }
    }
}

export async function openRecentFilesDialog() {
    if (!elements.recentFilesDialog) return;

    // 設定ドックが開いていれば閉じる（排他制御・フォーカスはエディタへ戻さない）
    if (elements.settingsDialog && !elements.settingsDialog.classList.contains('hidden')) {
        closeSettingsDialog({ restoreFocus: false });
    }

    if (savedEditorCursor === null) {
        const sel = getSelection();
        setSavedEditorCursor({
            selectionStart: sel.from,
            selectionEnd: sel.to,
        });
    }

    if (elements.recentFilesFilterInput) {
        elements.recentFilesFilterInput.value = '';
    }

    elements.recentFilesDialog.classList.remove('hidden');

    try {
        const items = await invoke('get_recent_files');
        allRecentFiles = Array.isArray(items) ? items : [];
    } catch (error) {
        console.error('Failed to load recent files:', error);
        allRecentFiles = [];
    }

    applyFilterAndRender();

    if (elements.recentFilesFilterInput) {
        setTimeout(() => {
            elements.recentFilesFilterInput.focus();
        }, 50);
    }
}

function updateSelectionUI(scrollIntoView = true) {
    if (!elements.recentFilesList) return;
    const items = elements.recentFilesList.querySelectorAll('.recent-files-item');
    items.forEach((el, idx) => {
        const isSelected = idx === selectedIndex;
        el.classList.toggle('selected', isSelected);
        el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        if (isSelected && scrollIntoView) {
            el.scrollIntoView({ block: 'nearest' });
        }
    });
}

function applyFilterAndRender(keepSelectedPath = null) {
    const query = (elements.recentFilesFilterInput ? elements.recentFilesFilterInput.value : '')
        .trim()
        .toLowerCase();

    if (query === '') {
        filteredRecentFiles = [...allRecentFiles];
    } else {
        filteredRecentFiles = allRecentFiles.filter((fullPath) => {
            const { fileName } = splitFilePath(fullPath);
            return fileName.toLowerCase().includes(query) || fullPath.toLowerCase().includes(query);
        });
    }

    if (elements.recentFilesCount) {
        if (query !== '' && allRecentFiles.length > 0) {
            elements.recentFilesCount.textContent = t('ui.dialog.recentFiles.filteredCount', {
                shown: filteredRecentFiles.length,
                total: allRecentFiles.length,
            });
        } else {
            elements.recentFilesCount.textContent = t('ui.dialog.recentFiles.count', {
                count: allRecentFiles.length,
            });
        }
    }

    if (elements.clearRecentFilesBtn) {
        elements.clearRecentFilesBtn.disabled = allRecentFiles.length === 0;
    }

    if (!elements.recentFilesList || !elements.recentFilesEmpty) return;

    elements.recentFilesList.innerHTML = '';

    if (filteredRecentFiles.length === 0) {
        elements.recentFilesList.classList.add('hidden');
        elements.recentFilesEmpty.classList.remove('hidden');
        elements.recentFilesEmpty.textContent =
            allRecentFiles.length === 0
                ? t('ui.dialog.recentFiles.empty')
                : t('ui.dialog.recentFiles.noMatch');
        selectedIndex = -1;
        return;
    }

    elements.recentFilesEmpty.classList.add('hidden');
    elements.recentFilesList.classList.remove('hidden');

    if (keepSelectedPath) {
        const normKeep = normalizeForCompare(keepSelectedPath);
        const foundIdx = filteredRecentFiles.findIndex((p) => normalizeForCompare(p) === normKeep);
        selectedIndex = foundIdx >= 0 ? foundIdx : Math.min(Math.max(selectedIndex, 0), filteredRecentFiles.length - 1);
    } else if (selectedIndex >= filteredRecentFiles.length) {
        selectedIndex = filteredRecentFiles.length - 1;
    } else if (selectedIndex < 0) {
        selectedIndex = 0;
    }

    const fragment = document.createDocumentFragment();
    filteredRecentFiles.forEach((fullPath, idx) => {
        const { fileName, dirPath } = splitFilePath(fullPath);

        const item = document.createElement('div');
        item.className = 'recent-files-item';
        if (idx === selectedIndex) {
            item.classList.add('selected');
        }
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', idx === selectedIndex ? 'true' : 'false');
        item.title = fullPath;

        const info = document.createElement('div');
        info.className = 'recent-files-item-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'recent-files-item-name';
        nameEl.textContent = fileName || fullPath;

        const dirEl = document.createElement('div');
        dirEl.className = 'recent-files-item-dir';
        dirEl.textContent = dirPath || fullPath;

        info.appendChild(nameEl);
        info.appendChild(dirEl);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'recent-files-item-remove';
        removeBtn.textContent = '✕';
        removeBtn.title = t('ui.dialog.recentFiles.removeTitle');
        removeBtn.setAttribute('aria-label', t('ui.dialog.recentFiles.removeTitle'));
        removeBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await removeHistoryItem(fullPath);
            if (elements.recentFilesFilterInput) {
                elements.recentFilesFilterInput.focus();
            }
        });

        item.addEventListener('mouseenter', () => {
            selectedIndex = idx;
            updateSelectionUI(false);
        });

        item.addEventListener('click', async () => {
            selectedIndex = idx;
            updateSelectionUI(false);
            await openHistoryItem(fullPath);
        });

        item.appendChild(info);
        item.appendChild(removeBtn);
        fragment.appendChild(item);
    });

    elements.recentFilesList.appendChild(fragment);
    updateSelectionUI(false);
}

async function removeHistoryItem(filePath) {
    const prevIndex = selectedIndex;
    try {
        const updated = await invoke('remove_recent_file', { filePath });
        if (Array.isArray(updated)) {
            allRecentFiles = updated;
        } else {
            const norm = normalizeForCompare(filePath);
            allRecentFiles = allRecentFiles.filter((p) => normalizeForCompare(p) !== norm);
        }
    } catch (error) {
        console.error('Failed to remove recent file:', error);
        return;
    }

    selectedIndex = prevIndex;
    applyFilterAndRender();
}

async function openHistoryItem(filePath) {
    if (!filePath) return;

    let exists = false;
    try {
        exists = await invoke('check_file_exists', { filePath });
    } catch (error) {
        console.error('Failed to check file existence:', error);
        exists = false;
    }

    if (!exists) {
        const { fileName } = splitFilePath(filePath);
        const shouldRemove = await showConfirmDialog(
            t('ui.dialog.recentFiles.notFoundMessage', { fileName: fileName || filePath }),
            {
                title: t('ui.dialog.recentFiles.notFoundTitle'),
                okText: t('ui.dialog.recentFiles.notFoundOk'),
                cancelText: t('ui.dialog.recentFiles.notFoundCancel'),
            }
        );

        if (shouldRemove) {
            await removeHistoryItem(filePath);
        }
        if (elements.recentFilesFilterInput) {
            elements.recentFilesFilterInput.focus();
        }
        return;
    }

    closeRecentFilesDialog({ restoreFocus: false });
    await openExistingFile(filePath);
}

async function clearAllHistory() {
    if (allRecentFiles.length === 0) return;

    const confirmed = await showConfirmDialog(
        t('ui.dialog.recentFiles.clearConfirmMessage'),
        {
            title: t('ui.dialog.recentFiles.clearConfirmTitle'),
            okText: t('ui.dialog.recentFiles.clearConfirmOk'),
            cancelText: t('ui.dialog.recentFiles.clearConfirmCancel'),
        }
    );

    if (!confirmed) {
        if (elements.recentFilesFilterInput) {
            elements.recentFilesFilterInput.focus();
        }
        return;
    }

    try {
        await invoke('clear_recent_files');
        allRecentFiles = [];
        applyFilterAndRender();
    } catch (error) {
        console.error('Failed to clear recent files:', error);
    }

    if (elements.recentFilesFilterInput) {
        elements.recentFilesFilterInput.focus();
    }
}

export function setupRecentFilesDialog() {
    if (!elements.recentFilesDialog) return;

    elements.recentFilesDialog.addEventListener('click', (e) => {
        if (e.target === elements.recentFilesDialog) {
            closeRecentFilesDialog();
        }
    });

    if (elements.recentFilesFilterInput) {
        elements.recentFilesFilterInput.addEventListener('input', () => {
            selectedIndex = 0;
            applyFilterAndRender();
        });
    }

    if (elements.clearRecentFilesBtn) {
        elements.clearRecentFilesBtn.addEventListener('click', () => {
            clearAllHistory();
        });
    }

    elements.recentFilesDialog.addEventListener('keydown', async (e) => {
        if (e.isComposing) return;

        const hasSubDialog =
            (elements.alertDialog && !elements.alertDialog.classList.contains('hidden')) ||
            (elements.confirmDialog && !elements.confirmDialog.classList.contains('hidden'));
        if (hasSubDialog) {
            return;
        }

        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeRecentFilesDialog();
            return;
        }

        if (e.key === 'ArrowDown') {
            if (filteredRecentFiles.length === 0) return;
            e.preventDefault();
            selectedIndex = (selectedIndex + 1) % filteredRecentFiles.length;
            updateSelectionUI(true);
            return;
        }

        if (e.key === 'ArrowUp') {
            if (filteredRecentFiles.length === 0) return;
            e.preventDefault();
            selectedIndex =
                selectedIndex <= 0
                    ? filteredRecentFiles.length - 1
                    : selectedIndex - 1;
            updateSelectionUI(true);
            return;
        }

        if (e.key === 'Enter') {
            if (document.activeElement === elements.clearRecentFilesBtn) {
                return;
            }
            if (selectedIndex >= 0 && selectedIndex < filteredRecentFiles.length) {
                e.preventDefault();
                await openHistoryItem(filteredRecentFiles[selectedIndex]);
            }
            return;
        }

        if (e.key === 'Delete') {
            if (selectedIndex < 0 || selectedIndex >= filteredRecentFiles.length) {
                return;
            }
            const input = elements.recentFilesFilterInput;
            if (input && document.activeElement === input) {
                const valLen = input.value.length;
                const selStart = input.selectionStart ?? 0;
                const selEnd = input.selectionEnd ?? 0;
                const hasSelection = selStart !== selEnd;
                const hasCharAfterCursor = selStart < valLen;
                if (hasSelection || hasCharAfterCursor) {
                    return;
                }
            }
            e.preventDefault();
            await removeHistoryItem(filteredRecentFiles[selectedIndex]);
        }
    });
}
