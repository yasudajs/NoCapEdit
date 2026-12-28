# 印刷設定画面のフォント選択プルダウン動作統一 実装計画書

- **対象バージョン**: `v2.21.1` → `v2.21.2`（PATCH：既存UIコンポーネントの共通化・UX改善）
- **作業ブランチ名（予定）**: `fix/print-font-picker`

## 目的・背景

- 印刷設定画面のフォント選択は標準 `<select>` 要素のままとなっており、設定モーダルにある「等幅フォント」「その他のフォント」のグループ分け、インクリメンタル検索、書体プレビューが利用できない。
- 設定モーダルの独自プルダウン（`src/frontend/js/ui/fontPicker.js`）を共通コンポーネント化し、印刷設定画面でも同一の操作性・表示を提供する。

## 設計・変更内容

### 1. `src/frontend/js/ui/fontPicker.js` の共通化（複数トリガー対応）
- ポップアップ本体（`#fontPickerPopup`・検索欄・リスト）は画面に1つ共通で使い回し、開く際にアクティブなトリガーコンテキスト（`triggerEl`, `labelEl`, `getValue`, `onSelect`, `align` 等）を切り替える設計に拡張する。
- `registerFontPickerTrigger({ triggerEl, labelEl, scrollContainerEl, getValue, onSelect, align })` を追加し、設定モーダルと印刷設定画面の両方を登録可能にする。
- 既存の `initFontPicker` / `updateFontPickerTriggerLabel` / `isFontPickerOpen` / `closeFontPicker` の互換性を維持しつつ、任意トリガーのラベル更新ヘルパー（`updateFontTriggerLabel(triggerEl, labelEl, family)` 等）を提供する。
- ポップアップ位置計算（`positionPopup()`）を `align`（設定モーダルは右揃え優先、印刷設定画面は左揃え優先・トリガー幅との整合）に対応させる。
- `scrollContainerEl` のスクロール時にそのトリガーで開いているポップアップを閉じる。

### 2. `src/frontend/index.html` の印刷設定フォント欄差し替え
- `<select id="printFontFamily" class="settings-select"></select>` を、設定モーダルと同じ構造のトリガーボタン（`<button type="button" id="printFontFamilyTrigger" class="font-picker-trigger print-font-picker-trigger" ...>` + `<span id="printFontFamilyTriggerLabel" ...>` + 矢印スパン）に置き換える。

### 3. `src/frontend/style.css` のスタイル調整
- 印刷設定画面内用の `.print-font-picker-trigger` スタイルを追加する（`.print-field` の幅 `100%` に合わせ、設定モーダル用の `width: 180px; margin: 4px 0 12px 16px;` を上書きして他の印刷入力欄と揃える）。
- `.font-picker-popup` の `z-index: 1100` が `.print-dialog-overlay`（`z-index: 1000`）より前面に表示されることを確認・維持する。

### 4. `src/frontend/js/ui/printDialog.js` の連携
- `ui.fontFamily`（`<select>`）を `ui.fontFamilyTrigger` / `ui.fontFamilyTriggerLabel` に切り替え、内部状態 `currentPrintConfig.font_family` を正とする。
- `populateFontSelect()` をトリガーラベル更新処理に置き換え、ダイアログ起動時・プリセット読込時・「エディタ設定を反映」時・フォント選択時にラベルとプレビューを即時同期する。
- `closePrintDialog()` 呼び出し時に `closeFontPicker(false)` も呼び、ポップアップの閉じ忘れを防止する。
- 印刷設定の左ペイン（`.print-settings-pane` 等）のスクロール時にポップアップを閉じるよう登録する。

### 5. `src/frontend/js/ui/shortcuts.js` の Esc キー競合制御
- `isPrintDialogOpen()` 時の `Escape` キーハンドラで、`isFontPickerOpen()` が `true` の場合は `closePrintDialog()` ではなく `closeFontPicker(true)` を実行するよう追加する。

### 6. バージョン番号更新（5ファイルセット、`2.21.2` へ更新）
- `Cargo.toml`
- `package.json`
- `tauri.conf.json`
- `nsis/installer.nsi`（`2.21.2` / `2.21.2.0`）
- `docs/DEVELOPMENT.md`（ZIP ファイル名中のバージョン文字列）

### 7. ドキュメント更新
- `docs/spec.md`: 「4.12 印刷機能」のフォント選択 UI が設定モーダルと同様のカスタムドロップダウン（等幅／その他分類・検索・書体プレビュー対応）である旨を追記。
- フェーズ2で `docs/print-font-picker/task.md`、`walkthrough.md`、`docs/history.md` を随時作成・更新。

## 検証計画

- `npm.cmd run build` および `cargo check` がエラーなく完了すること。
- 設定モーダルのフォント選択（既存機能）が従来通り動作すること（検索、プレビュー、グループ分け、キーボード操作、`Esc` で設定モーダルが閉じないこと）。
- 印刷設定画面（`Ctrl + P`）のフォント選択で以下が動作すること：
  - 「デフォルト (Monospace)」「等幅フォント」「その他のフォント」の区切り表示と書体プレビュー
  - 日本語名・英語名でのインクリメンタル検索
  - 選択時のリアルタイムプレビュー更新および「エディタ設定を反映」・プリセット読込時のラベル同期
  - ポップアップ展開中の `Esc` キーでポップアップのみ閉じること、左ペインスクロールでポップアップが閉じること
