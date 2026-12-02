/**
 * 段落内改行（U+000B）および Word / WordPress 向けクリップボード HTML 変換ユーティリティ
 */

export const SOFT_BREAK_CHAR = '\u000B';

const BLOCK_TAGS = new Set([
    'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'LI', 'BLOCKQUOTE', 'TR', 'DT', 'DD',
    'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'PRE'
]);

const IGNORE_TAGS = new Set([
    'STYLE', 'SCRIPT', 'META', 'LINK', 'XML', 'TITLE', 'NOSCRIPT', 'TEMPLATE'
]);

/**
 * 文字列から内部マーカー（U+000B）をすべて除去する
 * @param {string} text
 * @returns {string}
 */
export function stripSoftBreakMarkers(text) {
    if (!text) return '';
    return text.replace(/\u000B/g, '');
}

/**
 * プレーンテキスト中の段落内改行（単独の U+000B や U+2028）を内部形式（\u000B\n）に正規化する
 * @param {string} text
 * @returns {string}
 */
export function normalizePlainTextSoftBreaks(text) {
    if (!text) return '';
    const lf = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    return lf
        .replace(/\u2028/g, '\u000B\n')
        .replace(/\u000B(?!\n)/g, '\u000B\n');
}

function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * 内部テキストを WordPress / Word 向け HTML（<p> / <br>）に変換する
 * 改行を含まない単一行テキストの場合は null を返す（単語貼り付け時の段落分割防止）
 * @param {string} text
 * @returns {string|null}
 */
export function serializeToClipboardHtml(text) {
    if (!text) return null;
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (!normalized.includes('\n')) {
        return null;
    }

    const lines = normalized.split('\n');
    const paragraphs = [];
    let currentParaLines = [];

    for (const line of lines) {
        if (line.endsWith(SOFT_BREAK_CHAR)) {
            currentParaLines.push(stripSoftBreakMarkers(line.slice(0, -1)));
        } else {
            currentParaLines.push(stripSoftBreakMarkers(line));
            paragraphs.push(currentParaLines);
            currentParaLines = [];
        }
    }

    if (currentParaLines.length > 0) {
        paragraphs.push(currentParaLines);
    }

    const htmlParagraphs = paragraphs.map(paraLines => {
        if (paraLines.length === 1 && paraLines[0] === '') {
            return '<p><br></p>';
        }
        return `<p>${paraLines.map(escapeHtml).join('<br>')}</p>`;
    });

    return `<div data-nocapedit-softbreak="true">${htmlParagraphs.join('')}</div>`;
}

/**
 * ペーストされた HTML を段落/段落内改行パーサーで処理すべきか判定する
 * @param {string} html
 * @param {string} [plainText='']
 * @returns {boolean}
 */
export function shouldParseClipboardHtml(html, plainText = '') {
    if (!html || typeof html !== 'string') return false;

    if (html.includes('data-nocapedit-softbreak="true"')) {
        return true;
    }

    const isWordHtml =
        /urn:schemas-microsoft-com:office:word/i.test(html) ||
        /class=["']?MsoNormal/i.test(html) ||
        /Word\.Document/i.test(html);
    if (isWordHtml) {
        return true;
    }

    // コードエディタや等幅コードブロック由来はプレーンテキストの貼り付けを優先する
    if (/<pre[\s>]/i.test(html) || /vscode-/i.test(html) || /cm-content/i.test(html)) {
        return false;
    }

    return /<(p|br|div|h[1-6]|li|blockquote)\b/i.test(html);
}

function extractHtmlFragment(html) {
    const startMarker = '<!--StartFragment-->';
    const endMarker = '<!--EndFragment-->';
    const startIdx = html.indexOf(startMarker);
    const endIdx = html.indexOf(endMarker);
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        return html.slice(startIdx + startMarker.length, endIdx);
    }
    return html;
}

function isAsciiWordOrPunct(ch) {
    return ch !== undefined && /[\x21-\x7E]/.test(ch);
}

/**
 * HTML テキストノード内のソース整形用改行・空白を自然文向けに正規化する
 * @param {string} raw
 * @returns {string}
 */
