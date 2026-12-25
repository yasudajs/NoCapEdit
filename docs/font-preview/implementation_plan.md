# 実装計画書: フォントプレビュー＆検索対応カスタムドロップダウン

- **対象バージョン**: `v2.20.0`（現行 `v2.19.1` からの機能追加のため MINOR インクリメント）
- **ステータス**: 計画作成完了（レビュー待ち）

---

## 1. 概要・目的

Windows の WebView2 環境では標準の `<select>` / `<option>` 要素に対する `font-family` スタイル指定が OS ネイティブ描画により無視されるため、設定ドックのフォント選択リストを自作のカスタムドロップダウン（`fontPicker`）へ刷新する。

これにより、以下の体験を実現する。
1. **フォントプレビュー表示**: リスト内の各フォント名を、そのフォント自身の書体で描画して比較・選択できるようにする。
2. **日本語フォント名表示**: 日本語名を持つフォント（例: `ＭＳ 明朝`、`BIZ UDPゴシック`）は日本語名で分かりやすく表示し、既存の設定ファイル（`settings.json`）との互換性はそのまま維持する。
3. **日英両対応インクリメンタル検索**: ポップアップ先頭に検索欄を配置し、日本語名・英語名のどちらのキーワードでも即座に絞り込めるようにする。
4. **軽快な動作**: ホバー時のリアルタイム適用は行わず確定時のみ適用とし、リスト描画も画面内に見えている項目のみ遅延で `font-family` を適用する。

---

## 2. 合意した仕様

| 項目 | 仕様内容 |
|---|---|
| **UI 方式** | 自作カスタムドロップダウン（独立モジュール `src/frontend/js/ui/fontPicker.js` として新規作成） |
| **リスト項目の表示** | フォント名そのものを対象フォントで表示するシンプルな1行スタイル（選択中項目にチェックマーク `✓` 表示）。記号フォント（`Wingdings` / `Webdings` 等）対策として、ホバー時に通常フォントで読める `title` ツールチップ（`display_name` / `family`）を付与 |
| **日本語名表示と互換性** | 日本語名を持つシステムフォントは日本語名（`display_name`）で表示。設定保存値（`font_family`）および CSS 適用用の基準ファミリ名（`family`）は従来通り維持して後方互換性を確保 |
| **検索・絞り込み** | ポップアップ 1行目（上部固定）に検索欄を配置。`display_name` と `family` の両方に対する大文字・小文字を区別しない部分一致でリアルタイム絞り込み。「デフォルト (Monospace)」「等幅フォント」「その他のフォント」のグループ見出しを維持し、該当 0件のグループは非表示、全件 0件時は「該当するフォントがありません」を表示 |
| **ポップアップ配置・幅** | トリガーボタンは設定ドックの現行幅（`max-width: 180px` 相当）を維持し、展開するポップアップは `280px〜320px` 程度の見やすい幅で表示。設定ドックのスクロール領域でクリップされないよう `position: fixed`（`z-index: 1100` 等）＋ `getBoundingClientRect()` で位置計算し、画面下端からはみ出す場合は上方向展開または `max-height` を調整 |
| **フォーカス・キーボード操作** | ポップアップ展開直後に検索欄へ自動フォーカス。`↓` / `↑` で候補ハイライト移動、`Enter` またはクリックで確定・適用、`Esc` でポップアップのみ閉じる（設定ドックは閉じずトリガーボタンへフォーカスを戻す）。枠外クリック・設定ドッククローズ・ウィンドウリサイズ・設定ドック内スクロール時にも閉じる |
| **パフォーマンス** | ホバー／上下キー移動時のエディタリアルタイム適用は行わず、確定時のみ `applyFontFamily()` と `saveSettings()` を実行。`IntersectionObserver` により表示領域（viewport）に入った項目のみ `font-family` を遅延適用 |

---

## 3. 変更対象ファイルと設計詳細

### 3.1 バックエンド (Rust)

