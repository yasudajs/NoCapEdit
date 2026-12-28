import { t } from '../../i18n.js';
import { appState, elements, DEFAULT_MONOSPACE_FONTS } from '../state.js';
import { invoke, ensureTauriApi } from '../core/tauri.js';
import { saveApplicationSettings } from '../core/settingsManager.js';
import { getEditorState, focusEditor } from './codemirror.js';
import { loadSystemFonts } from './theme.js';
import { showAlertDialog, showConfirmDialog } from './dialogs.js';
import { updateStatus } from './tabs.js';
import { registerFontPickerTrigger, updateFontTriggerLabel, closeFontPicker } from './fontPicker.js';

const PAPER_DIMENSIONS_MM = {
    'A4': { width: 210, height: 297 },
    'A3': { width: 297, height: 420 },
    'A5': { width: 148, height: 210 },
    'B4-JIS': { width: 257, height: 364 },
    'B5-JIS': { width: 182, height: 257 },
    'B5-ISO': { width: 176, height: 250 },
    'Letter': { width: 216, height: 279 },
    'Legal': { width: 216, height: 356 },
};

const MAX_PREVIEW_PAGES = 20;
const MM_TO_PX = 96 / 25.4;

let isOpen = false;
let currentPayload = null;
let previewTimer = null;
let activeMacroTargetId = null;
let currentPrintConfig = null;
let lastPrintDate = new Date();
let savedDocumentTitle = null;

// DOM 要素参照
let ui = {};

function cachePrintElements() {
    ui = {
        dialog: document.getElementById('printDialog'),
        targetBadge: document.getElementById('printTargetBadge'),
        headerCloseBtn: document.getElementById('printHeaderCloseBtn'),
        presetSelect: document.getElementById('printPresetSelect'),
        presetSaveOpenBtn: document.getElementById('printPresetSaveOpenBtn'),
        presetDeleteBtn: document.getElementById('printPresetDeleteBtn'),
        presetSaveBar: document.getElementById('printPresetSaveBar'),
        presetNameInput: document.getElementById('printPresetNameInput'),
        presetSaveConfirmBtn: document.getElementById('printPresetSaveConfirmBtn'),
        presetSaveCancelBtn: document.getElementById('printPresetSaveCancelBtn'),
        settingsPanel: document.querySelector('#printDialog .print-settings-panel'),
        fontFamilyTrigger: document.getElementById('printFontFamilyTrigger'),
        fontFamilyTriggerLabel: document.getElementById('printFontFamilyTriggerLabel'),
        fontSizePt: document.getElementById('printFontSizePt'),
        lineHeight: document.getElementById('printLineHeight'),
        lineNumbers: document.getElementById('printLineNumbers'),
        lineNumberModeGroup: document.getElementById('printLineNumberModeGroup'),
        paperSize: document.getElementById('printPaperSize'),
        orientation: document.getElementById('printOrientation'),
        marginTop: document.getElementById('printMarginTop'),
        marginBottom: document.getElementById('printMarginBottom'),
        marginLeft: document.getElementById('printMarginLeft'),
        marginRight: document.getElementById('printMarginRight'),
        marginHint: document.getElementById('printMarginHint'),
        headerLeft: document.getElementById('printHeaderLeft'),
        headerCenter: document.getElementById('printHeaderCenter'),
        headerRight: document.getElementById('printHeaderRight'),
        footerLeft: document.getElementById('printFooterLeft'),
        footerCenter: document.getElementById('printFooterCenter'),
        footerRight: document.getElementById('printFooterRight'),
        rememberSettings: document.getElementById('printRememberSettings'),
        previewMeta: document.getElementById('printPreviewMeta'),
        previewPages: document.getElementById('printPreviewPages'),
        applyEditorBtn: document.getElementById('printApplyEditorBtn'),
        resetPaperBtn: document.getElementById('printResetPaperBtn'),
        clearHeaderFooterBtn: document.getElementById('printClearHeaderFooterBtn'),
        cancelBtn: document.getElementById('printCancelBtn'),
        executeBtn: document.getElementById('printExecuteBtn'),
        macroMenu: document.getElementById('printMacroMenu'),
        sheetContainer: document.getElementById('printSheetContainer'),
    };
}

function getTabSize() {
    return (appState.tabBehavior === 'tab2' || appState.tabBehavior === 'space2') ? 2 : 4;
}

function toRenderFontSizePt(displaySize) {
    return clampNumber(displaySize, 6, 72, 20) * 0.75;
}

function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function getPaperDimensionsMm(paperSize, orientation) {
    const base = PAPER_DIMENSIONS_MM[paperSize] || PAPER_DIMENSIONS_MM['A4'];
    if (orientation === 'landscape') {
        return { width: base.height, height: base.width };
    }
    return { width: base.width, height: base.height };
}

function buildPrintFontFamilyCss(fontFamily) {
    if (!fontFamily || fontFamily === 'default') {
        return DEFAULT_MONOSPACE_FONTS;
    }
    const safe = String(fontFamily).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `"${safe}", ${DEFAULT_MONOSPACE_FONTS}`;
}

function resolveAvailableFontFamily(fontFamily) {
    if (!fontFamily || fontFamily === 'default') {
        return 'default';
    }
    if (Array.isArray(appState.systemFonts) && appState.systemFonts.length > 0) {
        const exists = appState.systemFonts.some(f => f.family === fontFamily);
        if (!exists) {
            return 'default';
        }
    }
    return fontFamily;
}

