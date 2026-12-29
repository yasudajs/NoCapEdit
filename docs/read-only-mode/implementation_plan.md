# 実装計画書: 読み取り専用モード（Read-Only Mode）

## 1. 概要・目標バージョン

- **機能名**: 読み取り専用モード（`@` プレフィックスによる保護機能）
- **目的**: テンプレートファイルや閲覧専用のメモ・設定ファイルを誤編集から保護し、視覚的にもひと目で識別できるようにする。
- **目標バージョン**: `v2.21.2` → `v2.22.0`（新機能追加のため MINOR バージョンアップ）

---

## 2. 合意済み仕様

### 2.1 判定・管理方式
- ファイル名の先頭に `@` が付いているファイルを「読み取り専用ファイル」として扱う（NoCapEdit 独自の管理方式）。
- OS（Windows）のファイル読み取り専用属性は変更しない。

### 2.2 カーソル・編集制御
- **許可する操作**:
  - クリックによるカーソル配置、矢印キー移動、`Shift`+矢印キー等による範囲選択
  - コピー（`Ctrl+C`）、全選択（`Ctrl+A`）
  - 検索（`Ctrl+F`）、指定行ジャンプ（`Ctrl+G`）
  - 印刷（`Ctrl+P`）
  - 名前を付けて保存（`Ctrl+Shift+S`）
  - 指定の文字コードで開き直す（ステータスバー右下の文字コードメニュー内「再読み込み」）
  - 表示系トグル（折り返し、行番号、ルーラー、インデントガイド、不可視文字、ズーム・行間変更）
- **ブロックする操作（編集・追記系はすべて不可）**:
  - 文字入力、削除（`Backspace` / `Delete`）、ペースト（`Ctrl+V`）、カット（`Ctrl+X`）、Undo / Redo、テキストのドラッグ移動
  - 上書き保存（`Ctrl+S`）、自動保存
  - 置換（`Ctrl+H` は開かない / 置換UIを無効化）
  - 現在日時の挿入（`F5`）、行の上下移動・複製・削除、`Tab` / `Shift+Tab` によるインデント変更
  - ステータスバーの「改行コード変更」「文字コード変換（保存を伴う変更）」

### 2.3 切り替え操作
- **ショートカットキー**: `Ctrl+@`
  - JIS配列の `Ctrl+@` および US配列の `Ctrl+Shift+2`（`e.key === '@'`）の両方に対応する。
- **ステータスバー右下ボタン**:
  - 既存の `CRLF` / `UTF-8` ボタンの右隣に `Write` / `Read` ボタンを配置する（未保存の新規タブでも `Write` を表示する）。
  - 誤クリックによる意図しないファイルリネームを防ぐため、クリック時はポップアップメニューを開き、以下の選択肢から選ばせて切り替える（未保存の新規タブで `Read (読み取り専用)` を選んだ場合は、`Ctrl+@` と同様に実ファイル未作成のため切り替え不可である旨をステータスバーに案内表示する）：
    - `Write (書き込み可能)`
    - `Read (読み取り専用)`

### 2.4 保存状態・対象ファイル・エッジケース
- **未保存の新規タブ（`filePath` なし）**:
  - 実ファイルが存在しないため切り替え不可（`Ctrl+@` 押下時はステータスバーに案内を表示）。
- **実ファイルがあり編集中（`isDirty === true`）のタブ**:
  - `Ctrl+@` 等で読み取り専用へ切り替える際、先に現在の内容を保存してから `@` を付与してリネーム＆読み取り専用化する。
- **ホームフォルダ外のファイル**:
  - ファイル名変更が他アプリや参照関係に影響する可能性があるため、リネーム前に確認ダイアログを表示する。
    - 読み取り専用化時: `[キャンセル]` / `[読み取り専用にする]`
    - 読み取り専用解除時: `[キャンセル]` / `[読み取り専用を解除]`
