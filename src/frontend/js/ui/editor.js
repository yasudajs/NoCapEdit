import { t } from '../../i18n.js';
import { appState, elements } from '../state.js';
import { MAX_FONT_SIZE, MIN_FONT_SIZE, MAX_LINE_HEIGHT, MIN_LINE_HEIGHT, LINE_HEIGHT_STEP, AUTOSAVE_DELAY_MS } from '../state.js';
import { renderTabs, updateTabStatus } from './tabs.js';
import { autoSave } from '../core/fileSystem.js';
import { getContent, setContent, getCursorMetrics, getSelection, setSelection, replaceRange, focusEditor, getEditorState, updateWrap, updateLineNumbers, updateIndentGuides, updateInvisibleCharacters, updateEofMarker, updateIndent, updateAutoIndent, updateAutoCloseBrackets, updateReadOnly, getEditorView, insertTimestampCommand, resyncEditorPosition } from './codemirror.js';
import { isFindWidgetOpen, updateMatches } from './findReplace.js';
import { setRulerVisibility, updateRulerCursor, syncRulerMetrics } from './ruler.js';

export { resyncEditorPosition };

export function syncCurrentEditorToState() {
    if (!appState.currentTab) {
        return;
    }
    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) {
        return;
    }

    const state = getEditorState();
    if (state) {
        tab.editorState = state;
        tab.content = state.doc.toString();
    } else {
        tab.content = getContent();
    }
}

export function updateEditorMetrics() {
    if (!elements.statusMetrics) return;

    if (!appState.currentTab || !appState.tabs || appState.tabs.length === 0) {
        elements.statusMetrics.textContent = '';
        if (elements.statusEolSep) elements.statusEolSep.classList.add('hidden');
        if (elements.statusEolBtn) elements.statusEolBtn.classList.add('hidden');
        if (elements.statusEncodingSep) elements.statusEncodingSep.classList.add('hidden');
        if (elements.statusEncodingBtn) elements.statusEncodingBtn.classList.add('hidden');
        if (elements.statusReadOnlySep) elements.statusReadOnlySep.classList.add('hidden');
        if (elements.statusReadOnlyBtn) elements.statusReadOnlyBtn.classList.add('hidden');
        return;
    }

    const metrics = getCursorMetrics(appState.charCountMode || 'with_newline');
    updateRulerCursor();

    let charDisplay = '';
    if (metrics.isSelected) {
        charDisplay = t('editor.metrics.selection', { selected: metrics.selectedChars, total: metrics.totalChars });
    } else {
        charDisplay = t('editor.metrics.length', { total: metrics.totalChars });
    }

    const lh = appState.lineHeight || 1.5;
    const fs = appState.fontSize || 20;

    const basePositionStr = t('editor.metrics.position', { line: metrics.line, col: metrics.col });
    const positionStr = metrics.selectionCount > 1
        ? `${basePositionStr} ${t('editor.metrics.multiSelection', { count: metrics.selectionCount })}`
        : basePositionStr;
    const fontStr = t('editor.metrics.font', { size: fs });
    const lhStr = t('editor.metrics.lh', { lh: lh.toFixed(1) });
    elements.statusMetrics.textContent = `${positionStr} | ${charDisplay} | ${fontStr} | ${lhStr}`;

    const currentTab = appState.tabs.find(t => t.id === appState.currentTab);
    const eolLabel = (currentTab && currentTab.eol) ? currentTab.eol : (appState.defaultEol || 'CRLF');
    const encodingLabel = (currentTab && currentTab.encoding) ? currentTab.encoding : (appState.defaultEncoding || 'UTF-8');
    const isReadOnly = !!(currentTab && currentTab.isReadOnly);

    if (elements.statusEolSep) elements.statusEolSep.classList.remove('hidden');
    if (elements.statusEolBtn) {
        elements.statusEolBtn.textContent = eolLabel;
        elements.statusEolBtn.disabled = isReadOnly;
        elements.statusEolBtn.classList.remove('hidden');
    }
    if (elements.statusEncodingSep) elements.statusEncodingSep.classList.remove('hidden');
    if (elements.statusEncodingBtn) {
        elements.statusEncodingBtn.textContent = encodingLabel;
        elements.statusEncodingBtn.classList.remove('hidden');
    }
    if (elements.statusReadOnlySep) elements.statusReadOnlySep.classList.remove('hidden');
    if (elements.statusReadOnlyBtn) {
        elements.statusReadOnlyBtn.textContent = isReadOnly ? 'Read' : 'Write';
        elements.statusReadOnlyBtn.classList.toggle('read-only', isReadOnly);
        elements.statusReadOnlyBtn.classList.remove('hidden');
    }
}

