# 矩形選択（VS Code 準拠）およびマルチカーソル機能 実装計画書

## 1. 概要・目的

プログラミングエディタ（VS Code）準拠の**矩形選択（ボックス選択 / Column Selection）**およびその基盤となる**マルチカーソル編集**を NoCapEdit に実装する。
矩形選択の修飾キーはマウス・キーボードともに **`Ctrl + Shift + Alt`** に統一し、既存の単語選択（`Ctrl + Shift + ← / →`）や行移動・複製ショートカットとの競合を回避する。

- **対象バージョン**: `v2.16.0` → **`v2.17.0`**（新機能追加のため MINOR バージョンアップ）
- **エディタ基盤**: CodeMirror 6（`@codemirror/view` / `@codemirror/state` / `@codemirror/commands`）

---

## 2. 機能仕様（VS Code 準拠）

### 2.1 マウス操作
| 操作 | 挙動 | 備考 |
| :--- | :--- | :--- |
| `Ctrl + Shift + Alt + 左ドラッグ` | 矩形選択 | マウス・キーボードともに `Ctrl + Shift + Alt` に統一 |
| `Ctrl + 左クリック` | マルチカーソル追加 / トグル | CodeMirror 標準の任意位置カーソル追加（`Ctrl` 単体のみ反応） |
| `Ctrl + Shift + Alt` 押下中（ホバー時） | クロスヘアカーソル表示 | エディタ上のマウスカーソルを `crosshair` に変更し、矩形選択可能であることを視覚的に示す |

※ マウス中ボタン（ホイール押し込み）ドラッグによる矩形選択は実装しない。

### 2.2 キーボード操作
| ショートカットキー | 挙動 | 備考 |
| :--- | :--- | :--- |
| `Ctrl + Shift + Alt + ↑` / `↓` / `←` / `→` | キーボードによる矩形選択・縦一列カーソル（拡大・縮小） | VS Code 標準の Column Selection。選択なし状態から `↑` / `↓` で縦一列カーソル、`←` / `→` で矩形幅を調整。`Ctrl + Shift + ← / →`（単語選択）と競合しない |
| `Esc` | 複数カーソル・矩形選択を解除して単一カーソルに戻る | CodeMirror 6 `defaultKeymap` の `simplifySelection`。検索バー・行ジャンプバーが開いている場合はそちらを優先して閉じる |

- **キーボード矩形選択の詳細挙動**:
  - 矩形選択の起点（アンカーの行・表示列）と終点（ヘッドの行・表示列）を `StateField` で保持する。
  - 短い行・空行をまたいで上下に移動しても元の目標列位置を維持する。
  - 短い行・空行に対しては仮想スペースを自動挿入せず、各行の行末位置にクランプする（VS Code 標準挙動）。
- **既存ショートカットとの整合性**:
  - `Ctrl + Shift + ← / →`（単語単位の範囲選択）、`Alt + ↑` / `↓`（行の上下移動）、`Alt + Shift + ↑` / `↓`（行の上下複製）、`Alt + Shift + K`（行の削除）とは修飾キーが競合しないため、従来の動作を維持する。

### 2.3 同時編集・クリップボード連携
- **同時編集**:
  - 矩形選択・マルチカーソル状態での文字入力、`Backspace` / `Delete`、インデント（`Tab` / `Shift + Tab`）、自動インデント改行（`Enter`）、段落内改行（`Shift + Enter`）、括弧自動補完、Undo / Redo（1回の操作で一括復元）に対応する。
- **現在日時の挿入 (`F5`)**:
  - `state.changeByRange` により、すべてのカーソル位置・選択範囲に対して現在日時を一括挿入・置換する。