#### `src/commands.rs`
- **`SystemFontInfo` の拡張**:
  - `display_name: String` フィールドを追加する（既存の `family: String`, `is_monospace: bool` は維持）。
- **`get_system_fonts()` の改善**:
  - `face.families`（`(String, fontdb::Language)` のリスト）から日本語名（`fontdb::Language::Japanese_Japan` 等の日本語言語定数）を優先探索し、`display_name` に設定する。日本語名が存在しない場合は `family` と同じ値を設定する。
  - 同一 `family` の重複排除（`dedup_by`）の前に、複数フェイス間で日本語名や `is_monospace` 情報が欠落しないよう適切に集約・マージする。
  - 一覧のソートは `display_name` の大文字・小文字を区別しない昇順（同値時は `family` 順）とする。
- **ユニットテストの追加**:
  - 日本語名抽出、英語名フォールバック、同一 `family` 集約・重複排除を検証するテストを追加する。

---

### 3.2 フロントエンド (HTML / CSS / JS / i18n)

#### `src/frontend/index.html`
- `<select id="fontFamilySelectModal" ...>` をカスタムドロップダウンのトリガーボタン（例: `<button type="button" id="fontFamilyTrigger" class="font-picker-trigger" ...>`）へ置き換える。
- ポップアップ本体（`#fontPickerPopup`、上部検索欄 `#fontPickerSearch`、リストコンテナ `#fontPickerList`）を、設定ドックの `overflow` にクリップされない位置（`body` 直下など）に配置する。

#### `src/frontend/i18n.js`
- 新規に追加する UI 文字列をすべて `i18n.js` に定義し、`t(...)` 経由で参照する。
  - 例: `settings.font.searchPlaceholder`（「フォント名を検索...」）、`settings.font.noResults`（「該当するフォントがありません」）など。

#### `src/frontend/js/state.js`
- `appState` に読み込んだシステムフォント一覧を保持する `systemFonts: []` を追加する。
- `elements` および `initElements()` を更新し、トリガーボタン・ポップアップ・検索欄・リスト要素を登録する（旧 `fontFamilySelectModal` の参照を整理）。

#### `src/frontend/js/ui/fontPicker.js`（新規作成）
- カスタムドロップダウンの全制御をカプセル化するモジュールを作成する。
  - **初期化・遅延読み込み**: 初回オープン時に `loadSystemFonts()` を呼び出し、読み込み中はトリガー／リスト内にローディング状態を表示し、取得完了後に一覧を展開する。
  - **位置計算・開閉**: `getBoundingClientRect()` を用いてトリガー基準で `position: fixed` の座標・最大高さを算出し、画面外へのはみ出しを防ぐ。枠外クリック・リサイズ・設定ドックスクロール時にクローズする。
  - **検索・グループ描画**: 検索入力に応じて `display_name` と `family` の両方を大文字・小文字無視で部分一致フィルタし、「デフォルト」「等幅フォント」「その他のフォント」グループを再描画する（該当 0件グループは非表示、全体 0件時はメッセージ表示）。
  - **遅延フォントプレビュー**: `IntersectionObserver` を使用し、リスト内の表示領域に入った項目のみ `style.fontFamily` を適用する。CSS 指定時は `"${font.family}", "${font.display_name}", sans-serif` のように安全にクォート（エスケープ）し、英語名・日本語名のいずれでも WebView2 が確実に書体を解決できるようにする。
  - **キーボード操作**: 検索欄にフォーカスしたまま `ArrowDown` / `ArrowUp` で候補のハイライト移動（スクロール追従）、`Enter` で確定、`Escape` でポップアップのみ閉じてトリガーへフォーカス復帰。

#### `src/frontend/js/ui/theme.js`
- `loadSystemFonts()` の責務を「`<select>` への DOM 構築」から「`invoke('get_system_fonts')` の結果を `appState.systemFonts` にキャッシュし、`fontPicker` の表示を更新する」処理へ変更する。
- `applyFontFamily()` は従来通り `appState.fontFamily` を `--editor-font-family` に適用し、ルーラー同期を維持する。

