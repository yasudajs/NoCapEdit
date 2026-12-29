import { t } from '../../i18n.js';
import { appState, elements } from '../state.js';
import { incrementUnsavedTabCounter } from '../state.js';
import { generateTabId, getFileNameFromPath, isAutoCreatedFileName } from '../utils/helpers.js';
import { ensureTauriApi } from '../core/tauri.js';
import { updateEditorMetrics, applyWordWrap, applyLineNumbers, applyRuler, applyIndentGuides, applyInvisibleCharacters, applyEofMarker, applyIndent, applyAutoIndent, applyAutoCloseBrackets, applyReadOnly } from './editor.js';
import { autoSave, shouldDeleteEmptyFile, persistTabWithRecovery } from '../core/fileSystem.js';
import { getContent, setContent, getSelection, setSelection, focusEditor, createTabState, getEditorState, setEditorState } from './codemirror.js';

export function getCurrentTab() {
    if (!appState.currentTab) {
        return null;
    }
    return appState.tabs.find((t) => t.id === appState.currentTab) || null;
}

export function formatTabDisplayName(fileName) {
    const unsavedLabel = t('tabs.unsaved.label');
    const unsavedRegex = new RegExp(`^(\\[)?${unsavedLabel}\\d+(\\])?$`);
    if (unsavedRegex.test(fileName)) {
        return fileName;
    }

    let displayName = '';
    const isReadOnlyPrefixed = typeof fileName === 'string' && fileName.startsWith('@');
    const bareFileName = isReadOnlyPrefixed ? fileName.slice(1) : fileName;

    if (isAutoCreatedFileName(bareFileName)) {
        const match = bareFileName.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:_(\d+))?\.nctx$/);
        if (match) {
            const [_, year, month, day, hour, min, sec, index] = match;
            displayName = `${isReadOnlyPrefixed ? '@' : ''}${year}/${month}/${day} ${hour}:${min}:${sec}`;
            if (index) {
                const numIdx = parseInt(index, 10);
                displayName += `-${numIdx}`;
            }
        } else {
            displayName = fileName;
        }
    } else {
        displayName = fileName;
    }

    if (appState.saveMode === 'manual') {
        return `[${displayName}]`;
    }
    return displayName;
}

export function updateStatus(message, status = 'normal', bypassPrefix = false) {
    if (!elements.statusText) return;
    let displayMessage = message;
    if (appState.saveMode === 'manual' && !bypassPrefix) {
        displayMessage = `${t('tabs.status.manualModePrefix')} ${message}`;
    }
    elements.statusText.textContent = displayMessage;
    elements.statusText.className = 'status-text';
    if (status !== 'normal') {
        elements.statusText.classList.add(status);
    }
}

export function updateTabStatus(tab, state = null, statusType = 'normal') {
    if (!tab) return;

    let targetState = state;
    if (!targetState) {
        if (tab.isReadOnly) {
            targetState = t('tabs.state.readOnly');
        } else if (tab.isSaving) {
            targetState = t('tabs.state.saving');
        } else if (tab.isDirty) {
            targetState = t('tabs.state.editing');
        } else {
            targetState = t('tabs.state.saved');
        }
    }

    if (!tab.filePath) {
        // ファイル未作成（初期状態）
        if (appState.saveMode === 'manual') {
            updateStatus(t('tabs.status.manualSaveHint'), statusType);
        } else {
            updateStatus(t('tabs.status.ready'), statusType);
        }
    } else {
        // ファイル作成済み
        let prefix = '';
        if (appState.saveMode === 'manual') {
            prefix = t('tabs.status.manualSavePrefix');
        }
        updateStatus(`${prefix}${tab.fileName} - ${targetState}`, statusType, true);
    }
}