- **リネーム先に同名ファイルが既に存在する場合（または別タブで既に開かれている場合）**:
  - 上書きを防ぐため確認ダイアログを表示し、`[キャンセル]` / `[別名で保存する]` を提示する。
  - `[別名で保存する]` を選択した場合は、通常の「名前を付けて保存」ダイアログを開く。
- **名前を付けて保存（`Ctrl+Shift+S`）**:
  - 通常通り保存ダイアログを開く（`@` の強制自動付与は行わない）。
  - 保存後のファイル名の先頭が `@` であれば読み取り専用モード、そうでなければ通常モード（書き込み可能）として扱う（テンプレートから編集用コピーを作成する用途に対応）。

### 2.5 自動作成ファイル（`YYYYMMDD_HHMMSS.nctx`）の扱い
- **タブ表示名**:
  - `@2026/12/29 20:24:12` のように整形表示を維持する（手動保存モード時は `[@2026/12/29 20:24:12]`）。
- **ファイル整理機能（年/月フォルダ移動）**:
  - `@` 付きのタイムスタンプファイル名も例外なく整理対象に含める。
- **空ファイル自動削除**:
  - 従来仕様通り（`@` なしの自動作成ファイル名かつ中身が空のときのみ削除対象とする）。

### 2.6 UI・見た目
- **タブのファイル名**:
  - テーマ別 CSS 変数でピンク寄りの赤系カラーを適用する（Dark / Soft Dark: `#f28b82` 系、Light: `#c92a42` 系）。実装後に実画面を見ながら微調整しやすいよう CSS 変数で管理する。
- **エディタ本文**:
  - シンタックスハイライト付きのファイル（`.md` やコード等）も含め、テーマ別 CSS 変数で一律の見づらくないグレー表示（Dark: `#8e939b`、Soft Dark: `#8c929c`、Light: `#767676` 系）を適用する。
- **ステータスバー左側**:
  - `@ファイル名 - 読み取り専用ファイルです。` を表示する（手動保存モード時は既存の `[手動保存:Ctrl+S] ` プレフィックスを揃える）。
- **ステータスバー右下ボタン**:
  - `Write` / `Read` を表示し、`Read` 時はタブと同様の赤系カラーで強調表示する。

---

## 3. 変更対象ファイルと実装詳細

### 3.1 Rust バックエンド
1. **`src/commands.rs`**
   - `rename_text_file(old_path: PathBuf, new_path: PathBuf) -> Result<(), String>` コマンドを追加する。
     - `new_path` が既に存在する場合はエラーキー（例: `"fs.error.targetAlreadyExists"`）を返却し、安全にリネームを中止する。
     - `fs::rename` でリネームを実行する。
   - `parse_organizable_file_year_month(file_name: &str)` を更新し、先頭 `@` を許容してタイムスタンプ部分をパースできるようにする（`@` 付きタイムスタンプファイルも整理対象に含める）。
2. **`src/main.rs`**
   - `tauri::generate_handler!` に `commands::rename_text_file` を登録する。

### 3.2 フロントエンド
1. **`src/frontend/js/utils/helpers.js`**
   - `isReadOnlyFileName(fileName)`: 先頭が `@` かどうかを判定するヘルパーを追加。
   - `toggleReadOnlyFileName(fileName)`: 先頭 `@` の付与／除去を行うヘルパーを追加。
   - `isPathInsideHomeFolder(filePath, homeFolder)`: ホームフォルダ配下か外部ファイルかを判定するヘルパーを追加（パス区切り・大文字小文字を正規化して比較）。
2. **`src/frontend/js/ui/codemirror.js`**
   - `readOnlyCompartment = new Compartment()` を追加し、`createTabState` の初期 extensions に組み込む。
   - `updateReadOnly(enabled)` を追加し、`EditorState.readOnly.of(enabled)` を動的に切り替える（`editable` は `true` のままにし、カーソル配置・範囲選択・コピー・検索・行ジャンプを可能にする）。
   - `insertTimestampCommand` やカスタム Enter / Tab / 行操作など、JS 側から直接 `dispatch` する編集コマンドに対して `view.state.readOnly` の場合は実行をスキップするガードを入れる。