#### `src/frontend/js/ui/settings.js`
- `setupSettingsNavigation()` の `Tab` フォーカストラップ対象リストを `fontFamilySelectModal` から新しいトリガーボタンへ更新する。
- `Escape` キー処理において、フォントピッカーが開いている場合はピッカーのみを閉じ、設定ドック自体は閉じないよう制御する。
- `closeSettingsDialog()` 実行時にフォントピッカーも確実に閉じる。
- `onFontFamilyChange(newFamily)` が文字列（またはイベント）を受け取って `appState.fontFamily` 更新、`applyFontFamily()`、`saveSettings()` を実行できるよう整理する。

#### `src/frontend/js/main.js`
- 初期化時に `initFontPicker()` を呼び出し、保存済みの `appState.fontFamily` をトリガーボタンに表示する（システムフォント読み込み後は該当する `display_name` があれば表示名も更新する）。

#### `src/frontend/style.css`
- `.font-picker-trigger`、`.font-picker-popup`、`.font-picker-search`、`.font-picker-list`、`.font-picker-group-label`、`.font-picker-option`（通常・ホバー・キーボードアクティブ・選択中 `✓`）のスタイルを定義する。
- ダーク / ソフトダーク / ライトの全3テーマの CSS 変数（`--bg-primary`, `--bg-secondary`, `--bg-tertiary`, `--text-primary`, `--text-secondary`, `--border`, `--accent` 等）に準拠させる。

---

### 3.3 バージョン・ドキュメント更新（フェーズ2実施対象）

作業開始の指示を受けた後、実装に先立ってまたは一連のフェーズ2作業として以下を更新する。
- **バージョン管理 5ファイル**を `2.20.0` に更新:
  - `Cargo.toml`
  - `package.json`
  - `tauri.conf.json`
  - `nsis/installer.nsi`
  - `docs/DEVELOPMENT.md`
- **`docs/spec.md`**: フォント選択 UI・日本語名表示・検索仕様を最新化。
- **作業用ドキュメント**: `docs/font-preview/task.md`、`docs/font-preview/walkthrough.md`、および `docs/history.md` への変更履歴追記。

---

## 4. 検証計画

### 4.1 自動テスト・ビルド確認
- `cargo test`: Rust ユニットテスト（`get_system_fonts` の日本語名抽出・フォールバック・重複排除ロジックを含む）がすべてパスすること。
- `npm run build`（および Tauri ビルド/起動確認）: エラーなくビルドできること。

### 4.2 手動動作確認チェックリスト
1. **展開・フォーカス**: 設定ドックのフォントボタンをクリックすると、初回ロード後にポップアップが開き、検索欄へ自動フォーカスされること。
2. **プレビュー表示**: 日本語フォントが日本語名＋該当フォントでプレビュー表示され、英字フォントも該当フォントでプレビュー表示されること。記号フォントではホバーツールチップで名前を確認できること。
3. **日英両言語検索**: 検索欄に日本語（例: `明朝`, `ゴシック`）および英語（例: `Mincho`, `Consolas`, `BIZ`）を入力してどちらも絞り込めること。該当 0件のグループ見出しが非表示になり、全件 0件時にメッセージが出ること。
4. **キーボード操作・フォーカス制御**: `↑` / `↓` で候補移動、`Enter` で確定、`Esc` でポップアップのみ閉じて設定ドックは閉じないこと。枠外クリックや設定ドックの `Tab` 循環も正常に動作すること。
5. **設定反映・互換性**: 選択確定でエディタに即時反映・保存され、アプリ再起動後も設定が維持されること（既存の `settings.json` をそのまま読み込めること）。
6. **テーマ対応・軽快さ**: ダーク・ソフトダーク・ライトの 3テーマで視認性に問題がなく、多数のフォントがあっても開閉やスクロールが軽快であること。
