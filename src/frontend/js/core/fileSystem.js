import { t } from '../../i18n.js';
import { appState, FILE_EXT_NCTX, AUTOSAVE_DELAY_MS } from '../state.js';
import { invoke, openDialog, saveDialog, appWindow, ensureTauriApi } from './tauri.js';
import { updateStatus, updateTabStatus, renderTabs, switchTab, createNewTab } from '../ui/tabs.js';
import { syncCurrentEditorToState, updateEditorMetrics, applyReadOnly } from '../ui/editor.js';
import { createTabState, getLanguageSupport, updateLanguageForFileName, getEditorView, setEditorState } from '../ui/codemirror.js';
import { getFileNameFromPath, isAutoCreatedFileName, isReadOnlyFileName, toggleReadOnlyFileName, isPathInsideFolder, generateTimestamp, generateTabId } from '../utils/helpers.js';
import { showSaveErrorDialog, showAlertDialog, showConfirmDialog } from '../ui/dialogs.js';

let isSaveAsRunning = false;

async function recordRecentFile(filePath) {
    if (!filePath || !ensureTauriApi()) return;
    try {
        await invoke('add_recent_file', { filePath });
    } catch (err) {
        console.error('Failed to add recent file:', err);
    }
}

export async function removeRecentFileEntry(filePath) {
    if (!filePath || !ensureTauriApi()) return;
    try {
        await invoke('remove_recent_file', { filePath });
    } catch (err) {
        console.error('Failed to remove recent file:', err);
    }
}

async function replaceRecentFileEntry(oldPath, newPath) {
    if (!oldPath || !newPath || !ensureTauriApi()) return;
    try {
        await invoke('replace_recent_file', { oldPath, newPath });
    } catch (err) {
        console.error('Failed to replace recent file:', err);
    }
}

async function replaceRecentFileEntriesBatch(pairs) {
    if (!Array.isArray(pairs) || pairs.length === 0 || !ensureTauriApi()) return;
    try {
        await invoke('replace_recent_files_batch', { pairs });
    } catch (err) {
        console.error('Failed to batch replace recent files:', err);
    }
}

const UTF_ENCODINGS = new Set(['UTF-8', 'UTF-8(BOM)', 'UTF-16LE', 'UTF-16BE']);

async function confirmUnmappableForEncoding(tab, targetEncoding, content, actionMode = 'save', options = {}) {
    const enc = targetEncoding || 'UTF-8';
    if (UTF_ENCODINGS.has(enc)) {
        return true;
    }

    const sig = `${enc}::${content}`;
    if (tab && tab.unmappableConfirmedSignature === sig) {
        return true;
    }
    if (options.isAutoSave && tab && tab.autoSaveBlockedSignature === sig) {
        return false;
    }

    if (!ensureTauriApi()) {
        return true;
    }

    const checkRes = await invoke('check_unmappable_chars', { content, encoding: enc });
    if (!checkRes || !checkRes.count) {
        return true;
    }

    const samples = Array.isArray(checkRes.samples) ? checkRes.samples.join(' ') : '';
    const okText = actionMode === 'convert'
        ? t('encoding.unmappable.okConvert')
        : t('encoding.unmappable.okSave');

    const confirmed = await showConfirmDialog(
        t('encoding.unmappable.message', {
            encoding: enc,
            count: checkRes.count,
            samples,
        }),
        {
            title: t('encoding.unmappable.title'),
            okText,
            cancelText: t('encoding.unmappable.cancel'),
        }
    );

    if (confirmed) {
        if (tab) {
            tab.unmappableConfirmedSignature = sig;
            tab.autoSaveBlockedSignature = null;
        }
        return true;
    }

    if (options.isAutoSave && tab) {
        tab.autoSaveBlockedSignature = sig;
    }
    return false;
}

function scheduleAutoSaveIfNeeded(tab) {
    if (appState.saveMode === 'manual' || !tab || !tab.isDirty) {
        return;
    }
    clearTimeout(appState.autosaveTimer);
    appState.autosaveTimer = setTimeout(() => {
        autoSave();
    }, AUTOSAVE_DELAY_MS);
}

