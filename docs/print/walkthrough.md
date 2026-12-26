# 印刷機能（v2.21.0）実装ウォークスルー

## 1. 実装概要
`Ctrl + P` で起動する左右二分割の印刷設定＆リアルタイムプレビュー画面、日常設定記憶（`config.json`）、および目的別プリセット（`<ホームフォルダ>\config\print\<名前>.json`）を実装しました。

### 主な機能
- **起動・排他制御**:
  - `Ctrl + P` で印刷ダイアログを起動（タブ0件または空ドキュメント時は起動せずステータス通知）。
  - ダイアログ表示中はエディタ側ショートカットをブロックし、`Esc` で閉じる。
- **左右二分割UI＆リアルタイムプレビュー**:
  - 左側に設定パネル、右側に用紙サイズ・向き・余白・ヘッダー／フッター・行番号・折り返しを即時反映するプレビュー領域（先頭最大20ページまで描画）を配置。
  - 下部に「エディタ設定を反映」「閉じる」「印刷...」ボタンを配置。
- **選択範囲印刷・行番号・スタイル**:
  - 印刷前のエディタ選択状態（マルチカーソル複数選択含む）に応じて選択範囲のみ／全文を自動判定し、上部バッジに表示。
  - 行番号 ON/OFF および選択範囲印刷時のモード（「エディタの行番号で印刷」／「1から新たに振り直す」）に対応。折り返し2行目以降は行番号空欄。
  - 印刷時は常に白背景・黒文字、紙幅に合わせて自動折り返し（不可視文字・インデントガイド・シンタックスハイライト色は非出力）。
  - フォント、文字サイズ（エディタの表示数値と一致させつつプレビュー・実印刷時は `0.75` 倍の実寸 `pt` で描画）、行間を変更可能。未インストールフォント指定時は `default` に安全フォールバック。
- **用紙・余白・ヘッダー／フッター**:
  - 用紙サイズ8種（`A4`, `A3`, `A5`, `B4-JIS`, `B5-JIS`, `B5-ISO`, `Letter`, `Legal`、すべて mm 寸法併記）と縦／横向きに対応。
  - ヘッダー／フッター入力時は本文との重なり・見切れ防止のため上下左右余白の最小値を自動で `12 mm` に制限。
  - ヘッダー・フッター各3欄（左・中央・右）に `▽` マクロメニュー（`&f`, `&n`, `&p`, `&a`, `&p / &a`, `&d`, `&t`）を実装し、カーソル位置へ挿入可能。
- **操作性・誤閉じ防止**:
  - 背景の暗い部分のクリックでは閉じない仕様とし、`[閉じる]` ボタン・右上 `✕` ボタン・`Esc` キーのみで閉じるよう制御。
  - マクロメニュー表示中の `Esc` はメニューのみを閉じ、印刷画面自体は閉じないよう制御。
  - 印刷実行後（OS印刷ダイアログ終了後）は印刷設定画面を自動で閉じ、エディタへフォーカスを復帰。
  - 「PDF として保存」時の初期ファイル名に、開いているタブのファイル名（拡張子なし）を自動設定。
  - 原因特定用として `closePrintDialog(reason)` に理由とスタックトレースを出力する `console.debug` ログを追加。
- **設定の記憶＆目的別プリセット**:
  - `□ 設定を記憶する` ON で「印刷...」を実行すると全印刷項目を `%APPDATA%\NoCapEdit\config.json` に保存（OFF で印刷すると解除、キャンセル時は変更しない）。
  - `<ホームフォルダ>\config\print\<プリセット名>.json` に全項目を保存・上書き・読み込み・削除可能（禁止文字・予約名・パストラバーサル・破損JSON対策済み）。

---

## 2. 変更ファイル一覧

### バージョン管理・ドキュメント
- `Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`（`2.21.0` へ更新）
- `docs/spec.md`, `docs/SHORTCUTS.md`, `docs/USER_GUIDE.md`, `docs/history.md`

### Rust バックエンド
- [src/settings.rs](file:///d:/antigravity/NoCapEdit/src/settings.rs) — `PrintSettings` 追加、サニタイズ、ユニットテスト追加
- [src/print_presets.rs](file:///d:/antigravity/NoCapEdit/src/print_presets.rs) — プリセット CRUD・ファイル名バリデーション・ユニットテスト
- [src/commands.rs](file:///d:/antigravity/NoCapEdit/src/commands.rs) — `list_print_presets` / `load_print_preset` / `save_print_preset` / `delete_print_preset` コマンド追加
- [src/main.rs](file:///d:/antigravity/NoCapEdit/src/main.rs) — モジュール登録・ハンドラ登録

### フロントエンド
- [src/frontend/i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js) — 印刷画面・プリセット・用紙サイズ・マクロ等の日本語辞書追加
- [src/frontend/js/state.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/state.js) — `printSettings` および関連 DOM 参照追加
- [src/frontend/js/core/settingsManager.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/core/settingsManager.js) — `print_settings` の保存対応
- [src/frontend/js/main.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/main.js) — `print_settings` 読み込みと `initPrintDialog()` 呼び出し
- [src/frontend/index.html](file:///d:/antigravity/NoCapEdit/src/frontend/index.html) — `#printDialog` および `#printSheetContainer` 追加
- [src/frontend/style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css) — 印刷モーダル・プレビュー・`@media print` スタイル追加
- [src/frontend/js/ui/printDialog.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/printDialog.js) — 印刷ダイアログ・プレビュー・プリセット・`window.print()` 制御
- [src/frontend/js/ui/shortcuts.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/shortcuts.js) — `Ctrl + P` 起動とモーダル表示中ショートカットブロック
- [src/frontend/help.html](file:///d:/antigravity/NoCapEdit/src/frontend/help.html) — `Ctrl + P`（印刷）追記

---

## 3. 検証結果（自動テスト・ビルド）
- `cargo test`: **25 passed; 0 failed**（`PrintSettings` デシリアライズ・範囲外クランプ・ヘッダー/フッター12mm下限・プリセットCRUD・禁止文字/予約名/破損JSONテストを含む）
- `npm.cmd run build`: エラーなしで完了（`src/dist/` ビルド成功）
- `cargo check`: エラーなしで完了

---

## 4. 実機でのご確認事項
`cargo tauri dev` 等でアプリを起動し、以下をご確認いただけますと幸いです（特に **Microsoft Print to PDF** での出力確認）：
1. `Ctrl + P` で左右二分割の印刷画面が開き、テーマ（Dark / Soft Dark / Light）に応じた表示になること
2. 用紙サイズ・向き・余白・ヘッダー／フッター（`▽` からのマクロ挿入、入力時の上/下余白 12mm 下限）がプレビューと PDF 出力の両方に反映されること
3. 選択範囲印刷（通常選択・マルチカーソル）と行番号モード（「エディタの行番号で印刷」／「1から新たに振り直す」）の動作
4. `□ 設定を記憶する` の ON/OFF による `config.json` への記憶・解除、および「エディタ設定を反映」ボタンの動作
5. 目的別プリセット（`<ホームフォルダ>\config\print\<名前>.json`）の保存・上書き確認・読み込み・削除
