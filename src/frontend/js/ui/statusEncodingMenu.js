import { t } from '../../i18n.js';
import { appState, elements } from '../state.js';
import { getCurrentTab } from './tabs.js';
import { focusEditor } from './codemirror.js';
import { changeTabEol, changeTabEncoding, reopenTabWithEncoding } from '../core/fileSystem.js';

const EOL_OPTIONS = ['CRLF', 'LF', 'CR'];
const ENCODING_OPTIONS = ['UTF-8', 'UTF-8(BOM)', 'Shift_JIS', 'EUC-JP', 'UTF-16LE', 'UTF-16BE'];

let activeMenuType = null; // 'eol' | 'encoding' | null

export function closeStatusPopupMenu(shouldFocusEditor = false) {
    if (!elements.statusPopupMenu) return;
    elements.statusPopupMenu.classList.add('hidden');
    elements.statusPopupMenu.classList.remove('compact');
    elements.statusPopupMenu.innerHTML = '';
    if (elements.statusEolBtn) elements.statusEolBtn.classList.remove('active');
    if (elements.statusEncodingBtn) elements.statusEncodingBtn.classList.remove('active');
    activeMenuType = null;
    if (shouldFocusEditor) {
        focusEditor();
    }
}

function createMenuHeader(text) {
    const el = document.createElement('div');
    el.className = 'status-popup-header';
    el.textContent = text;
    return el;
}

function createMenuDivider() {
    const el = document.createElement('div');
    el.className = 'status-popup-divider';
    return el;
}

function createMenuItem(label, isChecked, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'status-popup-item';
    btn.setAttribute('role', 'menuitem');

    const check = document.createElement('span');
    check.className = 'check-mark';
    check.textContent = isChecked ? '✓' : '';

    const text = document.createElement('span');
    text.textContent = label;

    btn.appendChild(check);
    btn.appendChild(text);
    btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        closeStatusPopupMenu(true);
        await onClick();
    });
    return btn;
}

function positionMenuAboveButton(anchorBtn) {
    const menu = elements.statusPopupMenu;
    if (!menu || !anchorBtn) return;
    const statusBar = anchorBtn.closest('.status-bar');
    if (!statusBar) return;

    const barRect = statusBar.getBoundingClientRect();
    const btnRect = anchorBtn.getBoundingClientRect();
    const rightOffset = Math.max(8, Math.round(barRect.right - btnRect.right));
    menu.style.right = `${rightOffset}px`;
}

function openEolMenu() {
    const tab = getCurrentTab();
    if (!tab || !elements.statusPopupMenu) return;

    if (activeMenuType === 'eol') {
        closeStatusPopupMenu(true);
        return;
    }
    closeStatusPopupMenu(false);

    const currentEol = tab.eol || appState.defaultEol || 'CRLF';
    const menu = elements.statusPopupMenu;
    menu.classList.add('compact');
    menu.appendChild(createMenuHeader(t('status.menu.eolTitle')));
    for (const eol of EOL_OPTIONS) {
        const label = t(`status.eolOption.${eol}`);
        menu.appendChild(
            createMenuItem(label, eol === currentEol, async () => {
                await changeTabEol(tab, eol);
            })
        );
    }

    positionMenuAboveButton(elements.statusEolBtn);
    menu.classList.remove('hidden');
    if (elements.statusEolBtn) elements.statusEolBtn.classList.add('active');
    activeMenuType = 'eol';
}

function openEncodingMenu() {
    const tab = getCurrentTab();
    if (!tab || !elements.statusPopupMenu) return;

    if (activeMenuType === 'encoding') {
        closeStatusPopupMenu(true);
        return;
    }
    closeStatusPopupMenu(false);

    const currentEncoding = tab.encoding || appState.defaultEncoding || 'UTF-8';
    const menu = elements.statusPopupMenu;
    menu.classList.remove('compact');

    menu.appendChild(createMenuHeader(t('status.menu.convertTitle')));
    for (const enc of ENCODING_OPTIONS) {
        const label = enc === 'UTF-8(BOM)' ? t('status.encodingOption.utf8Bom') : enc;
        menu.appendChild(
            createMenuItem(label, enc === currentEncoding, async () => {
                await changeTabEncoding(tab, enc);
            })
        );
    }

    if (tab.filePath) {
        menu.appendChild(createMenuDivider());
        menu.appendChild(createMenuHeader(t('status.menu.reopenTitle')));
        for (const enc of ENCODING_OPTIONS) {
            const label = enc === 'UTF-8(BOM)' ? t('status.encodingOption.utf8Bom') : enc;
            menu.appendChild(
                createMenuItem(label, false, async () => {
                    await reopenTabWithEncoding(tab, enc);
                })
            );
        }
    }

    positionMenuAboveButton(elements.statusEncodingBtn);
    menu.classList.remove('hidden');
    if (elements.statusEncodingBtn) elements.statusEncodingBtn.classList.add('active');
    activeMenuType = 'encoding';
}

export function initStatusEncodingMenu() {
    if (elements.statusEolBtn) {
        elements.statusEolBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openEolMenu();
        });
    }
    if (elements.statusEncodingBtn) {
        elements.statusEncodingBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openEncodingMenu();
        });
    }

    document.addEventListener('click', (e) => {
        if (!activeMenuType) return;
        const menu = elements.statusPopupMenu;
        if (menu && !menu.contains(e.target) && e.target !== elements.statusEolBtn && e.target !== elements.statusEncodingBtn) {
            closeStatusPopupMenu(false);
        }
    });

    window.addEventListener('keydown', (e) => {
        if (activeMenuType && e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeStatusPopupMenu(true);
        }
    }, true);

    window.addEventListener('tab-switched', () => {
        if (activeMenuType) {
            closeStatusPopupMenu(false);
        }
    });
}
