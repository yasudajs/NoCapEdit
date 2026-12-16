# 実装計画書: ファイル整理機能（自動年月フォルダ振り分け＋既存ファイル一括整理）

## 1. 概要・目的
- **対象機能**: ファイル整理機能（自動年月フォルダ振り分け＋既存ファイル一括整理）
- **対象バージョン（フェーズ2で更新予定）**: `v2.17.0` → `v2.18.0`（新機能追加のため MINOR バージョンアップ）
- **目的**:
  ホームフォルダ（デフォルト `Documents/nce`）直下にタイムスタンプ形式ファイル（`yyyymmdd_hhmmss.nctx`）が溜まり続ける問題を解消するため、ファイル名を指定しないタイムスタンプ保存時に `<ホームフォルダ>/<yyyy>/<mm>/` の2階層サブフォルダへ自動保存できるようにする。

---

## 2. 合意済み仕様

### 2.1 フォルダ階層形式
- **2階層（年 → 月）**: `<ホームフォルダ>/<yyyy>/<mm>/<ファイル名>`
  - 例: `Documents/nce/2026/12/20261216_143103.nctx`
- タイムスタンプ文字列（`yyyymmdd_hhmmss`）の先頭4桁を `yyyy`、5〜6桁目を `mm` として使用する。

### 2.2 設定項目とデフォルト値
- **設定キー名（`config.json` / `AppSettings`）**: `file_organization: bool`
- **設定ドック UI**: 「ファイル整理（年/月フォルダ）」セレクトボックス（ON/OFF の2択）
  - `true`: `有効（年/月フォルダに整理）`
  - `false`: `無効（ホームフォルダ直下）`
- **デフォルト値の使い分け**:
  - **新規インストール（初回起動、`config.json` 未存在）**: `true`（有効）— `AppSettings::default()` で `true`
  - **既存ユーザー（既存 `config.json` に `file_organization` キーが存在しない）**: `false`（無効）— `#[serde(default = "default_file_organization_legacy")]` で `false` を返すことで既存環境への意図しない挙動変化を防止

### 2.3 新規ファイル保存時の動作
- **適用対象**: タイムスタンプによる初回自動保存、および手動保存モード時の初回 `Ctrl+S`（いずれも `create_and_save_file` を経由するファイル名未指定の初回保存）。
- `file_organization == true` の場合:
  - `<home_folder>/<yyyy>/<mm>/` を自動作成（`fs::create_dir_all`）し、その配下で連番衝突回避（`_1`〜`_9`）とアトミック保存を行う。
- `file_organization == false` の場合:
  - 従来どおり `home_folder` 直下に保存する。
- **2回目以降の上書き保存**: すでに確定している `tab.filePath` に対して行う（月またぎ・年またぎで編集中でもファイル移動はしない）。
- **名前をつけて保存（`Ctrl+Shift+S`）**: 未保存タブの初期フォルダは従来どおり**ホームフォルダ直下**とする。
- **ホームフォルダを開く（`Ctrl+E`）**: 従来どおり**ホームフォルダ**を開く。

### 2.4 既存ファイルの一括整理（確認ダイアログ＋移動＋スキップログ出力）
- **確認ダイアログを表示するトリガー**:
  1. 設定ドックで「ファイル整理」を **無効 → 有効** に切り替えたとき
  2. 「ファイル整理」が **有効** の状態で、**ホームフォルダを別のフォルダに変更**したとき
- **判定条件**:
  - ホームフォルダ**直下**をスキャンし、自動生成ファイル名規則 `^\d{8}_\d{6}(_\d{1,2})?\.nctx$` に一致し、かつ月（`mm`）が `01`〜`12` の妥当なファイルが **1件以上**存在する場合のみ確認ダイアログを表示する。
  - 0件の場合はダイアログを表示せず静かに完了する。
- **確認ダイアログ UI**:
  - 既存のエラー／アラートダイアログ（`dialogs.js`）と統一されたテーマ対応モーダル（`confirmDialog` / `showConfirmDialog`）を新設する。
  - メッセージ例: 「ホームフォルダ直下にタイムスタンプ名のファイルが {count} 件あります。年/月フォルダ（yyyy/mm）に整理しますか？」
  - ボタン: `整理する`（Primary） / `しない`（Secondary）、キーボード操作（`Enter` / `Escape` / `Tab`）対応。
