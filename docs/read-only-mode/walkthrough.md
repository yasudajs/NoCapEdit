# ウォークスルー: 読み取り専用モード（v2.22.0）

## 1. 実装の概要
ファイル名の先頭に `@` を付与することで NoCapEdit 上の「読み取り専用ファイル」として扱う機能（読み取り専用モード）を実装しました。

### 主な仕様と実装内容
1. **`@` プレフィックスによる独自管理**
   - OS のファイル読み取り専用属性は変更せず、ファイル名先頭の `@` の有無で読み取り専用状態を判定・管理します。
   - Rust バックエンド（[commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs), [main.rs](file:///d:/antigravity/NoCapEdit/src/main.rs)）に `rename_text_file` コマンドを追加し、`@` の付与・除去を伴うリネームを実行します。
2. **切り替え操作（`Ctrl+@` / ステータスバー右下メニュー）**
   - [shortcuts.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/shortcuts.js) にて `Ctrl + @`（JIS 配列 `Ctrl+@` / US 配列 `Ctrl+Shift+2` の `@` 入力）でトグル切り替えできるようにしました。
   - [index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html)・[statusEncodingMenu.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/statusEncodingMenu.js) にて、ステータスバー右下に `Write` / `Read` ボタンを追加し、クリックでポップアップメニュー（`Write (書き込み可能)` / `Read (読み取り専用)`）を表示して選択切り替えできるようにしました（未保存タブでも `Write` 表示）。
3. **保存状態・外部ファイル・同名衝突のエッジケース対応**
   - [fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js) の `toggleTabReadOnly` にて以下を実装しました：
     - 未保存の新規タブ（実ファイルなし）では切り替えをブロックし、ステータスバーに案内を表示。
     - 編集中（未保存変更あり）の既存ファイルは先に保存してから `@` を付与してリネーム。
     - ホームフォルダ外のファイルをリネームする際は、他アプリへの影響を伝える確認ダイアログを表示。
     - リネーム先に同名ファイルが既に存在する（または別タブで開かれている）場合は確認ダイアログを表示し、「別名で保存する」から通常の名前を付けて保存ダイアログを開けるように対応。
     - 名前を付けて保存（`Ctrl+Shift+S`）は通常通り動作し、保存後のファイル名先頭が `@` なら読み取り専用、そうでなければ書き込み可能モードになります。
4. **編集制限と許可操作の切り分け**
   - [codemirror.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/codemirror.js)・[editor.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/editor.js)・[findReplace.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/findReplace.js) にて、`EditorState.readOnly` と `transactionFilter` により文字入力・削除・ペースト・カット・Undo/Redo・`F5` 日時挿入・置換（`Ctrl+H`）・`Ctrl+S`・自動保存・改行コード変更・文字コード変換をブロックしつつ、カーソル移動・範囲選択・コピー・検索（`Ctrl+F`）・行ジャンプ（`Ctrl+G`）・印刷（`Ctrl+P`）・指定文字コードでの再読み込みは利用可能にしています。
5. **自動作成ファイル（`YYYYMMDD_HHMMSS.nctx`）と視覚表現**
   - [tabs.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/tabs.js) にて `@` 付きタイムスタンプファイル名を `@YYYY/MM/DD HH:mm:ss` 形式で整形表示し、[commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs) にてファイル整理機能の対象に含めました（空ファイル自動削除は従来通り `@` なしの自動作成ファイルのみ）。
   - [style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css) にテーマ別 CSS 変数（`--tab-readonly-color`, `--editor-readonly-color`）を追加し、タブのピンク寄り赤文字、エディタ本文の一律グレー表示、ステータスバーの `@ファイル名 - 読み取り専用ファイルです。` および赤文字 `Read` 表示を実装しました。

---

## 2. ビルド・静的チェック結果
- `npm.cmd run build`（Vite 本番ビルド）: 成功（175 modules transformed、`src/dist` 生成）
- `cargo check`（Rust コンパイル・型チェック）: 成功（エラーなし）

---

## 3. ご確認いただきたいポイント（手動テスト＆見た目調整）
実アプリ（`cargo tauri dev`）を起動し、以下の点をご確認ください。

1. **色味の調整（タブの赤文字 / 本文のグレー表示）**
   - Dark / Soft Dark / Light の各テーマで、タブの文字色（`--tab-readonly-color`）やエディタ本文のグレー（`--editor-readonly-color`）が見やすいかご確認ください。調整が必要な場合は [style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css) の CSS 変数を微調整できます。
2. **基本動作の確認**
   - 未保存タブでの `Write` 表示、および `Ctrl+@` / メニュー選択時の案内表示
   - 既存ファイルでの `Ctrl+@` およびステータスバー右下メニューからの `Read` / `Write` 切り替え
   - 読み取り専用中のカーソル移動・選択・コピー・`Ctrl+F`・`Ctrl+G`・`Ctrl+P`・`Ctrl+Shift+S` の動作と、編集・置換・`Ctrl+S` のブロック
   - 外部ファイル確認ダイアログ、同名衝突時の「別名で保存する」導線
