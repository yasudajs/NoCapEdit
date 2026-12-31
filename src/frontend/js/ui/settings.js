import { t } from '../../i18n.js';
import { appState, elements, savedEditorCursor, setSavedEditorCursor, DEFAULT_MONOSPACE_FONTS } from '../state.js';
import { invoke, openDialog, ensureTauriApi, appWindow, emit } from '../core/tauri.js';
import { updateStatus, renderTabs, createNewTab, getCurrentTab, updateTabStatus } from './tabs.js';
import { updateEditorMetrics, applyWordWrap, applyLineNumbers, applyRuler, applyIndentGuides, applyInvisibleCharacters, applyEofMarker, applyAutoIndent, applyAutoCloseBrackets, applyFontSize, applyLineHeight } from './editor.js';
import { getSelection, setSelection, focusEditor, updateIndent } from './codemirror.js';
import { autoSave, shouldDeleteEmptyFile, promptAndOrganizeExistingFiles } from '../core/fileSystem.js';
import { applyThemeUI, applyFontFamily } from './theme.js';
import { closeFontPicker, isFontPickerOpen, updateFontPickerTriggerLabel } from './fontPicker.js';
import { isRecentFilesDialogOpen, closeRecentFilesDialog } from './recentFiles.js';

import { saveApplicationSettings } from '../core/settingsManager.js';


export function toggleSettingsDialog() {
    if (elements.settingsDialog.classList.contains('hidden')) {
        openSettingsDialog(false);
    } else {
        closeSettingsDialog();
    }
}

export function closeSettingsDialog(options = { restoreFocus: true }) {
    if (!elements.settingsDialog) return;
    closeFontPicker(false);
    elements.settingsDialog.classList.add('hidden');
    if (elements.settingsBtn) {
        elements.settingsBtn.classList.remove('open');
    }

    if (options.restoreFocus !== false) {
        focusEditor();
        if (savedEditorCursor !== null) {
            setSelection(savedEditorCursor.selectionStart, savedEditorCursor.selectionEnd);
            setSavedEditorCursor(null);
        }
    }
}

export function openSettingsDialog(isMissingFolder = false) {
    if (isRecentFilesDialogOpen()) {
        closeRecentFilesDialog({ restoreFocus: false });
    }

    if (savedEditorCursor === null) {
        const sel = getSelection();
        setSavedEditorCursor({
            selectionStart: sel.from,
            selectionEnd: sel.to,
        });
    }

    if (elements.homeFolderInput) {
        elements.homeFolderInput.value = appState.homeFolder || '';
    }
    if (elements.fileOrganizationSelectModal) {
        elements.fileOrganizationSelectModal.value = appState.fileOrganization ? 'true' : 'false';
    }
    updateFontPickerTriggerLabel();
    if (elements.fontSizeSelectModal) {
        elements.fontSizeSelectModal.value = String(appState.savedFontSize || appState.fontSize || 20);
    }
    if (elements.lineHeightSelectModal) {
        elements.lineHeightSelectModal.value = Number(appState.savedLineHeight || appState.lineHeight || 1.5).toFixed(1);
    }
    if (elements.tabBehaviorSelectModal) {
        if (appState.tabBehavior === 'tab') {
            appState.tabBehavior = 'tab4';
        }
        elements.tabBehaviorSelectModal.value = appState.tabBehavior || 'tab4';
    }
    if (elements.autoIndentSelectModal) {
        elements.autoIndentSelectModal.value = appState.autoIndent !== false ? 'true' : 'false';
    }
    if (elements.autoCloseBracketsSelectModal) {
        elements.autoCloseBracketsSelectModal.value = appState.autoCloseBrackets !== false ? 'true' : 'false';
    }
    if (elements.saveModeSelectModal) {
        elements.saveModeSelectModal.value = appState.saveMode || 'auto';
    }
    if (elements.defaultEncodingSelectModal) {
        elements.defaultEncodingSelectModal.value = appState.defaultEncoding || 'UTF-8';
    }
    if (elements.defaultEolSelectModal) {
        elements.defaultEolSelectModal.value = appState.defaultEol || 'CRLF';
    }
    if (elements.charCountModeSelectModal) {
        elements.charCountModeSelectModal.value = appState.charCountMode || 'with_newline';
    }
    if (elements.wordWrapSelectModal) {
        elements.wordWrapSelectModal.value = appState.wordWrap !== false ? 'true' : 'false';
    }
    if (elements.lineNumbersSelectModal) {
        elements.lineNumbersSelectModal.value = appState.lineNumbers ? 'true' : 'false';
    }
    if (elements.rulerSelectModal) {
        elements.rulerSelectModal.value = appState.ruler ? 'true' : 'false';
    }
    if (elements.indentGuidesSelectModal) {
        elements.indentGuidesSelectModal.value = appState.indentGuides ? 'true' : 'false';
    }
    if (elements.invisibleCharactersSelectModal) {
        elements.invisibleCharactersSelectModal.value = appState.invisibleCharacters ? 'true' : 'false';
    }
    if (elements.eofMarkerSelectModal) {
        elements.eofMarkerSelectModal.value = appState.eofMarker !== false ? 'true' : 'false';
    }
    if (elements.folderHint) {
        elements.folderHint.textContent = isMissingFolder
            ? t('settings.folder.hint.missing')
            : t('settings.folder.hint.default');
    }
    
    if (elements.settingsDialog) {
        elements.settingsDialog.classList.remove('hidden');
    }
    if (elements.settingsBtn && !isMissingFolder) {
        elements.settingsBtn.classList.add('open');
    }

    if (elements.browseFolderBtn) {
        elements.browseFolderBtn.onclick = async () => {
            if (!openDialog) {
                return;
            }

            try {
                const selected = await openDialog({ directory: true, multiple: false });
                if (typeof selected === 'string' && selected.trim() !== '') {
                    if (elements.homeFolderInput) {
                        elements.homeFolderInput.value = selected;
                    }
                    await saveSettings();
                }
            } catch (error) {
                console.error('Folder browse failed:', error);
            }
        };
    }

    // 設定ドックを開いた直後に「参照...」ボタンへ初期フォーカスをセット
    if (elements.browseFolderBtn) {
        setTimeout(() => {
            elements.browseFolderBtn.focus();
        }, 50);
    }
}

