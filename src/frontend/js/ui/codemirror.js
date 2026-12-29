import { EditorView, keymap, placeholder as cmPlaceholder, drawSelection, dropCursor, lineNumbers, ViewPlugin, Decoration, WidgetType, layer, RectangleMarker } from '@codemirror/view';
import { EditorState, Compartment, RangeSetBuilder, Text, EditorSelection, StateField, StateEffect } from '@codemirror/state';
import {
    defaultKeymap, history, historyKeymap,
    indentWithTab,
    moveLineUp, moveLineDown,
    copyLineUp, copyLineDown,
    deleteLine
} from '@codemirror/commands';
import { indentUnit, syntaxHighlighting, defaultHighlightStyle, LanguageDescription, IndentContext, getIndentation, indentString } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { search, highlightSelectionMatches } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
    SOFT_BREAK_CHAR,
    stripSoftBreakMarkers,
    normalizePlainTextSoftBreaks,
    serializeToClipboardHtml,
    shouldParseClipboardHtml,
    parseClipboardHtmlToText,
} from '../utils/softBreakClipboard.js';

let editorView = null;
let currentPlaceholder = '';
let changeListeners = [];
let selectionListeners = [];
let pendingImeResync = false;
let autoIndentEnabled = true;
let autoCloseBracketsEnabled = true;

// デフォルトタブサイズ
export const DEFAULT_TAB_SIZE = 4;

// 動的設定変更用 Compartments
export const wrapCompartment = new Compartment();
export const lineNumbersCompartment = new Compartment();
export const indentGuidesCompartment = new Compartment();
export const invisibleCharsCompartment = new Compartment();
export const eofMarkerCompartment = new Compartment();

let cachedCursorHeightKey = '';
let cachedCursorHeight = 0;

/**
 * 現在のエディタフォントに対するテキスト選択ボックスの高さ（line-height: normal 基準）を計測・キャッシュする
 * @param {EditorView} view
 * @returns {number}
 */
function measureTextCursorHeight(view) {
    const style = window.getComputedStyle(view.contentDOM);
    const key = `${style.fontFamily}|${style.fontSize}`;
    if (key === cachedCursorHeightKey && cachedCursorHeight > 0) {
        return cachedCursorHeight;
    }

    const probe = document.createElement('span');
    probe.textContent = 'あAg';
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.whiteSpace = 'pre';
    probe.style.lineHeight = 'normal';
    probe.style.fontFamily = style.fontFamily;
    probe.style.fontSize = style.fontSize;
    view.contentDOM.appendChild(probe);
    const h = probe.getBoundingClientRect().height;
    probe.remove();

    const fontSize = parseFloat(style.fontSize) || 20;
    cachedCursorHeight = h > 0 ? h : Math.round(fontSize * 1.25);
    cachedCursorHeightKey = key;
    return cachedCursorHeight;
}

/**
 * 直前文字の大きさや[EOF]サイズに左右されず、常に範囲選択時と同じテキスト高さに一致するカーソルを描画するレイヤー
 */
const fixedCursorLayer = layer({
    above: true,
    markers(view) {
        const { state } = view;
        const cursors = [];
        const scrollRect = view.scrollDOM.getBoundingClientRect();
        const baseLeft = scrollRect.left - view.scrollDOM.scrollLeft * view.scaleX;
        const baseTop = scrollRect.top - view.scrollDOM.scrollTop * view.scaleY;
        const textHeight = measureTextCursorHeight(view);

        for (const r of state.selection.ranges) {
            const prim = r === state.selection.main;
            const className = prim ? 'cm-cursor cm-cursor-primary' : 'cm-cursor cm-cursor-secondary';
            const pos = view.coordsAtPos(r.head, r.assoc || 1);
            if (!pos) continue;

            const block = view.lineBlockAt(r.head);
            const defaultLH = view.defaultLineHeight || Math.max(1, pos.bottom - pos.top);
            const blockTopViewport = view.documentTop + block.top;
            const rowCount = Math.max(1, Math.round(block.height / defaultLH));
            const rowHeight = block.height / rowCount;
            const midY = (pos.top + pos.bottom) / 2;
            const rowIndex = Math.max(0, Math.min(rowCount - 1, Math.floor((midY - blockTopViewport) / rowHeight)));

            const cursorHeight = Math.min(rowHeight, textHeight);
            const rowTopViewport = blockTopViewport + rowIndex * rowHeight;
            const left = pos.left - baseLeft;
            const top = (rowTopViewport + (rowHeight - cursorHeight) / 2) - baseTop;
            cursors.push(new RectangleMarker(className, left, top, null, cursorHeight));
        }
        return cursors;
    },
    update(update, dom) {
        if (update.transactions.some(tr => tr.selection)) {
            dom.style.animationName = dom.style.animationName === 'cm-blink' ? 'cm-blink2' : 'cm-blink';
        }
        return update.docChanged || update.selectionSet || update.geometryChanged || update.viewportChanged;
    },
    mount(dom) {
        dom.classList.add('cm-cursorLayer');
        dom.style.animationDuration = '1200ms';
    },
    class: 'cm-fixed-cursor-layer'
});
export const indentCompartment = new Compartment();
export const closeBracketsCompartment = new Compartment();
export const themeCompartment = new Compartment();
export const languageCompartment = new Compartment();
export const readOnlyCompartment = new Compartment();

function buildReadOnlyExtension(isReadOnly) {
    if (!isReadOnly) return [];
    return [
        EditorState.readOnly.of(true),
        EditorState.transactionFilter.of(tr => (tr.docChanged ? [] : tr)),
    ];
}

/**
 * ファイル名から対応する CodeMirror LanguageSupport を取得（非同期）
 * @param {string} fileName 
 * @returns {Promise<import('@codemirror/language').LanguageSupport|null>}
 */
export async function getLanguageSupport(fileName) {
    if (!fileName) return null;

    let targetName = fileName;
    if (fileName.toLowerCase().endsWith('.ncmd')) {
        targetName = fileName.slice(0, -5) + '.md';
    } else if (fileName.toLowerCase().endsWith('.nctx')) {
        return null;
    }

    const desc = LanguageDescription.matchFilename(languages, targetName);
    if (desc) {
        try {
            return await desc.load();
        } catch (e) {
            console.warn(`Failed to load language support for ${fileName}:`, e);
            return null;
        }
    }
    return null;
}

// 全ファイル形式共通の括弧・クォート自動補完（オートクローズ）定義（<> は比較演算子との競合防止のため除外）
const defaultCloseBracketsConfig = EditorState.languageData.of(() => [{
    closeBrackets: {
        brackets: ["(", "[", "{", "'", '"', "`"]
    }
}]);

/**
 * 括弧ペアの間にあるかを判定 (例: () [] {}、間に空白のみがある場合も含む)
 * @param {EditorState} state
 * @param {number} pos
 * @returns {{ from: number, to: number } | null}
 */
function isBetweenMatchingBrackets(state, pos) {
    if (pos <= 0 || pos >= state.doc.length) return null;
    const line = state.doc.lineAt(pos);
    const offset = pos - line.from;
    const text = line.text;

    let left = offset - 1;
    while (left >= 0 && (text[left] === ' ' || text[left] === '\t')) {
        left--;
    }
    let right = offset;
    while (right < text.length && (text[right] === ' ' || text[right] === '\t')) {
        right++;
    }

    if (left < 0 || right >= text.length) return null;
    const prev = text[left];
    const next = text[right];
    if ((prev === '(' && next === ')') ||
        (prev === '[' && next === ']') ||
        (prev === '{' && next === '}')) {
        return { from: line.from + left + 1, to: line.from + right };
    }
    return null;
}

/**
 * 行頭空白文字列の表示カラム幅を算出（半角1、タブtabSize、全角スペース2）
 * @param {string} indentStr
 * @param {number} tabSize
 * @returns {number}
 */
function getIndentColumnWidth(indentStr, tabSize) {
    let col = 0;
    for (let i = 0; i < indentStr.length; i++) {
        const ch = indentStr[i];
        if (ch === ' ') {
            col += 1;
        } else if (ch === '\t') {
            col += tabSize - (col % tabSize);
        } else if (ch === '\u3000') {
            col += 2;
        }
    }
    return col;
}

/**
 * 行末の `{` が未閉じであり、改行時に閉じ括弧 `}` を自動挿入すべきかを判定
 * @param {import('@codemirror/state').Text} doc
 * @param {number} lineNumber - 現在の行番号 (1-based)
 * @param {number} baseCol - 現在行のインデントカラム幅
 * @param {number} tabSize - タブ幅
 * @returns {boolean}
 */
