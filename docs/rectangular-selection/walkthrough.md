# ウォークスルー：矩形選択（VS Code 準拠）およびマルチカーソル機能 (Ver 2.17.0)

## 1. 実装概要

プログラミングエディタ（VS Code）準拠の**矩形選択（ボックス選択 / Column Selection）**およびその基盤となる**マルチカーソル編集**を NoCapEdit に実装しました。
矩形選択の修飾キーはマウス・キーボードともに **`Ctrl + Shift + Alt`** に統一し、既存の単語選択（`Ctrl + Shift + ← / →`）や行移動・複製ショートカットとの競合を回避しています。

---

## 2. 変更内容と対象ファイル

### エディタコア（[codemirror.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/codemirror.js)）
- **マルチカーソル & マウス矩形選択の有効化**:
  - `EditorState.allowMultipleSelections.of(true)` を導入し、複数選択範囲を有効化しました。
  - `EditorView.mouseSelectionStyle` を用いたビジュアル座標ベースの矩形選択（`visualRectangularSelection`）を実装し、`Ctrl + Shift + Alt + 左ドラッグ` 時に実ピクセル X 座標（画面外行は表示カラム幅へフォールバック）で各行の選択範囲を決定するようにしたため、全角・半角文字が混在する行でも上下の位置が綺麗に揃います。
  - `EditorView.clickAddsSelectionRange` により、`Ctrl + 左クリック` で任意の位置にマルチカーソルを追加・トグルできるようにしました。
- **クロスヘアカーソル表示**:
  - `rectangularCrosshairPlugin` / `rectangularCrosshairCursor` を実装し、`Ctrl + Shift + Alt` 押下中のみエディタのマウスカーソルを `crosshair`（十字）に切り替えます（ウィンドウのフォーカス喪失・キー離脱時の固着防止ガード付き）。
- **キーボード矩形選択・縦一列カーソル (`Ctrl + Shift + Alt + ↑ / ↓ / ← / →`)**:
  - `columnSelectionField`（`StateField`）と `moveColumnSelection` コマンドを実装しました。
  - タブ幅（`tabSize`）や全角文字（2カラム）・半角文字（1カラム）・サロゲートペア・段落内改行マーカー（`U+000B`）を考慮した表示カラム変換により、等幅フォント環境で縦位置が揃う矩形選択を実現しています。
  - 短い行・空行をまたいでも仮想スペースは挿入せず行末にクランプし、元の目標列位置を維持します（VS Code 標準挙動）。
- **同時編集・クリップボード・メトリクス対応**:
  - `insertTimestampCommand`（`F5`）を `state.changeByRange` ベースに改修し、全カーソルへ日時を一括挿入できるようにしました。
  - `softBreakClipboardHandlers.paste` にて、選択箇所数とペーストテキストの行数が一致する場合に各カーソルへ 1 行ずつ分配ペーストするよう対応しました。
  - `getCursorMetrics` で全選択レンジの文字数合計と選択箇所数（`selectionCount`）を返すよう拡張しました。

### UI・多言語化・ヘルプ画面
- [editor.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/editor.js): ステータスバーに複数選択時の選択箇所数（例: `3行, 5列 (4箇所選択)`）を表示するよう更新しました。
- [i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js): ステータスバーの複数選択表示キーおよびヘルプ画面のショートカット説明キーを追加しました。
- [help.html](file:///d:/antigravity/NoCapEdit/src/frontend/help.html): 「テキスト編集」セクションに矩形選択・マルチカーソル関連の操作一覧を追加しました。

### バージョン管理・仕様書
- バージョン管理 5 ファイル（[Cargo.toml](file:///d:/antigravity/NoCapEdit/Cargo.toml), [package.json](file:///d:/antigravity/NoCapEdit/package.json), [tauri.conf.json](file:///d:/antigravity/NoCapEdit/tauri.conf.json), [installer.nsi](file:///d:/antigravity/NoCapEdit/nsis/installer.nsi), [DEVELOPMENT.md](file:///d:/antigravity/NoCapEdit/docs/DEVELOPMENT.md)）を `2.17.0` へ更新しました。
- [spec.md](file:///d:/antigravity/NoCapEdit/docs/spec.md) および [SHORTCUTS.md](file:///d:/antigravity/NoCapEdit/docs/SHORTCUTS.md) に矩形選択・マルチカーソル仕様とショートカット一覧を追記しました。

---

## 3. 検証結果

- `npm.cmd run build`: **成功**（172 モジュール変換、Vite プロダクションビルド完了）
- `cargo check`: **成功**（`NoCapEdit v2.17.0` コンパイルチェックエラーなし）

---

## 4. 手動動作確認チェックリスト（実機確認用）
- [ ] `Ctrl + Shift + Alt + 左ドラッグ` で矩形選択でき、同時入力・削除・Undo/Redo が動作すること
- [ ] `Ctrl + Shift + Alt` 押下中にマウスカーソルが十字（`crosshair`）に変わること
- [ ] `Ctrl + 左クリック` で任意の位置にマルチカーソルを追加・トグルできること
- [ ] `Ctrl + Shift + Alt + ↑ / ↓ / ← / →` で縦一列カーソルおよびキーボード矩形選択ができ、短い行をまたいでも列位置が維持されること
- [ ] `Ctrl + Shift + ← / →`（単語単位の範囲選択）が従来通り機能すること
- [ ] `Esc` で複数カーソル・矩形選択が解除されること（検索バー・行ジャンプバー表示中はそちらを優先）
- [ ] 矩形コピー後、同数の複数カーソルへのペーストで各行へ 1 行ずつ分配ペーストされること
- [ ] `F5` で全カーソルに現在日時が一括挿入されること
- [ ] ステータスバーに選択箇所数と合計選択文字数が表示されること
- [ ] `F1` ヘルプ画面に新しいショートカット一覧が表示されること