// 設定ドック内のフォーカストラップおよびキーボードナビゲーション設定
export function setupSettingsNavigation() {
    if (!elements.settingsDialog) return;

    elements.settingsDialog.addEventListener('keydown', (e) => {
        // Esc キーで設定を閉じる（フォントピッカー展開中はピッカーのみ閉じる）
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (isFontPickerOpen()) {
                closeFontPicker(true);
                return;
            }
            closeSettingsDialog();
            return;
        }

        // Tab キーによる項目循環移動
        if (e.key === 'Tab') {
            const focusableElements = [
                elements.browseFolderBtn,
                elements.fileOrganizationSelectModal,
                elements.fontFamilyTrigger,
                elements.fontSizeSelectModal,
                elements.lineHeightSelectModal,
                elements.tabBehaviorSelectModal,
                elements.autoIndentSelectModal,
                elements.autoCloseBracketsSelectModal,
                elements.saveModeSelectModal,
                elements.defaultEncodingSelectModal,
                elements.defaultEolSelectModal,
                elements.charCountModeSelectModal,
                elements.wordWrapSelectModal,
                elements.lineNumbersSelectModal,
                elements.rulerSelectModal,
                elements.indentGuidesSelectModal,
                elements.invisibleCharactersSelectModal,
                elements.eofMarkerSelectModal,
                elements.themeSelectModal
            ].filter(el => el && !el.disabled && el.offsetParent !== null);

            if (focusableElements.length === 0) return;

            const firstEl = focusableElements[0];
            const lastEl = focusableElements[focusableElements.length - 1];

            if (e.shiftKey) {
                // Shift + Tab: 先頭要素で押したら末尾へ
                if (document.activeElement === firstEl) {
                    e.preventDefault();
                    lastEl.focus();
                }
            } else {
                // Tab: 末尾要素で押したら先頭へ
                if (document.activeElement === lastEl) {
                    e.preventDefault();
                    firstEl.focus();
                }
            }
        }
    });
}