function normalizeHtmlTextNode(raw) {
    if (!raw) return '';
    // \r\n / \r を \n に揃える
    let s = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    // ソース整形用の改行前後の空白を処理
    let result = '';
    let i = 0;
    while (i < s.length) {
        if (s[i] === '\n') {
            // 連続する改行・直後のインデント空白をスキップ
            let j = i + 1;
            while (j < s.length && (s[j] === ' ' || s[j] === '\t' || s[j] === '\n')) {
                j++;
            }
            const prevChar = result.length > 0 ? result[result.length - 1] : undefined;
            const nextChar = j < s.length ? s[j] : undefined;
            // 前後が ASCII 文字同士なら単語区切りとして半角スペース1つを残す
            if (isAsciiWordOrPunct(prevChar) && isAsciiWordOrPunct(nextChar)) {
                result += ' ';
            }
            i = j;
        } else {
            result += s[i];
            i++;
        }
    }

    return result;
}

/**
 * クリップボードの HTML を NoCapEdit 内部形式（通常改行 \n / 段落内改行 \u000B\n）に変換する
 * @param {string} html
 * @param {typeof DOMParser} [DomParserImpl]
 * @returns {string}
 */
export function parseClipboardHtmlToText(html, DomParserImpl = globalThis.DOMParser) {
    if (!html || !DomParserImpl) return '';

    const fragment = extractHtmlFragment(html);
    const parser = new DomParserImpl();
    const doc = parser.parseFromString(fragment, 'text/html');
    const root = doc.body || doc.documentElement;
    if (!root) return '';

    const blocks = [];
    let inlineTokens = [];
    let hasSeenBlockChildStack = [false];

    function flushInlineAsBlock(forceEmpty = false) {
        if (inlineTokens.length === 0) {
            if (forceEmpty) {
                blocks.push('');
            }
            return;
        }

        // ブロック内が単一の <br>（センチネル）だけの場合は空段落にする
        if (inlineTokens.length === 1 && inlineTokens[0].type === 'br') {
            blocks.push('');
            inlineTokens = [];
            return;
        }

        // Word の <o:p>&nbsp;</o:p> のみの空段落対応
        const combined = inlineTokens.map(t => (t.type === 'br' ? '\u000B\n' : t.value)).join('');
        const allFromOpNbsp = inlineTokens.every(t => t.type === 'text' && t.fromOp && /^[\s\u00A0]*$/.test(t.value));
        if (allFromOpNbsp) {
            blocks.push('');
            inlineTokens = [];
            return;
        }

        // 通常の nbsp を半角スペースへ戻す
        blocks.push(combined.replace(/\u00A0/g, ' '));
        inlineTokens = [];
    }

    function walk(node, inOp = false) {
        if (!node) return;

        // Node.TEXT_NODE === 3
        if (node.nodeType === 3) {
            const text = normalizeHtmlTextNode(node.nodeValue || '');
            if (text.length > 0) {
                inlineTokens.push({ type: 'text', value: text, fromOp: inOp });
            }
            return;
        }

        // Node.ELEMENT_NODE !== 1 (コメント等) は無視
        if (node.nodeType !== 1) return;

        const tag = (node.tagName || '').toUpperCase();
        if (IGNORE_TAGS.has(tag)) return;

        if (tag === 'BR') {
            inlineTokens.push({ type: 'br' });
            return;
        }

        const isOp = inOp || tag === 'O:P';
        const isBlock = BLOCK_TAGS.has(tag);

        if (isBlock) {
            hasSeenBlockChildStack[hasSeenBlockChildStack.length - 1] = true;
            // 親ブロック内の未出力インラインがあれば先に確定
            if (inlineTokens.length > 0) {
                flushInlineAsBlock(false);
            }
            hasSeenBlockChildStack.push(false);
        }

        const children = node.childNodes || [];
        for (let i = 0; i < children.length; i++) {
            walk(children[i], isOp);
        }

        if (isBlock) {
            const hadBlockChild = hasSeenBlockChildStack.pop();
            if (inlineTokens.length > 0) {
                flushInlineAsBlock(false);
            } else if (!hadBlockChild) {
                // 子ブロックもテキストも持たない空ブロック要素 (<p></p> 等)
                blocks.push('');
            }
        }
    }

    const children = root.childNodes || [];
    for (let i = 0; i < children.length; i++) {
        walk(children[i], false);
    }

    if (inlineTokens.length > 0) {
        flushInlineAsBlock(false);
    }

    return blocks.join('\n');
}
