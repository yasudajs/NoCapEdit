# 実装計画書: 文字コード・改行コードの表示・変更・保存時選択機能

- 対象バージョン: `v2.19.0`（現行 `v2.18.1` からの MINOR バージョンアップ）
- ステータス: 計画レビュー待ち（フェーズ1）

---

## 1. 概要・目的

現在開いているファイルの文字コードと改行コードをステータスバー上で確認・変更できるようにし、さらに `Ctrl+Shift+S`（名前をつけて保存）や設定画面からも扱えるようにする。

### 主な追加機能
1. ファイルの文字コードと改行コードを自動判定・保持し、編集・保存時に維持できるようにする。
2. ステータスバー右端に改行コードと文字コードを表示し、クリックでポップアップメニューから変更（「変換」および「再読み込み」）できるようにする。
3. `Ctrl+Shift+S`（名前をつけて保存）の Windows ネイティブダイアログに、改行コード・文字コードのドロップダウンを追加する。
4. 設定画面（設定ドック）に新規作成時のデフォルト文字コード・デフォルト改行コードを追加する。
5. 表現不可能な文字（例: 絵文字を `Shift_JIS` で保存）がある場合に確認ダイアログで警告し、ユーザーの意図しない文字化けを防ぐ。

---

## 2. 対応する文字コード・改行コードと判定仕様

### 2.1 文字コードラインナップ（内部キー / 表示ラベル統一）
ステータスバー・ポップアップメニュー・保存ダイアログ・設定画面のすべてで以下の表記に統一する。
- `UTF-8`（BOMなし・新規作成時デフォルト）
- `UTF-8(BOM)`（BOM付き UTF-8）
- `Shift_JIS`（CP932）
- `EUC-JP`
- `UTF-16LE`（BOM付き）
- `UTF-16BE`（BOM付き）

### 2.2 改行コードラインナップ（内部キー / 表示ラベル）
- `CRLF`（`\r\n`・新規作成時デフォルト）
- `LF`（`\n`）
- `CR`（`\r`）

### 2.3 読み込み時の判定仕様
- **文字コード**:
  - BOM あり UTF-8（`EF BB BF`）は `UTF-8(BOM)` として判定・保持する（従来は `UTF-8` にまとめられていた点を改善）。
  - BOM あり UTF-16LE（`FF FE`）・UTF-16BE（`FE FF`）、BOM なし UTF-8、Shift_JIS、EUC-JP の自動判定は現行ロジックを踏襲する。
- **改行コード**:
  - デコード後のテキスト内の `\r\n`、`(?<!\r)\n`、`\r(?!\n)` の出現回数をカウントし、最多の改行コードを採用する。
  - 同数の場合は `CRLF` > `LF` > `CR` の優先順位で採用する。
  - ファイル内に改行が1つも存在しない場合は、設定のデフォルト改行コード（未設定時は `CRLF`）を採用する。
- **保存時の改行正規化**:
  - タブが保持する `eol`（`CRLF` / `LF` / `CR`）に合わせて改行を正規化してエンコード・書き出しを行う。
  - 段落内改行（`Shift+Enter` で挿入される `U+000B` + 改行）は、保存時の改行コードに応じて `\u000B\r\n` / `\u000B\n` / `\u000B\r` に正規化する。

---

## 3. ステータスバー UI とクリック操作

### 3.1 レイアウト
- ステータスバー右側のメトリクス末尾に改行コードと文字コードを追加する。
  - 表示例: `1行, 1列 | 0 文字 | フォント 20 pt | 行間 x 1.5 | CRLF | UTF-8`
- 改行コード（`#statusEolBtn`）および文字コード（`#statusEncodingBtn`）はそれぞれクリック可能なボタン要素とし、ホバー時にハイライト表示する。
- タブ未選択（エディタが空）の状態では非表示または空表示とする。

### 3.2 左側ステータス表示の整理
- 右側に文字コードが常時表示されるため、左側のファイル名横の `(文字コード)` 表記を削除する。
  - 変更前: `sales.csv (Shift_JIS) - 保存済み` / `sales.csv (Shift_JIS) を開きました`
  - 変更後: `sales.csv - 保存済み` / `sales.csv を開きました`