export async function saveSettings() {
    const homeFolder = elements.homeFolderInput ? elements.homeFolderInput.value : appState.homeFolder;
    const fileOrganization = elements.fileOrganizationSelectModal ? (elements.fileOrganizationSelectModal.value === 'true') : appState.fileOrganization;
    const fontSize = elements.fontSizeSelectModal ? parseInt(elements.fontSizeSelectModal.value, 10) : (appState.savedFontSize || appState.fontSize || 20);
    const lineHeight = elements.lineHeightSelectModal ? parseFloat(elements.lineHeightSelectModal.value) : (appState.savedLineHeight || appState.lineHeight || 1.5);
    const tabBehavior = elements.tabBehaviorSelectModal ? elements.tabBehaviorSelectModal.value : appState.tabBehavior;
    const autoIndent = elements.autoIndentSelectModal ? (elements.autoIndentSelectModal.value === 'true') : appState.autoIndent;
    const autoCloseBrackets = elements.autoCloseBracketsSelectModal ? (elements.autoCloseBracketsSelectModal.value === 'true') : appState.autoCloseBrackets;
    const saveMode = elements.saveModeSelectModal ? elements.saveModeSelectModal.value : appState.saveMode;
    const defaultEncoding = elements.defaultEncodingSelectModal ? elements.defaultEncodingSelectModal.value : (appState.defaultEncoding || 'UTF-8');
    const defaultEol = elements.defaultEolSelectModal ? elements.defaultEolSelectModal.value : (appState.defaultEol || 'CRLF');
    const charCountMode = elements.charCountModeSelectModal ? elements.charCountModeSelectModal.value : appState.charCountMode;
    const wordWrap = elements.wordWrapSelectModal ? (elements.wordWrapSelectModal.value === 'true') : appState.wordWrap;
    const lineNumbers = elements.lineNumbersSelectModal ? (elements.lineNumbersSelectModal.value === 'true') : appState.lineNumbers;
    const ruler = elements.rulerSelectModal ? (elements.rulerSelectModal.value === 'true') : appState.ruler;
    const indentGuides = elements.indentGuidesSelectModal ? (elements.indentGuidesSelectModal.value === 'true') : appState.indentGuides;
    const invisibleCharacters = elements.invisibleCharactersSelectModal ? (elements.invisibleCharactersSelectModal.value === 'true') : appState.invisibleCharacters;
    const eofMarker = elements.eofMarkerSelectModal ? (elements.eofMarkerSelectModal.value === 'true') : appState.eofMarker;
    const previousSaveMode = appState.saveMode;
    const previousHomeFolder = appState.homeFolder;
    const previousFileOrganization = appState.fileOrganization;

    if (!homeFolder) {
        alert(t('settings.alert.home.folder.required'));
        return;
    }

    try {
        const wordWrapChanged = (appState.wordWrap !== wordWrap);
        const lineNumbersChanged = (appState.lineNumbers !== lineNumbers);
        const rulerChanged = (appState.ruler !== ruler);
        const indentGuidesChanged = (appState.indentGuides !== indentGuides);
        const invisibleCharactersChanged = (appState.invisibleCharacters !== invisibleCharacters);
        const eofMarkerChanged = (appState.eofMarker !== eofMarker);

        appState.homeFolder = homeFolder;
        appState.fileOrganization = fileOrganization;
        appState.savedFontSize = fontSize;
        appState.fontSize = fontSize;
        appState.savedLineHeight = lineHeight;
        appState.lineHeight = lineHeight;
        appState.tabBehavior = tabBehavior;
        appState.saveMode = saveMode;
        appState.defaultEncoding = defaultEncoding;
        appState.defaultEol = defaultEol;
        appState.charCountMode = charCountMode;
        appState.wordWrap = wordWrap;
        appState.lineNumbers = lineNumbers;
        appState.ruler = ruler;
        appState.indentGuides = indentGuides;
        appState.invisibleCharacters = invisibleCharacters;
        appState.eofMarker = eofMarker;
        appState.autoIndent = autoIndent;
        appState.autoCloseBrackets = autoCloseBrackets;

        // 現在アクティブなタブの一時設定は、設定ドックで明示的に変更された項目のみ更新して即時反映
        if (appState.currentTab) {
            const currentTab = getCurrentTab();
            if (currentTab) {
                if (wordWrapChanged) currentTab.wordWrap = wordWrap;
                if (lineNumbersChanged) currentTab.lineNumbers = lineNumbers;
                if (rulerChanged) currentTab.ruler = ruler;
                if (indentGuidesChanged) currentTab.indentGuides = indentGuides;
                if (invisibleCharactersChanged) currentTab.invisibleCharacters = invisibleCharacters;
            }
        }
        if (wordWrapChanged) applyWordWrap(wordWrap);
        if (lineNumbersChanged) applyLineNumbers(lineNumbers);
        if (rulerChanged) applyRuler(ruler);
        if (indentGuidesChanged) applyIndentGuides(indentGuides);
        if (invisibleCharactersChanged) applyInvisibleCharacters(invisibleCharacters);
        if (eofMarkerChanged) applyEofMarker(eofMarker);
        applyFontSize();
        applyLineHeight();
        updateIndent(tabBehavior);
        applyAutoIndent(autoIndent);
        applyAutoCloseBrackets(autoCloseBrackets);

        await saveApplicationSettings();

        await handleSaveModeSwitch(previousSaveMode, saveMode);
        
        updateEditorMetrics();
        if (appState.tabs.length === 0) {
            await createNewTab();
        } else {
            const currentTab = getCurrentTab();
            if (currentTab) {
                updateTabStatus(currentTab);
            } else {
                updateStatus(t('status.ready'));
            }
        }

        const turnedOn = (!previousFileOrganization && fileOrganization);
        const normalizePath = (p) => (p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
        const homeFolderChangedWhileOn = (
            fileOrganization &&
            previousHomeFolder &&
            normalizePath(previousHomeFolder) !== normalizePath(homeFolder)
        );
        if (turnedOn || homeFolderChangedWhileOn) {
            await promptAndOrganizeExistingFiles(homeFolder);
        }
    } catch (error) {
        console.error('Failed to save settings:', error);
        updateStatus(t('status.error.settings.save'), 'error');
    }
}


export async function onThemeChange(newTheme) {
    appState.theme = newTheme;
    applyThemeUI(newTheme);

    try {
        await invoke('apply_theme', { theme: newTheme });
    } catch (error) {
        console.error('Failed to apply theme to window:', error);
    }

    if (emit) {
        try {
            await emit('theme-changed', { theme: newTheme });
        } catch (eventError) {
            console.error('Failed to emit theme-changed event:', eventError);
        }
    }

    await saveApplicationSettings();
}


export function onFontFamilyChange(newFamilyOrEvent) {
    if (typeof newFamilyOrEvent === 'string') {
        appState.fontFamily = newFamilyOrEvent;
    } else if (newFamilyOrEvent && newFamilyOrEvent.target) {
        appState.fontFamily = newFamilyOrEvent.target.value;
    }
    updateFontPickerTriggerLabel();
    applyFontFamily();
    saveSettings();
}

async function handleSaveModeSwitch(previousSaveMode, saveMode) {
    if (previousSaveMode === saveMode) return;

    if (appState.autosaveTimer) {
        clearTimeout(appState.autosaveTimer);
        appState.autosaveTimer = null;
    }

    if (previousSaveMode === 'manual' && saveMode === 'auto') {
        for (const tab of appState.tabs) {
            if (!tab.filePath) {
                if (tab.fileName.startsWith(`[${t('tabs.unsaved.label')}`) && tab.fileName.endsWith(']')) {
                    tab.fileName = tab.fileName.slice(1, -1);
                } else if (!tab.fileName.startsWith(t('tabs.unsaved.label'))) {
                    tab.fileName = `${t('tabs.unsaved.label')}${tab.unsavedNumber}`;
                }
                if (tab.content.trim() !== '') {
                    tab.isDirty = true;
                }
            }
        }
        renderTabs();
        autoSave();
    } else if (previousSaveMode === 'auto' && saveMode === 'manual') {
        for (const tab of appState.tabs) {
            if (shouldDeleteEmptyFile(tab)) {
                try {
                    await invoke('delete_text_file', { filePath: tab.filePath, homeFolder: appState.homeFolder });
                    tab.filePath = '';
                } catch (err) {
                    console.error('Failed to delete empty file on mode switch:', err);
                }
            }

            if (!tab.filePath) {
                if (tab.fileName.startsWith(t('tabs.unsaved.label'))) {
                    tab.fileName = `[${tab.fileName}]`;
                } else if (!tab.fileName.startsWith(`[${t('tabs.unsaved.label')}`)) {
                    tab.fileName = `[${t('tabs.unsaved.label')}${tab.unsavedNumber}]`;
                }
            }
        }
        renderTabs();
    }
}