3. **`src/frontend/js/core/fileSystem.js`**
   - `toggleTabReadOnly(targetReadOnly = null)` を実装する：
     - `tab.filePath` がない場合はステータスバーに案内を表示して終了。
     - 既に目的の状態であれば何もしない。
     - `tab.isDirty` の場合は先に保存（`saveTabIfDirty`）を実行する。
     - リネーム先パスを計算し、別タブで開かれていないか・ディスク上に既に存在しないかを確認。衝突時は確認ダイアログ（`[キャンセル]` / `[別名で保存する]`）を表示し、別名保存選択時は `saveTabAs(tab)` を呼び出す。
     - ホームフォルダ外のファイルである場合は、他アプリへの影響を伝える確認ダイアログ（`[キャンセル]` / `[読み取り専用にする]` または `[読み取り専用を解除]`）を表示する。
     - `invoke('rename_text_file', { oldPath, newPath })` を実行し、`tab.filePath`・`tab.fileName`・`tab.isReadOnly` を更新。
     - `applyReadOnly(tab.isReadOnly)`、`renderTabs()`、`updateEditorMetrics()`、`updateTabStatus(tab)` を呼び出す。
   - `openExistingFile` / `saveTabAs` / `reopenTabWithEncoding` でファイル名先頭の `@` に基づき `tab.isReadOnly` を設定・同期する。
   - `autoSave` / `triggerManualSave` / `changeTabEol` / `changeTabEncoding` で `tab.isReadOnly` の場合は処理を実行しないようガードを追加する。
4. **`src/frontend/js/ui/tabs.js`**
   - `formatTabDisplayName(fileName)`: 先頭 `@` 付きの自動作成ファイル名（`^@(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:_(\d+))?\.nctx$`）を `@YYYY/MM/DD HH:mm:ss` 形式に整形する。
   - `renderTabs()`: `tab.isReadOnly` が `true` のときタブ名要素（またはタブ）に `.read-only` クラスを付与する。
   - `updateTabStatus(tab)`: `tab.isReadOnly` が `true` のとき、`@ファイル名 - 読み取り専用ファイルです。` を表示する。
   - `switchTab(tabId)`: 切り替え先タブの `isReadOnly` 状態に応じて `applyReadOnly` を呼び出す。
5. **`src/frontend/js/ui/editor.js`**
   - `applyReadOnly(enabled)` を追加し、`updateReadOnly(enabled)` およびエディタDOM要素への `.cm-read-only-mode` クラス付与・除去を行う。
   - `updateEditorMetrics()`: アクティブタブが存在するとき `statusReadOnlySep` / `statusReadOnlyBtn` を常に表示し（未保存の新規タブも `Write` 表示）、ラベル（`Read` / `Write`）および `.read-only` クラスを更新する。
   - `onEditorInput()`: `tab.isReadOnly` の場合は早期リターンする。
6. **`src/frontend/js/ui/statusEncodingMenu.js`**
   - `statusReadOnlyBtn` クリック時にポップアップメニューを開き、`Write (書き込み可能)` / `Read (読み取り専用)` を選択して `toggleTabReadOnly` を呼び出す処理を追加する。
   - `tab.isReadOnly` の場合、改行コードメニューおよび文字コードメニューの「変換して保存」項目を無効化（または非表示／選択不可）し、「指定の文字コードで開き直す」のみ利用可能にする。
7. **`src/frontend/js/ui/findReplace.js`**
   - `openReplace()`: アクティブタブが読み取り専用の場合は置換行を開かず検索モードとして開く（または置換をブロック）。
   - `replaceOne` / `replaceAll`: 読み取り専用時は実行しないようガードし、置換行の入力欄・ボタンを無効化する。