function updatePrintFontTriggerLabel(fontFamily) {
    updateFontTriggerLabel(
        ui.fontFamilyTrigger,
        ui.fontFamilyTriggerLabel,
        resolveAvailableFontFamily(fontFamily)
    );
}

function getCurrentTabLineNumbers() {
    const tab = appState.tabs?.find(tb => tb.id === appState.currentTab);
    if (tab && tab.lineNumbers !== undefined) {
        return !!tab.lineNumbers;
    }
    return !!appState.lineNumbers;
}

function getEditorDefaultPrintConfig() {
    return {
        font_family: resolveAvailableFontFamily(appState.fontFamily || 'default'),
        font_size_pt: clampNumber(appState.fontSize || 20, 6, 72, 20),
        line_height: clampNumber(appState.lineHeight || 1.5, 1.0, 3.0, 1.5),
        line_numbers: getCurrentTabLineNumbers(),
        selection_line_number_mode: 'original',
        paper_size: 'A4',
        orientation: 'portrait',
        margin_top_mm: 20,
        margin_bottom_mm: 20,
        margin_left_mm: 20,
        margin_right_mm: 20,
        header_left: '',
        header_center: '',
        header_right: '',
        footer_left: '',
        footer_center: '',
        footer_right: '',
    };
}

function hasHeaderText(cfg) {
    return [cfg.header_left, cfg.header_center, cfg.header_right].some(s => (s || '').trim() !== '');
}

function hasFooterText(cfg) {
    return [cfg.footer_left, cfg.footer_center, cfg.footer_right].some(s => (s || '').trim() !== '');
}

function enforceMarginLimits(cfg) {
    const minMargin = (hasHeaderText(cfg) || hasFooterText(cfg)) ? 12 : 0;

    cfg.margin_top_mm = Math.round(clampNumber(cfg.margin_top_mm, minMargin, 50, 20));
    cfg.margin_bottom_mm = Math.round(clampNumber(cfg.margin_bottom_mm, minMargin, 50, 20));
    cfg.margin_left_mm = Math.round(clampNumber(cfg.margin_left_mm, minMargin, 50, 20));
    cfg.margin_right_mm = Math.round(clampNumber(cfg.margin_right_mm, minMargin, 50, 20));

    if (ui.marginTop) {
        ui.marginTop.min = String(minMargin);
        ui.marginTop.value = String(cfg.margin_top_mm);
    }
    if (ui.marginBottom) {
        ui.marginBottom.min = String(minMargin);
        ui.marginBottom.value = String(cfg.margin_bottom_mm);
    }
    if (ui.marginLeft) {
        ui.marginLeft.min = String(minMargin);
        ui.marginLeft.value = String(cfg.margin_left_mm);
    }
    if (ui.marginRight) {
        ui.marginRight.min = String(minMargin);
        ui.marginRight.value = String(cfg.margin_right_mm);
    }

    if (ui.marginHint) {
        if (minMargin > 0) {
            ui.marginHint.classList.remove('hidden');
        } else {
            ui.marginHint.classList.add('hidden');
        }
    }
}

function syncLineNumberModeState() {
    if (!ui.lineNumberModeGroup || !currentPayload || !currentPrintConfig) return;
    const enabled = currentPayload.isSelection && currentPrintConfig.line_numbers;
    if (enabled) {
        ui.lineNumberModeGroup.classList.remove('disabled');
    } else {
        ui.lineNumberModeGroup.classList.add('disabled');
    }
    const radios = ui.lineNumberModeGroup.querySelectorAll('input[type="radio"]');
    radios.forEach(r => {
        r.disabled = !enabled;
        r.checked = r.value === currentPrintConfig.selection_line_number_mode;
    });
}

function applyConfigToForm(cfg) {
    currentPrintConfig = {
        ...getEditorDefaultPrintConfig(),
        ...cfg,
        font_family: resolveAvailableFontFamily(cfg.font_family),
        font_size_pt: clampNumber(cfg.font_size_pt, 6, 72, 10.5),
        line_height: clampNumber(cfg.line_height, 1.0, 3.0, 1.5),
        line_numbers: !!cfg.line_numbers,
        selection_line_number_mode: cfg.selection_line_number_mode === 'renumber' ? 'renumber' : 'original',
        paper_size: PAPER_DIMENSIONS_MM[cfg.paper_size] ? cfg.paper_size : 'A4',
        orientation: cfg.orientation === 'landscape' ? 'landscape' : 'portrait',
        header_left: cfg.header_left || '',
        header_center: cfg.header_center || '',
        header_right: cfg.header_right || '',
        footer_left: cfg.footer_left || '',
        footer_center: cfg.footer_center || '',
        footer_right: cfg.footer_right || '',
    };

    updatePrintFontTriggerLabel(currentPrintConfig.font_family);
    if (ui.fontSizePt) ui.fontSizePt.value = String(currentPrintConfig.font_size_pt);
    if (ui.lineHeight) ui.lineHeight.value = String(currentPrintConfig.line_height);
    if (ui.lineNumbers) ui.lineNumbers.checked = currentPrintConfig.line_numbers;
    if (ui.paperSize) ui.paperSize.value = currentPrintConfig.paper_size;
    if (ui.orientation) ui.orientation.value = currentPrintConfig.orientation;
    if (ui.headerLeft) ui.headerLeft.value = currentPrintConfig.header_left;
    if (ui.headerCenter) ui.headerCenter.value = currentPrintConfig.header_center;
    if (ui.headerRight) ui.headerRight.value = currentPrintConfig.header_right;
    if (ui.footerLeft) ui.footerLeft.value = currentPrintConfig.footer_left;
    if (ui.footerCenter) ui.footerCenter.value = currentPrintConfig.footer_center;
    if (ui.footerRight) ui.footerRight.value = currentPrintConfig.footer_right;

    enforceMarginLimits(currentPrintConfig);
    syncLineNumberModeState();
    schedulePreviewRender();
}

