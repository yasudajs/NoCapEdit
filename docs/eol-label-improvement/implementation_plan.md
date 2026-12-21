# 実装計画書: 改行コード・文字コード選択肢の表記改善とポップアップメニュー余白調整

- 対象バージョン: `v2.19.1`（現行 `v2.19.0` からの PATCH バージョンアップ）
- ステータス: 計画レビュー待ち（フェーズ1）

---

## 1. 概要・目的

改行コードおよび文字コード選択時の視認性向上とポップアップメニューの余白バランス改善のため、以下を実施する。
1. ステータスバーのボタン表示（改行コード: `CRLF` / `LF` / `CR`、文字コード: `UTF-8` / `UTF-8(BOM)` 等）および内部キーはシンプルなまま維持する。
2. 選択メニュー・保存ダイアログ・設定画面の選択肢の表示ラベルをわかりやすく改善する（改行コードには OS 補足を付与し、`UTF-8(BOM)` は `UTF-8 (BOM付き)` として表示する）。
3. 改行コード選択ポップアップメニューの幅を調整し、右側の過剰な余白を引き締める。

---

## 2. 変更内容

### 2.1 改行コード・文字コード選択肢の表示ラベル統一（i18n 管理）
`src/frontend/i18n.js` に以下の表記を定義し、`t(...)` 経由で参照する。
- **改行コード**:
  - `CRLF (Windows)`
  - `LF (Linux、Mac)`
  - `CR (旧Mac)`
- **文字コード**:
  - `UTF-8 (BOM付き)`（内部キー・ステータスバー表記は `UTF-8(BOM)` を維持。その他 `UTF-8` / `Shift_JIS` / `EUC-JP` / `UTF-16LE` / `UTF-16BE` はそのまま）

適用対象箇所:
1. **ステータスバーのポップアップメニュー**（`src/frontend/js/ui/statusEncodingMenu.js`）
2. **`Ctrl+Shift+S`（名前をつけて保存）の Windows ネイティブ保存ダイアログのドロップダウン**（`src/save_dialog.rs`, `src/commands.rs`, `src/frontend/js/core/fileSystem.js`）
   - フロントエンドから `i18n.js` の表示ラベル配列（`eolOptionLabels` および `encodingOptionLabels`）を `show_save_dialog` に渡し、選択されたインデックスから内部キーを返却する。
3. **設定ドックの「デフォルト改行コード」「デフォルト文字コード」セレクトボックス**（`src/frontend/index.html`, `src/frontend/i18n.js`）

### 2.2 改行コードポップアップメニューの幅・余白調整
- `src/frontend/style.css` に `.status-popup-menu.compact { min-width: 156px; }` を追加する。
- `src/frontend/js/ui/statusEncodingMenu.js` にて、改行コードメニュー表示時のみ `compact` クラスを付与し、文字コードメニュー用の幅（`210px`）による余白の広がりを解消する。

---

## 3. 変更対象ファイル一覧

- **バックエンド (Rust)**: `src/save_dialog.rs`, `src/commands.rs`
- **フロントエンド (HTML / CSS / JS / i18n)**: `src/frontend/i18n.js`, `src/frontend/index.html`, `src/frontend/style.css`, `src/frontend/js/core/fileSystem.js`, `src/frontend/js/ui/statusEncodingMenu.js`
- **バージョン管理・ドキュメント（フェーズ2で更新）**: `Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`, `docs/spec.md`, `docs/history.md`

---

## 4. 検証計画

1. `npm.cmd run build` および `cargo test` がエラーなく合格すること。
2. 以下の箇所を目視で確認すること:
   - ステータスバー右端のボタン表記が `CRLF` / `LF` / `CR` および `UTF-8(BOM)` のままであること。
   - 改行コード／文字コードポップアップメニューに `CRLF (Windows)` / `LF (Linux、Mac)` / `CR (旧Mac)` および `UTF-8 (BOM付き)` が表示され、改行コードメニューの右側の余白がコンパクトに収まっていること。
   - `Ctrl+Shift+S` の保存ダイアログのドロップダウンおよび設定ドックの「デフォルト改行コード」「デフォルト文字コード」に同じ表記が反映されていること。