function shouldAutoInsertClosingBrace(doc, lineNumber, baseCol, tabSize) {
    let depth = 1;
    const maxLook = Math.min(doc.lines, lineNumber + 2000);

    for (let i = lineNumber + 1; i <= maxLook; i++) {
        const nextLine = doc.line(i);
        const text = nextLine.text;
        const match = /^[ \t\u3000]*/.exec(text);
        const indentStr = match ? match[0] : '';

        // 空白のみの行はスキップ
        if (indentStr.length === text.length) {
            continue;
        }

        const nextCol = getIndentColumnWidth(indentStr, tabSize);
        const firstChar = text[indentStr.length];

        // 現在の行より浅いインデントの閉じ括弧 `}` に到達した時点でまだ閉じていなければ未閉じ
        if (nextCol < baseCol && firstChar === '}') {
            return true;
        }

        // 同じインデント階層で、現在のブロックに対応する閉じ括弧 `}` が既に存在する場合
        if (nextCol === baseCol && firstChar === '}' && depth === 1) {
            return false;
        }

        // 行内の波括弧のネスト深さを更新
        for (let j = indentStr.length; j < text.length; j++) {
            const ch = text[j];
            if (ch === '{') {
                depth++;
            } else if (ch === '}') {
                depth--;
                if (depth <= 0) {
                    return false;
                }
            }
        }
    }

    return true;
}

/**
 * VS Code準拠の自動インデント改行コマンド
 * テキストファイル等では当該行の行頭のスペース（全角・半角）およびタブの状態をそのまま次の行に反映し、
 * プログラミング言語等では言語の構文インデントルール（ブロック開始等でのインデント増加）および閉じ括弧の自動挿入も適用する
 * @param {EditorView} view
 * @returns {boolean}
 */