function readConfigFromForm() {
    const selectedMode = ui.lineNumberModeGroup?.querySelector('input[name="printLineNumberMode"]:checked')?.value || 'original';
    const cfg = {
        font_family: resolveAvailableFontFamily(currentPrintConfig?.font_family || 'default'),
        font_size_pt: clampNumber(ui.fontSizePt?.value, 6, 72, 10.5),
        line_height: clampNumber(ui.lineHeight?.value, 1.0, 3.0, 1.5),
        line_numbers: !!ui.lineNumbers?.checked,
        selection_line_number_mode: selectedMode === 'renumber' ? 'renumber' : 'original',
        paper_size: PAPER_DIMENSIONS_MM[ui.paperSize?.value] ? ui.paperSize.value : 'A4',
        orientation: ui.orientation?.value === 'landscape' ? 'landscape' : 'portrait',
        margin_top_mm: ui.marginTop?.value,
        margin_bottom_mm: ui.marginBottom?.value,
        margin_left_mm: ui.marginLeft?.value,
        margin_right_mm: ui.marginRight?.value,
        header_left: ui.headerLeft?.value || '',
        header_center: ui.headerCenter?.value || '',
        header_right: ui.headerRight?.value || '',
        footer_left: ui.footerLeft?.value || '',
        footer_center: ui.footerCenter?.value || '',
        footer_right: ui.footerRight?.value || '',
    };
    enforceMarginLimits(cfg);
    currentPrintConfig = cfg;
    syncLineNumberModeState();
    return cfg;
}

function extractPrintPayload() {
    if (!appState.currentTab || !appState.tabs || appState.tabs.length === 0) {
        return null;
    }
    const tab = appState.tabs.find(tb => tb.id === appState.currentTab);
    if (!tab) return null;

    const state = getEditorState();
    if (!state) return null;

    const nonEmptyRanges = state.selection.ranges.filter(r => !r.empty);
    const lines = [];
    let isSelection = false;

    if (nonEmptyRanges.length > 0) {
        isSelection = true;
        for (const range of nonEmptyRanges) {
            const startLineNum = state.doc.lineAt(range.from).number;
            const slice = state.doc.sliceString(range.from, range.to);
            const parts = slice.split(/\r\n|\r|\n/);
            for (let i = 0; i < parts.length; i++) {
                lines.push({
                    originalLineNumber: startLineNum + i,
                    text: parts[i].replace(/\u000B/g, '\n'),
                });
            }
        }
    } else {
        const totalText = state.doc.toString();
        if (totalText.length === 0) {
            return null;
        }
        for (let i = 1; i <= state.doc.lines; i++) {
            lines.push({
                originalLineNumber: i,
                text: state.doc.line(i).text.replace(/\u000B/g, '\n'),
            });
        }
    }

    if (lines.length === 0) return null;

    const fileName = tab.fileName || t('tabs.unsaved.label');
    const filePath = tab.filePath || fileName;

    return {
        fileName,
        filePath,
        isSelection,
        lines,
    };
}

function getDisplayLines(payload, cfg) {
    return payload.lines.map((item, idx) => ({
        lineNumber: (cfg.selection_line_number_mode === 'renumber' || !payload.isSelection)
            ? idx + 1
            : item.originalLineNumber,
        text: item.text,
    }));
}

function expandMacroForPreview(template, payload, pageNum, totalPages) {
    if (!template) return '';
    const dateStr = lastPrintDate.toLocaleDateString();
    const timeStr = lastPrintDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return template.replace(/&([fnpadt])/g, (match, code) => {
        switch (code) {
            case 'f': return payload.fileName;
            case 'n': return payload.filePath;
            case 'p': return String(pageNum);
            case 'a': return String(totalPages);
            case 'd': return dateStr;
            case 't': return timeStr;
            default: return match;
        }
    });
}

function escapeCssString(str) {
    return String(str)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r|\n/g, ' ');
}

function buildCssPageSizeValue(paperSize, orientation) {
    const orient = orientation === 'landscape' ? 'landscape' : 'portrait';
    const standardSizes = ['A4', 'A3', 'A5', 'Letter', 'Legal'];
    if (standardSizes.includes(paperSize)) {
        return `${paperSize.toLowerCase()} ${orient}`;
    }
    const dims = getPaperDimensionsMm(paperSize, orient);
    return `${dims.width}mm ${dims.height}mm`;
}

