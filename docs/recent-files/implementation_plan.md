# 開いたファイルの履歴機能（Recent Files）実装計画書

## 1. 概要・対象バージョン

- **機能名**: 開いたファイルの履歴機能（Recent Files）
- **対象バージョン**: `v2.23.0` → `v2.24.0`（新機能追加のため MINOR バージョンアップ）
- **作業ブランチ名（予定）**: `feature/recent-files`

---

## 2. 確定仕様

### 2.1 起動・UI形式
- **起動ショートカット**: `Ctrl + Shift + O`（トグル開閉）
  - タブバーに専用の履歴ボタンは配置しない（ミニマル UI・キーボード中心の設計を維持）。
- **UI形式**: 設定画面（`#settingsDialog`）と同じ右端スライドイン形式のドックモーダル（`#recentFilesDialog`）。
- **排他制御**: 設定ドックと履歴ドックは排他表示とし、片方を開いた際はもう片方を自動的に閉じる。
- **表示内容**:
  - 各履歴項目には「ファイル名（メイン）」と「親フォルダパス（サブ、小さめ表示）」を表示する（最終アクセス日時は非表示）。
  - 一覧はウィンドウ高さに合わせてスクロール可能とする。

### 2.2 保存件数・データ管理
- **最大件数**: **100件** 固定（LRU方式）。
  - 既に履歴に存在するファイルを再度開いた場合は重複させず、一覧の先頭へ移動する。
  - Windows 環境での大文字・小文字およびパス区切り（`/` と `\`）の差異は正規化して重複判定を行う（保存するパス文字列自体は元の表記を保持する）。
- **保存先**: `%APPDATA%\NoCapEdit\recent_files.json`
  - `config.json` と同じディレクトリに独立した JSON ファイルとして保存し、`NamedTempFile` を用いたアトミック書き込みを行う。

### 2.3 フィルタ検索・キーボード操作
- **フィルタ検索**:
  - ドック上部にフィルタ入力欄を配置し、ドックを開いた直後にフォーカスを当てる。
  - 入力に応じてファイル名および親フォルダパスをインクリメンタルに部分一致（大文字・小文字区別なし）で絞り込む。
- **キーボード操作**:
  - `↑` / `↓`: 一覧の選択項目を上下に移動する（先頭・末尾での循環および表示領域へのスクロール追従）。
  - `Enter`: 選択中の履歴ファイルを開く。
  - `Delete`: 選択中の履歴項目を1件削除する。
    - ※フィルタ入力欄で文字編集中は通常の文字削除を優先し、一覧項目へフォーカス移動時（`↓` 等）または入力欄が空／末尾で文字削除が発生しない状態で動作するなど、文字編集と誤操作が競合しないように制御する。
  - `Esc`: 履歴ドックを閉じて、直前のエディタのカーソル位置へ復帰する（設定ドックと同様）。

### 2.4 削除・クリア・存在しないファイルの扱い
- **個別削除**:
  - 各項目のホバー時に表示される `×` ボタン、およびキーボード（`Delete`）で1件ずつ削除できる（確認ダイアログなしで即座に削除し、一覧を更新）。
- **履歴のクリア（全削除）**:
  - ドック下部に「履歴をクリア」ボタンを配置する。
  - 押下時は確認ダイアログ（`showConfirmDialog`）を表示し、承認後に全履歴を削除する。
- **存在しないファイルを開こうとしたとき**:
  - ファイルの存在確認を行い、存在しない（削除・移動済み）場合はエラー内容を伝える確認ダイアログ（`showConfirmDialog`）を表示し、「履歴から削除するか」をユーザーに確認する。
  - OK の場合は履歴から削除して一覧を更新し、キャンセルの場合は履歴に残したままにする。

### 2.5 履歴への記録・追従ルール
- **追加・先頭移動**:
  1. 既存ファイルを開いたとき（`Ctrl + O`、ドラッグ＆ドロップ、CLI 引数／関連付け起動、シングルインスタンス経由、履歴からのオープン、既に開いているタブへ切り替えた場合を含む）。
  2. 「名前をつけて保存（`Ctrl + Shift + S`）」で保存に成功したとき。
  3. 新規タブの初回保存（自動保存・手動保存による自動作成メモファイルを含む）に成功したとき。
- **削除追従**:
  - 空の自動作成ファイルがタブ閉じ／アプリ終了時に自動削除（`delete_text_file`）された場合は、履歴からも自動的に除去する。
- **パス更新追従**:
  - `Ctrl + @` による読み取り専用モード切り替え（`rename_text_file`）でファイル名が変更されたとき、履歴上の旧パスを新パスへ更新する。
  - ファイル整理機能（`promptAndOrganizeExistingFiles`）でファイルが年/月フォルダへ移動されたとき、履歴上の旧パスを新パスへ一括更新する。

---

## 3. バックエンド設計（Rust）

### 3.1 新規モジュール: `src/recent_files.rs`
- **データ構造**:
  - `RecentFilesStore { version: u32, items: Vec<String> }`（定数 `MAX_RECENT_FILES: usize = 100`）
- **保存パス解決**:
  - `dirs::config_dir().join(APP_DIR_NAME).join("recent_files.json")`
- **パス正規化**:
  - Windows では `/` を `\` に統一し、小文字化して比較することで重複判定・置換対象一致を行う。
- **アトミック保存**:
  - `NamedTempFile::new_in(parent)` + `persist` により破損を防止。
- **主な関数**:
  - `load_recent_files` / `add_recent_file` / `remove_recent_file` / `replace_recent_file` / `replace_recent_files_batch` / `clear_recent_files`
- **ユニットテスト**:
  - 追加、重複時の先頭移動、大文字小文字違いの重複吸収、100件上限での切り詰め、個別削除、パス置換、一括置換、全クリア、破損 JSON 読み込み時のフォールバック。

### 3.2 `src/commands.rs` / `src/main.rs`
- `src/commands.rs` に以下の Tauri コマンドを追加:
  - `get_recent_files`
  - `add_recent_file`
  - `remove_recent_file`
  - `replace_recent_file`
  - `replace_recent_files_batch`
  - `clear_recent_files`
  - `check_file_exists`
- `src/main.rs` に `mod recent_files;` を追加し、`invoke_handler` へ上記コマンドを登録する。

---

## 4. フロントエンド設計（HTML / CSS / JS）

- **`src/frontend/index.html`**:
  - `#recentFilesDialog`（右端スライドインドック）を追加。
  - ヘッダー（タイトル）、フィルタ入力欄（`#recentFilesFilterInput`）、履歴リスト（`#recentFilesList`）、空状態表示（`#recentFilesEmpty`）、フッター（件数表示・`#clearRecentFilesBtn`）で構成。
