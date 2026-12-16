# ウォークスルー: ファイル整理機能（v2.18.0）

## 1. 実装概要
ホームフォルダ直下にタイムスタンプ形式ファイル（`yyyymmdd_hhmmss.nctx`）が溜まり続ける問題を解消するため、ファイル整理機能（年/月フォルダへの自動振り分け＋既存ファイル一括整理＋空フォルダ自動削除）を実装しました。

---

## 2. 主な変更内容

### 2.1 バックエンド（Rust）
- **[settings.rs](file:///d:/antigravity/NoCapEdit/src/settings.rs)**:
  - `AppSettings` および `SettingsResponse` に `file_organization: bool` を追加。
  - 新規インストール（`AppSettings::default()`）では `true`（有効）、既存 `config.json` にキーが存在しない場合は後方互換のため `false`（無効）にフォールバックする設定を実装。
- **[commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs)**:
  - `create_and_save_file` に `file_organization: Option<bool>` を追加し、有効時かつ妥当なタイムスタンプ（月 `01`〜`12`）の場合に `<ホームフォルダ>/<yyyy>/<mm>/` サブフォルダを自動作成して保存するよう拡張。
  - `delete_text_file` に `home_folder: Option<PathBuf>` を追加し、削除対象ファイルがホームフォルダ配下にある場合、削除後に空となった親フォルダ（`mm` → `yyyy` の最大2階層）を自動削除（ホームフォルダ本体および外部フォルダは保護）。
  - `count_organizable_files` / `organize_existing_files` コマンドを新設。ホームフォルダ直下のタイムスタンプ形式ファイル（`yyyymmdd_hhmmss.nctx` および連番付き `_x` / `_xx`）を `<yyyy>/<mm>/` へ一括移動し、移動先同名衝突やエラー時は上書きせずスキップして `file_organize_skipped_<yyyymmdd_hhmmss>.txt` を出力。
- **[main.rs](file:///d:/antigravity/NoCapEdit/src/main.rs)**:
  - `count_organizable_files`, `organize_existing_files` を `tauri::generate_handler!` に登録。

### 2.2 フロントエンド（HTML / JS / i18n）
- **[index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html)** / **[state.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/state.js)** / **[i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js)**:
  - 設定ドックに「ファイル整理」セレクトボックス（`有効（年/月フォルダに整理）` / `無効（ホームフォルダ直下）`）を追加。
  - テーマ対応の確認モーダルダイアログ（`#confirmDialog`）を追加し、すべての文言を `i18n.js` に定義。
- **[dialogs.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/dialogs.js)**:
  - `showConfirmDialog` を実装（`Enter` / `Escape` / `Tab` フォーカストラップ対応）。
- **[settingsManager.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/settingsManager.js)** / **[settings.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/settings.js)** / **[main.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/main.js)**:
  - 設定の読み込み・保存・Tab ナビゲーションに対応。
  - 「無効 → 有効」切替時、または「有効」状態でホームフォルダを変更した際に `promptAndOrganizeExistingFiles` を実行するよう連携。
- **[fileSystem.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/fileSystem.js)**:
  - 新規作成時の `fileOrganization` 連携、空ファイル削除時の `homeFolder` 連携を追加。
  - `promptAndOrganizeExistingFiles` にて、対象ファイル数チェック → 確認ダイアログ表示 → 未保存タブ事前保存 → 一括移動 → 開いているタブの `filePath` 自動追従 → 結果通知を実装。

### 2.3 ドキュメント・バージョン管理
- バージョン管理 5ファイル（`Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`）を `2.18.0` へ更新。
- [docs/spec.md](file:///d:/antigravity/NoCapEdit/docs/spec.md) を最新仕様に更新。

---

## 3. 自動テスト・ビルド検証結果

| 検証項目 | コマンド | 結果 |
|---|---|---|
| フロントエンドビルド | `npm.cmd run build` | 成功（`src/dist/` 生成完了、172 modules transformed） |
| Rust ユニットテスト | `cargo test` | **14 passed, 0 failed** |

### 追加した主なユニットテスト
- `settings::tests::test_file_organization_default_and_deserialize`: 新規デフォルト `true` / 既存JSONキー欠落時 `false` / 明示指定値の確認
- `commands::tests::test_resolve_target_dir`: 有効時 `home/yyyy/mm`、無効時・不正月時の直下フォールバック確認
- `commands::tests::test_count_organizable_files`: 対象ファイル（連番付き含む）と対象外ファイル（任意名・不正月・別拡張子・サブフォルダ内）の判定確認
- `commands::tests::test_organize_existing_files_success_and_conflict`: 正常移動時のログ未作成、同名衝突時の非上書きスキップ＆スキップログ出力確認
- `commands::tests::test_cleanup_empty_parent_dirs_and_guards`: 空 `mm`・`yyyy` 削除、他ファイル/他月残存時の保護、ホームフォルダ本体および外部パスの保護確認

---

## 4. 手動確認のポイント（UI動作確認用）
1. 設定ドック（`Ctrl+,`）で「ファイル整理」を切り替え、新規保存ファイルが `<ホームフォルダ>/<yyyy>/<mm>/` に作成されること。
2. 既存タイムスタンプファイルが直下にある状態で「無効 → 有効」へ切り替えた際、確認ダイアログが表示され、「整理する」で移動および開いているタブのパス追従が行われること。
3. 空の自動生成ファイルを閉じた際、空になった `mm` / `yyyy` フォルダが自動削除され、ホームフォルダ自体は残ること。
4. 移動先に同名ファイルがある場合、上書きされずスキップされ、`file_organize_skipped_<yyyymmdd_hhmmss>.txt` がホームフォルダ直下に出力されること。