function buildCssContentExpression(template, payload) {
    if (!template || template.trim() === '') return '""';
    const dateStr = lastPrintDate.toLocaleDateString();
    const timeStr = lastPrintDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const parts = [];
    let lastIndex = 0;
    const regex = /&([fnpadt])/g;
    let m;
    while ((m = regex.exec(template)) !== null) {
        if (m.index > lastIndex) {
            parts.push(`"${escapeCssString(template.slice(lastIndex, m.index))}"`);
        }
        switch (m[1]) {
            case 'f':
                parts.push(`"${escapeCssString(payload.fileName)}"`);
                break;
            case 'n':
                parts.push(`"${escapeCssString(payload.filePath)}"`);
                break;
            case 'p':
                parts.push('counter(page)');
                break;
            case 'a':
                parts.push('counter(pages)');
                break;
            case 'd':
                parts.push(`"${escapeCssString(dateStr)}"`);
                break;
            case 't':
                parts.push(`"${escapeCssString(timeStr)}"`);
                break;
        }
        lastIndex = regex.lastIndex;
    }
    if (lastIndex < template.length) {
        parts.push(`"${escapeCssString(template.slice(lastIndex))}"`);
    }
    return parts.length > 0 ? parts.join(' ') : '""';
}

function createLineElement(lineObj, showLineNumbers, gutterWidthCh) {
    const row = document.createElement('div');
    row.className = 'print-line';

    if (showLineNumbers) {
        const numEl = document.createElement('div');
        numEl.className = 'print-line-num';
        numEl.style.width = `${gutterWidthCh}ch`;
        numEl.textContent = String(lineObj.lineNumber);
        row.appendChild(numEl);
    }

    const textEl = document.createElement('div');
    textEl.className = 'print-line-text';
    textEl.textContent = lineObj.text.length === 0 ? '\u00A0' : lineObj.text;
    row.appendChild(textEl);

    return row;
}

function schedulePreviewRender() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
        renderPreview();
    }, 120);
}