export function customInsertNewlineAndIndent(view) {
    if (view.state.readOnly) return false;
    if (view.composing) return false;

    const { state, dispatch } = view;

    // 自動インデントが無効な場合: インデントを引き継がず単純な改行のみを実行
    if (!autoIndentEnabled) {
        const changes = state.changeByRange(range => ({
            changes: { from: range.from, to: range.to, insert: Text.of(["", ""]) },
            range: EditorSelection.cursor(range.from + 1)
        }));
        dispatch(state.update(changes, { scrollIntoView: true, userEvent: "input" }));
        return true;
    }

    const changes = state.changeByRange(range => {
        const { from, to } = range;
        const line = state.doc.lineAt(from);
        const lineText = line.text;

        // 行頭の空白（半角スペース、タブ、全角スペース）をそのまま抽出
        const match = /^[ \t\u3000]*/.exec(lineText);
        const baseIndent = match ? match[0] : '';
        const indentEndPos = line.from + baseIndent.length;

        // 括弧の間での改行 (bracket explosion: () [] {})
        const explode = from === to && isBetweenMatchingBrackets(state, from);
        if (explode) {
            const unit = state.facet(indentUnit) || '    ';
            const indentStr = baseIndent + unit;
            const insert = ["", indentStr, baseIndent];
            return {
                changes: { from: explode.from, to: explode.to, insert: Text.of(insert) },
                range: EditorSelection.cursor(explode.from + 1 + indentStr.length)
            };
        }

        // 行末の `{` 直後（直後に `}` がない状態）での改行:
        // 括弧の補完が有効かつ未閉じであれば 2行目にインデント、3行目に `}` を自動挿入する
        if (from === to && from >= indentEndPos) {
            const beforeText = lineText.slice(0, from - line.from);
            const afterText = lineText.slice(from - line.from);
            if (/\{\s*$/.test(beforeText) && /^[ \t\u3000]*$/.test(afterText)) {
                const unit = state.facet(indentUnit) || '    ';
                const indentStr = baseIndent + unit;
                const tabSize = state.tabSize || DEFAULT_TAB_SIZE;
                const baseCol = getIndentColumnWidth(baseIndent, tabSize);

                if (autoCloseBracketsEnabled && shouldAutoInsertClosingBrace(state.doc, line.number, baseCol, tabSize)) {
                    const insert = ["", indentStr, baseIndent + "}"];
                    return {
                        changes: { from, to: line.to, insert: Text.of(insert) },
                        range: EditorSelection.cursor(from + 1 + indentStr.length)
                    };
                } else {
                    const insert = ["", indentStr];
                    return {
                        changes: { from, to: line.to, insert: Text.of(insert) },
                        range: EditorSelection.cursor(from + 1 + indentStr.length)
                    };
                }
            }
        }

        // 行頭（インデントの手前）で改行した場合: 上に空行を挿入（VS Code準拠）
        if (from === line.from && to === line.from) {
            return {
                changes: { from, to, insert: Text.of(["", ""]) },
                range: EditorSelection.cursor(from + 1)
            };
        }

        // 行頭インデント文字の途中にカーソルがある場合: その位置でそのまま分割して改行（VS Code準拠）
        if (line.from < from && from < indentEndPos) {
            return {
                changes: { from, to, insert: Text.of(["", ""]) },
                range: EditorSelection.cursor(from + 1)
            };
        }

        // インデントの直後、テキストの途中・末尾、または空白行の末尾で改行した場合:
        // 基本は前行の行頭インデント文字列を維持し、プログラミング言語等で構文上インデントが深くなる場合は追加インデントを付与
        let nextIndent = baseIndent;
        const isBlankLine = indentEndPos === line.to;
        if (!isBlankLine) {
            const tabSize = state.tabSize || DEFAULT_TAB_SIZE;
            const baseCol = getIndentColumnWidth(baseIndent, tabSize);
            const cx = new IndentContext(state, { simulateBreak: from });
            const langIndent = getIndentation(cx, from);
            if (langIndent !== null && langIndent > baseCol) {
                nextIndent = baseIndent + indentString(state, langIndent - baseCol);
            }
        }

        const insert = ["", nextIndent];
        return {
            changes: { from, to, insert: Text.of(insert) },
            range: EditorSelection.cursor(from + 1 + nextIndent.length)
        };
    });

    dispatch(state.update(changes, { scrollIntoView: true, userEvent: "input" }));
    return true;
}

/**
 * 段落内改行（Shift+Enter）挿入コマンド
 * 行末に U+000B + 改行を挿入し、自動インデント有効時は前行の行頭空白を引き継ぐ
 * @param {EditorView} view
 * @returns {boolean}
 */
export function customInsertSoftBreak(view) {
    if (view.state.readOnly) return false;
    if (view.composing) return false;

    const { state, dispatch } = view;

    const changes = state.changeByRange(range => {
        let { from, to } = range;
        const line = state.doc.lineAt(from);

        // 行末マーカー U+000B の直後にカーソルがある場合は手前に補正
        if (from === to && from === line.to && line.text.endsWith(SOFT_BREAK_CHAR) && line.number < state.doc.lines) {
            from = line.to - 1;
            to = from;
        }

        let nextIndent = '';
        if (autoIndentEnabled) {
            const match = /^[ \t\u3000]*/.exec(line.text);
            const baseIndent = match ? match[0] : '';
            const indentEndPos = line.from + baseIndent.length;

            // 行頭またはインデント途中の場合はインデントを引き継がない
            if (from >= indentEndPos) {
                nextIndent = baseIndent;
            }
        }

        const insert = Text.of([SOFT_BREAK_CHAR, nextIndent]);
        return {
            changes: { from, to, insert },
            range: EditorSelection.cursor(from + 2 + nextIndent.length)
        };
    });

    dispatch(state.update(changes, { scrollIntoView: true, userEvent: "input" }));
    return true;
}

/**
 * 段落内改行直後の行頭での Backspace 一括削除コマンド
 * @param {EditorView} view
 * @returns {boolean}
 */
export function customBackspaceSoftBreak(view) {
    if (view.state.readOnly) return false;
    if (view.composing) return false;

    const { state, dispatch } = view;
    const sel = state.selection;
    if (sel.ranges.length !== 1 || !sel.main.empty) return false;

    const pos = sel.main.head;
    const line = state.doc.lineAt(pos);
    if (pos !== line.from || line.number <= 1) return false;

    const prevLine = state.doc.line(line.number - 1);
    if (!prevLine.text.endsWith(SOFT_BREAK_CHAR)) return false;

    dispatch(state.update({
        changes: { from: pos - 2, to: pos, insert: '' },
        selection: EditorSelection.cursor(pos - 2),
        scrollIntoView: true,
        userEvent: "delete.backward"
    }));
    return true;
}

/**
 * 段落内改行直前での Delete 一括削除コマンド
 * @param {EditorView} view
 * @returns {boolean}
 */
export function customDeleteSoftBreak(view) {
    if (view.state.readOnly) return false;
    if (view.composing) return false;

    const { state, dispatch } = view;
    const sel = state.selection;
    if (sel.ranges.length !== 1 || !sel.main.empty) return false;

    const pos = sel.main.head;
    const line = state.doc.lineAt(pos);
    if (line.number >= state.doc.lines) return false;
    if (!line.text.endsWith(SOFT_BREAK_CHAR)) return false;
    if (pos !== line.to - 1) return false;

    dispatch(state.update({
        changes: { from: pos, to: pos + 2, insert: '' },
        selection: EditorSelection.cursor(pos),
        scrollIntoView: true,
        userEvent: "delete.forward"
    }));
    return true;
}

/**
 * タイムスタンプ挿入コマンド (F5)
 * @param {EditorView} view
 * @returns {boolean}
 */
export function insertTimestampCommand(view) {
    if (view.state.readOnly) return false;
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const timestamp = `${year}/${month}/${day} ${hours}:${minutes}`;

    const changes = view.state.changeByRange(range => ({
        changes: { from: range.from, to: range.to, insert: timestamp },
        range: EditorSelection.cursor(range.from + timestamp.length),
    }));

    view.dispatch(view.state.update(changes, {
        scrollIntoView: true,
        userEvent: 'input',
    }));
    return true;
}

// キーボード矩形選択のアンカー・ヘッド座標を保持する Effect / StateField
const setColumnSelectionEffect = StateEffect.define();

const columnSelectionField = StateField.define({
    create: () => null,
    update(value, tr) {
        for (const effect of tr.effects) {
            if (effect.is(setColumnSelectionEffect)) {
                return effect.value;
            }
        }
        if (tr.docChanged || tr.selection) {
            return null;
        }
        return value;
    },
});

/**
 * 段落内改行マーカー（U+000B）を除外した行の有効文字数を取得
 * @param {import('@codemirror/state').Line} line
 * @param {number} docLines
 * @returns {number}
 */
function getEffectiveLineLength(line, docLines) {
    if (line.number < docLines && line.text.endsWith(SOFT_BREAK_CHAR)) {
        return Math.max(0, line.text.length - 1);
    }
    return line.text.length;
}

/**
 * 文字の表示カラム幅を算出（タブはタブストップまで、ASCII/半角カナは1、その他全角は2）
 * @param {string} ch
 * @param {number} col
 * @param {number} tabSize
 * @returns {number}
 */
function getCharDisplayWidth(ch, col, tabSize) {
    if (ch === '\t') {
        return tabSize - (col % tabSize);
    }
    if (ch === SOFT_BREAK_CHAR) {
        return 0;
    }
    const code = ch.charCodeAt(0);
    if (code <= 0x7E || (code >= 0xFF61 && code <= 0xFF9F)) {
        return 1;
    }
    return 2;
}

/**
 * 行頭からの文字オフセットを表示カラム位置に変換
 * @param {string} text
 * @param {number} offset
 * @param {number} tabSize
 * @returns {number}
 */
function offsetToDisplayCol(text, offset, tabSize) {
    let col = 0;
    const limit = Math.min(offset, text.length);
    for (let i = 0; i < limit;) {
        const cp = text.codePointAt(i);
        const charLen = cp > 0xFFFF ? 2 : 1;
        const ch = text.slice(i, i + charLen);
        col += getCharDisplayWidth(ch, col, tabSize);
        i += charLen;
    }
    return col;
}

/**
 * 表示カラム位置から行内の最も近い文字境界オフセットを算出
 * @param {string} text
 * @param {number} targetCol
 * @param {number} tabSize
 * @param {number} maxLen
 * @returns {number}
 */
function displayColToOffset(text, targetCol, tabSize, maxLen) {
    if (targetCol <= 0) return 0;
    let col = 0;
    let i = 0;
    while (i < maxLen) {
        const cp = text.codePointAt(i);
        const charLen = cp > 0xFFFF ? 2 : 1;
        const ch = text.slice(i, i + charLen);
        const width = getCharDisplayWidth(ch, col, tabSize);
        if (col + width > targetCol) {
            // ターゲットカラムが文字の後半に近い場合は次の境界へ、前半なら手前へ
            return (targetCol - col) >= (width / 2) ? Math.min(maxLen, i + charLen) : i;
        }
        col += width;
        i += charLen;
        if (col === targetCol) {
            return i;
        }
    }
    return maxLen;
}

/**
 * 指定オフセットから左（前）の1文字境界オフセットを取得（サロゲートペア対応）
 * @param {string} text
 * @param {number} offset
 * @returns {number}
 */
function prevCharOffset(text, offset) {
    if (offset <= 0) return 0;
    const prev = offset - 1;
    if (prev > 0) {
        const code = text.charCodeAt(prev);
        const hi = text.charCodeAt(prev - 1);
        if (code >= 0xDC00 && code <= 0xDFFF && hi >= 0xD800 && hi <= 0xDBFF) {
            return prev - 1;
        }
    }
    return prev;
}

/**
 * 指定オフセットから右（次）の1文字境界オフセットを取得（サロゲートペア対応）
 * @param {string} text
 * @param {number} offset
 * @param {number} maxLen
 * @returns {number}
 */
function nextCharOffset(text, offset, maxLen) {
    if (offset >= maxLen) return maxLen;
    const cp = text.codePointAt(offset);
    return Math.min(maxLen, offset + (cp > 0xFFFF ? 2 : 1));
}

/**
 * キーボードによる矩形選択・縦一列カーソル移動コマンド (Ctrl + Shift + Alt + 矢印キー)
 * @param {EditorView} view
 * @param {number} dy - 行方向の移動 (-1 | 0 | 1)
 * @param {number} dx - 列方向の移動 (-1 | 0 | 1)
 * @returns {boolean}
 */
function moveColumnSelection(view, dy, dx) {
    if (view.composing) return false;

    const { state } = view;
    const doc = state.doc;
    const tabSize = state.tabSize || DEFAULT_TAB_SIZE;

    let colState = state.field(columnSelectionField, false);
    if (!colState) {
        const main = state.selection.main;
        const anchorLineObj = doc.lineAt(main.anchor);
        const headLineObj = doc.lineAt(main.head);
        colState = {
            anchorLine: anchorLineObj.number,
            anchorCol: offsetToDisplayCol(anchorLineObj.text, main.anchor - anchorLineObj.from, tabSize),
            headLine: headLineObj.number,
            headCol: offsetToDisplayCol(headLineObj.text, main.head - headLineObj.from, tabSize),
        };
    }

    let nextHeadLine = colState.headLine;
    let nextHeadCol = colState.headCol;

    if (dy !== 0) {
        nextHeadLine = Math.max(1, Math.min(doc.lines, colState.headLine + dy));
    }

    if (dx !== 0) {
        const headLineObj = doc.line(nextHeadLine);
        const effectiveLen = getEffectiveLineLength(headLineObj, doc.lines);
        const curOffset = displayColToOffset(headLineObj.text, colState.headCol, tabSize, effectiveLen);
        const nextOffset = dx < 0
            ? prevCharOffset(headLineObj.text, curOffset)
            : nextCharOffset(headLineObj.text, curOffset, effectiveLen);
        nextHeadCol = offsetToDisplayCol(headLineObj.text, nextOffset, tabSize);
    }

    const startLine = Math.min(colState.anchorLine, nextHeadLine);
    const endLine = Math.max(colState.anchorLine, nextHeadLine);
    const ranges = [];

    for (let lineNum = startLine; lineNum <= endLine; lineNum++) {
        const lineObj = doc.line(lineNum);
        const effectiveLen = getEffectiveLineLength(lineObj, doc.lines);
        const anchorOffset = displayColToOffset(lineObj.text, colState.anchorCol, tabSize, effectiveLen);
        const headOffset = displayColToOffset(lineObj.text, nextHeadCol, tabSize, effectiveLen);
        ranges.push(EditorSelection.range(lineObj.from + anchorOffset, lineObj.from + headOffset));
    }

    const mainIndex = nextHeadLine >= colState.anchorLine ? ranges.length - 1 : 0;

    view.dispatch({
        selection: EditorSelection.create(ranges, mainIndex),
        effects: setColumnSelectionEffect.of({
            anchorLine: colState.anchorLine,
            anchorCol: colState.anchorCol,
            headLine: nextHeadLine,
            headCol: nextHeadCol,
        }),
        scrollIntoView: true,
        userEvent: 'select',
    });
    return true;
}

/**
 * Ctrl + Shift + Alt 押下中のみマウスカーソルをクロスヘアにする拡張
 */
const rectangularCrosshairPlugin = ViewPlugin.fromClass(class {
    constructor(view) {
        this.view = view;
        this.isDown = false;
        this.onWindowBlur = () => this.set(false);
        this.onWindowKeyUp = (e) => {
            if (!this.isMatch(e)) {
                this.set(false);
            }
        };
        window.addEventListener('blur', this.onWindowBlur);
        window.addEventListener('keyup', this.onWindowKeyUp);
    }

    isMatch(e) {
        return !!(e.ctrlKey && e.shiftKey && e.altKey && !e.metaKey);
    }

    set(isDown) {
        if (this.isDown !== isDown) {
            this.isDown = isDown;
            this.view.update([]);
        }
    }

    destroy() {
        window.removeEventListener('blur', this.onWindowBlur);
        window.removeEventListener('keyup', this.onWindowKeyUp);
    }
}, {
    eventObservers: {
        keydown(e) {
            this.set(this.isMatch(e));
        },
        keyup(e) {
            this.set(this.isMatch(e));
        },
        mousemove(e) {
            this.set(this.isMatch(e));
        },
    }
});

const rectangularCrosshairCursor = [
    rectangularCrosshairPlugin,
    EditorView.contentAttributes.of((view) => {
        const plugin = view.plugin(rectangularCrosshairPlugin);
        return plugin && plugin.isDown ? { style: 'cursor: crosshair' } : null;
    }),
];

/**
 * ビジュアル座標ベースの矩形選択スタイル（全角・半角混在やプロポーショナルフォントでも上下位置を揃える）
 * @param {(event: MouseEvent) => boolean} eventFilter
 * @returns {import('@codemirror/state').Extension}
 */
function visualRectangularSelection(eventFilter) {
    return EditorView.mouseSelectionStyle.of((view, event) => {
        if (!eventFilter(event)) return null;

        const startPos = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
        if (startPos == null) return null;

        const initContentRect = view.contentDOM.getBoundingClientRect();
        const startRelX = event.clientX - initContentRect.left;
        const startLineObj = view.state.doc.lineAt(startPos);
        let startLine = startLineObj.number;
        const initTabSize = view.state.tabSize || DEFAULT_TAB_SIZE;
        let startCol = offsetToDisplayCol(startLineObj.text, startPos - startLineObj.from, initTabSize);
        let startSel = view.state.selection;

        return {
            update(update) {
                if (update.docChanged) {
                    const mappedPos = update.changes.mapPos(update.startState.doc.line(startLine).from);
                    const newLineObj = update.state.doc.lineAt(mappedPos);
                    startLine = newLineObj.number;
                    const tabSize = update.state.tabSize || DEFAULT_TAB_SIZE;
                    const clampedOff = Math.min(startPos - update.startState.doc.line(startLine).from, newLineObj.length);
                    startCol = offsetToDisplayCol(newLineObj.text, Math.max(0, clampedOff), tabSize);
                    startSel = startSel.map(update.changes);
                }
            },
            get(curEvent, _extend, multiple) {
                const curPos = view.posAtCoords({ x: curEvent.clientX, y: curEvent.clientY }, false);
                if (curPos == null) return startSel;

                const doc = view.state.doc;
                const curTabSize = view.state.tabSize || DEFAULT_TAB_SIZE;
                const contentRect = view.contentDOM.getBoundingClientRect();
                const curRelX = curEvent.clientX - contentRect.left;
                const curLineObj = doc.lineAt(curPos);
                const curLine = curLineObj.number;
                const curCol = offsetToDisplayCol(curLineObj.text, curPos - curLineObj.from, curTabSize);

                const anchorViewportX = contentRect.left + startRelX;
                const headViewportX = contentRect.left + curRelX;

                const minLine = Math.min(startLine, curLine);
                const maxLine = Math.max(startLine, curLine);
                const ranges = [];

                if (minLine === maxLine) {
                    const lineObj = doc.line(minLine);
                    const effectiveEnd = lineObj.from + getEffectiveLineLength(lineObj, doc.lines);
                    const aPos = Math.max(lineObj.from, Math.min(startPos, effectiveEnd));
                    const hPos = Math.max(lineObj.from, Math.min(curPos, effectiveEnd));
                    ranges.push(EditorSelection.range(aPos, hPos));
                } else {
                    for (let lineNum = minLine; lineNum <= maxLine; lineNum++) {
                        const lineObj = doc.line(lineNum);
                        const effectiveLen = getEffectiveLineLength(lineObj, doc.lines);
                        const effectiveEnd = lineObj.from + effectiveLen;
                        const lineCoords = view.coordsAtPos(lineObj.from);

                        let anchorPos;
                        let headPos;
                        if (lineCoords != null) {
                            const y = (lineCoords.top + lineCoords.bottom) / 2;
                            const rawAnchor = view.posAtCoords({ x: anchorViewportX, y }, false);
                            const rawHead = view.posAtCoords({ x: headViewportX, y }, false);
                            anchorPos = rawAnchor != null
                                ? Math.max(lineObj.from, Math.min(rawAnchor, effectiveEnd))
                                : lineObj.from + displayColToOffset(lineObj.text, startCol, curTabSize, effectiveLen);
                            headPos = rawHead != null
                                ? Math.max(lineObj.from, Math.min(rawHead, effectiveEnd))
                                : lineObj.from + displayColToOffset(lineObj.text, curCol, curTabSize, effectiveLen);
                        } else {
                            anchorPos = lineObj.from + displayColToOffset(lineObj.text, startCol, curTabSize, effectiveLen);
                            headPos = lineObj.from + displayColToOffset(lineObj.text, curCol, curTabSize, effectiveLen);
                        }
                        ranges.push(EditorSelection.range(anchorPos, headPos));
                    }
                }

                if (!ranges.length) return startSel;
                const mainIndex = curLine >= startLine ? ranges.length - 1 : 0;
                return multiple
                    ? EditorSelection.create(ranges.concat(startSel.ranges), mainIndex)
                    : EditorSelection.create(ranges, mainIndex);
            },
        };
    });
}

/**
 * エディタ操作用カスタムキーマップ
 */
export const customEditorKeymap = [
    indentWithTab,
    { key: "Shift-Enter", run: customInsertSoftBreak },
    { key: "Enter", run: customInsertNewlineAndIndent },
    { key: "Backspace", run: customBackspaceSoftBreak },
    { key: "Delete", run: customDeleteSoftBreak },
    { key: "Ctrl-Shift-Alt-ArrowUp", run: (view) => moveColumnSelection(view, -1, 0) },
    { key: "Ctrl-Shift-Alt-ArrowDown", run: (view) => moveColumnSelection(view, 1, 0) },
    { key: "Ctrl-Shift-Alt-ArrowLeft", run: (view) => moveColumnSelection(view, 0, -1) },
    { key: "Ctrl-Shift-Alt-ArrowRight", run: (view) => moveColumnSelection(view, 0, 1) },
    { key: "Alt-ArrowUp", run: moveLineUp },
    { key: "Alt-ArrowDown", run: moveLineDown },
    { key: "Shift-Alt-ArrowUp", run: copyLineUp },
    { key: "Shift-Alt-ArrowDown", run: copyLineDown },
    { key: "Alt-Shift-k", run: deleteLine },
    { key: "Alt-Shift-K", run: deleteLine },
    { key: "F5", run: (view) => {
        if (view.composing) return false;
        return insertTimestampCommand(view);
    }},
];

/**
 * インデントガイド描画用ウィジェット
 */
class IndentGuideWidget extends WidgetType {
    constructor(levels) {
        super();
        this.levels = levels;
    }

    eq(other) {
        if (this.levels.length !== other.levels.length) return false;
        for (let i = 0; i < this.levels.length; i++) {
            if (this.levels[i] !== other.levels[i]) return false;
        }
        return true;
    }

    toDOM() {
        const wrap = document.createElement('span');
        wrap.className = 'cm-indent-guides';
        wrap.setAttribute('aria-hidden', 'true');

        for (const col of this.levels) {
            const guide = document.createElement('span');
            guide.className = 'cm-indent-guide';
            guide.style.left = `calc(var(--cm-line-pad-left, 16px) + ${col}ch)`;
            wrap.appendChild(guide);
        }
        return wrap;
    }

    ignoreEvent() {
        return true;
    }
}

/**
 * 行テキストからインデント深さ・空白行情報を算出
 * @param {string} lineText
 * @param {number} tabSize
 * @param {number} indentUnitWidth
 * @returns {{ level: number, isBlank: boolean }}
 */
function getLineIndentInfo(lineText, tabSize, indentUnitWidth) {
    let col = 0;
    let index = 0;
    while (index < lineText.length) {
        const ch = lineText[index];
        if (ch === ' ') {
            col += 1;
            index += 1;
        } else if (ch === '\t') {
            col += tabSize - (col % tabSize);
            index += 1;
        } else if (ch === '\u3000') {
            col += 2;
            index += 1;
        } else {
            break;
        }
    }
    const isBlank = index === lineText.length;
    const level = Math.floor(col / indentUnitWidth);
    return { level, isBlank };
}

/**
 * 空行のインデント深さを前後の非空行から補間（VS Code準拠ロジック）
 * @param {import('@codemirror/state').Text} doc
 * @param {number} lineNumber
 * @param {number} tabSize
 * @param {number} indentUnitWidth
 * @returns {number}
 */
function resolveBlankLineIndent(doc, lineNumber, tabSize, indentUnitWidth) {
    let prevLevel = -1;
    let nextLevel = -1;
    const maxLook = 100;

    for (let i = lineNumber - 1; i >= Math.max(1, lineNumber - maxLook); i--) {
        const l = doc.line(i);
        const info = getLineIndentInfo(l.text, tabSize, indentUnitWidth);
        if (!info.isBlank) {
            prevLevel = info.level;
            break;
        }
    }

    for (let i = lineNumber + 1; i <= Math.min(doc.lines, lineNumber + maxLook); i++) {
        const l = doc.line(i);
        const info = getLineIndentInfo(l.text, tabSize, indentUnitWidth);
        if (!info.isBlank) {
            nextLevel = info.level;
            break;
        }
    }

    if (prevLevel === -1 || nextLevel === -1) {
        return 0;
    }
    if (prevLevel < nextLevel) {
        return prevLevel + 1;
    }
    if (prevLevel === nextLevel) {
        return prevLevel;
    }
    return nextLevel + 1;
}

/**
 * インデントガイド描画用 ViewPlugin
 */
export const indentGuidesPlugin = ViewPlugin.fromClass(class {
    constructor(view) {
        this.decorations = this.buildDecorations(view);
    }

    update(update) {
        const tabSizeChanged = update.startState.tabSize !== update.state.tabSize;
        const indentUnitChanged = update.startState.facet(indentUnit) !== update.state.facet(indentUnit);
        if (update.docChanged || update.viewportChanged || tabSizeChanged || indentUnitChanged) {
            this.decorations = this.buildDecorations(update.view);
        }
    }

    buildDecorations(view) {
        const builder = new RangeSetBuilder();
        const tabSize = view.state.tabSize || DEFAULT_TAB_SIZE;
        const unitFacet = view.state.facet(indentUnit) || '    ';
        const indentUnitWidth = unitFacet.length > 0 && unitFacet !== '\t' ? unitFacet.length : tabSize;

        for (const { from, to } of view.visibleRanges) {
            let pos = from;
            while (pos <= to) {
                const line = view.state.doc.lineAt(pos);

                // 行頭が表示範囲に含まれている場合のみインデント計算および Widget 追加を実施
                if (line.from >= from) {
                    let { level, isBlank } = getLineIndentInfo(line.text, tabSize, indentUnitWidth);

                    if (isBlank) {
                        level = resolveBlankLineIndent(view.state.doc, line.number, tabSize, indentUnitWidth);
                    }

                    if (level > 0) {
                        const levels = [];
                        for (let i = 0; i < level; i++) {
                            levels.push(i * indentUnitWidth);
                        }
                        builder.add(line.from, line.from, Decoration.widget({
                            widget: new IndentGuideWidget(levels),
                            side: -1,
                        }));
                    }
                }

                pos = line.to + 1;
            }
        }

        return builder.finish();
    }
}, {
    decorations: v => v.decorations
});

/**
 * 改行記号描画用ウィジェット
 */
class NewlineWidget extends WidgetType {
    toDOM() {
        const span = document.createElement('span');
        span.className = 'cm-invisible-newline';
        span.textContent = '↵';
        span.setAttribute('aria-hidden', 'true');
        return span;
    }

    eq(other) {
        return true;
    }

    ignoreEvent() {
        return true;
    }
}

/**
 * 段落内改行記号（↓）描画用ウィジェット（不可視文字表示 ON 時）
 */
class SoftBreakWidget extends WidgetType {
    toDOM() {
        const span = document.createElement('span');
        span.className = 'cm-invisible-softbreak';
        span.textContent = '↓';
        span.setAttribute('aria-hidden', 'true');
        return span;
    }

    eq() {
        return true;
    }

    ignoreEvent() {
        return true;
    }
}

/**
 * 段落内改行マーカー（U+000B）非表示用ウィジェット（不可視文字表示 OFF 時）
 */
class HiddenSoftBreakWidget extends WidgetType {
    toDOM() {
        const span = document.createElement('span');
        span.className = 'cm-softbreak-hidden';
        span.setAttribute('aria-hidden', 'true');
        return span;
    }

    eq() {
        return true;
    }

    ignoreEvent() {
        return true;
    }
}

const spaceDeco = Decoration.mark({ class: 'cm-invisible-space' });
const fullwidthDeco = Decoration.mark({ class: 'cm-invisible-fullwidth' });
const tabDeco = Decoration.mark({ class: 'cm-invisible-tab' });
const newlineWidgetDeco = Decoration.widget({ widget: new NewlineWidget(), side: 1 });
const softBreakWidgetDeco = Decoration.replace({ widget: new SoftBreakWidget() });
const hiddenSoftBreakWidgetDeco = Decoration.replace({ widget: new HiddenSoftBreakWidget() });

/**
 * 不可視文字（空白・タブ・改行記号・段落内改行記号）描画用 ViewPlugin
 */
export const invisibleCharactersPlugin = ViewPlugin.fromClass(class {
    constructor(view) {
        this.decorations = this.buildDecorations(view);
    }

    update(update) {
        if (update.docChanged || update.viewportChanged) {
            this.decorations = this.buildDecorations(update.view);
        }
    }

    buildDecorations(view) {
        const builder = new RangeSetBuilder();
        const doc = view.state.doc;
        const docLines = doc.lines;

        for (const { from, to } of view.visibleRanges) {
            let pos = from;
            while (pos <= to) {
                const line = doc.lineAt(pos);
                const start = Math.max(from, line.from);
                const end = Math.min(to, line.to);
                let hasTrailingSoftBreak = false;

                for (let p = start; p < end; p++) {
                    const ch = line.text[p - line.from];
                    if (ch === ' ') {
                        builder.add(p, p + 1, spaceDeco);
                    } else if (ch === '\u3000') {
                        builder.add(p, p + 1, fullwidthDeco);
                    } else if (ch === '\t') {
                        builder.add(p, p + 1, tabDeco);
                    } else if (ch === SOFT_BREAK_CHAR) {
                        builder.add(p, p + 1, softBreakWidgetDeco);
                        if (p === line.to - 1) {
                            hasTrailingSoftBreak = true;
                        }
                    }
                }

                if (!hasTrailingSoftBreak && line.to <= to && line.number < docLines) {
                    builder.add(line.to, line.to, newlineWidgetDeco);
                }

                pos = line.to + 1;
            }
        }

        return builder.finish();
    }
}, {
    decorations: v => v.decorations
});

/**
 * 不可視文字表示 OFF 時でも U+000B を幅ゼロの空要素として隠す ViewPlugin
 */
export const hiddenSoftBreakPlugin = ViewPlugin.fromClass(class {
    constructor(view) {
        this.decorations = this.buildDecorations(view);
    }

    update(update) {
        if (update.docChanged || update.viewportChanged) {
            this.decorations = this.buildDecorations(update.view);
        }
    }

    buildDecorations(view) {
        const builder = new RangeSetBuilder();
        const doc = view.state.doc;

        for (const { from, to } of view.visibleRanges) {
            let pos = from;
            while (pos <= to) {
                const line = doc.lineAt(pos);
                const start = Math.max(from, line.from);
                const end = Math.min(to, line.to);

                for (let p = start; p < end; p++) {
                    if (line.text[p - line.from] === SOFT_BREAK_CHAR) {
                        builder.add(p, p + 1, hiddenSoftBreakWidgetDeco);
                    }
                }

                pos = line.to + 1;
            }
        }

        return builder.finish();
    }
}, {
    decorations: v => v.decorations
});

/**
 * ファイル終端（[EOF]）マーカー描画用ウィジェット
 */
class EofWidget extends WidgetType {
    toDOM() {
        const wrap = document.createElement('span');
        wrap.className = 'cm-eof-marker';
        wrap.setAttribute('aria-hidden', 'true');

        const text = document.createElement('span');
        text.className = 'cm-eof-marker-text';
        text.textContent = '[EOF]';
        wrap.appendChild(text);
        return wrap;
    }

    eq() {
        return true;
    }

    ignoreEvent() {
        return true;
    }
}

const eofWidgetDeco = Decoration.widget({ widget: new EofWidget(), side: 1 });

/**
 * ファイル終端（[EOF]）マーカー描画用 ViewPlugin（空ファイル＝0文字のときは非表示）
 */
export const eofMarkerPlugin = ViewPlugin.fromClass(class {
    constructor(view) {
        this.decorations = this.buildDecorations(view);
    }

    update(update) {
        if (update.docChanged || update.viewportChanged) {
            this.decorations = this.buildDecorations(update.view);
        }
    }

    buildDecorations(view) {
        const doc = view.state.doc;
        if (doc.length === 0) return Decoration.none;

        const docEnd = doc.length;
        for (const { from, to } of view.visibleRanges) {
            if (docEnd >= from && docEnd <= to) {
                return Decoration.set([eofWidgetDeco.range(docEnd)]);
            }
        }
        return Decoration.none;
    }
}, {
    decorations: v => v.decorations
});

/**
 * 行末マーカー（U+000B）の後ろに単一カーソルが入り込まないよう補正する TransactionFilter
 */
const softBreakCursorFilter = EditorState.transactionFilter.of(tr => {
    const newSel = tr.newSelection;
    const oldSel = tr.startState.selection;
    const doc = tr.newDoc;
    let changed = false;

    const adjustedRanges = newSel.ranges.map((range, idx) => {
        if (!range.empty) return range;
        const line = doc.lineAt(range.head);
        if (line.number < doc.lines && line.text.endsWith(SOFT_BREAK_CHAR) && range.head === line.to) {
            changed = true;
            const oldRange = oldSel.ranges[idx];
            if (!tr.docChanged && oldRange && oldRange.empty && oldRange.head === line.to - 1) {
                return EditorSelection.cursor(line.to + 1);
            }
            return EditorSelection.cursor(line.to - 1);
        }
        return range;
    });

    if (!changed) return tr;
    return [tr, { selection: EditorSelection.create(adjustedRanges, newSel.mainIndex) }];
});

/**
 * Word / WordPress 向けクリップボード連携ハンドラ（copy / cut / paste）
 */
const softBreakClipboardHandlers = EditorView.domEventHandlers({
    copy(event, view) {
        const sel = view.state.selection;
        if (sel.ranges.every(r => r.empty)) return false;

        const selectedText = sel.ranges
            .filter(r => !r.empty)
            .map(r => view.state.doc.sliceString(r.from, r.to))
            .join('\n');

        const html = serializeToClipboardHtml(selectedText);
        const plain = stripSoftBreakMarkers(selectedText);

        if ((html !== null || selectedText.includes(SOFT_BREAK_CHAR)) && event.clipboardData) {
            event.preventDefault();
            event.clipboardData.setData('text/plain', plain);
            if (html !== null) {
                event.clipboardData.setData('text/html', html);
            }
            return true;
        }
        return false;
    },
    cut(event, view) {
        const sel = view.state.selection;
        if (sel.ranges.every(r => r.empty)) return false;

        const selectedText = sel.ranges
            .filter(r => !r.empty)
            .map(r => view.state.doc.sliceString(r.from, r.to))
            .join('\n');

        const html = serializeToClipboardHtml(selectedText);
        const plain = stripSoftBreakMarkers(selectedText);

        if ((html !== null || selectedText.includes(SOFT_BREAK_CHAR)) && event.clipboardData) {
            event.preventDefault();
            event.clipboardData.setData('text/plain', plain);
            if (html !== null) {
                event.clipboardData.setData('text/html', html);
            }
            if (!view.state.readOnly) {
                view.dispatch(view.state.replaceSelection(''), {
                    scrollIntoView: true,
                    userEvent: 'delete.cut',
                });
            }
            return true;
        }
        return false;
    },
    paste(event, view) {
        if (view.state.readOnly) return false;
        const dt = event.clipboardData;
        if (!dt) return false;

        const html = dt.getData('text/html');
        const plain = dt.getData('text/plain');
        let insertText = null;

        if (shouldParseClipboardHtml(html, plain)) {
            const parsed = parseClipboardHtmlToText(html);
            if (parsed || plain === '') {
                insertText = parsed;
            }
        }

        if (insertText === null && plain && (plain.includes(SOFT_BREAK_CHAR) || plain.includes('\u2028'))) {
            insertText = normalizePlainTextSoftBreaks(plain);
        }

        if (insertText !== null) {
            event.preventDefault();
            const sel = view.state.selection;
            const lines = insertText.split(/\r?\n/);
            if (sel.ranges.length > 1 && lines.length === sel.ranges.length) {
                let idx = 0;
                const changes = view.state.changeByRange(range => {
                    const lineText = lines[idx++] ?? '';
                    return {
                        changes: { from: range.from, to: range.to, insert: lineText },
                        range: EditorSelection.cursor(range.from + lineText.length),
                    };
                });
                view.dispatch(view.state.update(changes, {
                    scrollIntoView: true,
                    userEvent: 'input.paste',
                }));
            } else {
                view.dispatch(view.state.replaceSelection(insertText), {
                    scrollIntoView: true,
                    userEvent: 'input.paste',
                });
            }
            return true;
        }
        return false;
    },
});

/**
 * 基本テーマ（CSS変数連動）
 */
export const baseTheme = EditorView.theme({
    "&": {
        height: "100%",
        backgroundColor: "transparent",
        color: "var(--text-primary)",
        fontFamily: "var(--editor-font-family)",
        fontSize: "var(--editor-font-size)",
        lineHeight: "var(--editor-line-height)",
    },
    ".cm-scroller": {
        fontFamily: "inherit",
        lineHeight: "inherit",
        overflow: "auto",
    },
    ".cm-content": {
        padding: "16px 0",
        caretColor: "var(--accent)",
    },
    ".cm-line": {
        padding: "0 var(--cm-line-pad-right, 16px) 0 var(--cm-line-pad-left, 16px)",
        position: "relative",
    },
    ".cm-content.cm-lineWrapping": {
        overflowX: "clip",
    },
    ".cm-lineWrapping .cm-line": {
        "--cm-line-pad-right": "max(16px, 1.2em)",
    },
    "&.has-eof-marker .cm-lineWrapping .cm-line": {
        "--cm-line-pad-right": "max(16px, 2.8em)",
    },
    ".cm-indent-guides": {
        position: "absolute",
        top: "0",
        bottom: "0",
        left: "0",
        right: "0",
        height: "100%",
        pointerEvents: "none",
        userSelect: "none",
    },
    ".cm-indent-guide": {
        position: "absolute",
        top: "0",
        bottom: "0",
        width: "1px",
        backgroundColor: "var(--indent-guide-color, rgba(255, 255, 255, 0.20))",
        pointerEvents: "none",
        userSelect: "none",
    },
    ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--accent, #4daafc)",
        borderLeftWidth: "2px",
    },
    "&.cm-focused .cm-selectionBackground": {
        backgroundColor: "var(--editor-selection-bg) !important",
    },
    ".cm-placeholder": {
        color: "var(--text-secondary)",
        opacity: "0.6",
        fontStyle: "normal",
    },
    // ガター（行番号領域）スタイル
    ".cm-gutters": {
        backgroundColor: "var(--gutter-bg)",
        color: "var(--gutter-text)",
        borderRight: "1px solid var(--gutter-border)",
        userSelect: "none",
    },
    ".cm-gutterElement": {
        padding: "0 8px 0 12px",
        minWidth: "20px",
        textAlign: "right",
    },
    ".cm-activeLineGutter": {
        color: "var(--gutter-active-text)",
        fontWeight: "bold",
    },
    // 検索・選択マッチのハイライトスタイル
    ".cm-selectionMatch": {
        backgroundColor: "var(--search-match-bg)",
        borderRadius: "2px",
    },
    ".cm-searchMatch": {
        backgroundColor: "var(--search-match-bg)",
        boxShadow: "0 0 0 1px var(--search-match-border)",
        borderRadius: "2px",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
        backgroundColor: "var(--search-current-bg)",
        boxShadow: "0 0 0 2px var(--search-current-border)",
        borderRadius: "2px",
    },
    // CodeMirror 検索パネル
    ".cm-panels": {
        backgroundColor: "var(--bg-secondary)",
        color: "var(--text-primary)",
        borderBottom: "1px solid var(--border)",
        fontFamily: "var(--editor-font-family, sans-serif)",
        fontSize: "13px",
    },
    ".cm-panels.cm-panels-top": {
        borderBottom: "1px solid var(--border)",
    },
    ".cm-panel.cm-search": {
        padding: "6px 12px",
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
        alignItems: "center",
    },
    ".cm-panel.cm-search input[type=text]": {
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
        border: "1px solid var(--border)",
        borderRadius: "4px",
        padding: "3px 8px",
        fontSize: "12px",
        outline: "none",
        fontFamily: "inherit",
    },
    ".cm-panel.cm-search input[type=text]:focus": {
        borderColor: "var(--accent)",
    },
    ".cm-panel.cm-search button": {
        backgroundColor: "var(--bg-tertiary)",
        color: "var(--text-primary)",
        border: "1px solid var(--border)",
        borderRadius: "4px",
        padding: "3px 10px",
        fontSize: "12px",
        cursor: "pointer",
        transition: "all 0.15s ease",
    },
    ".cm-panel.cm-search button:hover": {
        backgroundColor: "var(--border)",
        borderColor: "var(--accent)",
    },
    ".cm-panel.cm-search label": {
        color: "var(--text-secondary)",
        fontSize: "12px",
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        cursor: "pointer",
    },
    ".cm-panel.cm-search button[name=close]": {
        marginLeft: "auto",
        backgroundColor: "transparent",
        border: "none",
        color: "var(--text-secondary)",
        fontSize: "14px",
        cursor: "pointer",
        padding: "2px 6px",
    },
    ".cm-panel.cm-search button[name=close]:hover": {
        color: "var(--text-primary)",
    }
});