- **コピー / カット / ペースト**:
  - **コピー / カット**: 各選択レンジの文字列を改行 `\n` で結合してクリップボードへ書き込む（既存の Word / WordPress 向け HTML 連携・ソフトブレーク `U+000B` 処理も維持）。
  - **ペースト**: 複数カーソル／矩形選択中にペーストした場合、選択レンジ数とクリップボードテキストの行数（改行区切り）が一致するときは、各カーソルへ 1 行ずつ分配してペーストする（VS Code / CodeMirror 6 標準挙動をカスタム `paste` ハンドラでも維持）。行数が一致しない場合は全カーソルへ同一テキストを挿入する。

### 2.4 ステータスバー表示
- 複数カーソル／矩形選択中（`selection.ranges.length > 1`）の場合：
  - **選択文字数**: 全選択レンジの合計文字数をカウントする（既存の `charCountMode` およびソフトブレーク `U+000B` 除外ルールを維持）。
  - **カーソル位置表示**: メインカーソルの行・列に加えて選択箇所数を表示する（例: `3行, 5列 (4箇所選択)`）。表示文言は `src/frontend/i18n.js` で一元管理する。

---

## 3. 変更対象ファイルと設計詳細

### 3.1 `src/frontend/js/ui/codemirror.js`
1. **マルチカーソル・マウス矩形選択の有効化**:
   - `@codemirror/view` から `rectangularSelection` をインポートする。
   - `getDefaultExtensions()` に `EditorState.allowMultipleSelections.of(true)` を追加する。
   - `rectangularSelection({ eventFilter })` を追加し、`Ctrl + Shift + Alt + 左ボタン`（`e.button === 0 && e.ctrlKey && e.shiftKey && e.altKey && !e.metaKey`）のみで矩形選択を開始するよう設定する。
   - `EditorView.clickAddsSelectionRange.of(e => e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.button === 0)` を追加し、`Ctrl + 左クリック` でマルチカーソルを追加できるようにする（`Ctrl + Shift + Alt + 左ドラッグ` との干渉を防止）。
2. **クロスヘアカーソル（`Ctrl + Shift + Alt` 押下中）**:
   - `Ctrl + Shift + Alt` の同時押下状態を監視し、押下中のみエディタの `contentDOM` に `cursor: crosshair` を付与するカスタム `ViewPlugin`（`rectangularCrosshairCursor`）を実装して `getDefaultExtensions()` に組み込む。
3. **キーボード矩形選択（`Ctrl + Shift + Alt + 矢印キー`）**:
   - 矩形選択の仮想アンカー・ヘッド座標 `{ anchorLine, anchorCol, headLine, headCol }` を保持する `StateField`（`columnSelectionField`）および更新用 `StateEffect` を実装する。通常の選択変更トランザクション（キーボード矩形選択以外の操作）が発生した場合は自動的にクリアする。
   - タブ幅（`state.tabSize`）や全角文字（East Asian Width 相当：ASCII/半角以外を幅 2、半角を幅 1、タブを次のタブストップまで）を考慮した「行内オフセット ⇔ 表示カラム」変換ヘルパーを実装し、等幅フォント環境で縦の列が綺麗に揃うようにする。
   - `customEditorKeymap` に以下を登録する（`view.composing` 中は無効）：
     - `Ctrl-Shift-Alt-ArrowUp`
     - `Ctrl-Shift-Alt-ArrowDown`
     - `Ctrl-Shift-Alt-ArrowLeft`
     - `Ctrl-Shift-Alt-ArrowRight`
4. **`insertTimestampCommand`（`F5`）のマルチカーソル対応**:
   - `view.state.selection.main` のみを参照していた実装を `view.state.changeByRange(...)` に変更し、複数カーソルすべてに日時を挿入できるようにする。
5. **`softBreakClipboardHandlers.paste` の行分配ペースト対応**:
   - 複数レンジが選択されており、挿入テキストを `\r?\n` で分割した行配列の長さ `lines.length` が `state.selection.ranges.length` と一致する場合、`state.changeByRange` を用いて各レンジへ対応する 1 行を分配挿入する。
