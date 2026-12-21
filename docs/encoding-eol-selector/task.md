# タスクリスト: 文字コード・改行コードの表示・変更・保存時選択機能 (v2.19.0)

- [x] 作業用ブランチ (`feat/encoding-eol-selector`) 作成と実装計画書の移動 (`docs/encoding-eol-selector/`)
- [x] バージョン番号の更新（5ファイルセット: `2.18.1` → `2.19.0`）
- [x] `docs/spec.md` の更新
- [ ] バックエンド (Rust) の実装
  - [ ] `Cargo.toml` に `windows` クレート依存追加
  - [ ] `src/settings.rs` に `default_encoding` / `default_eol` 追加・サニタイズ・テスト
  - [ ] `src/save_dialog.rs` 新規作成 (`IFileSaveDialog` + `IFileDialogCustomize`)
  - [ ] `src/commands.rs` 拡張（`UTF-8(BOM)`、改行コード判定・正規化、`read_text_file_with_encoding`、`check_unmappable_chars`、テスト追加）
  - [ ] `src/main.rs` へのコマンド登録
- [ ] フロントエンド (HTML / CSS / JS / i18n) の実装
  - [ ] `src/frontend/i18n.js` に新規翻訳キー追加
  - [ ] `src/frontend/index.html`・`style.css` にステータスバーボタン・上方向メニュー・設定項目追加
  - [ ] `src/frontend/js/state.js`・`settingsManager.js`・`ui/settings.js`・`main.js` の設定連携
  - [ ] `src/frontend/js/core/fileSystem.js` の読み込み・変換・再読み込み・表現不能文字警告・別名保存連携
  - [ ] `src/frontend/js/ui/tabs.js`・`ui/editor.js`・`ui/statusEncodingMenu.js` のステータスバー表示とポップアップメニュー実装
- [ ] ビルド＆テスト検証 (`npm run build`, `cargo test`)
- [ ] `docs/encoding-eol-selector/walkthrough.md` 作成および `docs/history.md` 追記
