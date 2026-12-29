# ウォークスルー: ファイル終端（`[EOF]`）マーカー表示機能 (`v2.23.0`)

## 1. 変更内容の要約
エディタのドキュメント終端に `[EOF]` マーカーを表示する機能を追加し、設定画面から ON/OFF（デフォルト: 有効）を切り替えられるようにしました。

### バックエンド (Rust)
- `src/settings.rs` / `src/commands.rs`:
  - `AppSettings` および `SettingsResponse` に `eof_marker: bool`（デフォルト値 `true`）を追加しました。
  - 既存の `config.json` に `eof_marker` キーが存在しない場合でも `true` へフォールバックするよう `#[serde(default = "default_eof_marker")]` を設定し、ユニットテスト `test_eof_marker_default_and_deserialize` を追加しました。

### フロントエンド (JS / HTML / CSS)
- `src/frontend/js/ui/codemirror.js`:
  - `EofWidget`、`eofMarkerPlugin`（`ViewPlugin`）、`eofMarkerCompartment`、`updateEofMarker` を実装しました。
  - `EofWidget` は外側ラッパー（行高・フォントサイズ継承）と内側テキスト（`0.68em`）の二層構造とし、さらに `fixedCursorLayer`（`measureTextCursorHeight` による範囲選択時のテキスト高さ基準）を導入することで、`[EOF]` 直前や大文字・小文字・日本語文字・空行・行間設定にかかわらず、カーソル高さが常に範囲選択と同じ一定の高さになるよう統一しました。
  - `doc.length === 0`（空ファイル）のときは `[EOF]` を描画せず、既存の「入力準備完了」プレースホルダーを維持します。1文字以上入力されると `doc.length` 位置に `[EOF]` を描画します。
  - `editorView.dom` の `.has-eof-marker` クラスと連動し、折り返し有効時は `--cm-line-pad-right: max(16px, 2.8em)` を適用して `[EOF]` の見切れを防ぎます。
- `src/frontend/style.css`:
  - Dark / Soft Dark（`rgba(90, 180, 230, 0.72)`）および Light（`rgba(0, 119, 182, 0.65)`）の各テーマ向けに `--eof-marker-color` を定義しました。
  - `.cm-eof-marker` に `font-size: 0.68em`、`user-select: none`、`pointer-events: none` を設定し、`.cm-lineWrapping .cm-eof-marker` でレイアウト幅を `0` にすることで、行末で `[EOF]` が単独折り返しされないようにしました。
- 設定画面・状態管理・多言語対応:
  - `src/frontend/i18n.js`、`src/frontend/index.html`、`src/frontend/js/state.js`、`src/frontend/js/core/settingsManager.js`、`src/frontend/js/ui/editor.js`、`src/frontend/js/ui/settings.js`、`src/frontend/js/ui/tabs.js`、`src/frontend/js/core/fileSystem.js`、`src/frontend/js/main.js` を更新し、設定の保存・即時反映・タブ切替／ファイル読み込み時の同期を実装しました。

## 2. ビルド・テスト結果
- **フロントエンドビルド (`npm.cmd run build`)**: 成功（175 modules transformed、`src/dist` 生成完了）
- **Rust ユニットテスト (`cargo test`)**: 成功（全 26 件パス、`test_eof_marker_default_and_deserialize` を含む）

## 3. 手動動作確認チェックリスト
アプリを起動して、以下の点をご確認ください。
- [ ] 新規タブ（0文字）で「入力準備完了」プレースホルダーが表示され、`[EOF]` が出ないこと
- [ ] 1文字入力で `[EOF]` が表示され、全削除して0文字に戻すと `[EOF]` が消えてプレースホルダーに戻ること
- [ ] 末尾改行あり／なしで `[EOF]` の表示位置（最後の空行の先頭／最終行テキストの直後）が正しいこと
- [ ] 折り返し有効時に行末ギリギリまで文字を入力しても `[EOF]` が単独で次行へ折り返されず、かつ見切れないこと
- [ ] `[EOF]` がステータスバーの文字数カウント・コピー・保存・印刷に影響しないこと
- [ ] 設定画面の「ファイル終端(EOF)の表示」で無効／有効を切り替えると即時反映され、再起動後も維持されること
- [ ] Dark / Soft Dark / Light の 3 テーマそれぞれで視認性が良好であること
