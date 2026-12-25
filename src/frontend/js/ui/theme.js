import { t } from '../../i18n.js';
import { appState, elements, DEFAULT_MONOSPACE_FONTS } from '../state.js';
import { invoke, ensureTauriApi } from '../core/tauri.js';
import { updateStatus } from './tabs.js';
import { syncRulerMetrics } from './ruler.js';
import { updateFontPickerTriggerLabel } from './fontPicker.js';

export function applyThemeUI(theme) {
    document.body.classList.remove('light-theme', 'soft-dark-theme');
    if (theme === 'light') {
        document.body.classList.add('light-theme');
    } else if (theme === 'soft-dark') {
        document.body.classList.add('soft-dark-theme');
    }
    if (elements.themeSelectModal) {
        elements.themeSelectModal.value = theme;
    }
}

export async function loadSystemFonts() {
    if (appState.fontsLoaded || appState.fontsLoading) return;

    try {
        if (!ensureTauriApi()) return;
        appState.fontsLoading = true;

        if (elements.fontFamilyTrigger) {
            elements.fontFamilyTrigger.classList.add('loading');
        }
        if (elements.fontFamilyTriggerLabel) {
            elements.fontFamilyTriggerLabel.textContent = t('settings.font.loading');
        }

        updateStatus(t('status.loading.fonts'));
        const fonts = await invoke('get_system_fonts');

        appState.systemFonts = Array.isArray(fonts) ? fonts : [];
        appState.fontsLoaded = true;
        updateStatus(t('status.ready'));
    } catch (error) {
        console.error('Failed to load system fonts:', error);
        updateStatus(t('status.error.font.load'), 'error');
    } finally {
        if (elements.fontFamilyTrigger) {
            elements.fontFamilyTrigger.classList.remove('loading');
        }
        appState.fontsLoading = false;
        updateFontPickerTriggerLabel();
    }
}

export function applyFontFamily() {
    if (appState.fontFamily === 'default' || !appState.fontFamily) {
        document.documentElement.style.setProperty('--editor-font-family', DEFAULT_MONOSPACE_FONTS);
    } else {
        document.documentElement.style.setProperty('--editor-font-family', `"${appState.fontFamily}", ${DEFAULT_MONOSPACE_FONTS}`);
    }
    syncRulerMetrics();
}

