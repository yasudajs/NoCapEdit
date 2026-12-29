# 実装計画書: 読み取り専用ファイルで「名前を付けて保存（Ctrl+Shift+S）」が実行できない不具合の修正

## 1. 概要・目標バージョン
- **修正内容**: 読み取り専用モード（`@` プレフィックス付きファイル）を開いている状態で `Ctrl + Shift + S`（名前を付けて保存）が実行できない不具合を修正する。
- **目標バージョン**: `v2.22.0` → `v2.22.1`（不具合修正のため PATCH バージョンアップ）

---

## 2. 原因
[fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js) の `triggerManualSaveAs()` 内に、上書き保存（`triggerManualSave()`）専用の読み取り専用ブロック処理（`if (tab.isReadOnly) { updateTabStatus(tab); return; }`）が誤って混入していたため、保存ダイアログを開く前に処理が終了していた。

---

## 3. 修正内容
1. **ソースコード修正**:
   - `src/frontend/js/core/fileSystem.js` の `triggerManualSaveAs()` から誤混入した `if (tab.isReadOnly) { updateTabStatus(tab); return; }` を削除する（`triggerManualSave()` 側の `Ctrl+S` ブロックは維持する）。
2. **バージョン番号の更新（5ファイルセット: `2.22.0` → `2.22.1`）**:
   - `Cargo.toml`
   - `package.json`
   - `tauri.conf.json`
   - `nsis/installer.nsi`（`VERSION`: `2.22.1`, `VERSIONWITHBUILD`: `2.22.1.0`）
   - `docs/DEVELOPMENT.md`
3. **ドキュメント更新**:
   - `docs/spec.md` の文書情報バージョンを `v2.22.1` に更新する。
   - `docs/history.md` の最上部に `Ver 2.22.1` の修正履歴を追記する。

---

## 4. 検証計画
1. **ビルド・静的チェック**:
   - `npm.cmd run build` がエラーなく通過すること。
   - `cargo check` がエラーなく通過すること。
2. **手動動作確認**:
   - 読み取り専用ファイル（`@` 付き）を開いた状態で `Ctrl + Shift + S` を押すと、名前を付けて保存ダイアログが開くこと。
   - `@` なしのファイル名で別名保存すると、書き込み可能モード（`Write`・通常表示）に切り替わること。
   - `@` 付きのファイル名で別名保存すると、読み取り専用モード（`Read`・赤文字タブ・グレー本文）が維持されること。
   - `Ctrl + S`（上書き保存）は引き続きブロックされること。