// 新規タブ作成
export async function createNewTab() {
    if (!appState.homeFolder) {
        updateStatus(t('tabs.error.noHomeFolder'), 'error');
        return;
    }

    try {
        if (!ensureTauriApi()) {
            return;
        }

        const currentUnsaved = incrementUnsavedTabCounter();
        let fileName = '';
        let filePath = '';

        const unsavedLabel = t('tabs.unsaved.label');
        if (appState.saveMode === 'manual') {
            fileName = `[${unsavedLabel}${currentUnsaved}]`;
        } else {
            fileName = `${unsavedLabel}${currentUnsaved}`;
        }

        const tab = {
            id: generateTabId(),
            fileName: fileName,
            filePath: filePath,
            content: '',
            encoding: appState.defaultEncoding || 'UTF-8',
            eol: appState.defaultEol || 'CRLF',
            editorState: createTabState('', { wordWrap: appState.wordWrap, lineNumbers: appState.lineNumbers, indentGuides: appState.indentGuides, invisibleCharacters: appState.invisibleCharacters, eofMarker: appState.eofMarker, tabBehavior: appState.tabBehavior, autoCloseBrackets: appState.autoCloseBrackets }),
            wordWrap: appState.wordWrap,
            lineNumbers: appState.lineNumbers,
            ruler: appState.ruler,
            indentGuides: appState.indentGuides,
            invisibleCharacters: appState.invisibleCharacters,
            rulerMarkers: [],
            isDirty: false,
            isReadOnly: false,
            isSaving: false,
            savePromise: null,
            createdTimestamp: '',
            unsavedNumber: currentUnsaved,
        };

        appState.tabs.push(tab);
        await switchTab(tab.id);
        renderTabs();
    } catch (error) {
        console.error('Failed to create new file:', error);
        updateStatus(t('tabs.error.createFailed'), 'error');
    }
}

// タブ切り替え
export async function switchTab(tabId) {
    try {
        // 前のタブを保存（異なるタブへ切り替える場合のみ）
        if (appState.currentTab && appState.currentTab !== tabId) {
            const currentIdx = appState.tabs.findIndex(t => t.id === appState.currentTab);
            if (currentIdx !== -1) {
                const state = getEditorState();
                if (state) {
                    appState.tabs[currentIdx].editorState = state;
                    appState.tabs[currentIdx].content = state.doc.toString();
                }

                const ok = await persistTabWithRecovery(appState.tabs[currentIdx], 'tab-switch');
                if (!ok) {
                    return;
                }
            }
        }

        // 新しいタブに切り替え
        appState.currentTab = tabId;
        const tab = appState.tabs.find(t => t.id === tabId);

        if (tab) {
            const wrapState = tab.wordWrap !== undefined ? tab.wordWrap : appState.wordWrap;
            const lineNumbersState = tab.lineNumbers !== undefined ? tab.lineNumbers : appState.lineNumbers;
            const rulerState = tab.ruler !== undefined ? tab.ruler : appState.ruler;
            const indentGuidesState = tab.indentGuides !== undefined ? tab.indentGuides : appState.indentGuides;
            const invisibleCharactersState = tab.invisibleCharacters !== undefined ? tab.invisibleCharacters : appState.invisibleCharacters;

            if (!tab.editorState) {
                tab.editorState = createTabState(tab.content || '', {
                    wordWrap: wrapState,
                    lineNumbers: lineNumbersState,
                    indentGuides: indentGuidesState,
                    invisibleCharacters: invisibleCharactersState,
                    eofMarker: appState.eofMarker,
                    tabBehavior: appState.tabBehavior,
                    autoCloseBrackets: appState.autoCloseBrackets,
                    readOnly: !!tab.isReadOnly
                });
            }
            setEditorState(tab.editorState);
            focusEditor();

            applyReadOnly(!!tab.isReadOnly);
            applyWordWrap(wrapState);
            applyLineNumbers(lineNumbersState);
            applyRuler(rulerState);
            applyIndentGuides(indentGuidesState);
            applyInvisibleCharacters(invisibleCharactersState);
            applyEofMarker(appState.eofMarker);
            applyIndent(appState.tabBehavior);
            applyAutoIndent(appState.autoIndent);
            applyAutoCloseBrackets(appState.autoCloseBrackets);
            renderTabs();
            updateEditorMetrics();
            updateTabStatus(tab);

            window.dispatchEvent(new CustomEvent('tab-switched'));
        }
    } catch (error) {
        console.error('Failed to switch tab:', error);
        updateStatus(t('tabs.error.switchFailed'), 'error');
    }
}