function renderPreview() {
    if (!ui.previewPages || !currentPayload || !currentPrintConfig) return;

    const cfg = currentPrintConfig;
    const dims = getPaperDimensionsMm(cfg.paper_size, cfg.orientation);
    const fullWidthPx = dims.width * MM_TO_PX;
    const fullHeightPx = dims.height * MM_TO_PX;
    const marginTopPx = cfg.margin_top_mm * MM_TO_PX;
    const marginBottomPx = cfg.margin_bottom_mm * MM_TO_PX;
    const marginLeftPx = cfg.margin_left_mm * MM_TO_PX;
    const marginRightPx = cfg.margin_right_mm * MM_TO_PX;

    const contentWidthPx = Math.max(40, fullWidthPx - marginLeftPx - marginRightPx);
    const contentHeightPx = Math.max(40, fullHeightPx - marginTopPx - marginBottomPx);

    const displayLines = getDisplayLines(currentPayload, cfg);
    const maxLineNum = displayLines.reduce((acc, l) => Math.max(acc, l.lineNumber), 1);
    const gutterWidthCh = Math.max(3, String(maxLineNum).length + 1);
    const fontFamilyCss = buildPrintFontFamilyCss(cfg.font_family);
    const renderFontSizePt = toRenderFontSizePt(cfg.font_size_pt);
    const tabSize = getTabSize();

    // 隠し計測コンテナで各行の実際の折り返し高さを計測
    const measurer = document.createElement('div');
    measurer.style.position = 'fixed';
    measurer.style.left = '-99999px';
    measurer.style.top = '0';
    measurer.style.visibility = 'hidden';
    measurer.style.width = `${contentWidthPx}px`;
    measurer.style.fontFamily = fontFamilyCss;
    measurer.style.fontSize = `${renderFontSizePt}pt`;
    measurer.style.lineHeight = String(cfg.line_height);
    measurer.style.tabSize = String(tabSize);
    document.body.appendChild(measurer);

    const fragment = document.createDocumentFragment();
    const rowElements = displayLines.map(lineObj => {
        const el = createLineElement(lineObj, cfg.line_numbers, gutterWidthCh);
        fragment.appendChild(el);
        return { lineObj, el };
    });
    measurer.appendChild(fragment);

    // ページ分割
    const pages = [];
    let currentPageLines = [];
    let currentHeight = 0;

    for (const item of rowElements) {
        const h = item.el.getBoundingClientRect().height || (renderFontSizePt * 1.333 * cfg.line_height);
        if (currentPageLines.length > 0 && currentHeight + h > contentHeightPx) {
            pages.push(currentPageLines);
            currentPageLines = [item.lineObj];
            currentHeight = h;
        } else {
            currentPageLines.push(item.lineObj);
            currentHeight += h;
        }
    }
    if (currentPageLines.length > 0) {
        pages.push(currentPageLines);
    }

    document.body.removeChild(measurer);

    const totalPages = Math.max(1, pages.length);
    const availablePanelWidth = Math.max(240, ui.previewPages.clientWidth - 48);
    const scale = Math.min(0.75, availablePanelWidth / fullWidthPx);

    if (ui.previewMeta) {
        const paperLabel = ui.paperSize?.selectedOptions?.[0]?.textContent || cfg.paper_size;
        const orientLabel = cfg.orientation === 'landscape'
            ? t('ui.dialog.print.paper.landscape')
            : t('ui.dialog.print.paper.portrait');
        ui.previewMeta.textContent = t('ui.dialog.print.preview.meta', {
            pages: totalPages,
            paper: paperLabel,
            orientation: orientLabel,
        });
    }

    ui.previewPages.innerHTML = '';
    const renderCount = Math.min(totalPages, MAX_PREVIEW_PAGES);

    for (let i = 0; i < renderCount; i++) {
        const pageNum = i + 1;
        const wrapper = document.createElement('div');
        wrapper.style.width = `${fullWidthPx * scale}px`;
        wrapper.style.height = `${fullHeightPx * scale}px`;
        wrapper.style.flexShrink = '0';

        const sheet = document.createElement('div');
        sheet.className = 'print-preview-sheet';
        sheet.style.width = `${fullWidthPx}px`;
        sheet.style.height = `${fullHeightPx}px`;
        sheet.style.padding = `${marginTopPx}px ${marginRightPx}px ${marginBottomPx}px ${marginLeftPx}px`;
        sheet.style.transform = `scale(${scale})`;
        sheet.style.transformOrigin = 'top left';

        if (hasHeaderText(cfg)) {
            const headerEl = document.createElement('div');
            headerEl.className = 'print-preview-hf';
            headerEl.style.top = '0';
            headerEl.style.height = `${marginTopPx}px`;
            headerEl.style.padding = `0 ${marginRightPx}px 0 ${marginLeftPx}px`;
            headerEl.style.fontFamily = fontFamilyCss;

            const hLeft = document.createElement('span');
            hLeft.className = 'print-preview-hf-left';
            hLeft.textContent = expandMacroForPreview(cfg.header_left, currentPayload, pageNum, totalPages);

            const hCenter = document.createElement('span');
            hCenter.className = 'print-preview-hf-center';
            hCenter.textContent = expandMacroForPreview(cfg.header_center, currentPayload, pageNum, totalPages);

            const hRight = document.createElement('span');
            hRight.className = 'print-preview-hf-right';
            hRight.textContent = expandMacroForPreview(cfg.header_right, currentPayload, pageNum, totalPages);

            headerEl.append(hLeft, hCenter, hRight);
            sheet.appendChild(headerEl);
        }

        const contentEl = document.createElement('div');
        contentEl.className = 'print-preview-content';
        contentEl.style.fontFamily = fontFamilyCss;
        contentEl.style.fontSize = `${renderFontSizePt}pt`;
        contentEl.style.lineHeight = String(cfg.line_height);
        contentEl.style.tabSize = String(tabSize);

        const pageFrag = document.createDocumentFragment();
        for (const lineObj of pages[i]) {
            pageFrag.appendChild(createLineElement(lineObj, cfg.line_numbers, gutterWidthCh));
        }
        contentEl.appendChild(pageFrag);
        sheet.appendChild(contentEl);

        if (hasFooterText(cfg)) {
            const footerEl = document.createElement('div');
            footerEl.className = 'print-preview-hf';
            footerEl.style.bottom = '0';
            footerEl.style.height = `${marginBottomPx}px`;
            footerEl.style.padding = `0 ${marginRightPx}px 0 ${marginLeftPx}px`;
            footerEl.style.fontFamily = fontFamilyCss;

            const fLeft = document.createElement('span');
            fLeft.className = 'print-preview-hf-left';
            fLeft.textContent = expandMacroForPreview(cfg.footer_left, currentPayload, pageNum, totalPages);

            const fCenter = document.createElement('span');
            fCenter.className = 'print-preview-hf-center';
            fCenter.textContent = expandMacroForPreview(cfg.footer_center, currentPayload, pageNum, totalPages);

            const fRight = document.createElement('span');
            fRight.className = 'print-preview-hf-right';
            fRight.textContent = expandMacroForPreview(cfg.footer_right, currentPayload, pageNum, totalPages);

            footerEl.append(fLeft, fCenter, fRight);
            sheet.appendChild(footerEl);
        }

        wrapper.appendChild(sheet);
        ui.previewPages.appendChild(wrapper);
    }

    if (totalPages > MAX_PREVIEW_PAGES) {
        const notice = document.createElement('div');
        notice.className = 'print-preview-truncated';
        notice.textContent = t('ui.dialog.print.preview.truncatedNotice', {
            max: MAX_PREVIEW_PAGES,
            total: totalPages,
        });
        ui.previewPages.appendChild(notice);
    }
}

async function refreshPresetList(selectedName = '') {
    if (!ui.presetSelect || !ensureTauriApi() || !appState.homeFolder) return;
    try {
        const names = await invoke('list_print_presets', { homeFolder: appState.homeFolder });
        ui.presetSelect.innerHTML = '';
        const noneOpt = document.createElement('option');
        noneOpt.value = '';
        noneOpt.textContent = t('ui.dialog.print.preset.none');
        ui.presetSelect.appendChild(noneOpt);

        if (Array.isArray(names)) {
            for (const name of names) {
                const opt = document.createElement('option');
                opt.value = name;
                opt.textContent = name;
                ui.presetSelect.appendChild(opt);
            }
        }
        ui.presetSelect.value = (selectedName && names.includes(selectedName)) ? selectedName : '';
        updatePresetActionButtons();
    } catch (error) {
        console.error('Failed to list print presets:', error);
    }
}