export async function changeTabEol(tab, newEol) {
    if (!tab || !newEol || tab.isReadOnly) return;
    if (tab.eol === newEol) return;

    syncCurrentEditorToState();
    tab.eol = newEol;
    tab.isDirty = true;
    renderTabs();
    updateEditorMetrics();
    updateTabStatus(tab);
    scheduleAutoSaveIfNeeded(tab);
}

export async function changeTabEncoding(tab, newEncoding) {
    if (!tab || !newEncoding || tab.isReadOnly) return;
    if (tab.encoding === newEncoding) return;

    syncCurrentEditorToState();
    const ok = await confirmUnmappableForEncoding(tab, newEncoding, tab.content || '', 'convert');
    if (!ok) {
        return;
    }

    tab.encoding = newEncoding;
    tab.isDirty = true;
    tab.autoSaveBlockedSignature = null;
    renderTabs();
    updateEditorMetrics();
    updateTabStatus(tab);
    scheduleAutoSaveIfNeeded(tab);
}

export async function reopenTabWithEncoding(tab, newEncoding) {
    if (!tab || !tab.filePath || !newEncoding) return;

    syncCurrentEditorToState();

    if (tab.isDirty) {
        const confirmed = await showConfirmDialog(
            t('status.reopen.confirmMessage', { encoding: newEncoding }),
            {
                title: t('status.reopen.confirmTitle'),
                okText: t('status.reopen.confirmOk'),
                cancelText: t('status.reopen.confirmCancel'),
            }
        );
        if (!confirmed) {
            return;
        }
    }

    try {
        if (!ensureTauriApi()) return;
        const res = await invoke('read_text_file_with_encoding', {
            filePath: tab.filePath,
            encoding: newEncoding,
            defaultEol: appState.defaultEol || 'CRLF',
        });

        const content = (res && res.content !== undefined) ? res.content : '';
        const encoding = (res && res.encoding) ? res.encoding : newEncoding;
        const eol = (res && res.eol) ? res.eol : (appState.defaultEol || 'CRLF');
        const languageSupport = await getLanguageSupport(tab.fileName);

        const editorState = createTabState(content, {
            wordWrap: tab.wordWrap !== undefined ? tab.wordWrap : appState.wordWrap,
            lineNumbers: tab.lineNumbers !== undefined ? tab.lineNumbers : appState.lineNumbers,
            indentGuides: tab.indentGuides !== undefined ? tab.indentGuides : appState.indentGuides,
            invisibleCharacters: tab.invisibleCharacters !== undefined ? tab.invisibleCharacters : appState.invisibleCharacters,
            eofMarker: appState.eofMarker,
            tabBehavior: appState.tabBehavior,
            autoCloseBrackets: appState.autoCloseBrackets,
            readOnly: !!tab.isReadOnly,
            languageSupport,
        });

        tab.content = content;
        tab.encoding = encoding;
        tab.eol = eol;
        tab.editorState = editorState;
        tab.isDirty = false;
        tab.unmappableConfirmedSignature = null;
        tab.autoSaveBlockedSignature = null;

        if (tab.id === appState.currentTab) {
            setEditorState(editorState);
        }

        renderTabs();
        updateEditorMetrics();
        updateStatus(t('status.reopen.done', { fileName: tab.fileName, encoding }), 'saved');
    } catch (error) {
        console.error('Failed to reopen file with encoding:', error);
        const errorKey = typeof error === 'string' ? error : (error && error.message ? error.message : '');
        const translatedMsg = errorKey ? t(errorKey) : '';
        const displayMsg = (translatedMsg && translatedMsg !== errorKey) ? translatedMsg : t('fs.status.loadFailed');
        updateStatus(displayMsg, 'error');
        await showAlertDialog(displayMsg);
    }
}