- **「整理する」押下時の処理フロー**:
  1. 整理実行前に、ホームフォルダ直下のファイルを開いているタブのうち未保存の変更（`isDirty: true`）があるタブを安全に保存する。
  2. バックエンドコマンド `organize_existing_files` を呼び出し、対象ファイルを `<home_folder>/<yyyy>/<mm>/<file_name>` へ移動（`fs::rename`）。
  3. **開いているタブのパス追従**: 返却された移動マップ（`moved: Vec<MovedFileInfo { old_path, new_path, file_name }>`）に基づき、開いている全タブ（`appState.tabs`）の中で `old_path` と一致する（Windows 大文字小文字非区別の正規化比較）タブの `tab.filePath` を `new_path` へ更新し、タブ表示・ステータス表示を同期する。
  4. **衝突・エラー時の安全なスキップとログ出力**:
     - 移動先に同名ファイルが既に存在する場合、上書きせずスキップする。
     - ファイルロックや権限エラー等で移動に失敗した場合も、全体中断せず該当ファイルのみスキップして続行する。
     - **スキップが 1件以上発生した場合のみ**、ホームフォルダ直下に一覧ログファイル `file_organize_skipped_<yyyymmdd_hhmmss>.txt`（UTF-8 / CRLF）を出力する（自動生成 `.nctx` 規則に一致しないため再スキャン対象外）。
     - ログ記載内容: 実行日時、対象ホームフォルダ、スキップ件数、および各ファイルの「ファイル名 / 移動先パス / 理由（同名ファイルが存在 / エラー詳細）」。
  5. **結果通知**:
     - すべて成功時: ステータスバーに「{moved} 件のファイルを年/月フォルダへ整理しました」と表示する。
     - スキップ発生時: アラートダイアログ（`showAlertDialog`）およびステータスバーで移動件数・スキップ件数と出力したログファイル名を通知する。
- **「有効 → 無効」に戻したときの挙動**:
  - サブフォルダからホームフォルダ直下への逆移動は行わず、今後の新規作成ファイルのみ直下保存に戻す。

### 2.5 空ファイル自動削除時の空フォルダ削除（安全ガード付き）
- タブを閉じる時・アプリ終了時・自動→手動保存切替時に `delete_text_file` で空ファイルを削除した際、空フォルダのクリーンアップを行う。
- **クリーンアップ手順**:
  1. 削除対象ファイルが `home_folder` 配下にあることを確認（外部フォルダのファイルの場合は空フォルダ削除を行わない）。
  2. ファイル削除後、親フォルダ（`mm` フォルダ）が `home_folder` ではなく、かつ空であれば削除する。
  3. さらにその親フォルダ（`yyyy` フォルダ）が `home_folder` ではなく、かつ空であれば削除する。
  4. `home_folder` 自体は空になっても**絶対に削除しない**。
- 空フォルダ削除の失敗（エクスプローラーで開かれている等）は致命エラーにせず無視（警告ログのみ）してファイル削除成功を返す。

---

## 3. 変更対象ファイルと実装設計

### 3.1 バックエンド（Rust）
1. `src/settings.rs`
   - `DEFAULT_FILE_ORGANIZATION: bool = true`（新規向け）と `default_file_organization_legacy() -> bool { false }`（既存 `config.json` 後方互換用）を定義。
   - `AppSettings` に `#[serde(default = "default_file_organization_legacy")] pub file_organization: bool` を追加、`Default::default()` では `DEFAULT_FILE_ORGANIZATION`（`true`）を設定。
   - `SettingsResponse` に `pub file_organization: bool` を追加。
   - ユニットテスト追加（`Default` は `true`、キー欠落 JSON のデシリアライズは `false`、明示 `true`/`false` のデシリアライズ）。