/**
 * インデント拡張を取得
 * @param {string} tabBehavior - 'tab4' | 'tab2' | 'space4' | 'space2' | 'tab'
 * @returns {import('@codemirror/state').Extension}
 */
export function getIndentExtension(tabBehavior = 'tab4') {
    switch (tabBehavior) {
        case 'space2':
            return [indentUnit.of('  '), EditorState.tabSize.of(2)];
        case 'space4':
            return [indentUnit.of('    '), EditorState.tabSize.of(4)];
        case 'tab2':
            return [indentUnit.of('\t'), EditorState.tabSize.of(2)];
        case 'tab4':
        case 'tab':
        default:
            return [indentUnit.of('\t'), EditorState.tabSize.of(DEFAULT_TAB_SIZE)];
    }
}

/**
 * 括弧自動補完（Close Brackets）拡張を取得
 * @param {boolean} [enable=true]
 * @returns {import('@codemirror/state').Extension}
 */
export function getCloseBracketsExtension(enable = true) {
    if (!enable) return [];
    return [
        defaultCloseBracketsConfig,
        closeBrackets(),
        keymap.of(closeBracketsKeymap),
    ];
}

/**
 * 共通の拡張機能（Extensions）を取得
 * @param {Object} [options]
 * @param {boolean} [options.wordWrap=true]
 * @param {boolean} [options.lineNumbers=false]
 * @param {string} [options.tabBehavior='tab4']
 * @param {boolean} [options.autoCloseBrackets=true]
 * @param {import('@codemirror/language').LanguageSupport|Array} [options.languageSupport=[]]
 * @returns {Array}
 */