### 3.3 改行コードクリック時（上方向ポップアップメニュー）
- クリックしたボタンの真上にコンパクトなポップアップメニューを上方向へ展開する。
- `CRLF` / `LF` / `CR` を一覧表示し、現在の値にチェックマークを表示する。
- 選択時の挙動:
  - `tab.eol` を新しい改行コードに更新し、`tab.isDirty = true` としてステータスバー表示を即時更新する。
  - 自動保存モード時は自動保存タイマーをセットし、手動保存モード時は `Ctrl+S` 実行時にファイルへ反映する。

### 3.4 文字コードクリック時（上方向ポップアップメニュー：「変換」と「再読み込み」）
メニューを上方向に展開し、以下の 2 セクションに分けて表示する。

1. **セクション1: 「文字コードを変更して保存（変換）」**
   - 6種の文字コード（`UTF-8`, `UTF-8(BOM)`, `Shift_JIS`, `EUC-JP`, `UTF-16LE`, `UTF-16BE`）を一覧表示し、現在の値にチェックマークを付ける。
   - 選択時、Rust コマンド `check_unmappable_chars(content, encoding)` を呼び出し、表現できない文字が含まれるか検査する。
   - 表現不能文字がある場合は確認ダイアログ（`showConfirmDialog`）を表示し、件数と代表文字（最大5文字程度）を提示して「キャンセル」「このまま置換して変更」を選択可能にする。
   - 確定後、`tab.encoding` を更新して `tab.isDirty = true` とし、ステータスバー表示を即時更新する（自動保存モード時は自動保存タイマーをセット、手動保存モード時は `Ctrl+S` で保存）。
   - ユーザーが「このまま置換して変更」を許可した文字コード・内容に対しては、直後の保存時に重複して警告が出ないようタブ単位の許可フラグ（例: `tab.allowUnmappableForEncoding`）で制御する。
2. **セクション2: 「指定の文字コードで開き直す（再読み込み）」**
   - ディスク上にファイルが存在するタブ（`tab.filePath` あり）でのみ表示する（未保存の新規タブでは非表示または無効化）。
   - 未保存の変更（`tab.isDirty === true`）がある場合は、「未保存の変更は破棄されます。指定した文字コードで開き直しますか？」と確認ダイアログを表示し、承認時のみ実行する。
   - Rust コマンド `read_text_file_with_encoding(file_path, encoding)` を呼び出し、指定文字コードで強制デコードしてエディタ内容・`tab.encoding`・`tab.eol` を更新する。
   - 再読み込み後は `tab.isDirty = false` のままとし、自動保存による意図しない上書きを防止する。

- メニュー外クリックまたは `Esc` キーでポップアップメニューを閉じ、エディタへフォーカスを戻す。

---

## 4. 表現不可能文字の警告仕様

### 4.1 バックエンド検査コマンド
- Rust 側に `check_unmappable_chars(content: String, encoding: String) -> UnmappableCheckResult`（`count: usize`, `samples: Vec<String>`）を追加する。
- `Shift_JIS` / `EUC-JP` へのエンコード時に `encoding_rs` が置換（`had_errors` / 文字単位のエンコード判定）を検出した場合、該当文字数と先頭数文字（重複を除いた代表例）を返す。
- `UTF-8` / `UTF-8(BOM)` / `UTF-16LE` / `UTF-16BE` は全 Unicode 文字を表現可能なため常に `count = 0` を返す。

### 4.2 警告ダイアログの表示タイミング
以下のすべてのタイミングでチェックを行い、表現不能文字が 1 文字以上ある場合は確認ダイアログ（「キャンセル」「このまま置換して保存する」等）を表示する。
1. ステータスバーから文字コードの「変換」を選択した時
2. `Ctrl+S`（手動保存）実行時
3. `Ctrl+Shift+S`（名前をつけて保存）実行時
4. **自動保存モードでの自動保存実行時**:
   - 確認ダイアログで「このまま置換して保存する」を選んだ場合は置換して保存を実行し、そのタブ・文字コードでの連続警告を抑止する。
   - 「キャンセル」を選んだ場合は保存を中止してステータスバーに警告ステータスを表示する。ユーザーがテキストを再度編集するか文字コードを変更するまで、タイマーによる警告ダイアログの無限ループが発生しないよう制御する。

---

## 5. `Ctrl+Shift+S`（名前をつけて保存）の Windows ネイティブダイアログ拡張