- **`src/frontend/style.css`**:
  - `#settingsDialog` と `#recentFilesDialog` で右端スライドインドックのスタイルを統一。
  - フィルタ入力欄、履歴アイテム（ファイル名・親フォルダパスの省略表示・選択ハイライト・ホバー時 `×` ボタン）、フッターをダーク／ライト両テーマの CSS 変数で定義。
- **`src/frontend/js/state.js`**:
  - `elements` に `#recentFilesDialog` 関連の DOM キャッシュキーを追加。
- **`src/frontend/js/ui/recentFiles.js`（新規）**:
  - `toggleRecentFilesDialog` / `openRecentFilesDialog` / `closeRecentFilesDialog` / `isRecentFilesDialogOpen` / `setupRecentFilesDialog` を実装。
  - 開く際は設定ドックが展開中であれば閉じ、`savedEditorCursor` へエディタのカーソル位置を退避。閉じる際はエディタへフォーカスおよびカーソル位置を復帰。
  - `get_recent_files` で一覧を取得・描画し、フィルタ入力で即時絞り込み。
  - `↑` / `↓` / `Enter` / `Delete` / `Esc` キー操作、クリックでの存在確認＆オープン、存在しない場合の確認ダイアログ（削除確認）、個別削除、全クリアを実装。
