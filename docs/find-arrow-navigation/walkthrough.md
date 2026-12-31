# 検索・置換パネルの方向キー移動対応とヘルプ表記修正（v2.24.1）ウォークスルー

## 1. 実装概要
検索・置換パネル（`Ctrl + F` / `Ctrl + H`）の検索入力欄・置換入力欄のどちらにフォーカスがあっても同じキーで操作できるよう統一し（移動: `Enter`/`↓`・`Shift+Enter`/`↑`、置換: `Alt+Enter`・`Alt+A`）、ヘルプ画面・ツールチップ・ドキュメントのキー表記を更新しました（`v2.24.1`）。

---

## 2. 主な変更内容

- **[findReplace.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/findReplace.js)**
  - `#findInput`（検索入力欄）および `#replaceInput`（置換入力欄）のキーハンドラを `handleInputKeydown` に統一し、どちらからでも `Enter` / `↓` で次へ、`Shift + Enter` / `↑` で前へ移動できるように変更。
  - 置換バー展開中（`isReplaceRowVisible()`）は、`Alt + Enter` で1件置換、`Alt + A` ですべて置換が動作するよう `Alt` 系に統一（検索のみのパネルでは置換を実行しないようガード）。
  - IME 入力・変換中（`e.isComposing`）は候補選択や確定を妨げないよう処理を抑制。
- **[help.html](file:///d:/antigravity/NoCapEdit/src/frontend/help.html)** / **[i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js)** / **[index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html)**
  - ヘルプ画面の表記を `Enter / [↓]`・`Shift + Enter / [↑]` に変更し、`1件置換 (Alt + Enter)` を追加。
  - 検索バーの `▲` / `▼` / `置換` ボタンのツールチップを更新。
- **ドキュメント・バージョン更新**
  - `Cargo.toml`、`package.json`、`tauri.conf.json`、`nsis/installer.nsi`、`docs/DEVELOPMENT.md` を `2.24.1` に更新。
  - `docs/spec.md`、`docs/SHORTCUTS.md` に方向キー移動対応を追記。

---

## 3. 検証結果
- `npm.cmd run build`: **成功**
- `cargo check`: **成功**

---

## 4. 手動動作確認チェックリスト
1. `Ctrl + F` で検索欄を開き、`↓` / `↑` キーで次・前のマッチへ移動できること
2. `Ctrl + H` で置換欄にフォーカスがある状態でも、`↓` / `↑` キーで次・前のマッチへ移動できること
3. 検索欄・置換欄で日本語 IME 変換中に `↓` / `↑` / `Enter` を押しても誤ってマッチ移動せず、候補選択・確定ができること
4. `F1` ヘルプ画面の検索・置換欄が `Enter / [↓]`、`Shift + Enter / [↑]` になっていること