export function applyReadOnly(enabled) {
    const isReadOnly = !!enabled;
    updateReadOnly(isReadOnly);
    if (elements.editor) {
        elements.editor.classList.toggle('read-only-mode', isReadOnly);
    }
}

export function onEditorInput() {
    if (!appState.currentTab) return;

    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab || tab.isReadOnly) return;

    const wasDirty = tab.isDirty;
    const state = getEditorState();
    if (state) {
        tab.editorState = state;
        tab.content = state.doc.toString();
    } else {
        tab.content = getContent();
    }
    tab.isDirty = true;
    tab.autoSaveBlockedSignature = null;

    if (!wasDirty) {
        renderTabs();
    }
    updateEditorMetrics();

    updateTabStatus(tab, t('tabs.state.editing'));

    // 検索バーが開いている場合はマッチ件数を同期更新
    if (typeof isFindWidgetOpen === 'function' && isFindWidgetOpen()) {
        updateMatches(false);
    }

    // 自動保存タイマーをリセット
    if (appState.saveMode !== 'manual') {
        clearTimeout(appState.autosaveTimer);
        appState.autosaveTimer = setTimeout(() => {
            autoSave();
        }, AUTOSAVE_DELAY_MS);
    }
}

export function zoomIn() {
    if (appState.fontSize < MAX_FONT_SIZE) {
        appState.fontSize = Math.min(MAX_FONT_SIZE, appState.fontSize + 1);
        applyFontSize();
    }
}

export function zoomOut() {
    if (appState.fontSize > MIN_FONT_SIZE) {
        appState.fontSize = Math.max(MIN_FONT_SIZE, appState.fontSize - 1);
        applyFontSize();
    }
}

export function applyFontSize() {
    if (appState.fontSize) {
        document.documentElement.style.setProperty('--editor-font-size', `${appState.fontSize}px`);
    }
    updateEditorMetrics();
    syncRulerMetrics();
}

export function applyLineHeight() {
    if (appState.lineHeight) {
        document.documentElement.style.setProperty('--editor-line-height', appState.lineHeight);
    }
    updateEditorMetrics();
}

export function increaseLineHeight() {
    if (appState.lineHeight < MAX_LINE_HEIGHT) {
        appState.lineHeight = Math.min(MAX_LINE_HEIGHT, appState.lineHeight + LINE_HEIGHT_STEP);
        applyLineHeight();
    }
}

export const DEFAULT_FONT_SIZE = 20;
export const DEFAULT_LINE_HEIGHT = 1.5;

export function resetZoomAndLineHeight() {
    appState.fontSize = appState.savedFontSize || DEFAULT_FONT_SIZE;
    appState.lineHeight = appState.savedLineHeight || DEFAULT_LINE_HEIGHT;
    applyFontSize();
    applyLineHeight();
}

export function decreaseLineHeight() {
    if (appState.lineHeight > MIN_LINE_HEIGHT) {
        appState.lineHeight = Math.max(MIN_LINE_HEIGHT, Number((appState.lineHeight - 0.1).toFixed(1)));
        applyLineHeight();
    }
}

/**
 * エディタの折り返し設定を適用する
 * @param {boolean} enable - 折り返しを有効にするかどうか
 */
export function applyWordWrap(enable) {
    updateWrap(enable);
}

export function toggleWordWrap() {
    if (!appState.currentTab) return;
    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;
    const currentWrap = tab.wordWrap !== undefined ? tab.wordWrap : appState.wordWrap;
    const newWrap = !currentWrap;
    tab.wordWrap = newWrap;
    applyWordWrap(newWrap);
    console.log(`[WordWrap] タブ "${tab.fileName}" の折り返しを ${newWrap ? 'ON' : 'OFF'} に切り替えました`);
}

/**
 * エディタの行番号表示設定を適用する
 * @param {boolean} enable - 行番号を表示するかどうか
 */
export function applyLineNumbers(enable) {
    updateLineNumbers(enable);
    syncRulerMetrics();
}

export function toggleLineNumbers() {
    if (!appState.currentTab) return;
    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;
    const currentLineNumbers = tab.lineNumbers !== undefined ? tab.lineNumbers : appState.lineNumbers;
    const newLineNumbers = !currentLineNumbers;
    tab.lineNumbers = newLineNumbers;
    applyLineNumbers(newLineNumbers);
    console.log(`[LineNumbers] タブ "${tab.fileName}" の行番号表示を ${newLineNumbers ? 'ON' : 'OFF'} に切り替えました`);
}