export async function saveTabAs(tab) {
    if (!tab) return false;

    if (tab.isSaving && tab.savePromise) {
        await tab.savePromise;
    }

    let defaultPath = tab.filePath;
    if (!defaultPath) {
        const timestampName = `${generateTimestamp()}.${FILE_EXT_NCTX}`;
        if (appState.homeFolder) {
            const sep = appState.homeFolder.includes('/') ? '/' : '\\';
            defaultPath = `${appState.homeFolder}${sep}${timestampName}`;
        } else {
            defaultPath = timestampName;
        }
    }

    const filters = [
        { name: t('fs.filter.nctx'), extensions: [FILE_EXT_NCTX] },
        { name: t('fs.filter.txt'), extensions: ['txt'] },
        { name: t('fs.filter.csv'), extensions: ['csv'] },
        { name: t('fs.filter.all'), extensions: ['*'] }
    ];

    const currentEncoding = tab.encoding || appState.defaultEncoding || 'UTF-8';
    const currentEol = tab.eol || appState.defaultEol || 'CRLF';

    let dialogResult = null;
    try {
        // 親ウィンドウを紐付けたRustカスタムコマンドを呼び出し（カーソル背面潜り込み防止＋ドロップダウン拡張）
        dialogResult = await invoke('show_save_dialog', {
            defaultPath,
            filters,
            defaultEncoding: currentEncoding,
            defaultEol: currentEol,
            encodingLabel: t('fs.saveDialog.encodingLabel'),
            eolLabel: t('fs.saveDialog.eolLabel'),
            encodingOptionLabels: [
                'UTF-8',
                t('status.encodingOption.utf8Bom'),
                'Shift_JIS',
                'EUC-JP',
                'UTF-16LE',
                'UTF-16BE',
            ],
            eolOptionLabels: [
                t('status.eolOption.CRLF'),
                t('status.eolOption.LF'),
                t('status.eolOption.CR'),
            ],
        });
    } catch (e) {
        console.warn('show_save_dialog invoke failed, fallback to saveDialog:', e);
        if (saveDialog) {
            dialogResult = await saveDialog({
                defaultPath,
                filters
            });
        }
    }

    let targetPath = null;
    let selectedEncoding = currentEncoding;
    let selectedEol = currentEol;

    if (typeof dialogResult === 'string') {
        targetPath = dialogResult;
    } else if (dialogResult && typeof dialogResult === 'object' && dialogResult.file_path) {
        targetPath = dialogResult.file_path;
        selectedEncoding = dialogResult.encoding || currentEncoding;
        selectedEol = dialogResult.eol || currentEol;
    }

    if (!targetPath || typeof targetPath !== 'string') {
        return false;
    }

    const normalizedTarget = targetPath.replace(/\\/g, '/').toLowerCase();
    const duplicateTab = appState.tabs.find(
        (other) => other.id !== tab.id && other.filePath && other.filePath.replace(/\\/g, '/').toLowerCase() === normalizedTarget
    );
    if (duplicateTab) {
        const targetFileName = getFileNameFromPath(targetPath);
        await showAlertDialog(t('fs.error.alreadyOpenInTab', { fileName: targetFileName }));
        return false;
    }

    const canSave = await confirmUnmappableForEncoding(tab, selectedEncoding, tab.content || '', 'save');
    if (!canSave) {
        return false;
    }

    if (tab.isSaving && tab.savePromise) {
        await tab.savePromise;
    }

    tab.isSaving = true;
    tab.savePromise = (async () => {
        try {
            await invoke('save_text_file', {
                filePath: targetPath,
                content: tab.content,
                encoding: selectedEncoding,
                eol: selectedEol,
            });

            tab.filePath = targetPath;
            tab.fileName = getFileNameFromPath(targetPath);
            tab.encoding = selectedEncoding;
            tab.eol = selectedEol;
            tab.isDirty = false;
            tab.isReadOnly = isReadOnlyFileName(tab.fileName);
            tab.autoSaveBlockedSignature = null;
            renderTabs();
            if (tab.id === appState.currentTab) {
                applyReadOnly(tab.isReadOnly);
                await updateLanguageForFileName(getEditorView(), tab.fileName);
                updateEditorMetrics();
                window.dispatchEvent(new CustomEvent('tab-readonly-changed'));
            }
            if (tab.isReadOnly) {
                updateTabStatus(tab);
            } else {
                updateStatus(t('fs.status.savedAs', { fileName: tab.fileName }), 'saved', true);
            }
            await recordRecentFile(targetPath);
        } finally {
            tab.isSaving = false;
            tab.savePromise = null;
        }
    })();

    await tab.savePromise;
    return true;
}

