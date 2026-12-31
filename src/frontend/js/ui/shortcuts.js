import { increaseLineHeight, decreaseLineHeight, zoomIn, zoomOut, resetZoomAndLineHeight, toggleWordWrap, toggleLineNumbers, toggleRuler, toggleIndentGuides, toggleInvisibleCharacters } from './editor.js';
import { triggerManualSave, triggerManualSaveAs, openFileDialog, toggleTabReadOnly } from '../core/fileSystem.js';
import { switchTabByOffset, createNewTab, closeTab } from './tabs.js';
import { toggleSettingsDialog } from './settings.js';
import { toggleRecentFilesDialog, closeRecentFilesDialog, isRecentFilesDialogOpen } from './recentFiles.js';
import { openFind, openReplace, closeFind, isFindWidgetOpen } from './findReplace.js';
import { toggleGoto, closeGoto, isGotoOpen } from './gotoLine.js';
import { openPrintDialog, closePrintDialog, isPrintDialogOpen, isMacroMenuOpen, closeMacroMenu } from './printDialog.js';
import { isFontPickerOpen, closeFontPicker } from './fontPicker.js';
import { appState, elements } from '../state.js';
import { appWindow } from '../core/tauri.js';
import { t } from '../../i18n.js';

export function setupKeyboardShortcuts() {
    // Ctrl + マウスホイールでフォントサイズ拡大縮小、Ctrl + Shift + マウスホイールで行間調整
    window.addEventListener('wheel', (e) => {
        if (isPrintDialogOpen()) {
            return;
        }
        if (e.ctrlKey) {
            e.preventDefault();
            if (e.shiftKey) {
                if (e.deltaY < 0) {
                    increaseLineHeight();
                } else if (e.deltaY > 0) {
                    decreaseLineHeight();
                }
            } else {
                if (e.deltaY < 0) {
                    zoomIn();
                } else if (e.deltaY > 0) {
                    zoomOut();
                }
            }
        }
    }, { passive: false });

    // 各種ショートカットキー監視
    window.addEventListener('keydown', async (e) => {
        // IME入力・変換中はショートカットを処理しない
        if (e.isComposing) {
            return;
        }

        // 印刷ダイアログ表示中はエディタ側のショートカットをすべてブロック
        if (isPrintDialogOpen()) {
            const hasSubDialog =
                (elements.alertDialog && !elements.alertDialog.classList.contains('hidden')) ||
                (elements.confirmDialog && !elements.confirmDialog.classList.contains('hidden'));
            if (hasSubDialog) {
                return;
            }
            if (e.key === 'Escape' || e.code === 'Escape') {
                e.preventDefault();
                if (isFontPickerOpen()) {
                    closeFontPicker(true);
                } else if (isMacroMenuOpen()) {
                    closeMacroMenu();
                } else {
                    closePrintDialog('escape-key');
                }
                return;
            }
            if (e.ctrlKey && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP' || e.key === 'r' || e.key === 'R' || e.code === 'KeyR')) {
                e.preventDefault();
            }
            return;
        }

        // Esc キーで検索バーまたは行ジャンプバー等を閉じる
        if (e.key === 'Escape' || e.code === 'Escape') {
            if (isRecentFilesDialogOpen()) {
                e.preventDefault();
                closeRecentFilesDialog();
                return;
            }
            if (isFindWidgetOpen()) {
                e.preventDefault();
                closeFind();
                return;
            }
            if (isGotoOpen()) {
                e.preventDefault();
                closeGoto();
                return;
            }
        }

        // F1 キーでヘルプ画面（ショートカット一覧）を開く
        if (e.key === 'F1' || e.code === 'F1') {
            e.preventDefault();
            if (window.__TAURI__) {
                console.log("[shortcuts.js] F1キー押下. appState.theme:", appState.theme);
                const { WebviewWindow } = window.__TAURI__.window;
                const existingWindow = WebviewWindow.getByLabel('help_screen');
                if (existingWindow) {
                    console.log("[shortcuts.js] 既存のヘルプウィンドウにフォーカスします");
                    existingWindow.setFocus();
                } else {
                    const helpUrl = `help.html?theme=${appState.theme || 'dark'}`;
                    console.log("[shortcuts.js] 新規ヘルプウィンドウを作成します. URL:", helpUrl);
                    new WebviewWindow('help_screen', {
                        url: helpUrl,
                        title: t('help.title'),
                        width: 660,
                        height: 700,
                        resizable: true,
                        center: true
                    });
                }
            }
            return;
        }

        // 行の折り返し切り替え: Alt + Z
        if (e.altKey && !e.ctrlKey && !e.shiftKey) {
            if (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ') {
                e.preventDefault();
                toggleWordWrap();
                return;
            }
        }

        // 行番号の表示切り替え: Alt + L
        if (e.altKey && !e.ctrlKey && !e.shiftKey) {
            if (e.key === 'l' || e.key === 'L' || e.code === 'KeyL') {
                e.preventDefault();
                toggleLineNumbers();
                return;
            }
        }

        // ルーラーの表示切り替え: Alt + R
        if (e.altKey && !e.ctrlKey && !e.shiftKey) {
            if (e.key === 'r' || e.key === 'R' || e.code === 'KeyR') {
                e.preventDefault();
                toggleRuler();
                return;
            }
        }

        // インデントガイドの表示切り替え: Alt + I
        if (e.altKey && !e.ctrlKey && !e.shiftKey) {
            if (e.key === 'i' || e.key === 'I' || e.code === 'KeyI') {
                e.preventDefault();
                toggleIndentGuides();
                return;
            }
        }

        // 不可視文字の表示切り替え: Alt + W
        if (e.altKey && !e.ctrlKey && !e.shiftKey) {
            if (e.key === 'w' || e.key === 'W' || e.code === 'KeyW') {
                e.preventDefault();
                toggleInvisibleCharacters();
                return;
            }
        }

        // Ctrl + Tab / Ctrl + Shift + Tab でタブ切り替え
        if (e.key === 'Tab' && e.ctrlKey) {
            e.preventDefault();
            await switchTabByOffset(e.shiftKey ? -1 : 1);
            return;
        }

        if (e.ctrlKey) {
            // Ctrl + R によるリロードを禁止 (Shiftキーが同時に押されている場合も含む)
            if (e.key === 'r' || e.key === 'R' || e.code === 'KeyR') {
                e.preventDefault();
                return;
            }
            // Ctrl + P で印刷ダイアログを起動（Ctrl + Shift + P 等のブラウザ標準印刷は無効化）
            if (e.key === 'p' || e.key === 'P' || e.code === 'KeyP') {
                e.preventDefault();
                if (!e.shiftKey && !e.altKey && !e.repeat) {
                    openPrintDialog();
                }
                return;
            }

            // 読み取り専用モード切り替え: Ctrl + @ (JIS配列 Ctrl+@ / US配列 Ctrl+Shift+2)
            if (!e.altKey && e.key === '@') {
                e.preventDefault();
                if (!e.repeat) {
                    toggleTabReadOnly();
                }
                return;
            }

            // Shift キーが押されている場合
            if (e.shiftKey) {
                // 名前をつけて保存: Ctrl + Shift + S
                if (e.key === 's' || e.key === 'S' || e.code === 'KeyS') {
                    e.preventDefault();
                    if (e.repeat) return;
                    triggerManualSaveAs();
                    return;
                }

                // 開いたファイルの履歴: Ctrl + Shift + O
                if (e.key === 'o' || e.key === 'O' || e.code === 'KeyO') {
                    e.preventDefault();
                    if (e.repeat) return;
                    toggleRecentFilesDialog();
                    return;
                }

                if (e.code === 'NumpadAdd' || e.code === 'Equal' || e.code === 'Semicolon' || e.key === '+') {
                    e.preventDefault();
                    increaseLineHeight();
                } else if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.key === '-' || e.key === '_') {
                    e.preventDefault();
                    decreaseLineHeight();
                }
                return;
            }

            // 拡大条件
            if (e.key === '+' || e.key === '=' || e.key === ';' || e.code === 'NumpadAdd' || e.code === 'Equal') {
                e.preventDefault();
                zoomIn();
            }
            // 縮小条件
            else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract' || e.code === 'Minus') {
                e.preventDefault();
                zoomOut();
            }
            // ズーム・行間リセット: "0" キー（メインキーおよびテンキー）
            else if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
                e.preventDefault();
                resetZoomAndLineHeight();
            }
            // 設定画面の開閉: "," (カンマ) キー
            else if (e.key === ',' || e.code === 'Comma') {
                e.preventDefault();
                toggleSettingsDialog();
            }
            // 指定行ジャンプを開く: "g" / "G" キー
            else if (e.key === 'g' || e.key === 'G' || e.code === 'KeyG') {
                e.preventDefault();
                toggleGoto();
            }
            // 検索バーを開く: "f" / "F" キー
            else if (e.key === 'f' || e.key === 'F' || e.code === 'KeyF') {
                e.preventDefault();
                openFind();
            }
            // 置換バーを開く: "h" / "H" キー
            else if (e.key === 'h' || e.key === 'H' || e.code === 'KeyH') {
                e.preventDefault();
                openReplace();
            }
            // ファイルを開く: "o" / "O" キー
            else if (e.key === 'o' || e.key === 'O' || e.code === 'KeyO') {
                e.preventDefault();
                openFileDialog();
            }
            // 手動保存: "s" / "S" キー
            else if (e.key === 's' || e.key === 'S' || e.code === 'KeyS') {
                e.preventDefault();
                triggerManualSave();
            }
            // 新規タブ追加: "t" / "T" キー
            else if (e.key === 't' || e.key === 'T' || e.code === 'KeyT') {
                e.preventDefault();
                createNewTab();
            }
            // タブを閉じる: "w" / "W" キー
            else if (e.key === 'w' || e.key === 'W' || e.code === 'KeyW') {
                e.preventDefault();
                if (appState.currentTab) {
                    await closeTab(appState.currentTab);
                }
            }
            // アプリケーション終了: "q" / "Q" キー
            else if (e.key === 'q' || e.key === 'Q' || e.code === 'KeyQ') {
                e.preventDefault();
                if (appWindow && typeof appWindow.close === 'function') {
                    await appWindow.close();
                }
            }
            // エクスプローラーを開く: "e" / "E" キー
            else if (e.key === 'e' || e.key === 'E' || e.code === 'KeyE') {
                e.preventDefault();
                if (appState.homeFolder) {
                    window.__TAURI__.shell.open(appState.homeFolder).catch(err => {
                        console.error("エクスプローラーの起動に失敗しました:", err);
                    });
                }
            }
        }
    });
}