export function getDefaultExtensions(options = {}) {
    const wrap = options.wordWrap !== undefined ? options.wordWrap : true;
    const lineNumbersEnabled = options.lineNumbers !== undefined ? options.lineNumbers : false;
    const indentGuidesEnabled = options.indentGuides !== undefined ? options.indentGuides : false;
    const invisibleCharsEnabled = options.invisibleCharacters !== undefined ? options.invisibleCharacters : false;
    const eofMarkerEnabled = options.eofMarker !== undefined ? options.eofMarker : true;
    const closeBracketsEnabled = options.autoCloseBrackets !== undefined ? options.autoCloseBrackets : autoCloseBracketsEnabled;
    const tabBehavior = options.tabBehavior || 'tab4';
    const languageSupport = options.languageSupport || [];

    const extensions = [
        history(),
        EditorState.allowMultipleSelections.of(true),
        columnSelectionField,
        drawSelection(),
        fixedCursorLayer,
        dropCursor(),
        visualRectangularSelection(
            (e) => e.button === 0 && e.ctrlKey && e.shiftKey && e.altKey && !e.metaKey
        ),
        EditorView.clickAddsSelectionRange.of(
            (e) => e.button === 0 && e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
        ),
        rectangularCrosshairCursor,
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        languageCompartment.of(languageSupport),
        search({ top: true }),
        highlightSelectionMatches(),
        themeCompartment.of(baseTheme),
        readOnlyCompartment.of(buildReadOnlyExtension(!!options.readOnly)),
        wrapCompartment.of(wrap ? EditorView.lineWrapping : []),
        lineNumbersCompartment.of(lineNumbersEnabled ? lineNumbers() : []),
        indentGuidesCompartment.of(indentGuidesEnabled ? indentGuidesPlugin : []),
        invisibleCharsCompartment.of(invisibleCharsEnabled ? invisibleCharactersPlugin : hiddenSoftBreakPlugin),
        eofMarkerCompartment.of(eofMarkerEnabled ? eofMarkerPlugin : []),
        softBreakCursorFilter,
        softBreakClipboardHandlers,
        indentCompartment.of(getIndentExtension(tabBehavior)),
        keymap.of(customEditorKeymap),
        closeBracketsCompartment.of(getCloseBracketsExtension(closeBracketsEnabled)),
        keymap.of([
            ...defaultKeymap,
            ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
            if (update.docChanged) {
                changeListeners.forEach(listener => listener(update));
            }
            if (update.selectionSet || update.docChanged) {
                selectionListeners.forEach(listener => listener(update));
            }
        }),
    ];

    if (currentPlaceholder) {
        extensions.push(cmPlaceholder(currentPlaceholder));
    }

    return extensions;
}

