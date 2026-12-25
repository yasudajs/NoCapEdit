import { t } from '../../i18n.js';
import { appState, elements, DEFAULT_MONOSPACE_FONTS } from '../state.js';
import { loadSystemFonts } from './theme.js';

let isOpen = false;
let activeIndex = -1;
let onSelectCallback = null;
let previewObserver = null;
let currentOptionButtons = [];

function quoteFontName(name) {
    if (!name) return '';
    return `"${String(name).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function buildPreviewFontFamily(font) {
    if (!font || font.family === 'default') {
        return DEFAULT_MONOSPACE_FONTS;
    }
    const parts = [quoteFontName(font.family)];
    if (font.display_name && font.display_name !== font.family) {
        parts.push(quoteFontName(font.display_name));
    }
    parts.push('sans-serif');
    return parts.join(', ');
}

function disconnectPreviewObserver() {
    if (previewObserver) {
        previewObserver.disconnect();
        previewObserver = null;
    }
}

function setupPreviewObserver() {
    disconnectPreviewObserver();
    if (!elements.fontPickerList || typeof IntersectionObserver !== 'function') {
        return;
    }

    previewObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const nameEl = entry.target;
            const fontFamilyCss = nameEl.dataset.previewFont;
            if (fontFamilyCss) {
                nameEl.style.fontFamily = fontFamilyCss;
                delete nameEl.dataset.previewFont;
            }
            previewObserver.unobserve(nameEl);
        }
    }, {
        root: elements.fontPickerList,
        rootMargin: '120px 0px',
    });
}

function setActiveIndex(nextIndex, shouldScroll = true) {
    if (currentOptionButtons.length === 0) {
        activeIndex = -1;
        return;
    }

    if (activeIndex >= 0 && currentOptionButtons[activeIndex]) {
        currentOptionButtons[activeIndex].classList.remove('active');
    }

    const clamped = ((nextIndex % currentOptionButtons.length) + currentOptionButtons.length) % currentOptionButtons.length;
    activeIndex = clamped;
    const targetBtn = currentOptionButtons[activeIndex];
    if (targetBtn) {
        targetBtn.classList.add('active');
        if (shouldScroll) {
            targetBtn.scrollIntoView({ block: 'nearest' });
        }
    }
}

function selectOption(familyValue) {
    closeFontPicker(true);
    if (typeof onSelectCallback === 'function') {
        onSelectCallback(familyValue);
    }
}

function createGroupLabel(labelText) {
    const el = document.createElement('div');
    el.className = 'font-picker-group-label';
    el.textContent = labelText;
    return el;
}

function createOptionButton(font, isSelected) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'font-picker-option';
    if (isSelected) {
        btn.classList.add('selected');
    }
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    btn.dataset.family = font.family;

    const displayLabel = font.display_name || font.family;
    btn.title = (font.display_name && font.display_name !== font.family)
        ? `${font.display_name} (${font.family})`
        : displayLabel;

    const checkSpan = document.createElement('span');
    checkSpan.className = 'check-mark';
    checkSpan.textContent = isSelected ? '✓' : '';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'font-picker-option-name';
    nameSpan.textContent = displayLabel;

    const previewFont = buildPreviewFontFamily(font);
    if (previewObserver) {
        nameSpan.dataset.previewFont = previewFont;
        previewObserver.observe(nameSpan);
    } else {
        nameSpan.style.fontFamily = previewFont;
    }

    btn.appendChild(checkSpan);
    btn.appendChild(nameSpan);

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectOption(font.family);
    });

    btn.addEventListener('mouseenter', () => {
        const idx = currentOptionButtons.indexOf(btn);
        if (idx !== -1) {
            setActiveIndex(idx, false);
        }
    });

    return btn;
}

export function renderFontPickerList(query = '') {
    const listEl = elements.fontPickerList;
    if (!listEl) return;

    disconnectPreviewObserver();
    setupPreviewObserver();
    listEl.innerHTML = '';
    currentOptionButtons = [];
    activeIndex = -1;

    const normalizedQuery = query.trim().toLowerCase();
    const currentFamily = appState.fontFamily || 'default';

    const defaultLabel = t('ui.dialog.settings.font.default');
    const defaultMatches = !normalizedQuery
        || defaultLabel.toLowerCase().includes(normalizedQuery)
        || 'default'.includes(normalizedQuery);

    const monoFonts = [];
    const otherFonts = [];

    for (const font of (appState.systemFonts || [])) {
        if (normalizedQuery) {
            const familyMatch = font.family.toLowerCase().includes(normalizedQuery);
            const displayMatch = (font.display_name || '').toLowerCase().includes(normalizedQuery);
            if (!familyMatch && !displayMatch) {
                continue;
            }
        }
        if (font.is_monospace) {
            monoFonts.push(font);
        } else {
            otherFonts.push(font);
        }
    }

    let selectedButtonIndex = -1;

    if (defaultMatches) {
        const isSelected = currentFamily === 'default';
        const defaultBtn = createOptionButton({
            family: 'default',
            display_name: defaultLabel,
            is_monospace: true,
        }, isSelected);
        listEl.appendChild(defaultBtn);
        currentOptionButtons.push(defaultBtn);
        if (isSelected) selectedButtonIndex = currentOptionButtons.length - 1;
    }

    if (monoFonts.length > 0) {
        listEl.appendChild(createGroupLabel(t('settings.font.group.monospace')));
        for (const font of monoFonts) {
            const isSelected = currentFamily === font.family;
            const btn = createOptionButton(font, isSelected);
            listEl.appendChild(btn);
            currentOptionButtons.push(btn);
            if (isSelected) selectedButtonIndex = currentOptionButtons.length - 1;
        }
    }

    if (otherFonts.length > 0) {
        listEl.appendChild(createGroupLabel(t('settings.font.group.other')));
        for (const font of otherFonts) {
            const isSelected = currentFamily === font.family;
            const btn = createOptionButton(font, isSelected);
            listEl.appendChild(btn);
            currentOptionButtons.push(btn);
            if (isSelected) selectedButtonIndex = currentOptionButtons.length - 1;
        }
    }

    if (currentOptionButtons.length === 0) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'font-picker-empty';
        emptyEl.textContent = t('settings.font.noResults');
        listEl.appendChild(emptyEl);
        return;
    }

    if (selectedButtonIndex >= 0) {
        setActiveIndex(selectedButtonIndex, true);
    } else {
        setActiveIndex(0, false);
    }
}

function positionPopup() {
    const popup = elements.fontPickerPopup;
    const trigger = elements.fontFamilyTrigger;
    if (!popup || !trigger) return;

    const triggerRect = trigger.getBoundingClientRect();
    const popupWidth = 300;
    const maxPopupHeight = 360;
    const margin = 8;

    let left = triggerRect.right - popupWidth;
    if (left < margin) {
        left = Math.min(triggerRect.left, window.innerWidth - popupWidth - margin);
    }
    if (left < margin) {
        left = margin;
    }

    const spaceBelow = window.innerHeight - triggerRect.bottom - margin;
    const spaceAbove = triggerRect.top - margin;

    popup.style.width = `${Math.min(popupWidth, window.innerWidth - margin * 2)}px`;
    popup.style.left = `${Math.round(left)}px`;

    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
        const availableHeight = Math.max(160, Math.min(maxPopupHeight, spaceBelow));
        popup.style.top = `${Math.round(triggerRect.bottom + 4)}px`;
        popup.style.bottom = 'auto';
        popup.style.maxHeight = `${Math.round(availableHeight)}px`;
    } else {
        const availableHeight = Math.max(160, Math.min(maxPopupHeight, spaceAbove));
        popup.style.top = 'auto';
        popup.style.bottom = `${Math.round(window.innerHeight - triggerRect.top + 4)}px`;
        popup.style.maxHeight = `${Math.round(availableHeight)}px`;
    }
}

export function isFontPickerOpen() {
    return isOpen;
}

export function updateFontPickerTriggerLabel() {
    const labelEl = elements.fontFamilyTriggerLabel;
    if (!labelEl) return;

    const currentFamily = appState.fontFamily || 'default';
    if (currentFamily === 'default') {
        labelEl.textContent = t('ui.dialog.settings.font.default');
        if (elements.fontFamilyTrigger) {
            elements.fontFamilyTrigger.title = t('ui.tooltip.fontSelect');
        }
        return;
    }

    const matched = (appState.systemFonts || []).find(f => f.family === currentFamily);
    const displayText = matched ? matched.display_name : currentFamily;
    labelEl.textContent = displayText;
    if (elements.fontFamilyTrigger) {
        elements.fontFamilyTrigger.title = matched && matched.display_name !== matched.family
            ? `${matched.display_name} (${matched.family})`
            : displayText;
    }
}

export async function openFontPicker() {
    if (!elements.fontPickerPopup || !elements.fontFamilyTrigger) return;
    if (appState.fontsLoading) return;

    if (!appState.fontsLoaded) {
        await loadSystemFonts();
        if (!appState.fontsLoaded) {
            return;
        }
    }

    isOpen = true;
    elements.fontFamilyTrigger.setAttribute('aria-expanded', 'true');
    if (elements.fontPickerSearch) {
        elements.fontPickerSearch.value = '';
    }

    elements.fontPickerPopup.classList.remove('hidden');
    positionPopup();
    renderFontPickerList('');

    if (elements.fontPickerSearch) {
        elements.fontPickerSearch.focus();
    }
}

export function closeFontPicker(restoreFocus = false) {
    if (!elements.fontPickerPopup) return;
    if (!isOpen && elements.fontPickerPopup.classList.contains('hidden')) return;

    isOpen = false;
    disconnectPreviewObserver();
    currentOptionButtons = [];
    activeIndex = -1;
    elements.fontPickerPopup.classList.add('hidden');

    if (elements.fontFamilyTrigger) {
        elements.fontFamilyTrigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) {
            elements.fontFamilyTrigger.focus();
        }
    }
}

export function initFontPicker({ onSelect } = {}) {
    onSelectCallback = onSelect || null;

    if (elements.fontFamilyTrigger) {
        elements.fontFamilyTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isOpen) {
                closeFontPicker(false);
            } else {
                openFontPicker();
            }
        });

        elements.fontFamilyTrigger.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                openFontPicker();
            }
        });
    }

    if (elements.fontPickerSearch) {
        elements.fontPickerSearch.addEventListener('input', (e) => {
            renderFontPickerList(e.target.value);
        });

        elements.fontPickerSearch.addEventListener('keydown', (e) => {
            if (e.isComposing) return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex(activeIndex + 1, true);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex(activeIndex - 1, true);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const targetBtn = currentOptionButtons[activeIndex] || currentOptionButtons[0];
                if (targetBtn && targetBtn.dataset.family) {
                    selectOption(targetBtn.dataset.family);
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeFontPicker(true);
            }
        });
    }

    if (elements.fontPickerPopup) {
        elements.fontPickerPopup.addEventListener('click', (e) => {
            e.stopPropagation();
        });
    }

    document.addEventListener('mousedown', (e) => {
        if (!isOpen) return;
        const inPopup = elements.fontPickerPopup && elements.fontPickerPopup.contains(e.target);
        const inTrigger = elements.fontFamilyTrigger && elements.fontFamilyTrigger.contains(e.target);
        if (!inPopup && !inTrigger) {
            closeFontPicker(false);
        }
    });

    window.addEventListener('resize', () => {
        if (isOpen) {
            positionPopup();
        }
    });

    const settingsContent = elements.settingsDialog
        ? elements.settingsDialog.querySelector('.dialog-content')
        : null;
    if (settingsContent) {
        settingsContent.addEventListener('scroll', () => {
            if (isOpen) {
                closeFontPicker(false);
            }
        });
    }

    updateFontPickerTriggerLabel();
}