- **`src/frontend/js/ui/settings.js`**:
  - `openSettingsDialog` 実行時に履歴ドックが開いていれば閉じる排他処理を追加。
- **`src/frontend/js/ui/shortcuts.js`**:
  - `Ctrl + Shift + O` で `toggleRecentFilesDialog()` を呼び出す（`e.repeat` 無視）。
  - 印刷ダイアログ表示中のブロックや `Esc` キーの優先順位との整合性を維持。
- **`src/frontend/js/core/fileSystem.js`**:
  - `openExistingFile`（既存タブ切替・新規オープン成功時）、`saveTabIfDirty`（初回 `create_and_save_file` 成功時）、`saveTabAs`（保存成功時）で `add_recent_file` を呼び出す。
  - `persistTabWithRecovery`（空ファイル自動削除 `delete_text_file` 成功時）で `remove_recent_file` を呼び出す。
  - `toggleTabReadOnly`（`rename_text_file` 成功時）で `replace_recent_file` を呼び出す。
  - `promptAndOrganizeExistingFiles`（`movedList` 発生時）で `replace_recent_files_batch` を呼び出す。
- **`src/frontend/js/main.js`**:
  - `setupUIEventListeners()` 内で `setupRecentFilesDialog()` を初期化する。
- **`src/frontend/i18n.js`**:
  - UI に表示するすべての日本語テキスト（タイトル、フィルタプレースホルダー、空状態メッセージ、クリアボタン、確認ダイアログ、エラー文言、ヘルプ項目など）を定義する（直接ハードコードしない）。
- **`src/frontend/help.html`**:
  - `Ctrl + Shift + O`（開いたファイルの履歴を開く）および履歴ドック内の操作ショートカットを追記する。

---

## 5. フェーズ2以降の進め方・ドキュメント更新

承認・作業開始指示を受領した後、以下の順序で進行する。

1. `master` ブランチから作業用ブランチ `feature/recent-files` を作成する。
2. `docs/wip/recent-files/` を `docs/recent-files/` へ移動し、`task.md` を作成してコミット＆プッシュする。
3. バージョン管理対象5ファイル（`Cargo.toml`、`package.json`、`tauri.conf.json`、`nsis/installer.nsi`、`docs/DEVELOPMENT.md`）を `2.24.0` に更新する。
4. `docs/spec.md`、`docs/SHORTCUTS.md`、`docs/USER_GUIDE.md` を最新版に更新する。
5. バックエンド・フロントエンドの実装および検証を行う。
6. `docs/recent-files/walkthrough.md` の作成および `docs/history.md` への追記を行い、コミット＆プッシュする。

---

## 6. 検証計画

- **自動テスト・ビルド確認**:
  - `cargo test`（Rust ユニットテスト全件パス）
  - `npm run build`（Vite フロントエンドビルド成功）
  - `cargo check` / `cargo build`（Tauri バックエンドビルド成功）
- **手動動作確認**:
  - `Ctrl + Shift + O` による右端スライドインドックの開閉、設定ドックとの排他動作
  - フィルタ検索によるインクリメンタル絞り込み
  - `↑` / `↓` / `Enter` / `Delete` / `Esc` のキーボード操作とエディタカーソル復帰
  - 最大100件の上限管理および重複オープン時の先頭移動
  - 個別削除（`×` ボタン / `Delete`）および「履歴をクリア」（確認ダイアログ付き）
  - 存在しないファイルを開こうとした際のエラー＋履歴削除確認ダイアログ
  - 空の自動作成ファイル削除時の履歴自動除去、`Ctrl + @` リネーム・ファイル整理時のパス追従
  - ダークテーマ・ライトテーマ双方での表示確認
