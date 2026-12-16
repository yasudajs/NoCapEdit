import { elements } from '../state.js';
import { t } from '../../i18n.js';

export function showSaveErrorDialog(message) {
    return new Promise((resolve) => {
        elements.errorMessage.textContent = message;
        elements.errorDialog.classList.remove('hidden');

        const onRetry = () => {
            cleanup();
            resolve('retry');
        };

        const onSaveAs = () => {
            cleanup();
            resolve('saveAs');
        };

        const onCancel = () => {
            cleanup();
            resolve('cancel');
        };

        function cleanup() {
            elements.errorDialog.classList.add('hidden');
            elements.retryBtn.removeEventListener('click', onRetry);
            elements.saveAsBtn.removeEventListener('click', onSaveAs);
            elements.cancelExitBtn.removeEventListener('click', onCancel);
        }

        elements.retryBtn.addEventListener('click', onRetry);
        elements.saveAsBtn.addEventListener('click', onSaveAs);
        elements.cancelExitBtn.addEventListener('click', onCancel);
    });
}

export function showAlertDialog(message, title = null) {
    return new Promise((resolve) => {
        if (!elements.alertDialog) {
            console.warn('alertDialog element not found');
            resolve();
            return;
        }

        elements.alertTitle.textContent = title || t('ui.dialog.alert.title');
        elements.alertMessage.textContent = message;
        elements.alertDialog.classList.remove('hidden');

        if (elements.alertOkBtn) {
            elements.alertOkBtn.focus();
        }

        const onClose = () => {
            cleanup();
            resolve();
        };

        const onKeyDown = (e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
            }
        };

        function cleanup() {
            elements.alertDialog.classList.add('hidden');
            if (elements.alertOkBtn) {
                elements.alertOkBtn.removeEventListener('click', onClose);
            }
            window.removeEventListener('keydown', onKeyDown, true);
        }

        if (elements.alertOkBtn) {
            elements.alertOkBtn.addEventListener('click', onClose);
        }
        window.addEventListener('keydown', onKeyDown, true);
    });
}

export function showConfirmDialog(message, options = {}) {
    return new Promise((resolve) => {
        if (!elements.confirmDialog) {
            console.warn('confirmDialog element not found');
            resolve(false);
            return;
        }

        const { title = null, okText = null, cancelText = null } = options;
        elements.confirmTitle.textContent = title || t('ui.dialog.confirm.title');
        elements.confirmMessage.textContent = message;
        if (elements.confirmOkBtn) {
            elements.confirmOkBtn.textContent = okText || t('ui.dialog.confirm.ok');
        }
        if (elements.confirmCancelBtn) {
            elements.confirmCancelBtn.textContent = cancelText || t('ui.dialog.confirm.cancel');
        }

        elements.confirmDialog.classList.remove('hidden');

        if (elements.confirmOkBtn) {
            elements.confirmOkBtn.focus();
        }

        const onOk = () => {
            cleanup();
            resolve(true);
        };

        const onCancel = () => {
            cleanup();
            resolve(false);
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onCancel();
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                if (document.activeElement === elements.confirmCancelBtn) {
                    onCancel();
                } else {
                    onOk();
                }
                return;
            }
            if (e.key === 'Tab' && elements.confirmCancelBtn && elements.confirmOkBtn) {
                e.preventDefault();
                e.stopPropagation();
                if (document.activeElement === elements.confirmOkBtn) {
                    elements.confirmCancelBtn.focus();
                } else {
                    elements.confirmOkBtn.focus();
                }
            }
        };

        function cleanup() {
            elements.confirmDialog.classList.add('hidden');
            if (elements.confirmOkBtn) {
                elements.confirmOkBtn.removeEventListener('click', onOk);
            }
            if (elements.confirmCancelBtn) {
                elements.confirmCancelBtn.removeEventListener('click', onCancel);
            }
            window.removeEventListener('keydown', onKeyDown, true);
        }

        if (elements.confirmOkBtn) {
            elements.confirmOkBtn.addEventListener('click', onOk);
        }
        if (elements.confirmCancelBtn) {
            elements.confirmCancelBtn.addEventListener('click', onCancel);
        }
        window.addEventListener('keydown', onKeyDown, true);
    });
}