/**
 * 新規タブ用の EditorState を生成
 * @param {string} [initialContent=''] - 初期テキスト
 * @param {Object} [options={}] - オプション (wordWrap, tabBehavior, languageSupport 等)
 * @returns {EditorState}
 */
export function createTabState(initialContent = '', options = {}) {
    return EditorState.create({
        doc: initialContent,
        extensions: getDefaultExtensions(options),
    });
}

/**
 * ファイル名に応じて EditorView の言語ハイライトを動的に更新
 * @param {EditorView} view
 * @param {string} fileName
 */
export async function updateLanguageForFileName(view, fileName) {
    if (!view) return;
    const langSupport = await getLanguageSupport(fileName);
    view.dispatch({
        effects: languageCompartment.reconfigure(langSupport || [])
    });
}

/**
 * CodeMirror の初期化
 * @param {HTMLElement} parentEl - エディタを配置する親要素 (#editor)
 * @param {Object} options - 初期化オプション
 * @param {string} [options.initialContent=''] - 初期テキスト
 * @param {string} [options.placeholder=''] - プレースホルダー文字列
 * @param {boolean} [options.wordWrap=true] - 折り返し初期状態
 * @param {boolean} [options.lineNumbers=false] - 行番号初期状態
 * @param {string} [options.tabBehavior='tab4'] - インデント挙動 ('tab4' | 'tab2' | 'space4' | 'space2')
 * @param {EditorState} [options.state] - 初期 EditorState
 * @param {Function} [options.onDocChange] - ドキュメント変更時コールバック
 * @param {Function} [options.onSelectionChange] - 選択範囲・カーソル変更時コールバック
 * @returns {EditorView}
 */
