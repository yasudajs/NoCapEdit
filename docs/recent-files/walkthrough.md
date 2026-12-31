# 開いたファイルの履歴機能（Recent Files / v2.24.0）ウォークスルー

## 1. 実装概要
`Ctrl + Shift + O` で右端からスライドイン表示される「開いたファイルの履歴（Recent Files）」機能を実装し、バージョンを `v2.24.0` へ更新しました。

---

## 2. 主な変更内容

### バックエンド（Rust）
- **[recent_files.rs](file:///d:/antigravity/NoCapEdit/src/recent_files.rs)**（新規）
  - `%APPDATA%\NoCapEdit\recent_files.json` に独立した JSON として最大 **100件** を LRU 方式で永続化（`NamedTempFile` によるアトミック書き込み）。
  - Windows 環境での大文字・小文字およびパス区切り（`/` と `\`）の差異を正規化して重複判定し、既存項目の再オープン時は先頭へ移動。
  - 単一パス置換（`Ctrl + @` リネーム追従）および一括パス置換（年/月フォルダ整理追従）、個別削除、全クリア、破損 JSON 読み込み時の安全フォールバックを実装。
- **[commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs)** / **[main.rs](file:///d:/antigravity/NoCapEdit/src/main.rs)**
  - `get_recent_files` / `add_recent_file` / `remove_recent_file` / `replace_recent_file` / `replace_recent_files_batch` / `clear_recent_files` / `check_file_exists` の各 Tauri コマンドを追加・登録。

### フロントエンド（HTML / CSS / JS）
- **[recentFiles.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/recentFiles.js)**（新規）
  - 右端スライドインドック `#recentFilesDialog` の開閉、設定ドック（`#settingsDialog`）との排他制御、エディタの直前カーソル位置の退避・復帰を実装。
  - ファイル名（メイン）＋親フォルダパス（サブ）のリスト表示、上部フィルタ入力欄によるインクリメンタル絞り込み、キーボード操作（`↑`/`↓`/`Enter`/`Delete`/`Esc`）、個別削除（`×` ボタン / `Delete`）、「履歴をクリア」ボタン（確認ダイアログ付き）を実装。
  - 履歴項目を開く前に `check_file_exists` で存在確認を行い、移動・削除済みのファイルだった場合は確認ダイアログを出して履歴から削除するかどうかを選択可能に実装。
- **[index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html)** / **[style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css)** / **[state.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/state.js)** / **[i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js)** / **[help.html](file:///d:/antigravity/NoCapEdit/src/frontend/help.html)**
  - 履歴ドックのマークアップ、ダーク／ソフトダーク／ライト各テーマ対応スタイル、多言語化キー、ヘルプ画面へのショートカット案内を追加。
- **[settings.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/settings.js)** / **[shortcuts.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/shortcuts.js)** / **[fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js)** / **[main.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/main.js)**
  - `Ctrl + Shift + O` のショートカット登録、`Ctrl + Shift + P` による WebView2 標準印刷ダイアログ起動の無効化、設定ドックとの排他切り替え、ファイルオープン／新規保存／別名保存時の履歴記録、空の自動作成ファイル削除時の履歴除去、`Ctrl + @` リネーム・ファイル整理時のパス追従を実装。

### ドキュメント・バージョン更新
- `Cargo.toml`、`package.json`、`tauri.conf.json`、`nsis/installer.nsi`、`docs/DEVELOPMENT.md` を `2.24.0` に更新。
- `docs/spec.md`、`docs/SHORTCUTS.md`、`docs/USER_GUIDE.md` を最新版に更新。

---

## 3. 検証結果
- `cargo test`: **33 passed; 0 failed**（`recent_files::tests` 7件を含む全ユニットテスト通過）
- `npm.cmd run build`: **成功**（Vite プロダクションビルド完了）
- `cargo check`: **成功**

---

## 4. 手動動作確認チェックリスト
アプリ（`cargo tauri dev` 等）上で以下をご確認いただけます：
1. `Ctrl + Shift + O` で右端から履歴ドックがスライドインし、もう一度押すか `Esc` で閉じてエディタカーソル位置へ復帰すること
2. 設定ドック（`Ctrl + ,`）と履歴ドック（`Ctrl + Shift + O`）が排他で切り替わること
3. 既存ファイルオープン、`Ctrl + Shift + S`、新規タブ初回保存で履歴先頭に記録され、重複ファイルは先頭へ移動すること
4. フィルタ入力でファイル名・パスが絞り込まれ、`↑` / `↓` / `Enter` で開けること
5. 項目の `×` ボタンまたは `Delete` で個別削除でき、「履歴をクリア」で確認ダイアログ後に全削除できること
6. 移動・削除済みファイルを履歴から開こうとした際に確認ダイアログが表示され、履歴削除を選択できること
7. 空の自動作成ファイル削除時の自動除去、`Ctrl + @` リネーム時のパス追従が機能すること