function updatePresetActionButtons() {
    const hasSelected = !!(ui.presetSelect && ui.presetSelect.value);
    if (ui.presetSaveOpenBtn) {
        ui.presetSaveOpenBtn.textContent = hasSelected
            ? t('ui.dialog.print.preset.save')
            : t('ui.dialog.print.preset.create');
    }
    if (ui.presetDeleteBtn) {
        ui.presetDeleteBtn.disabled = !hasSelected;
    }
}

function openPresetSaveBar() {
    if (!ui.presetSaveBar || !ui.presetNameInput) return;
    ui.presetNameInput.value = '';
    ui.presetSaveBar.classList.remove('hidden');
    ui.presetNameInput.focus();
}

function closePresetSaveBar() {
    if (!ui.presetSaveBar) return;
    ui.presetSaveBar.classList.add('hidden');
}

async function savePresetWithName(rawName, checkExisting) {
    if (!ensureTauriApi() || !appState.homeFolder) return;
    try {
        if (checkExisting) {
            const existing = await invoke('list_print_presets', { homeFolder: appState.homeFolder });
            if (Array.isArray(existing) && existing.includes(rawName)) {
                const ok = await showConfirmDialog(
                    t('ui.dialog.print.preset.overwriteConfirmMsg', { name: rawName }),
                    { title: t('ui.dialog.print.preset.overwriteConfirmTitle') }
                );
                if (!ok) return;
            }
        } else {
            const ok = await showConfirmDialog(
                t('ui.dialog.print.preset.overwriteConfirmMsg', { name: rawName }),
                { title: t('ui.dialog.print.preset.overwriteConfirmTitle') }
            );
            if (!ok) return;
        }

        const cfg = readConfigFromForm();
        await invoke('save_print_preset', {
            homeFolder: appState.homeFolder,
            name: rawName,
            preset: cfg,
        });
        closePresetSaveBar();
        await refreshPresetList(rawName);
    } catch (error) {
        const key = String(error);
        const msg = key.startsWith('print.preset.error.')
            ? t(`ui.dialog.${key}`)
            : t('ui.dialog.print.preset.error.saveFailed', { error: key });
        await showAlertDialog(msg);
    }
}

async function handlePresetPrimaryAction() {
    const selectedName = ui.presetSelect?.value || '';
    if (selectedName) {
        await savePresetWithName(selectedName, false);
    } else {
        openPresetSaveBar();
    }
}

async function handlePresetSaveConfirm() {
    if (!ui.presetNameInput) return;
    const rawName = ui.presetNameInput.value.trim();
    if (!rawName) {
        await showAlertDialog(t('ui.dialog.print.preset.error.invalidName'));
        return;
    }
    await savePresetWithName(rawName, true);
}

async function handlePresetSelectChange() {
    if (!ui.presetSelect || !ensureTauriApi() || !appState.homeFolder) return;
    const name = ui.presetSelect.value;
    closePresetSaveBar();
    updatePresetActionButtons();
    if (!name) return;

    try {
        const preset = await invoke('load_print_preset', {
            homeFolder: appState.homeFolder,
            name,
        });
        applyConfigToForm(preset);
    } catch (error) {
        const key = String(error);
        const msg = key.startsWith('print.preset.error.')
            ? t(`ui.dialog.${key}`)
            : t('ui.dialog.print.preset.error.loadFailed', { error: key });
        await showAlertDialog(msg);
        await refreshPresetList();
    }
}

async function handlePresetDelete() {
    if (!ui.presetSelect || !ensureTauriApi() || !appState.homeFolder) return;
    const name = ui.presetSelect.value;
    if (!name) return;

    const ok = await showConfirmDialog(
        t('ui.dialog.print.preset.deleteConfirmMsg', { name }),
        { title: t('ui.dialog.print.preset.deleteConfirmTitle') }
    );
    if (!ok) return;

    try {
        await invoke('delete_print_preset', {
            homeFolder: appState.homeFolder,
            name,
        });
        await refreshPresetList('');
    } catch (error) {
        await showAlertDialog(t('ui.dialog.print.preset.error.deleteFailed', { error: String(error) }));
    }
}

export function isMacroMenuOpen() {
    return !!(ui.macroMenu && !ui.macroMenu.classList.contains('hidden'));
}

export function closeMacroMenu() {
    if (ui.macroMenu) {
        ui.macroMenu.classList.add('hidden');
    }
    activeMacroTargetId = null;
}

function openMacroMenu(buttonEl, targetId) {
    if (!ui.macroMenu) return;
    if (activeMacroTargetId === targetId && !ui.macroMenu.classList.contains('hidden')) {
        closeMacroMenu();
        return;
    }
    activeMacroTargetId = targetId;
    const rect = buttonEl.getBoundingClientRect();
    ui.macroMenu.classList.remove('hidden');

    const menuWidth = ui.macroMenu.offsetWidth || 160;
    const left = Math.min(window.innerWidth - menuWidth - 8, Math.max(8, rect.right - menuWidth));
    const top = Math.min(window.innerHeight - ui.macroMenu.offsetHeight - 8, rect.bottom + 4);
    ui.macroMenu.style.left = `${left}px`;
    ui.macroMenu.style.top = `${top}px`;
}

function insertMacroIntoTarget(macro) {
    if (!activeMacroTargetId) return;
    const input = document.getElementById(activeMacroTargetId);
    closeMacroMenu();
    if (!input) return;

    const start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
    const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : input.value.length;
    input.value = input.value.slice(0, start) + macro + input.value.slice(end);
    input.focus();
    const nextPos = start + macro.length;
    input.setSelectionRange(nextPos, nextPos);
    readConfigFromForm();
    schedulePreviewRender();
}