export function initCodeMirror(parentEl, options = {}) {
    if (editorView) {
        editorView.destroy();
        editorView = null;
    }

    if (options.onDocChange) {
        changeListeners = [options.onDocChange];
    }
    if (options.onSelectionChange) {
        selectionListeners = [options.onSelectionChange];
    }
    if (options.placeholder) {
        currentPlaceholder = options.placeholder;
    }
    if (options.autoIndent !== undefined) {
        autoIndentEnabled = !!options.autoIndent;
    }
    if (options.autoCloseBrackets !== undefined) {
        autoCloseBracketsEnabled = !!options.autoCloseBrackets;
    }

    const state = options.state || createTabState(options.initialContent || '', {
        wordWrap: options.wordWrap,
        lineNumbers: options.lineNumbers,
        indentGuides: options.indentGuides,
        invisibleCharacters: options.invisibleCharacters,
        eofMarker: options.eofMarker,
        tabBehavior: options.tabBehavior,
        autoCloseBrackets: options.autoCloseBrackets,
    });

    editorView = new EditorView({
        state,
        parent: parentEl,
    });

    editorView.contentDOM.addEventListener('compositionend', () => {
        if (pendingImeResync) {
            pendingImeResync = false;
            resyncEditorPosition();
        }
    });

    if (options.onScroll) {
        editorView.scrollDOM.addEventListener('scroll', (e) => {
            options.onScroll(editorView.scrollDOM.scrollLeft, e);
        });
    }

    const initialLineNumbers = options.lineNumbers !== undefined ? options.lineNumbers : false;
    editorView.dom.classList.toggle('has-line-numbers', initialLineNumbers);
    if (parentEl) {
        parentEl.classList.toggle('has-line-numbers', initialLineNumbers);
    }

    const initialEofMarker = options.eofMarker !== undefined ? options.eofMarker : true;
    editorView.dom.classList.toggle('has-eof-marker', !!initialEofMarker);

    return editorView;
}

/**
 * マルチディスプレイ移動時等にIMEのキャレット座標を再同期（リフレッシュ）する
 */
export function resyncEditorPosition() {
    if (!editorView) return;

    // IME変換中の場合はフォーカスを外すと入力が中断するため、変換確定後に遅延実行する
    if (editorView.composing) {
        pendingImeResync = true;
        return;
    }

    pendingImeResync = false;

    // エディタがフォーカス中、またはアクティブ要素がエディタ内の場合に再同期を実行
    if (editorView.hasFocus || document.activeElement === editorView.contentDOM) {
        editorView.requestMeasure();
        editorView.contentDOM.blur();
        setTimeout(() => {
            if (editorView) {
                editorView.focus();
                editorView.requestMeasure();
            }
        }, 30);
    }
}

/**
 * 折り返し（Line Wrapping）の動的更新
 * @param {boolean} enable
 */
export function updateWrap(enable) {
    if (!editorView) return;
    editorView.dispatch({
        effects: wrapCompartment.reconfigure(enable ? EditorView.lineWrapping : [])
    });
}

/**
 * 読み取り専用モードの動的更新
 * @param {boolean} enable
 */
export function updateReadOnly(enable) {
    if (!editorView) return;
    editorView.dispatch({
        effects: readOnlyCompartment.reconfigure(buildReadOnlyExtension(!!enable))
    });
}

/**
 * 行番号（Line Numbers）の動的更新
 * @param {boolean} enable
 */
export function updateLineNumbers(enable) {
    if (!editorView) return;
    editorView.dispatch({
        effects: lineNumbersCompartment.reconfigure(enable ? lineNumbers() : [])
    });
    if (editorView.dom) {
        editorView.dom.classList.toggle('has-line-numbers', !!enable);
        const container = editorView.dom.closest('.editor');
        if (container) {
            container.classList.toggle('has-line-numbers', !!enable);
        }
    }
}

/**
 * インデントガイド（Indent Guides）の動的更新
 * @param {boolean} enable
 */
