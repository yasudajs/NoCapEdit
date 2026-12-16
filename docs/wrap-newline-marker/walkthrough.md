# ウォークスルー: 行の折り返し有効時の改行記号単独折り返し防止 (v2.18.1)

## 1. 変更概要

「行の折り返し」が有効（`.cm-lineWrapping`）かつ「不可視文字の表示」が有効な状態で、行末文字がちょうど折り返し位置に到達した際、改行記号（`↵`）や段落内改行記号（`↓`）だけが次行へ単独で折り返されて空行のように見える不具合を修正しました。

### 実装した改善内容
1. **折り返し有効時の改行記号・段落内改行記号の幅ゼロ化**（[style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css#L615-L624)）
   - `.cm-lineWrapping .cm-invisible-newline, .cm-lineWrapping .cm-invisible-softbreak` に `width: 0; margin-left: 0; padding: 0; overflow: visible; white-space: nowrap; text-indent: 2px;` を設定しました。
   - 記号のレイアウト幅を `0` にすることで、行末文字がちょうど折り返し境界に達しても記号単独で次行へ折り返されず、行末文字の直後に描画されます。
   - 折り返し無効時は従来どおり通常幅で描画されるため、横スクロール終端での見切れも発生しません。
2. **折り返し有効時の右余白確保（案A）と横スクロール抑止**（[style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css#L710-L721) / [codemirror.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/codemirror.js#L1288-L1297)）
   - `.cm-line` の右パディングを CSS 変数 `--cm-line-pad-right`（デフォルト `16px`）で制御し、折り返し有効時は `--cm-line-pad-right: max(16px, 1.2em)` を適用しました。これにより、最小〜最大フォントサイズ（`8px`〜`72px`）のズーム時でも `↵` / `↓` が見切れず、不可視文字 ON/OFF（`Alt + W`）の切り替えでも本文の折り返し位置がズレません。
   - `.cm-content.cm-lineWrapping` に `overflow-x: clip` を設定し、不要な横スクロールバーの発生を抑止しました。

---

## 2. 変更ファイル一覧

- **ソースコード**:
  - `src/frontend/style.css`
  - `src/frontend/js/ui/codemirror.js`
- **仕様書**:
  - `docs/spec.md`
- **バージョン管理（`2.18.0` → `2.18.1`）**:
  - `Cargo.toml`
  - `Cargo.lock`
  - `package.json`
  - `tauri.conf.json`
  - `nsis/installer.nsi`
  - `docs/DEVELOPMENT.md`
- **ドキュメント・履歴**:
  - `docs/history.md`
  - `docs/wrap-newline-marker/implementation_plan.md`
  - `docs/wrap-newline-marker/task.md`
  - `docs/wrap-newline-marker/walkthrough.md`

---

## 3. ビルド確認結果

- `npm.cmd run build`（Vite 本番ビルド）: 終了コード `0`（172 modules transformed、正常完了）
- `cargo check`（Rust バックエンド）: 終了コード `0`（`NoCapEdit v2.18.1` コンパイルチェック正常完了）

---

## 4. 実機でのご確認ポイント

アプリを起動（`cargo tauri dev` 等）のうえ、以下の点をご確認ください。

1. **折り返し境界での単独折り返し防止**:
   - 折り返し ON・不可視文字 ON の状態で、全角・半角テキストが行幅ちょうどに達した行末の `↵`（通常改行）および `↓`（`Shift + Enter` 段落内改行）が次行へ落ちず、同じ行の右端に描画されること。
2. **文字追加時の追従**:
   - 上記の状態から 1 文字追加した際、通常どおりその文字が次行へ折り返され、記号も末尾に追従すること。
3. **ズーム・行間変更・不可視文字切替**:
   - フォントサイズ拡大（最大 `72px` 含む）・縮小や行間変更でも記号が見切れず、横スクロールバーが出ないこと。
   - `Alt + W` で不可視文字を ON/OFF しても本文の折り返し位置が変わらないこと。
4. **折り返し OFF 時の維持**:
   - `Alt + Z` で折り返しを OFF にした際は、従来どおり横スクロール終端に `↵` / `↓` が見切れず表示されること。