8. **`src/frontend/js/ui/shortcuts.js`**
   - `Ctrl+@`（`e.ctrlKey && !e.altKey && (e.key === '@' || e.code === 'BracketLeft')` 等の環境差異を考慮し、JISの `Ctrl+@` と USの `Ctrl+Shift+2` 両方で確実に反応する判定）で `toggleTabReadOnly()` を呼び出す。
9. **`src/frontend/js/state.js` / `src/frontend/index.html` / `src/frontend/style.css` / `src/frontend/i18n.js` / `src/frontend/help.html`**
   - `state.js`: `elements` に `statusReadOnlySep` / `statusReadOnlyBtn` を追加。
   - `index.html`: ステータスバー右下に `statusReadOnlySep` と `statusReadOnlyBtn` を追加。
   - `style.css`: テーマ別 CSS 変数（`--read-only-tab-color`, `--read-only-editor-color`）を定義し、タブ赤文字・エディタ一律グレー表示・ステータスバー `Read` ボタン強調スタイルを追加。
   - `i18n.js`: ステータス表示、確認ダイアログ、エラーメッセージ、メニュー項目、ツールチップ等の文言を追加。
   - `help.html`: ショートカット一覧に `Ctrl+@` を追記（`docs/SHORTCUTS.md` 等と同期）。

### 3.3 バージョン管理・ドキュメント（フェーズ2で実施）
- バージョン5ファイル更新（`v2.21.2` → `v2.22.0`）：
  - `Cargo.toml`
  - `package.json`
  - `tauri.conf.json`
  - `nsis/installer.nsi`
  - `docs/DEVELOPMENT.md`
- ドキュメント更新：
  - `docs/spec.md`
  - `docs/SHORTCUTS.md`
  - `docs/USER_GUIDE.md`
  - `docs/history.md`（完了時に最上部へ追記）

---

## 4. 検証計画

### 4.1 ビルド・静的チェック
- `npm run build`（フロントエンドビルドがエラーなく通ること）
- `cargo check`（Rust バックエンドのコンパイル・型チェックが通ること）

### 4.2 手動動作確認項目
1. **新規未保存タブ**: 右下のボタンが `Write` 表示であること、`Ctrl+@` や右下メニューから `Read` を選んだ際に切り替わらずステータスバーに案内が出ること。
2. **通常ファイル → 読み取り専用化 (`Ctrl+@` / ステータスバーメニュー)**:
   - 未保存変更がある場合は先に保存されたうえで先頭に `@` が付いてリネームされること。
   - タブ文字がピンク寄りの赤、本文が一律グレー、ステータスバーが `@ファイル名 - 読み取り専用ファイルです。`、右下ボタンが `Read` になること。
3. **読み取り専用中の操作確認**:
   - カーソル移動・範囲選択・コピー・`Ctrl+F` 検索・`Ctrl+G` 行ジャンプ・`Ctrl+P` 印刷・`Ctrl+Shift+S` 別名保存が可能であること。
   - 文字入力・削除・貼り付け・切り取り・Undo/Redo・`Ctrl+S`・`Ctrl+H` 置換・`F5`・行移動/複製/削除・インデント・改行コード変更・文字コード変換がブロックされること。
   - 文字コードメニューの「開き直す」のみ動作すること。
4. **読み取り専用 → 解除**:
   - `Ctrl+@` または右下メニューから `Write` を選択すると先頭 `@` が除去され、通常の表示・編集可能状態に戻ること。
5. **外部ファイル・同名衝突・ファイル整理**:
   - ホームフォルダ外ファイルでの確認ダイアログ表示とキャンセル／実行。
   - 同名ファイル存在時の `[キャンセル]` / `[別名で保存する]` 動作。
   - `@YYYYMMDD_HHMMSS.nctx` のタブ整形表示（`@YYYY/MM/DD HH:mm:ss`）およびファイル整理対象への包含確認。