2. `src/commands.rs`
   - ヘルパー関数:
     - `parse_timestamp_year_month(file_name_or_ts: &str) -> Option<(String, String)>`: `yyyymmdd_hhmmss` 形式および `^\d{8}_\d{6}(_\d{1,2})?\.nctx$` の検証と、月 `01..=12` の妥当性チェック。
     - `resolve_target_dir(home_folder: &Path, timestamp: &str, file_organization: bool) -> PathBuf`: `file_organization` が `true` かつ有効な年月の場合は `home_folder.join(yyyy).join(mm)`、そうでなければ `home_folder.to_path_buf()`。
     - `cleanup_empty_parent_dirs(file_path: &Path, home_folder: &Path)`: ホームフォルダ配下の最大2階層（`mm` → `yyyy`）が空の場合のみ削除（`home_folder` 本体は絶対に消さない）。
   - 既存コマンド更新:
     - `get_settings`: `file_organization` を返却に追加。
     - `create_and_save_file`: 引数 `file_organization: Option<bool>`（デフォルト `false`）を追加し、`resolve_target_dir` で保存先ディレクトリを決定・`fs::create_dir_all` して保存。
     - `delete_text_file`: 引数 `home_folder: Option<PathBuf>` を追加し、ファイル削除後に `home_folder` が渡されていれば `cleanup_empty_parent_dirs` を実行。
   - 新規コマンド追加:
     - `count_organizable_files(home_folder: PathBuf) -> Result<usize, String>`: ホームフォルダ直下の整理対象ファイル件数を返す。
     - `organize_existing_files(home_folder: PathBuf, timestamp: String) -> Result<OrganizeResult, String>`:
       - 返却構造体 `OrganizeResult { moved: Vec<MovedFileInfo>, skipped_count: usize, log_file_name: Option<String> }`
       - `MovedFileInfo { old_path: String, new_path: String, file_name: String }`
       - `SkippedFileInfo { file_name: String, target_path: String, reason: String }`（内部用。1件以上あれば `file_organize_skipped_<timestamp>.txt` を `home_folder` 直下に UTF-8 / CRLF で出力）
   - ユニットテスト追加:
     - `resolve_target_dir`（有効 / 無効 / 不正フォーマット）
     - `count_organizable_files`（通常 `.nctx`、連番付き `.nctx`、任意名ファイル、不正月、サブフォルダ内ファイルの除外）
     - `organize_existing_files`（正常移動、同名衝突スキップ＋ログ出力、全成功時はログ未作成）
     - `cleanup_empty_parent_dirs`（空 `mm` ＋空 `yyyy` の削除、同月に他ファイルがある場合の維持、同年に他月がある場合の維持、ホームフォルダ本体の保護、ホームフォルダ外パスの保護）
3. `src/main.rs`
   - `tauri::generate_handler!` に `commands::count_organizable_files`、`commands::organize_existing_files` を登録。

### 3.2 フロントエンド（HTML / CSS / JS / i18n）
1. `src/frontend/i18n.js`
   - 設定項目ラベル・ツールチップ・選択肢、確認ダイアログ文言・ボタン、整理結果ステータス／アラート文言をすべて i18n キーとして追加（ハードコード禁止）。
2. `src/frontend/index.html`
   - 設定ドック内に `fileOrganizationSelectModal` を追加。
   - 確認モーダルダイアログ `#confirmDialog`（`#confirmTitle`, `#confirmMessage`, `#confirmCancelBtn`, `#confirmOkBtn`）を追加。
3. `src/frontend/style.css`
   - 確認ダイアログは既存の `.dialog-overlay` / `.dialog-box` / `.dialog-actions` / `.btn-primary` / `.btn-secondary` を流用し、必要に応じて微調整。
4. `src/frontend/js/state.js`
   - `appState.fileOrganization = true` を追加。
   - `elements` に `fileOrganizationSelectModal` および `confirmDialog` 関連要素を追加、`initElements()` で取得。
5. `src/frontend/js/ui/dialogs.js`
   - `showConfirmDialog(message, { title, okText, cancelText })` を追加（`Promise<boolean>` を返す、キーボード `Escape` でキャンセル、`Enter` でフォーカス中ボタン実行、フォーカストラップ対応）。