function getPrintDocumentTitle(fileName) {
    const name = (fileName || '').trim();
    const lastDot = name.lastIndexOf('.');
    return lastDot > 0 ? name.slice(0, lastDot) : (name || document.title);
}

function cleanupPrintArtifacts() {
    const oldStyle = document.getElementById('dynamicPrintPageStyle');
    if (oldStyle) oldStyle.remove();
    if (ui.sheetContainer) {
        ui.sheetContainer.innerHTML = '';
    }
    if (savedDocumentTitle !== null) {
        document.title = savedDocumentTitle;
        savedDocumentTitle = null;
    }
}

async function executePrint() {
    if (!currentPayload) return;
    const cfg = readConfigFromForm();
    const remember = !!ui.rememberSettings?.checked;

    // 記憶設定を保存（チェックONなら全項目保存、OFFなら記憶解除）
    appState.printSettings = {
        remember,
        ...cfg,
    };
    await saveApplicationSettings();

    cleanupPrintArtifacts();
    savedDocumentTitle = document.title;
    document.title = getPrintDocumentTitle(currentPayload.fileName);
    lastPrintDate = new Date();

    const pageSizeCss = buildCssPageSizeValue(cfg.paper_size, cfg.orientation);
    const styleEl = document.createElement('style');
    styleEl.id = 'dynamicPrintPageStyle';
    styleEl.textContent = `
        @page {
            size: ${pageSizeCss};
            margin: ${cfg.margin_top_mm}mm ${cfg.margin_right_mm}mm ${cfg.margin_bottom_mm}mm ${cfg.margin_left_mm}mm;
            @top-left {
                content: ${buildCssContentExpression(cfg.header_left, currentPayload)};
                font-family: ${buildPrintFontFamilyCss(cfg.font_family)};
                font-size: 8.5pt;
                color: #333333;
                vertical-align: bottom;
                padding-bottom: 4mm;
            }
            @top-center {
                content: ${buildCssContentExpression(cfg.header_center, currentPayload)};
                font-family: ${buildPrintFontFamilyCss(cfg.font_family)};
                font-size: 8.5pt;
                color: #333333;
                vertical-align: bottom;
                padding-bottom: 4mm;
            }
            @top-right {
                content: ${buildCssContentExpression(cfg.header_right, currentPayload)};
                font-family: ${buildPrintFontFamilyCss(cfg.font_family)};
                font-size: 8.5pt;
                color: #333333;
                vertical-align: bottom;
                padding-bottom: 4mm;
            }
            @bottom-left {
                content: ${buildCssContentExpression(cfg.footer_left, currentPayload)};
                font-family: ${buildPrintFontFamilyCss(cfg.font_family)};
                font-size: 8.5pt;
                color: #333333;
                vertical-align: top;
                padding-top: 4mm;
            }
            @bottom-center {
                content: ${buildCssContentExpression(cfg.footer_center, currentPayload)};
                font-family: ${buildPrintFontFamilyCss(cfg.font_family)};
                font-size: 8.5pt;
                color: #333333;
                vertical-align: top;
                padding-top: 4mm;
            }
            @bottom-right {
                content: ${buildCssContentExpression(cfg.footer_right, currentPayload)};
                font-family: ${buildPrintFontFamilyCss(cfg.font_family)};
                font-size: 8.5pt;
                color: #333333;
                vertical-align: top;
                padding-top: 4mm;
            }
        }
    `;
    document.head.appendChild(styleEl);

    const displayLines = getDisplayLines(currentPayload, cfg);
    const maxLineNum = displayLines.reduce((acc, l) => Math.max(acc, l.lineNumber), 1);
    const gutterWidthCh = Math.max(3, String(maxLineNum).length + 1);

    ui.sheetContainer.style.fontFamily = buildPrintFontFamilyCss(cfg.font_family);
    ui.sheetContainer.style.fontSize = `${toRenderFontSizePt(cfg.font_size_pt)}pt`;
    ui.sheetContainer.style.lineHeight = String(cfg.line_height);
    ui.sheetContainer.style.tabSize = String(getTabSize());

    const frag = document.createDocumentFragment();
    for (const lineObj of displayLines) {
        frag.appendChild(createLineElement(lineObj, cfg.line_numbers, gutterWidthCh));
    }
    ui.sheetContainer.appendChild(frag);

    const onAfterPrint = () => {
        window.removeEventListener('afterprint', onAfterPrint);
        cleanupPrintArtifacts();
        closePrintDialog('after-print');
    };
    window.addEventListener('afterprint', onAfterPrint);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            window.print();
        });
    });
}

export async function openPrintDialog() {
    if (isOpen) return;
    const payload = extractPrintPayload();
    if (!payload) {
        updateStatus(t('ui.dialog.print.emptyNotice'));
        return;
    }

    if (!appState.fontsLoaded && !appState.fontsLoading) {
        await loadSystemFonts();
    }

    currentPayload = payload;
    lastPrintDate = new Date();
    isOpen = true;

    if (ui.targetBadge) {
        ui.targetBadge.textContent = payload.isSelection
            ? t('ui.dialog.print.targetSelection', { lines: payload.lines.length })
            : t('ui.dialog.print.targetFull', { lines: payload.lines.length });
    }

    const saved = appState.printSettings;
    const shouldRemember = !!(saved && saved.remember);
    if (ui.rememberSettings) {
        ui.rememberSettings.checked = shouldRemember;
    }

    closePresetSaveBar();
    closeMacroMenu();
    await refreshPresetList('');

    ui.dialog.classList.remove('hidden');

    const initialCfg = shouldRemember ? saved : getEditorDefaultPrintConfig();
    applyConfigToForm(initialCfg);

    if (ui.executeBtn) {
        ui.executeBtn.focus();
    }
}

