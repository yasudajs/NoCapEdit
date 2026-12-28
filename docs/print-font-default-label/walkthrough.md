# ウォークスルー: 印刷設定画面のデフォルトフォント表記統一（v2.21.1）

## 概要
印刷設定画面のフォント選択プルダウンにおけるデフォルト項目の表示名を「デフォルト (等幅フォント)」から設定モーダルと同一の「デフォルト (Monospace)」へ統一しました。

## 主な変更ファイル
- `src/frontend/i18n.js`
  - `ui.dialog.print.font.defaultOption` を `"デフォルト (等幅フォント)"` から `"デフォルト (Monospace)"` に変更（`ui.dialog.settings.font.default` と統一）。
  - ※ `src/frontend/js/ui/printDialog.js` の `populateFontSelect()` は既に `t('ui.dialog.print.font.defaultOption')` を参照しているため、JS ロジックの変更は不要。
- バージョン更新（`2.21.0` → `2.21.1`、5ファイル）
  - `Cargo.toml`
  - `package.json`
  - `tauri.conf.json`
  - `nsis/installer.nsi`
  - `docs/DEVELOPMENT.md`
- ドキュメント
  - `docs/spec.md`: バージョン表記（`v2.21.1`）、最終更新日（`2026-12-28`）、および「4.12 印刷機能」のフォント表示名記述を更新。
  - `docs/history.md`: `Ver 2.21.1` の変更履歴を最上部に追記。

## 検証結果
- `npm.cmd run build`（`vite build`）: 成功（175 modules transformed、`../dist` 生成完了）
- `cargo check`: 成功（`Compiling NoCapEdit v2.21.1`、警告・エラーなし）
- `src/frontend/i18n.js` の該当箇所を確認し、設定モーダル（L314）および印刷設定画面（L436）ともに `"デフォルト (Monospace)"` となっていることを確認。