### 5.1 実装方式（Windows ネイティブ `IFileSaveDialog` + `IFileDialogCustomize`）
- `Cargo.toml` の `[target.'cfg(windows)'.dependencies]` に `windows` クレート（`Win32_Foundation`, `Win32_System_Com`, `Win32_UI_Shell`, `Win32_UI_Shell_Common`）を追加する。
- 新規モジュール `src/save_dialog.rs` を作成し、専用 STA スレッド上で COM (`CoInitializeEx` / `IFileSaveDialog` / `IFileDialogCustomize`) を初期化してネイティブ保存ダイアログを表示する。
- 既存の `show_save_dialog` と同様の体験を維持する:
  - 親ウィンドウ HWND の紐付け（モーダル化）
  - カーソル可視化（`wake_up_mouse_cursor`）
  - 初期ディレクトリ・初期ファイル名の設定
  - 拡張子フィルター（`.nctx`, `.txt`, `.csv`, `*.*`）の設定
- ダイアログ下部に `IFileDialogCustomize` で2つのドロップダウン（コンボボックス）を追加する:
  - **改行コード**（`CRLF`, `LF`, `CR`）— 初期選択は現在のタブの `tab.eol`
  - **文字コード**（`UTF-8`, `UTF-8(BOM)`, `Shift_JIS`, `EUC-JP`, `UTF-16LE`, `UTF-16BE`）— 初期選択は現在のタブの `tab.encoding`
  - ※コントロールのラベル文字列（「改行コード:」「文字コード:」）はフロントエンドから `i18n.js` 経由で渡す。
- 戻り値を `Option<SaveDialogResult>`（`file_path`, `encoding`, `eol`）とする。

### 5.2 保存時の挙動とステータス反映
- ダイアログで選択された文字コードに対して表現不能文字チェックを行い、問題がある場合の確認ダイアログでキャンセルされた場合は保存を中断する。
- `save_text_file` に選択された `encoding` と `eol` を渡して保存する。
- 保存成功後、タブの `filePath`, `fileName`, `encoding`, `eol`, `isDirty = false` を更新し、タブ表示・シンタックスハイライト・ステータスバー表示（`encoding` / `eol` を含む）を即座に更新する。

---

## 6. 設定画面（設定ドック）への初期設定追加

### 6.1 バックエンド (`src/settings.rs`)
- `AppSettings` および `SettingsResponse` に以下を追加する:
  - `default_encoding: String`（新規デフォルト: `"UTF-8"`）
  - `default_eol: String`（新規デフォルト: `"CRLF"`）
- `#[serde(default = ...)]` を付与し、既存の `config.json` にキーが存在しない場合も安全にデフォルト値へフォールバックする。
- `AppSettings::load()` で不正値を許容値へサニタイズする。

### 6.2 フロントエンド（設定ドック・新規タブ作成）
- `src/frontend/index.html` に「デフォルト文字コード」と「デフォルト改行コード」の `<select>` を追加する。
- `src/frontend/js/ui/settings.js` のフォーカストラップ対象要素リストおよび設定の読み込み・保存処理に組み込む。
- `src/frontend/js/ui/tabs.js` の `createNewTab()` で、`appState.defaultEncoding` および `appState.defaultEol` を初期値としてタブへ設定する。
- `create_and_save_file` コマンドに `encoding` および `eol` 引数を追加し、新規タブの初回保存時にも設定値で保存されるようにする。

---

## 7. 多言語化（i18n）対応

- 新規追加するすべての UI ラベル、ポップアップメニュー項目、確認ダイアログ文言、エラーメッセージ、設定項目ラベル、保存ダイアログのコントロールラベルは `src/frontend/i18n.js` に定義し、`t('...')` 経由で参照する。

---

## 8. 変更対象ファイル一覧

### バックエンド (Rust)
- `Cargo.toml`（Windows 向け `windows` クレート依存追加）
- `src/settings.rs`（`default_encoding` / `default_eol` 追加・サニタイズ・テスト）
- `src/save_dialog.rs`（新規：`IFileSaveDialog` + `IFileDialogCustomize` 実装）
- `src/commands.rs`（`UTF-8(BOM)` 対応、改行コード判定・正規化、`read_text_file_with_encoding`, `check_unmappable_chars`, `create_and_save_file` / `save_text_file` / `show_save_dialog` 拡張、単体テスト追加）
- `src/main.rs`（`mod save_dialog;` および新規コマンドの `invoke_handler` 登録）