6. `src/frontend/js/core/settingsManager.js`
   - `save_settings` ペイロードに `file_organization: appState.fileOrganization` を追加。
7. `src/frontend/js/core/fileSystem.js`
   - `create_and_save_file` 呼び出し時に `fileOrganization: appState.fileOrganization` を渡す。
   - `delete_text_file` 呼び出し時に `homeFolder: appState.homeFolder` を渡す。
   - `promptAndOrganizeExistingFiles(homeFolder)` を実装:
     - `count_organizable_files` で件数チェック → 1件以上なら `showConfirmDialog` → 承認されたら未保存の該当タブを事前保存 → `organize_existing_files` 実行 → `moved` 一覧で `appState.tabs` の `filePath` を更新（パス比較は大文字小文字を区別しない正規化比較）→ ステータス／アラートで結果通知。
8. `src/frontend/js/ui/settings.js`
   - `openSettingsDialog`、`setupSettingsNavigation`（Tab 循環リストに `fileOrganizationSelectModal` を追加）、`saveSettings` を更新。
   - `saveSettings` 内で：
     - `previousFileOrganization === false && fileOrganization === true`（無効 → 有効）
     - または `fileOrganization === true && previousHomeFolder !== homeFolder`（有効状態でホームフォルダ変更）
     のいずれかに該当する場合、`promptAndOrganizeExistingFiles(homeFolder)` を呼び出す。
   - `handleSaveModeSwitch` 内の `delete_text_file` 呼び出しにも `homeFolder: appState.homeFolder` を渡す。
9. `src/frontend/js/main.js`
   - `init()` で `appState.fileOrganization = settings.file_organization !== undefined ? settings.file_organization : false;` をセットし、`fileOrganizationSelectModal` に反映。
   - `fileOrganizationSelectModal` の `change` イベントに `saveSettings` をバインド。

### 3.3 ドキュメント・バージョン管理（フェーズ2以降で実施）
- バージョン管理 5ファイル（`Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`）を `2.18.0` へ更新。
- `docs/spec.md` の更新（4.2 / 4.5 / 4.9 節）。
- 実装完了後に `docs/file-organization/walkthrough.md` 作成および `docs/history.md` 追記。

---

## 4. 検証計画

### 4.1 自動テスト
- `cargo test`（Rust ユニットテスト：`settings.rs` のデフォルト／後方互換、`commands.rs` のパス解決・カウント・一括整理・衝突スキップ＆ログ出力・空フォルダ削除ガード）
- `npm run build`（フロントエンド Vite ビルド成功確認）

### 4.2 手動・結合テスト
1. 新規環境（`config.json` 削除状態）での初回起動 → ファイル整理が「有効」になっていること。
2. 既存 `config.json`（`file_organization` キーなし）での起動 → ファイル整理が「無効」になっていること。
3. 有効時の自動保存・初回手動保存（`Ctrl+S`）→ `nce/yyyy/mm/yyyymmdd_hhmmss.nctx` に保存されること、2回目以降は同ファイルに上書きされること。
4. `Ctrl+Shift+S` の初期フォルダがホームフォルダ直下、`Ctrl+E` がホームフォルダを開くこと。
5. 空ファイル自動削除 → `mm`・`yyyy` フォルダが空なら削除され、`nce` 自体は残ること。同月に他ファイルがあればフォルダが残ること。
6. 無効 → 有効 切替時、直下にタイムスタンプファイルがある場合に確認ダイアログが出ること。「整理する」で移動＆開いているタブの `filePath` が追従し、続けて編集保存しても旧パスに重複生成されないこと。
7. 移動先に同名ファイルがある場合に上書きされずスキップされ、`file_organize_skipped_yyyymmdd_hhmmss.txt` がホームフォルダ直下に出力され通知されること。
8. 有効状態でホームフォルダを別フォルダへ変更した際、変更先にタイムスタンプファイルがあれば確認ダイアログが出ること。
9. 有効 → 無効 切替時、既存フォルダはそのまま維持され、新規ファイルのみ直下に保存されること。
