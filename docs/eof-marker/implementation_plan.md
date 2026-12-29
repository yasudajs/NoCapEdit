# 実装計画書: ファイル終端（`[EOF]`）マーカー表示機能

## 1. 機能概要
- エディタのドキュメント終端に `[EOF]` マーカーを表示する機能を追加する。
- 予定バージョン: `v2.22.1` → `v2.23.0`（新機能・設定項目追加のため MINOR アップ）。

## 2. 確定仕様
1. **表記**: `[EOF]`
2. **表示切り替え**:
   - 設定画面に専用の ON/OFF 設定「ファイル終端（EOF）の表示」を追加する。
   - デフォルト値: **有効（ON / `true`）**。
3. **見た目・サイズ・色**:
   - フォントサイズは表示フォントの約 2/3（`0.68em` 程度）とする。
   - 3テーマ（Dark / Soft Dark / Light）それぞれで見やすい落ち着いた水色〜青系の専用 CSS 変数 `--eof-marker-color` を定義する。
     - Dark / Soft Dark: `rgba(90, 180, 230, 0.72)`
     - Light: `rgba(0, 119, 182, 0.65)`
   - `user-select: none`、`pointer-events: none`、`aria-hidden="true"` を付与し、編集・選択・コピー・検索・印刷に影響させない。
4. **折り返し有効時の挙動**:
   - 既存の改行記号（`↵`）と同様、折り返し有効時に文字がちょうど行末（折り返し幅）に達しても `[EOF]` が単独で次行に折り返されないよう、`display: inline-block; width: 0; overflow: visible; white-space: nowrap;` を適用する。
   - `[EOF]` の文字列が右端でクリップされないよう、EOF 表示有効かつ折り返し有効時は `.cm-line` の右パディング（`--cm-line-pad-right`）を `max(16px, 2.8em)` に拡張する（EOF 表示無効時は既存の `max(16px, 1.2em)` を維持する）。
5. **文字数カウント**:
   - CodeMirror 6 の `Decoration.widget` で描画するため、`state.doc` のテキスト実体には含まれず、文字数カウント・行数・保存内容・印刷に一切カウント・混入されない。
6. **空ファイル（0文字）の扱い**:
   - `doc.length === 0` のときは `[EOF]` を描画せず、既存の「入力準備完了」プレースホルダー表示を維持する。
   - 1文字以上入力された時点で `[EOF]` を表示し、全削除して 0 文字に戻った場合は再び非表示になる。

## 3. 変更予定ファイル一覧と実装詳細

### バックエンド (Rust)
- `src/settings.rs`
  - `AppSettings` および `SettingsPayload` に `eof_marker: bool`（`#[serde(default = "default_eof_marker")]`、デフォルト `true`）を追加する。
  - ユニットテスト（デフォルト値が `true` であること、JSON から `eof_marker` 欠落時に `true` へフォールバックすること、`false` 指定時に `false` としてパースされること）を追加する。

### フロントエンド (JS / HTML / CSS)
- `src/frontend/js/ui/codemirror.js`
  - `eofMarkerCompartment = new Compartment()` を追加する。
  - `EofWidget extends WidgetType` と `eofMarkerPlugin`（`ViewPlugin`）を実装する（`doc.length === 0` なら描画なし、`doc.length > 0` かつ `doc.length` が `visibleRanges` 内なら `Decoration.widget({ widget: new EofWidget(), side: 1 })` を `doc.length` に配置）。
  - `getDefaultExtensions` / `initEditor` に `eofMarker` オプション（デフォルト `true`）を追加し、`updateEofMarker(enable)` をエクスポートする（`editorView.dom` への `.has-eof-marker` クラス切り替えも行う）。
  - `baseTheme` に `.cm-editor.has-eof-marker .cm-content.cm-lineWrapping .cm-line` 用の `--cm-line-pad-right: max(16px, 2.8em)` を追加する。
- `src/frontend/style.css`
  - `:root`、`body.light-theme`、`body.soft-dark-theme` に `--eof-marker-color` を定義する。
  - `.cm-eof-marker` および `.cm-lineWrapping .cm-eof-marker` のスタイルを定義する。
- `src/frontend/js/state.js`
  - `appState.eofMarker = true` および `elements.eofMarkerSelectModal = null` を追加する。
- `src/frontend/js/core/settingsManager.js`
  - `saveApplicationSettings` の送信ペイロードに `eof_marker: appState.eofMarker` を追加する。
- `src/frontend/js/ui/editor.js`
  - `applyEofMarker(enable)` を追加する。
- `src/frontend/js/ui/settings.js`
  - 設定ダイアログの初期値反映、Tab キーフォーカス循環リストへの追加、`saveSettings()` での保存・即時反映を追加する。
- `src/frontend/js/ui/tabs.js`
  - タブ生成時（`createTabState`）とタブ切替時に `appState.eofMarker` を反映する。
- `src/frontend/js/main.js`
  - DOM 要素キャッシュ、設定読み込み時の初期化（`settings.eof_marker !== undefined ? settings.eof_marker : true`）、`change` イベントリスナー登録を追加する。
- `src/frontend/index.html`
  - 設定画面の「不可視文字の表示」直下に `eofMarkerSelectModal` を追加する（`data-i18n` 属性付き）。
- `src/frontend/i18n.js`
  - `ui.tooltip.eofMarker` および `ui.dialog.settings.eofMarker`（`label`, `on`, `off`）を定義する（コーディング規約に従いハードコード禁止）。

### ドキュメント・バージョン管理（フェーズ2開始後に実施）
- バージョン番号 5 ファイル（`Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`）を `2.23.0` に更新する。
- `docs/spec.md` の更新、`docs/eof-marker/task.md` / `walkthrough.md` の作成、`docs/history.md` への追記を行う。

## 4. 検証計画
- **Rust ユニットテスト**: `cargo test` で `eof_marker` のデフォルト値 `true` と既存設定ファイルからの後方互換デシリアライズを確認する。
- **ビルド確認**: `npm run build` によるフロントエンドビルドおよび Tauri ビルド／起動を確認する。
- **手動動作確認チェックリスト**:
  - 新規タブ（0文字）でプレースホルダーが表示され、`[EOF]` が出ないこと
  - 1文字入力で `[EOF]` が表示され、全削除で消えてプレースホルダーに戻ること
  - 末尾改行あり／なしで `[EOF]` の表示位置が正しいこと
  - 折り返し有効時に行末ギリギリまで文字を入力しても `[EOF]` が単独で次行へ折り返されず、かつ見切れないこと
  - `[EOF]` が文字数カウント・コピー・保存・印刷に影響しないこと
  - 設定画面で OFF/ON を切り替えると即時反映され、再起動後も維持されること
  - Dark / Soft Dark / Light の3テーマそれぞれで視認性が良好なこと