### フロントエンド (HTML / CSS / JS)
- `src/frontend/index.html`（ステータスバー右端ボタン、ポップアップメニュー領域、設定ドック項目追加）
- `src/frontend/style.css`（ステータスバーボタン・上方向ポップアップメニューのテーマ対応スタイル）
- `src/frontend/i18n.js`（新規翻訳キー追加）
- `src/frontend/js/state.js`（`defaultEncoding` / `defaultEol`、DOM 要素参照追加）
- `src/frontend/js/main.js`（起動時設定反映・メニュー初期化）
- `src/frontend/js/core/settingsManager.js`（`default_encoding` / `default_eol` 保存）
- `src/frontend/js/core/fileSystem.js`（読み込み時 `eol` 保持、保存時 `encoding` / `eol` 渡し、表現不能文字チェック、再読み込み処理、`saveTabAs` 拡張）
- `src/frontend/js/ui/tabs.js`（新規タブ初期化、左側ステータス表記からの `(文字コード)` 削除、タブ切替時のステータスバー更新）
- `src/frontend/js/ui/editor.js`（`updateEditorMetrics` での改行コード・文字コードボタン表示更新）
- `src/frontend/js/ui/settings.js`（設定ドックのデフォルト文字コード・改行コード制御）
- `src/frontend/js/ui/statusEncodingMenu.js`（新規：ステータスバークリック時の上方向ポップアップメニュー制御）

### ドキュメント・バージョン管理（フェーズ2開始時に実施）
- バージョン更新（`v2.19.0`）: `Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`
- 仕様・履歴更新: `docs/spec.md`, `docs/history.md`

---

## 9. 検証計画

### 9.1 自動テスト・ビルド検証
1. **Rust 単体テスト (`cargo test`)**:
   - `UTF-8` / `UTF-8(BOM)` / `Shift_JIS` / `EUC-JP` / `UTF-16LE` / `UTF-16BE` のエンコード・デコード往復テスト
   - `CRLF` / `LF` / `CR` の検出・変換・段落内改行（`U+000B`）保持テスト
   - `check_unmappable_chars` のテスト（絵文字・機種依存文字の検出と UTF 系での0件判定）
   - `AppSettings` の `default_encoding` / `default_eol` のデフォルト値・後方互換デシリアライズ・サニタイズテスト
2. **フロントエンドビルド (`npm run build`)**:
   - Vite ビルドがエラーなく完了することを確認。

### 9.2 手動動作確認チェックリスト
1. **ステータスバー表示**:
   - 右端に `1行, 1列 | 0 文字 | フォント 20 pt | 行間 x 1.5 | CRLF | UTF-8` の形式で表示され、左側の `(文字コード)` 表記が消えていること。
2. **改行コード・文字コードの維持**:
   - `LF` / `CR` / `UTF-8(BOM)` / `Shift_JIS` / `EUC-JP` / `UTF-16` の各既存ファイルを開いて編集・上書き保存した際、元の文字コード・改行コードが維持されること。
3. **ステータスバーからの変更**:
   - 改行コードをクリックして上方向メニューから `LF` 等へ切り替え、保存後に実ファイルの改行コードが変わること。
   - 文字コードをクリックして「変換」および「再読み込み」が正しく動作すること（未保存変更がある再読み込み時の確認ダイアログ含む）。
4. **表現不能文字の警告**:
   - 絵文字を含むテキストを `Shift_JIS` に変更・保存（自動保存 / `Ctrl+S` / `Ctrl+Shift+S`）しようとした際、確認ダイアログが表示され、「キャンセル」で中断、「このまま置換して保存する」で保存できること。
5. **`Ctrl+Shift+S` ダイアログ**:
   - Windows ネイティブ保存ダイアログ下部に「改行コード」「文字コード」のドロップダウンが表示され、選択して保存した内容がファイルとステータスバーの両方に即座に反映されること。
6. **設定画面の初期設定**:
   - 設定ドックでデフォルト文字コード・改行コードを変更後、新規タブ作成および初回保存時にその設定が適用されること。