/**
 * エディタのルーラー表示設定を適用する
 * @param {boolean} enable - ルーラーを表示するかどうか
 */
export function applyRuler(enable) {
    setRulerVisibility(enable);
}

export function toggleRuler() {
    if (!appState.currentTab) return;
    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;
    const currentRuler = tab.ruler !== undefined ? tab.ruler : appState.ruler;
    const newRuler = !currentRuler;
    tab.ruler = newRuler;
    applyRuler(newRuler);
    console.log(`[Ruler] タブ "${tab.fileName}" のルーラー表示を ${newRuler ? 'ON' : 'OFF'} に切り替えました`);
}

/**
 * エディタのインデントガイド表示設定を適用する
 * @param {boolean} enable - インデントガイドを表示するかどうか
 */
export function applyIndentGuides(enable) {
    updateIndentGuides(enable);
}

/**
 * エディタのインデント設定（タブ幅・挙動）を適用する
 * @param {string} tabBehavior - インデント挙動 ('tab4' | 'tab2' | 'space4' | 'space2')
 */
export function applyIndent(tabBehavior) {
    updateIndent(tabBehavior);
}

/**
 * エディタの自動インデント設定を適用する
 * @param {boolean} enable - 自動インデントを有効にするかどうか
 */
export function applyAutoIndent(enable) {
    updateAutoIndent(enable);
}

/**
 * エディタの括弧補完設定を適用する
 * @param {boolean} enable - 括弧の補完を有効にするかどうか
 */
export function applyAutoCloseBrackets(enable) {
    updateAutoCloseBrackets(enable);
}

export function toggleIndentGuides() {
    if (!appState.currentTab) return;
    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;
    const currentIndentGuides = tab.indentGuides !== undefined ? tab.indentGuides : appState.indentGuides;
    const newIndentGuides = !currentIndentGuides;
    tab.indentGuides = newIndentGuides;
    applyIndentGuides(newIndentGuides);
    console.log(`[IndentGuides] タブ "${tab.fileName}" のインデントガイド表示を ${newIndentGuides ? 'ON' : 'OFF'} に切り替えました`);
}

/**
 * エディタの不可視文字表示設定を適用する
 * @param {boolean} enable - 不可視文字を表示するかどうか
 */
export function applyInvisibleCharacters(enable) {
    updateInvisibleCharacters(enable);
}

export function toggleInvisibleCharacters() {
    if (!appState.currentTab) return;
    const tab = appState.tabs.find(t => t.id === appState.currentTab);
    if (!tab) return;
    const currentInvisibleChars = tab.invisibleCharacters !== undefined ? tab.invisibleCharacters : appState.invisibleCharacters;
    const newInvisibleChars = !currentInvisibleChars;
    tab.invisibleCharacters = newInvisibleChars;
    applyInvisibleCharacters(newInvisibleChars);
    console.log(`[InvisibleChars] タブ "${tab.fileName}" の不可視文字表示を ${newInvisibleChars ? 'ON' : 'OFF'} に切り替えました`);
}

/**
 * エディタのファイル終端（EOF）マーカー表示設定を適用する
 * @param {boolean} enable - [EOF] マーカーを表示するかどうか
 */
export function applyEofMarker(enable) {
    updateEofMarker(enable);
}

export function getIndentString() {
    switch (appState.tabBehavior) {
        case 'space2': return '  ';
        case 'space4': return '    ';
        case 'tab2':
        case 'tab4':
        case 'tab':
        default:
            return '\t';
    }
}

/**
 * テキスト置換ヘルパー（Undo対応）
 */
export function applyEditorTextWithUndo(replaceStart, replaceEnd, replacementText, newSelectionStart, newSelectionEnd) {
    replaceRange(replaceStart, replaceEnd, replacementText, newSelectionStart);
    if (newSelectionStart !== undefined && newSelectionEnd !== undefined && newSelectionStart !== newSelectionEnd) {
        setSelection(newSelectionStart, newSelectionEnd);
    }
}

// 現在日時の挿入 (YYYY/MM/DD HH:mm) - 外部呼び出し用
export function insertTimestamp() {
    const view = getEditorView();
    if (view) {
        insertTimestampCommand(view);
        updateEditorMetrics();
    }
}