export async function saveTabIfDirty(tab, options = {}) {
    if (!tab || !tab.isDirty) {
        return false;
    }

    // ファイル未作成で内容が空（または空白のみ）の場合は保存（ファイル作成）をスキップし、未保存フラグを下げる
    if (!tab.filePath && tab.content.trim() === '') {
        tab.isDirty = false;
        renderTabs();
        return false;
    }

    if (tab.isSaving) {
        if (tab.savePromise) {
            await tab.savePromise;
        }
        return true;
    }

    if (!ensureTauriApi()) {
        return false;
    }

    const targetEncoding = tab.encoding || appState.defaultEncoding || 'UTF-8';
    const targetEol = tab.eol || appState.defaultEol || 'CRLF';

    const canSave = await confirmUnmappableForEncoding(tab, targetEncoding, tab.content || '', 'save', options);
    if (!canSave) {
        return { abortedByUnmappable: true, encoding: targetEncoding };
    }

    tab.isSaving = true;
    tab.savePromise = (async () => {
        try {
            if (!tab.filePath) {
                // 初回保存：ファイル生成＋内容書き込みを同時実行
                const saveTimestamp = generateTimestamp();

                const file = await invoke('create_and_save_file', {
                    homeFolder: appState.homeFolder,
                    timestamp: saveTimestamp,
                    content: tab.content,
                    fileOrganization: appState.fileOrganization,
                    encoding: targetEncoding,
                    eol: targetEol,
                });
                tab.filePath = file.file_path;
                tab.fileName = file.file_name;
                tab.encoding = targetEncoding;
                tab.eol = targetEol;
                tab.createdTimestamp = saveTimestamp;
                await recordRecentFile(tab.filePath);
            } else {
                // 2回目以降：既存ファイルに上書き保存
                await invoke('save_text_file', {
                    filePath: tab.filePath,
                    content: tab.content,
                    encoding: targetEncoding,
                    eol: targetEol,
                });
            }
            tab.isDirty = false;
            tab.autoSaveBlockedSignature = null;
            renderTabs();
        } finally {
            tab.isSaving = false;
            tab.savePromise = null;
        }
    })();

    await tab.savePromise;
    return true;
}

export function shouldDeleteEmptyFile(tab) {
    if (!tab.filePath) {
        return false;
    }
    const trimmed = tab.content.trim();
    if (trimmed !== '') {
        return false;
    }
    return isAutoCreatedFileName(tab.fileName);
}

export async function persistTabWithRecovery(tab, contextLabel) {
    if (!tab) {
        return true;
    }

    if (shouldDeleteEmptyFile(tab)) {
        try {
            await invoke('delete_text_file', { filePath: tab.filePath, homeFolder: appState.homeFolder });
            await removeRecentFileEntry(tab.filePath);
        } catch (error) {
            console.error('Failed to delete empty file:', error);
            updateStatus(t('fs.error.deleteEmptyFile'), 'error');
            return false;
        }
        return true;
    }

    if (appState.saveMode === 'manual') {
        return true;
    }

    if (!tab.isDirty) {
        return true;
    }

    while (true) {
        try {
            updateStatus(t('fs.status.saving'), 'saving');
            const saved = await saveTabIfDirty(tab);
            if (saved && saved.abortedByUnmappable) {
                updateStatus(t('encoding.unmappable.abortedStatus', { encoding: saved.encoding }), 'error', true);
                return false;
            }
            updateStatus(t('fs.status.saved'), 'saved');
            return true;
        } catch (error) {
            console.error(`Save failed (${contextLabel}):`, error);
            const choice = await showSaveErrorDialog(
                t('fs.dialog.saveError', { fileName: tab.fileName, error: t(error) })
            );

            if (choice === 'retry') {
                continue;
            }

            if (choice === 'saveAs') {
                try {
                    const saved = await saveTabAs(tab);
                    if (saved) {
                        return true;
                    }
                } catch (saveAsError) {
                    console.error('Save As failed:', saveAsError);
                }
                continue;
            }

            updateStatus(t('fs.status.aborted'), 'error');
            return false;
        }
    }
}

export async function persistAllTabsBeforeExit() {
    syncCurrentEditorToState();
    clearTimeout(appState.autosaveTimer);

    for (const tab of [...appState.tabs]) {
        const ok = await persistTabWithRecovery(tab, 'app-exit');
        if (!ok) {
            return false;
        }
    }

    return true;
}

