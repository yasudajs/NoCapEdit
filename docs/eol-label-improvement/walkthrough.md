# ウォークスルー: 改行コード・文字コード選択肢の表記改善と余白調整 (Ver 2.19.1)

## 1. 実装内容の概要

1. **改行コード・文字コード選択肢の表示ラベル改善（i18n 管理）**
   - ステータスバーのボタン表示（`CRLF` / `LF` / `CR`、`UTF-8(BOM)` 等）および内部キーはシンプルなまま維持しつつ、選択 UI（ステータスバーのポップアップメニュー、`Ctrl+Shift+S` の保存ダイアログ、設定ドックのセレクトボックス）の選択肢を以下の表記に統一しました。
     - 改行コード: `CRLF (Windows)`、`LF (Linux、Mac)`、`CR (旧Mac)`
     - 文字コード（BOM付き）: `UTF-8 (BOM付き)`
   - [save_dialog.rs](file:///d:/antigravity/NoCapEdit/src/save_dialog.rs) および [commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs) でフロントエンドから `i18n.js` 経由の表示ラベル配列を受け取り、Windows ネイティブ保存ダイアログのドロップダウンへ反映するよう拡張しました。
2. **改行コードポップアップメニューの幅・余白調整**
   - [style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css) に `.status-popup-menu.compact`（`min-width: 156px`）を追加し、改行コードメニュー展開時の右側の過剰な余白を引き締めました。

---

## 2. 主な変更ファイル

- [src/save_dialog.rs](file:///d:/antigravity/NoCapEdit/src/save_dialog.rs)
- [src/commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs)
- [src/frontend/i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js)
- [src/frontend/index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html)
- [src/frontend/style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css)
- [src/frontend/js/ui/statusEncodingMenu.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/statusEncodingMenu.js)
- [src/frontend/js/core/fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js)

---

## 3. 検証結果

- `npm.cmd run build`: 成功（173 modules transformed）
- `cargo test`: **18 passed; 0 failed**
