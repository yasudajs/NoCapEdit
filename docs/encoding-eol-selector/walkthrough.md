# ウォークスルー: 文字コード・改行コードの表示・変更・保存時選択機能 (Ver 2.19.0)

## 1. 実装内容の概要

1. **文字コード・改行コードの判定・保持・保存対応**
   - 文字コード `UTF-8`、`UTF-8(BOM)`、`Shift_JIS`、`EUC-JP`、`UTF-16LE`、`UTF-16BE` に対応（`UTF-8(BOM)` 表記に統一）。
   - 改行コード `CRLF`、`LF`、`CR` に対応し、ファイル読み込み時に本文の改行出現数から自動判定してタブごとに保持し、上書き保存時も維持するよう改善（段落内改行 `U+000B` も選択された改行コードに合わせて保持）。
2. **ステータスバー右端への表示追加とクリック変更**
   - ステータスバー右端に `改行コード | 文字コード` ボタンを追加（例: `1行, 1列 | 0 文字 | フォント 20 pt | 行間 x 1.5 | CRLF | UTF-8`）。
   - 左側ステータス表示から重複していた `(文字コード)` 表記を削除。
   - 改行コードボタンクリックで上方向に `CRLF` / `LF` / `CR` の選択メニューを表示。
   - 文字コードボタンクリックで上方向に「文字コードを変更して保存（変換）」および「指定の文字コードで開き直す（再読み込み）」の2セクションメニューを表示（再読み込み時に未保存変更がある場合は確認ダイアログを表示）。
3. **表現不可能文字の事前警告**
   - `Shift_JIS` / `EUC-JP` への変換選択時、および保存時（自動保存・`Ctrl+S`・`Ctrl+Shift+S`）に `check_unmappable_chars` で表現不能文字を検出し、確認ダイアログ（「キャンセル」「このまま置換して変更 / 保存する」）を表示。自動保存モードでキャンセルした場合は無限ループしないよう保存を保留しステータスバーへ通知。
4. **`Ctrl+Shift+S`（名前をつけて保存）ダイアログ拡張**
   - `IFileSaveDialog` + `IFileDialogCustomize`（`src/save_dialog.rs`）により、Windows 標準保存ダイアログ下部に「改行コード」「文字コード」のドロップダウンを追加。保存後はタブ状態とステータスバーに即時反映。
5. **設定画面（設定ドック）への初期設定追加**
   - `AppSettings`（`config.json`）および設定ドックに「デフォルト文字コード」「デフォルト改行コード」を追加し、新規タブ作成時・初回保存時の既定値として適用。

---

## 2. 主な変更ファイル

- **バックエンド (Rust)**:
  - [Cargo.toml](file:///d:/antigravity/NoCapEdit/Cargo.toml) (`windows` クレート `0.52` 追加)
  - [src/settings.rs](file:///d:/antigravity/NoCapEdit/src/settings.rs) (`default_encoding` / `default_eol` 追加・サニタイズ・テスト)
  - [src/save_dialog.rs](file:///d:/antigravity/NoCapEdit/src/save_dialog.rs) (新規：`IFileSaveDialog` + `IFileDialogCustomize` 実装)
  - [src/commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs) (`UTF-8(BOM)` 対応、改行判定・正規化、`read_text_file_with_encoding`, `check_unmappable_chars`, `show_save_dialog` 拡張、単体テスト)
  - [src/main.rs](file:///d:/antigravity/NoCapEdit/src/main.rs) (コマンド登録)
- **フロントエンド (HTML / CSS / JS / i18n)**:
  - [src/frontend/i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js)
  - [src/frontend/index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html)
  - [src/frontend/style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css)
  - [src/frontend/js/state.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/state.js)
  - [src/frontend/js/main.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/main.js)
  - [src/frontend/js/core/settingsManager.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/settingsManager.js)
  - [src/frontend/js/core/fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js)
  - [src/frontend/js/ui/tabs.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/tabs.js)
  - [src/frontend/js/ui/editor.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/editor.js)
  - [src/frontend/js/ui/settings.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/settings.js)
  - [src/frontend/js/ui/statusEncodingMenu.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/statusEncodingMenu.js) (新規)

---

## 3. 検証結果

- `npm.cmd run build` (Vite プロダクションビルド): 成功（173 modules transformed、`src/dist/` 生成確認）
- `cargo test`: **18 passed; 0 failed**（既存テスト＋新規文字コード往復/改行判定/表現不能文字/設定サニタイズテストすべて合格）

### 手動確認のお願い（`cargo tauri dev` 等でアプリ起動時）
- ステータスバー右端に `改行コード | 文字コード` が表示され、クリックで上方向メニューが開閉すること
- `Ctrl+Shift+S` の保存ダイアログ下部に「改行コード」「文字コード」のドロップダウンが表示されること
- 絵文字等を含むテキストを `Shift_JIS` で保存しようとした際に警告ダイアログが表示されること
- 設定ドックで「デフォルト文字コード」「デフォルト改行コード」を変更し、新規タブ作成時に反映されること