export async function autoSave() {
    if (!appState.currentTab) return;

    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab || !tab.isDirty || tab.isReadOnly) return;

    const isFirstSave = !tab.filePath;

    try {
        updateTabStatus(tab, t('fs.status.saving'), 'saving');

        const saved = await saveTabIfDirty(tab, { isAutoSave: true });

        if (saved && saved.abortedByUnmappable) {
            updateStatus(t('encoding.unmappable.abortedStatus', { encoding: saved.encoding }), 'error', true);
        } else if (saved === true) {
            if (isFirstSave) {
                updateStatus(t('fs.status.created', { prefix: '', fileName: tab.fileName }), 'saved');
            } else {
                updateTabStatus(tab, t('fs.status.saved'), 'saved');
            }
        } else {
            updateTabStatus(tab);
        }
    } catch (error) {
        console.error('Auto-save failed:', error);
        updateTabStatus(tab, t('fs.status.saveFailed'), 'error');
    }
}

export async function triggerManualSave() {
    if (!appState.currentTab) return;

    syncCurrentEditorToState();

    // 自動保存タイマーがあればクリアする
    if (appState.autosaveTimer) {
        clearTimeout(appState.autosaveTimer);
        appState.autosaveTimer = null;
    }

    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;
    if (tab.isReadOnly) {
        updateTabStatus(tab);
        return;
    }

    const isFirstSave = !tab.filePath;

    try {
        updateTabStatus(tab, t('fs.status.saving'), 'saving');

        tab.isDirty = true;
        const saved = await saveTabIfDirty(tab);

        renderTabs();

        if (saved && saved.abortedByUnmappable) {
            updateStatus(t('encoding.unmappable.abortedStatus', { encoding: saved.encoding }), 'error', true);
        } else if (saved === true) {
            if (isFirstSave) {
                let prefix = '';
                if (appState.saveMode === 'manual') {
                    prefix = t('tabs.status.manualSavePrefix');
                }
                updateStatus(t('fs.status.created', { prefix: prefix, fileName: tab.fileName }), 'saved', true);
            } else {
                updateTabStatus(tab, t('fs.status.saved'), 'saved');
            }
        } else {
            updateTabStatus(tab);
        }
    } catch (error) {
        console.error('Manual save failed:', error);
        updateTabStatus(tab, t('fs.status.saveFailed'), 'error');
    }
}

export async function triggerManualSaveAs() {
    if (isSaveAsRunning) return;
    if (!appState.currentTab) return;

    syncCurrentEditorToState();

    // 自動保存タイマーがあればクリアする
    if (appState.autosaveTimer) {
        clearTimeout(appState.autosaveTimer);
        appState.autosaveTimer = null;
    }

    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;

    isSaveAsRunning = true;
    try {
        const saved = await saveTabAs(tab);
        if (saved) {
            renderTabs();
        } else if (appState.saveMode !== 'manual' && tab.isDirty) {
            clearTimeout(appState.autosaveTimer);
            appState.autosaveTimer = setTimeout(() => {
                autoSave();
            }, AUTOSAVE_DELAY_MS);
        }
    } catch (error) {
        console.error('Manual Save As failed:', error);
        updateTabStatus(tab, t('fs.status.saveFailed'), 'error');
    } finally {
        isSaveAsRunning = false;
        const view = getEditorView();
        if (view) {
            view.focus();
        }
    }
}

/**
 * 既存のテキストファイルをタブとして開く
 * @param {string} filePath - ファイルパス
 * @param {boolean} [suppressStatus=false] - 個別ステータス通知を抑制するか
 */