export function closePrintDialog(reason = 'unknown') {
    if (!isOpen) return;
    console.debug('[printDialog] closePrintDialog:', reason, new Error().stack);
    isOpen = false;
    clearTimeout(previewTimer);
    closeFontPicker(false);
    closeMacroMenu();
    closePresetSaveBar();
    cleanupPrintArtifacts();
    if (ui.dialog) {
        ui.dialog.classList.add('hidden');
    }
    currentPayload = null;
    focusEditor();
}

export function isPrintDialogOpen() {
    return isOpen;
}

export function initPrintDialog() {
    cachePrintElements();
    if (!ui.dialog) return;

    const formInputs = [
        ui.fontSizePt,
        ui.lineHeight,
        ui.lineNumbers,
        ui.paperSize,
        ui.orientation,
        ui.marginTop,
        ui.marginBottom,
        ui.marginLeft,
        ui.marginRight,
        ui.headerLeft,
        ui.headerCenter,
        ui.headerRight,
        ui.footerLeft,
        ui.footerCenter,
        ui.footerRight,
    ];

    for (const el of formInputs) {
        if (!el) continue;
        const evtName = (el.tagName === 'INPUT' && el.type === 'text') ? 'input' : 'change';
        el.addEventListener(evtName, () => {
            readConfigFromForm();
            schedulePreviewRender();
        });
    }

    if (ui.fontFamilyTrigger && ui.fontFamilyTriggerLabel) {
        registerFontPickerTrigger({
            triggerEl: ui.fontFamilyTrigger,
            labelEl: ui.fontFamilyTriggerLabel,
            scrollContainerEl: ui.settingsPanel,
            getValue: () => currentPrintConfig?.font_family || 'default',
            onSelect: (family) => {
                if (!currentPrintConfig) {
                    currentPrintConfig = getEditorDefaultPrintConfig();
                }
                currentPrintConfig.font_family = resolveAvailableFontFamily(family);
                updatePrintFontTriggerLabel(currentPrintConfig.font_family);
                schedulePreviewRender();
            },
            align: 'left',
        });
    }

    if (ui.lineNumberModeGroup) {
        ui.lineNumberModeGroup.querySelectorAll('input[type="radio"]').forEach(radio => {
            radio.addEventListener('change', () => {
                readConfigFromForm();
                schedulePreviewRender();
            });
        });
    }

    ui.dialog.querySelectorAll('.print-macro-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openMacroMenu(btn, btn.dataset.target);
        });
    });

    if (ui.macroMenu) {
        ui.macroMenu.querySelectorAll('.print-macro-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                insertMacroIntoTarget(item.dataset.macro);
            });
        });
    }

    document.addEventListener('click', (e) => {
        if (ui.macroMenu && !ui.macroMenu.classList.contains('hidden')) {
            if (!ui.macroMenu.contains(e.target) && !e.target.closest('.print-macro-btn')) {
                closeMacroMenu();
            }
        }
    });

    ui.headerCloseBtn?.addEventListener('click', () => closePrintDialog('header-close-btn'));
    ui.cancelBtn?.addEventListener('click', () => closePrintDialog('cancel-btn'));

    ui.applyEditorBtn?.addEventListener('click', () => {
        const editorCfg = getEditorDefaultPrintConfig();
        applyConfigToForm({
            ...currentPrintConfig,
            font_family: editorCfg.font_family,
            font_size_pt: editorCfg.font_size_pt,
            line_height: editorCfg.line_height,
            line_numbers: editorCfg.line_numbers,
        });
    });

    ui.resetPaperBtn?.addEventListener('click', () => {
        applyConfigToForm({
            ...currentPrintConfig,
            paper_size: 'A4',
            orientation: 'portrait',
            margin_top_mm: 20,
            margin_bottom_mm: 20,
            margin_left_mm: 20,
            margin_right_mm: 20,
        });
    });

    ui.clearHeaderFooterBtn?.addEventListener('click', () => {
        applyConfigToForm({
            ...currentPrintConfig,
            header_left: '',
            header_center: '',
            header_right: '',
            footer_left: '',
            footer_center: '',
            footer_right: '',
        });
    });

    ui.executeBtn?.addEventListener('click', executePrint);

    ui.presetSelect?.addEventListener('change', handlePresetSelectChange);
    ui.presetSaveOpenBtn?.addEventListener('click', handlePresetPrimaryAction);
    ui.presetSaveCancelBtn?.addEventListener('click', closePresetSaveBar);
    ui.presetSaveConfirmBtn?.addEventListener('click', handlePresetSaveConfirm);
    ui.presetDeleteBtn?.addEventListener('click', handlePresetDelete);
    ui.presetNameInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handlePresetSaveConfirm();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closePresetSaveBar();
        }
    });
}