// タブを削除
export async function closeTab(tabId) {
    const idx = appState.tabs.findIndex(t => t.id === tabId);

    if (idx === -1) return;

    const tab = appState.tabs[idx];
    const ok = await persistTabWithRecovery(tab, 'tab-close');
    if (!ok) {
        return;
    }

    appState.tabs.splice(idx, 1);

    if (appState.currentTab === tabId) {
        if (appState.tabs.length > 0) {
            const nextIdx = Math.min(idx, appState.tabs.length - 1);
            await switchTab(appState.tabs[nextIdx].id);
        } else {
            appState.currentTab = null;
            setEditorState(createTabState('', { eofMarker: appState.eofMarker }));
            await createNewTab();
        }
    }

    renderTabs();
    updateEditorMetrics();
}

// タブを再描画
export function renderTabs() {
    if (!elements.tabsContainer) return;

    elements.tabsContainer.innerHTML = '';

    appState.tabs.forEach(tab => {
        const tabEl = document.createElement('div');
        tabEl.className = 'tab' + (tab.id === appState.currentTab ? ' active' : '');

        const nameEl = document.createElement('span');
        nameEl.className = 'tab-name';
        if (tab.isDirty) {
            nameEl.classList.add('dirty');
        }
        if (tab.isReadOnly) {
            nameEl.classList.add('read-only');
        }
        nameEl.textContent = formatTabDisplayName(tab.fileName);

        const closeEl = document.createElement('span');
        closeEl.className = 'tab-close';
        closeEl.textContent = '×';
        closeEl.addEventListener('click', (e) => {
            e.stopPropagation();
            closeTab(tab.id);
        });

        tabEl.appendChild(nameEl);
        tabEl.appendChild(closeEl);
        tabEl.addEventListener('click', () => switchTab(tab.id));
        elements.tabsContainer.appendChild(tabEl);
    });

    // アクティブなタブを可視領域へ自動スクロールする
    const activeTab = elements.tabsContainer.querySelector('.tab.active');
    if (activeTab) {
        requestAnimationFrame(() => {
            const container = elements.tabsContainer;
            const activeRect = activeTab.getBoundingClientRect();
            const containerRect = container.getBoundingClientRect();

            const relativeLeft = activeRect.left - containerRect.left;
            const relativeRight = activeRect.right - containerRect.left;

            if (relativeLeft < 0) {
                container.scrollBy({ left: relativeLeft, behavior: 'smooth' });
            } else if (relativeRight > containerRect.width) {
                container.scrollBy({ left: relativeRight - containerRect.width, behavior: 'smooth' });
            }
        });
    }

    // タブ0件時のエディタ状態（グレーアウト・案内表示）を連動
    updateEditorEmptyState();
}

// タブが0件時のエディタのグレーアウト・案内表示の切り替え
export function updateEditorEmptyState() {
    const hasTabs = appState.tabs && appState.tabs.length > 0;
    if (elements.editor) {
        if (!hasTabs) {
            elements.editor.classList.add('no-tabs');
        } else {
            elements.editor.classList.remove('no-tabs');
        }
    }
    if (elements.emptyEditorNotice) {
        if (!hasTabs) {
            elements.emptyEditorNotice.classList.remove('hidden');
        } else {
            elements.emptyEditorNotice.classList.add('hidden');
        }
    }
}


// タブ切り替え（Ctrl + Tab などのナビゲーション用）
export async function switchTabByOffset(offset) {
    if (appState.tabs.length <= 1) return;
    const currentIdx = appState.tabs.findIndex(t => t.id === appState.currentTab);
    if (currentIdx === -1) return;

    let nextIdx = currentIdx + offset;
    if (nextIdx >= appState.tabs.length) {
        nextIdx = 0;
    } else if (nextIdx < 0) {
        nextIdx = appState.tabs.length - 1;
    }

    await switchTab(appState.tabs[nextIdx].id);
}

// タブ領域のマウスホイールによる水平スクロール
export function setupTabScrollWheel() {
    const tabsContainer = elements.tabsContainer;
    if (!tabsContainer) return;

    tabsContainer.addEventListener('wheel', (e) => {
        if (e.deltaY !== 0) {
            e.preventDefault();
            tabsContainer.scrollLeft += e.deltaY;
        }
    }, { passive: false });
}