6. **`getCursorMetrics` の複数選択対応**:
   - `isSelected` を `state.selection.ranges.some(r => !r.empty)` で判定し、`selectedChars` に全選択レンジの文字数合計を算出する。
   - `selectionCount: state.selection.ranges.length` を返却オブジェクトに追加する。

### 3.2 `src/frontend/js/ui/editor.js`
- `updateEditorMetrics()` 内で `metrics.selectionCount > 1` の場合、既存の `positionStr` に続けて `t('editor.metrics.multiSelection', { count: metrics.selectionCount })` を付加してステータスバーに表示する。

### 3.3 `src/frontend/i18n.js`
- `editor.metrics` に複数選択表示用キーを追加：
  - `multiSelection: "({count}箇所選択)"`
- `help.shortcuts` に矩形選択・マルチカーソル関連のキーを追加：
  - マウス矩形選択（`Ctrl + Shift + Alt + ドラッグ`）、マルチカーソル追加（`Ctrl + クリック`）、キーボード矩形選択・縦一列カーソル（`Ctrl + Shift + Alt + 方向キー`）、複数選択解除（`Esc`）。

### 3.4 `src/frontend/help.html`
- 「テキスト編集」カテゴリに矩形選択・マルチカーソルの操作一覧を `data-i18n` 属性付きで追加する。

### 3.5 ドキュメント・バージョン管理ファイル（フェーズ2で実施）
- **バージョン管理 5 ファイル**を `2.16.0` → `2.17.0` に更新：
  - `Cargo.toml`
  - `package.json`
  - `tauri.conf.json`
  - `nsis/installer.nsi`
  - `docs/DEVELOPMENT.md`
- **`docs/spec.md`**: 「4.4 テキスト編集機能」に矩形選択・マルチカーソル仕様を追記し、バージョン表記を更新。
- **`docs/SHORTCUTS.md`**: 矩形選択・マルチカーソル操作の一覧を追記。
- **完了時**: `docs/rectangular-selection/walkthrough.md` 作成および `docs/history.md` へ `v2.17.0` の変更履歴を追記。

---

## 4. 検証計画

1. **ビルド・型/構文チェック**:
   - `npm run build` でフロントエンドの Vite ビルドがエラーなく完了すること。
   - `cargo check` で Rust 側のビルドチェックが通ること。
2. **手動動作確認**:
   - `Ctrl + Shift + Alt + 左ドラッグ` で矩形選択ができ、一括入力・Backspace/Delete・Undo/Redo が正常に動作すること。
   - `Ctrl + Shift + Alt` 押下中にエディタ上のマウスカーソルが十字（`crosshair`）に変わること。
   - `Ctrl + 左クリック` で任意位置にマルチカーソルを追加・トグルでき、`Ctrl + Shift + Alt + 左ドラッグ` と干渉しないこと。
   - `Ctrl + Shift + ← / →`（単語単位の範囲選択）が従来通り機能し、競合しないこと。
   - `Ctrl + Shift + Alt + ↑ / ↓ / ← / →` で縦一列カーソルおよびキーボード矩形選択ができ、短い行をまたいでも元の列位置が維持されること。
   - `Esc` で複数カーソル・矩形選択が解除されて単一カーソルに戻ること（検索バー・行ジャンプバーが開いている場合はそちらが優先して閉じること）。
   - 既存の `Alt + ↑ / ↓`（行移動）、`Alt + Shift + ↑ / ↓`（行複製）、`Alt + Shift + K`（行削除）が従来通り動作すること。
   - 矩形コピー後、同数の複数カーソルへペーストすると各行へ 1 行ずつ分配ペーストされること。
   - `F5` で全カーソルに現在日時が一括挿入されること。
   - ステータスバーに選択箇所数（例: `(4箇所選択)`）と合計選択文字数が正しく表示されること。
   - `F1` ヘルプ画面に新しいショートカット一覧が表示されること。
