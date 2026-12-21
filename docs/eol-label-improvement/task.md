# タスクリスト: 改行コード・文字コード選択肢の表記改善と余白調整 (v2.19.1)

- [x] 作業用ブランチ (`fix/eol-label-improvement`) 作成と計画書の移動 (`docs/eol-label-improvement/`)
- [ ] バージョン番号の更新（5ファイルセット: `2.19.0` → `2.19.1`）
- [ ] `docs/spec.md` の更新
- [ ] バックエンド・フロントエンドの実装
  - [ ] `src/save_dialog.rs`・`src/commands.rs` のオプションラベル引数対応
  - [ ] `src/frontend/i18n.js` に改行コード・`UTF-8 (BOM付き)` 表示ラベル追加
  - [ ] `src/frontend/index.html` の設定セレクトボックス表記更新
  - [ ] `src/frontend/style.css`・`statusEncodingMenu.js` のメニュー表記・幅調整
  - [ ] `src/frontend/js/core/fileSystem.js` から保存ダイアログへ表示ラベル渡し
- [ ] ビルド＆テスト検証 (`npm.cmd run build`, `cargo test`)
- [ ] `docs/eol-label-improvement/walkthrough.md` 作成および `docs/history.md` 追記
