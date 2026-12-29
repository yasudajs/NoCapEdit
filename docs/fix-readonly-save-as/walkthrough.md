# ウォークスルー: 読み取り専用ファイルの別名保存不具合修正（v2.22.1）

## 1. 修正内容
- [fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js) の `triggerManualSaveAs()` 内に誤って混入していた `if (tab.isReadOnly) { updateTabStatus(tab); return; }` を削除し、読み取り専用ファイル（`@` 付き）を開いた状態でも `Ctrl + Shift + S`（名前を付けて保存）が正常に実行されるように修正しました。
- `triggerManualSave()`（`Ctrl + S` 上書き保存）側の読み取り専用ブロックはそのまま維持しています。
- バージョン管理対象5ファイルおよび [spec.md](file:///d:/antigravity/NoCapEdit/docs/spec.md)、[history.md](file:///d:/antigravity/NoCapEdit/docs/history.md) を `v2.22.1` へ更新しました。

## 2. ビルド・静的チェック結果
- `npm.cmd run build`: 成功（175 modules transformed、`src/dist` 生成）
- `cargo check`: 成功（エラーなし）

## 3. ご確認いただきたい項目
- `@` 付きの読み取り専用ファイルを開いた状態で `Ctrl + Shift + S` を押し、保存ダイアログが開くこと
- `@` を外したファイル名で別名保存すると書き込み可能モード（`Write`）に切り替わること
- `Ctrl + S`（上書き保存）は引き続きブロックされること