export async function openExistingFile(filePath, suppressStatus = false) {
    if (!filePath || typeof filePath !== 'string') return;

    const targetPath = filePath.replace(/\\/g, '/').toLowerCase();
    const existingTab = appState.tabs.find((t) => t.filePath && t.filePath.replace(/\\/g, '/').toLowerCase() === targetPath);
    if (existingTab) {
        await switchTab(existingTab.id);
        await recordRecentFile(existingTab.filePath);
        return;
    }

    try {
        if (!suppressStatus) {
            updateStatus(t('fs.status.loading'), 'saving');
        }
        if (!ensureTauriApi()) return;

        const res = await invoke('read_text_file', {
            filePath,
            defaultEol: appState.defaultEol || 'CRLF',
        });
        const content = typeof res === 'string' ? res : (res && res.content !== undefined ? res.content : '');
        const encoding = (res && typeof res === 'object' && res.encoding) ? res.encoding : (appState.defaultEncoding || 'UTF-8');
        const eol = (res && typeof res === 'object' && res.eol) ? res.eol : (appState.defaultEol || 'CRLF');
        const fileName = getFileNameFromPath(filePath);
        const isReadOnly = isReadOnlyFileName(fileName);
        const languageSupport = await getLanguageSupport(fileName);

        const editorState = createTabState(content, {
            wordWrap: appState.wordWrap,
            lineNumbers: appState.lineNumbers,
            indentGuides: appState.indentGuides,
            invisibleCharacters: appState.invisibleCharacters,
            eofMarker: appState.eofMarker,
            tabBehavior: appState.tabBehavior,
            autoCloseBrackets: appState.autoCloseBrackets,
            readOnly: isReadOnly,
            languageSupport: languageSupport,
        });

        // 起動直後の未編集・未作成の空タブ（1つのみ存在）であれば、そのタブを再利用して開く
        const isSingleEmptyTab = appState.tabs.length === 1 &&
            !appState.tabs[0].filePath &&
            !appState.tabs[0].isDirty &&
            appState.tabs[0].content === '';

        if (isSingleEmptyTab) {
            const firstTab = appState.tabs[0];
            firstTab.fileName = fileName;
            firstTab.filePath = filePath;
            firstTab.content = content;
            firstTab.encoding = encoding;
            firstTab.eol = eol;
            firstTab.editorState = editorState;
            firstTab.wordWrap = appState.wordWrap;
            firstTab.lineNumbers = appState.lineNumbers;
            firstTab.ruler = appState.ruler;
            firstTab.indentGuides = appState.indentGuides;
            firstTab.invisibleCharacters = appState.invisibleCharacters;
            firstTab.rulerMarkers = [];
            firstTab.isDirty = false;
            firstTab.isReadOnly = isReadOnly;
            firstTab.isSaving = false;
            firstTab.savePromise = null;
            firstTab.createdTimestamp = '';

            await switchTab(firstTab.id);
            renderTabs();
        } else {
            const tab = {
                id: generateTabId(),
                fileName: fileName,
                filePath: filePath,
                content: content,
                encoding: encoding,
                eol: eol,
                editorState: editorState,
                wordWrap: appState.wordWrap,
                lineNumbers: appState.lineNumbers,
                ruler: appState.ruler,
                indentGuides: appState.indentGuides,
                invisibleCharacters: appState.invisibleCharacters,
            eofMarker: appState.eofMarker,
                rulerMarkers: [],
                isDirty: false,
                isReadOnly: isReadOnly,
                isSaving: false,
                savePromise: null,
                createdTimestamp: '',
            };

            appState.tabs.push(tab);
            await switchTab(tab.id);
            renderTabs();
        }

        if (!suppressStatus && !isReadOnly) {
            updateStatus(t('fs.status.opened', { fileName }), 'saved');
        }
        await recordRecentFile(filePath);
        return true;
    } catch (error) {
        console.error('Failed to open file:', error);
        const errorKey = typeof error === 'string' ? error : (error && error.message ? error.message : '');
        const translatedMsg = errorKey ? t(errorKey) : '';
        const displayMsg = (translatedMsg && translatedMsg !== errorKey) ? translatedMsg : t('fs.status.loadFailed');
        updateStatus(displayMsg, 'error');
        await showAlertDialog(displayMsg);
        return false;
    }
}

/**
 * 複数のファイルを一括で開く
 * @param {string[]} filePaths
 */
export async function openFiles(filePaths) {
    if (!filePaths || !Array.isArray(filePaths) || filePaths.length === 0) {
        return;
    }

    const validPaths = filePaths.filter(p => typeof p === 'string' && p.trim() !== '');
    if (validPaths.length === 0) return;

    if (validPaths.length === 1) {
        await openExistingFile(validPaths[0]);
        return;
    }

    updateStatus(t('fs.status.loading'), 'saving');
    let successCount = 0;
    for (const filePath of validPaths) {
        const ok = await openExistingFile(filePath, true);
        if (ok) successCount++;
    }
    if (successCount > 0) {
        updateStatus(t('fs.status.openBatch', { count: successCount }), 'saved');
    }
}

