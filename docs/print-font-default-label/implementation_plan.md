# 印刷設定画面のデフォルトフォント表記統一 実装計画書

- **対象バージョン**: `v2.21.0` → `v2.21.1`（PATCH：表記の統一・微小なUX改善）
- **作業ブランチ名（予定）**: `fix/print-font-default-label`

## 目的・背景

- 設定モーダルのフォント選択では `デフォルト (Monospace)` と表示される一方、印刷設定画面では `デフォルト (等幅フォント)` と表示されており表記が不一致となっている。
- 内部的にはどちらも `src/frontend/js/state.js` の `DEFAULT_MONOSPACE_FONTS`（`'Fira Code', 'Monaco', 'Menlo', monospace`）を参照する同一の設定（値: `'default'`）であるため、印刷設定画面の表記を設定モーダルに合わせて `デフォルト (Monospace)` に統一する。

## 変更内容

### 1. フロントエンド多言語定義（`src/frontend/i18n.js`）
- 436行目付近 `ui.dialog.print.font.defaultOption` を `"デフォルト (等幅フォント)"` から `"デフォルト (Monospace)"` に変更する。
- ※ `src/frontend/js/ui/printDialog.js` 側の `populateFontSelect()` は既に `t('ui.dialog.print.font.defaultOption')` を参照しているため、JS ロジックの変更は不要。

### 2. バージョン番号更新（5ファイルセット、`2.21.1` へ更新）
- `Cargo.toml`
- `package.json`
- `tauri.conf.json`
- `nsis/installer.nsi`（`2.21.1` / `2.21.1.0`）
- `docs/DEVELOPMENT.md`（ZIP ファイル名中のバージョン文字列）

### 3. ドキュメント更新
- `docs/spec.md`: 「4.12 印刷機能」のフォント記述に、デフォルト項目の表記が `デフォルト (Monospace)` である旨を追記して最新化する。
- `docs/print-font-default-label/task.md`: フェーズ2開始時に作成し、作業進捗に合わせて随時チェックを更新する。
- `docs/print-font-default-label/walkthrough.md`: 実装・検証完了後に作成する。
- `docs/history.md`: `v2.21.1` の変更履歴を最上部に追記する。

## フェーズ2（承認後の作業手順）

1. `master` ブランチから `fix/print-font-default-label` ブランチを作成する。
2. `docs/wip/print-font-default-label/` を `docs/print-font-default-label/` に移動し、`task.md` を作成してコミット＆プッシュする。
3. バージョン管理ファイル5点を `2.21.1` に更新する。
4. `docs/spec.md` を最新版に更新する。
5. `src/frontend/i18n.js` の `ui.dialog.print.font.defaultOption` を更新する。
6. ビルド・動作確認を実施する。
7. `docs/print-font-default-label/walkthrough.md` を作成し、`docs/history.md` に変更履歴を追記してコミット＆プッシュする。

## 検証計画

- フロントエンド／プロジェクトのビルドエラーがないこと（`npm run build` 等の確認）。
- 印刷設定モーダル（`Ctrl + P`）を開き、フォント選択プルダウンのデフォルト項目が `デフォルト (Monospace)` と表示されること。
- 設定モーダルの表記（`デフォルト (Monospace)`）と一致していること。
- 「エディタ設定を反映」実行時やプリセット適用時にもデフォルトフォントが正しく選択・プレビュー描画されること。