export function updateIndentGuides(enable) {
    if (!editorView) return;
    editorView.dispatch({
        effects: indentGuidesCompartment.reconfigure(enable ? indentGuidesPlugin : [])
    });
}

/**
 * 不可視文字（Invisible Characters）の動的更新
 * @param {boolean} enable
 */
export function updateInvisibleCharacters(enable) {
    if (!editorView) return;
    editorView.dispatch({
        effects: invisibleCharsCompartment.reconfigure(enable ? invisibleCharactersPlugin : hiddenSoftBreakPlugin)
    });
}

/**
 * ファイル終端（EOF）マーカーの動的更新
 * @param {boolean} enable
 */
export function updateEofMarker(enable) {
    if (!editorView) return;
    editorView.dispatch({
        effects: eofMarkerCompartment.reconfigure(enable ? eofMarkerPlugin : [])
    });
    if (editorView.dom) {
        editorView.dom.classList.toggle('has-eof-marker', !!enable);
    }
}

/**
 * インデント設定の動的更新
 * @param {string} tabBehavior - 'tab4' | 'tab2' | 'space4' | 'space2'
 */
export function updateIndent(tabBehavior) {
    if (!editorView) return;
    editorView.dispatch({
        effects: indentCompartment.reconfigure(getIndentExtension(tabBehavior))
    });
}

/**
 * 自動インデント（Auto Indent）設定の動的更新
 * @param {boolean} enable
 */
export function updateAutoIndent(enable) {
    autoIndentEnabled = !!enable;
}

/**
 * 括弧の補完（Auto Close Brackets）設定の動的更新
 * @param {boolean} enable
 */
export function updateAutoCloseBrackets(enable) {
    autoCloseBracketsEnabled = !!enable;
    if (!editorView) return;
    editorView.dispatch({
        effects: closeBracketsCompartment.reconfigure(getCloseBracketsExtension(autoCloseBracketsEnabled))
    });
}

/**
 * 現在の EditorView インスタンスを取得
 * @returns {EditorView|null}
 */
export function getEditorView() {
    return editorView;
}

/**
 * 現在の EditorState を取得
 * @returns {EditorState|null}
 */
export function getEditorState() {
    return editorView ? editorView.state : null;
}

/**
 * EditorState をエディタに丸ごと設定（タブ切り替え用）
 * @param {EditorState} state
 */
export function setEditorState(state) {
    if (!editorView || !state) return;
    editorView.setState(state);
}

/**
 * エディタ内のテキスト全文を取得
 * @returns {string}
 */
export function getContent() {
    if (!editorView) return '';
    return editorView.state.doc.toString();
}

/**
 * エディタ内のテキストを設定
 * @param {string} text - 設定するテキスト
 * @param {boolean} [clearHistory=false] - 履歴をクリアして新しい状態にするか
 */
export function setContent(text, clearHistory = false) {
    if (!editorView) return;

    if (clearHistory) {
        const newState = createTabState(text);
        editorView.setState(newState);
    } else {
        const currentDocLen = editorView.state.doc.length;
        editorView.dispatch({
            changes: { from: 0, to: currentDocLen, insert: text },
        });
    }
}

/**
 * 現在の選択範囲・カーソル位置を取得
 * @returns {{ from: number, to: number, head: number, anchor: number, empty: boolean }}
 */
export function getSelection() {
    if (!editorView) {
        return { from: 0, to: 0, head: 0, anchor: 0, empty: true };
    }
    const mainSel = editorView.state.selection.main;
    return {
        from: mainSel.from,
        to: mainSel.to,
        head: mainSel.head,
        anchor: mainSel.anchor,
        empty: mainSel.empty,
    };
}

/**
 * 選択範囲・カーソル位置を設定
 * @param {number} anchor - 選択開始位置
 * @param {number} [head=anchor] - 選択終了位置
 */
export function setSelection(anchor, head = anchor) {
    if (!editorView) return;
    const docLen = editorView.state.doc.length;
    const safeAnchor = Math.max(0, Math.min(anchor, docLen));
    const safeHead = Math.max(0, Math.min(head, docLen));

    editorView.dispatch({
        selection: { anchor: safeAnchor, head: safeHead },
        scrollIntoView: true,
    });
}

/**
 * エディタにフォーカスを設定
 */
export function focusEditor() {
    if (editorView) {
        editorView.focus();
    }
}

/**
 * 現在のカーソル位置およびテキスト統計情報を取得（ステータスバー用）
 * @returns {{ line: number, col: number, totalChars: number, selectedChars: number, isSelected: boolean, docLength: number }}
 */
export function getCursorMetrics(charCountMode = 'with_newline') {
    if (!editorView) {
        return { line: 1, col: 1, totalChars: 0, selectedChars: 0, isSelected: false, selectionCount: 1, docLength: 0 };
    }

    const state = editorView.state;
    const doc = state.doc;
    const mainSel = state.selection.main;
    const head = mainSel.head;

    // 行・列番号の算出
    const lineObj = doc.lineAt(head);
    const line = lineObj.number;
    const col = head - lineObj.from + 1;

    const docLength = doc.length;
    const ranges = state.selection.ranges;
    const selectionCount = ranges.length;
    const isSelected = ranges.some(r => !r.empty);

    const fullText = doc.toString();
    const softBreakCount = (fullText.match(/\u000B/g) || []).length;

    let totalChars = docLength - softBreakCount;
    let selectedChars = 0;

    if (charCountMode === 'no_newline') {
        const newlineCount = doc.lines - 1;
        totalChars = docLength - newlineCount - softBreakCount;

        if (isSelected) {
            for (const range of ranges) {
                if (range.empty) continue;
                const selectedText = doc.sliceString(range.from, range.to);
                const selNewlines = (selectedText.match(/[\r\n\u000B]/g) || []).length;
                selectedChars += selectedText.length - selNewlines;
            }
        }
    } else {
        if (isSelected) {
            for (const range of ranges) {
                if (range.empty) continue;
                const selectedText = doc.sliceString(range.from, range.to);
                const selSoftBreaks = (selectedText.match(/\u000B/g) || []).length;
                selectedChars += selectedText.length - selSoftBreaks;
            }
        }
    }

    return {
        line,
        col,
        totalChars,
        selectedChars,
        isSelected,
        selectionCount,
        docLength,
    };
}

/**
 * テキスト置換ヘルパー（Undo履歴対応）
 * @param {number} from - 置換開始インデックス
 * @param {number} to - 置換終了インデックス
 * @param {string} insertText - 挿入するテキスト
 * @param {number} [newCursorPos] - 置換後のカーソル位置
 */
export function replaceRange(from, to, insertText, newCursorPos) {
    if (!editorView) return;

    const transaction = {
        changes: { from, to, insert: insertText },
    };

    if (newCursorPos !== undefined) {
        transaction.selection = { anchor: newCursorPos, head: newCursorPos };
    }

    editorView.dispatch(transaction);
}

/**
 * 複数箇所を一括置換（1つのUndo履歴として記録）
 * @param {Array<{from: number, to: number, insert: string}>} changes
 */
export function replaceAllMatches(changes) {
    if (!editorView || !changes || changes.length === 0) return;

    editorView.dispatch({
        changes,
    });
}

/**
 * 指定範囲を選択し、中央付近へスムーズにスクロール
 * @param {number} from
 * @param {number} to
 */
export function selectAndScrollTo(from, to) {
    if (!editorView) return;
    const docLen = editorView.state.doc.length;
    const safeFrom = Math.max(0, Math.min(from, docLen));
    const safeTo = Math.max(0, Math.min(to, docLen));

    editorView.dispatch({
        selection: { anchor: safeFrom, head: safeTo },
        scrollIntoView: true,
    });
}

/**
 * 現在選択されている文字列を取得
 * @returns {string}
 */
export function getSelectionText() {
    if (!editorView) return '';
    const mainSel = editorView.state.selection.main;
    if (mainSel.empty) return '';
    return stripSoftBreakMarkers(editorView.state.doc.sliceString(mainSel.from, mainSel.to));
}

/**
 * 現在のドキュメントの総行数を取得
 * @returns {number}
 */
export function getTotalLines() {
    if (!editorView) return 1;
    return editorView.state.doc.lines;
}

/**
 * 指定された行と列にキャレットを移動し、エディタ中央へスクロール
 * @param {number} lineNum - 1始まりの行番号
 * @param {number} [colNum=1] - 1始まりの列番号
 * @returns {boolean} 成功したかどうか
 */
export function gotoLineAndColumn(lineNum, colNum = 1) {
    if (!editorView) return false;
    const doc = editorView.state.doc;
    const totalLines = doc.lines;
    const safeLine = Math.max(1, Math.min(lineNum, totalLines));
    const lineInfo = doc.line(safeLine);
    const colOffset = Math.max(0, Math.min((colNum || 1) - 1, lineInfo.length));
    const targetPos = lineInfo.from + colOffset;

    editorView.dispatch({
        selection: { anchor: targetPos, head: targetPos },
        effects: EditorView.scrollIntoView(targetPos, { y: 'center' }),
    });
    return true;
}