/**
 * ファイル選択ダイアログを開いてファイルを選択・オープン (Ctrl+O)
 */
export async function openFileDialog() {
    if (!openDialog) {
        throw new Error(t('fs.error.noOpenDialog'));
    }

    const selected = await openDialog({
        multiple: true,
        filters: [
            {
                name: 'Supported Files / Text Files',
                extensions: [
                    'nctx', 'ncmd', 'txt', 'md', 'markdown',
                    'js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'jsx', 'tsx',
                    'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'htm', 'css', 'scss', 'less',
                    'py', 'rs', 'c', 'cpp', 'h', 'hpp', 'cs', 'java', 'go', 'rb', 'php', 'sql',
                    'sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1', 'psm1',
                    'csv', 'tsv', 'log', 'ini', 'conf', 'env'
                ]
            },
            { name: 'All Files (*.*)', extensions: ['*'] }
        ]
    });

    if (!selected) {
        return;
    }

    const paths = Array.isArray(selected) ? selected : [selected];
    await openFiles(paths);
}

/**
 * ホームフォルダ直下の既存タイムスタンプファイルを年/月フォルダへ整理する確認と実行を行う
 */
export async function promptAndOrganizeExistingFiles(homeFolder) {
    if (!ensureTauriApi() || !homeFolder) {
        return;
    }

    try {
        const count = await invoke('count_organizable_files', { homeFolder });
        if (!count || count <= 0) {
            return;
        }

        const confirmed = await showConfirmDialog(
            t('fs.organize.confirmMessage', { count }),
            {
                title: t('fs.organize.confirmTitle'),
                okText: t('fs.organize.confirmOk'),
                cancelText: t('fs.organize.confirmCancel'),
            }
        );

        if (!confirmed) {
            return;
        }

        // 移動前に対象フォルダ直下ファイルを開いている未保存タブを安全に保存する
        syncCurrentEditorToState();
        const normalizePath = (p) => (p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
        const normalizedHome = normalizePath(homeFolder);
        for (const tab of appState.tabs) {
            if (tab.filePath && tab.isDirty) {
                const parentDir = normalizePath(tab.filePath.replace(/[\\/][^\\/]+$/, ''));
                if (parentDir === normalizedHome) {
                    try {
                        await saveTabIfDirty(tab);
                    } catch (saveErr) {
                        console.error('Failed to pre-save dirty tab before organize:', saveErr);
                    }
                }
            }
        }

        const result = await invoke('organize_existing_files', {
            homeFolder,
            timestamp: generateTimestamp(),
        });

        const movedList = Array.isArray(result?.moved) ? result.moved : [];
        if (movedList.length > 0) {
            const movedMap = new Map(
                movedList.map((item) => [normalizePath(item.old_path), item.new_path])
            );
            for (const tab of appState.tabs) {
                if (!tab.filePath) continue;
                const nextPath = movedMap.get(normalizePath(tab.filePath));
                if (nextPath) {
                    tab.filePath = nextPath;
                }
            }
            renderTabs();
            await replaceRecentFileEntriesBatch(
                movedList.map((item) => [item.old_path, item.new_path])
            );
        }

        const movedCount = movedList.length;
        const skippedCount = result?.skipped_count || 0;

        if (skippedCount > 0) {
            updateStatus(
                t('fs.organize.statusPartial', { moved: movedCount, skipped: skippedCount }),
                'saved'
            );
            const alertMsg = result?.log_file_name
                ? t('fs.organize.alertPartialMessage', {
                    moved: movedCount,
                    skipped: skippedCount,
                    logFileName: result.log_file_name,
                })
                : t('fs.organize.alertPartialNoLog', {
                    moved: movedCount,
                    skipped: skippedCount,
                });
            await showAlertDialog(alertMsg, t('fs.organize.alertPartialTitle'));
        } else if (movedCount > 0) {
            updateStatus(t('fs.organize.statusSuccess', { moved: movedCount }), 'saved');
        }
    } catch (error) {
        console.error('Failed to organize existing files:', error);
        await showAlertDialog(
            t('fs.organize.errorFailed', { error: error?.message || error })
        );
    }
}

let isTogglingReadOnly = false;

export async function toggleTabReadOnly(targetReadOnly = null) {
    if (isTogglingReadOnly) return;
    if (!appState.currentTab) return;

    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;

    if (!tab.filePath) {
        updateStatus(t('status.readOnly.unsavedBlocked'), 'error', true);
        return;
    }

    const nextReadOnly = targetReadOnly !== null ? !!targetReadOnly : !tab.isReadOnly;
    if (nextReadOnly === !!tab.isReadOnly) {
        return;
    }

    if (!ensureTauriApi()) return;

    isTogglingReadOnly = true;
    try {
        syncCurrentEditorToState();

        if (tab.isDirty && !tab.isReadOnly) {
            clearTimeout(appState.autosaveTimer);
            const saved = await saveTabIfDirty(tab);
            if (!saved || (typeof saved === 'object' && saved.abortedByUnmappable)) {
                return;
            }
        }

        const newFileName = toggleReadOnlyFileName(tab.fileName, nextReadOnly);
        if (!newFileName || newFileName === tab.fileName) {
            return;
        }

        const lastSepIdx = Math.max(tab.filePath.lastIndexOf('\\'), tab.filePath.lastIndexOf('/'));
        const parentDir = lastSepIdx >= 0 ? tab.filePath.slice(0, lastSepIdx + 1) : '';
        const newPath = `${parentDir}${newFileName}`;

        const normalizedNew = newPath.replace(/\\/g, '/').toLowerCase();
        const duplicateTab = appState.tabs.find(
            (other) => other.id !== tab.id && other.filePath && other.filePath.replace(/\\/g, '/').toLowerCase() === normalizedNew
        );
        if (duplicateTab) {
            const wantSaveAs = await showConfirmDialog(
                t('fs.readOnly.conflictMessage', { fileName: newFileName }),
                {
                    title: t('fs.readOnly.conflictTitle'),
                    okText: t('fs.readOnly.conflictSaveAs'),
                    cancelText: t('fs.readOnly.cancel'),
                }
            );
            if (wantSaveAs) {
                await saveTabAs(tab);
            }
            return;
        }

        if (!isPathInsideFolder(tab.filePath, appState.homeFolder)) {
            const confirmedOutside = await showConfirmDialog(
                t(nextReadOnly ? 'fs.readOnly.outsideHomeEnableMessage' : 'fs.readOnly.outsideHomeDisableMessage'),
                {
                    title: t('fs.readOnly.outsideHomeTitle'),
                    okText: t(nextReadOnly ? 'fs.readOnly.outsideHomeEnableOk' : 'fs.readOnly.outsideHomeDisableOk'),
                    cancelText: t('fs.readOnly.cancel'),
                }
            );
            if (!confirmedOutside) {
                return;
            }
        }

        try {
            await invoke('rename_text_file', {
                oldPath: tab.filePath,
                newPath: newPath,
            });
        } catch (renameErr) {
            const errStr = typeof renameErr === 'string' ? renameErr : (renameErr?.message || String(renameErr));
            if (errStr === 'fs.error.targetAlreadyExists') {
                const wantSaveAs = await showConfirmDialog(
                    t('fs.readOnly.conflictMessage', { fileName: newFileName }),
                    {
                        title: t('fs.readOnly.conflictTitle'),
                        okText: t('fs.readOnly.conflictSaveAs'),
                        cancelText: t('fs.readOnly.cancel'),
                    }
                );
                if (wantSaveAs) {
                    await saveTabAs(tab);
                }
                return;
            }
            const translated = t(errStr);
            const displayErr = (translated && translated !== errStr) ? translated : errStr;
            await showAlertDialog(t('fs.readOnly.renameFailed', { error: displayErr }));
            return;
        }

        const oldPath = tab.filePath;
        tab.filePath = newPath;
        tab.fileName = newFileName;
        tab.isReadOnly = nextReadOnly;
        tab.isDirty = false;
        await replaceRecentFileEntry(oldPath, newPath);

        if (tab.id === appState.currentTab) {
            applyReadOnly(tab.isReadOnly);
            await updateLanguageForFileName(getEditorView(), tab.fileName);
            updateEditorMetrics();
            window.dispatchEvent(new CustomEvent('tab-readonly-changed'));
        }
        renderTabs();
        updateTabStatus(tab);
    } finally {
        isTogglingReadOnly = false;
    }
}

