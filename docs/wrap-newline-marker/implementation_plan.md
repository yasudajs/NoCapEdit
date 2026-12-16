# 実装計画書: 行の折り返し有効時の改行記号単独折り返し防止

## 1. 概要・目的

- **背景・課題**:
  「行の折り返し」が有効（`.cm-lineWrapping`）かつ「不可視文字の表示」が有効な状態で、行末の文字がちょうどエディタの折り返し位置に到達すると、後ろに続く改行記号（`↵`）または段落内改行記号（`↓`）だけが次の視覚行へ単独で折り返され、不自然な空行のように見える現象が発生している。
- **目的**:
  「行の折り返し」有効時に、行末の改行記号（`↵`）および段落内改行記号（`↓`）が記号単独で次行へ折り返されないようにする。
- **対象バージョン**:
  `v2.18.0` → `v2.18.1`（PATCH：表示不具合・UX 改善）
- **対象記号**:
  - 通常改行マーク（`↵` / `.cm-invisible-newline`）
  - 段落内改行マーク（`↓` / `.cm-invisible-softbreak`）
- **作業ブランチ予定**:
  `fix/wrap-newline-marker`（`master` ブランチから分岐）

---

## 2. 原因分析

現在、`NewlineWidget`（`↵`）および `SoftBreakWidget`（`↓`）は `src/frontend/style.css` にて以下のように通常の横幅を持つインラインブロック要素として描画されている。

```css
.cm-invisible-newline,
.cm-invisible-softbreak {
    color: var(--invisible-char-color);
    user-select: none;
    pointer-events: none;
    margin-left: 2px;
    font-size: 0.85em;
    line-height: 1;
    display: inline-block;
    vertical-align: middle;
    opacity: 0.85;
}
```

そのため、`.cm-lineWrapping` による折り返し有効時、本文テキストだけで行の描画可能幅いっぱいに達すると、末尾に配置された記号の幅（記号本体＋ `margin-left: 2px`）が収まりきらず、記号だけが次の視覚行へ折り返されてしまう。

---

## 3. 設計・修正方針

### 3.1 折り返し有効時の改行記号の幅ゼロ化（`src/frontend/style.css`）

- `.cm-lineWrapping .cm-invisible-newline, .cm-lineWrapping .cm-invisible-softbreak` に対して以下を適用する。
  - `width: 0;`
  - `margin-left: 0;`
  - `padding: 0;`
  - `overflow: visible;`
  - `white-space: nowrap;`
  - `text-indent: 2px;`
- **狙い**:
  - レイアウト幅を `0px` にすることで、ブラウザの行折り返し計算に改行記号の幅が含まれなくなり、行末文字の直後に記号がそのまま描画されて単独折り返しが発生しなくなる。
  - `margin-left: 2px` の代わりに `text-indent: 2px` を用いることで、直前文字との 2px の視覚的余白を維持しつつ、CodeMirror の `coordsAtPos` 等の基準座標（要素の `left` 位置）への影響を防ぐ。
- **折り返し無効時**:
  - `.cm-lineWrapping` が付与されないため従来スタイルがそのまま適用され、横スクロール終端での見切れを防止する。

### 3.2 折り返し有効時の右余白確保と横スクロール抑止（`src/frontend/style.css`・`src/frontend/js/ui/codemirror.js`）

- `.cm-line` の右パディングを CSS 変数 `--cm-line-pad-right`（デフォルト `16px`）で制御するよう統一する（既存の `--cm-line-pad-left` と同様の設計）。
- `.cm-lineWrapping .cm-line` にて `--cm-line-pad-right: max(16px, 1.2em);` を設定する（**案A**）。
  - 不可視文字表示の ON/OFF を切り替えても本文の折り返し位置が一切ズレない。
  - 最小フォントサイズ（`8px`）から最大フォントサイズ（`72px`）まで、ズーム時にも `↵` / `↓` が右余白内に収まり見切れない。
- `.cm-content.cm-lineWrapping` に `overflow-x: clip;` を設定し、特殊な幅広グリフ等で右余白をわずかに超える場合でも不要な横スクロールバーが発生しないようにする。
- `src/frontend/js/ui/codemirror.js` の `baseTheme` における `.cm-line` の `padding` 定義も `--cm-line-pad-right` を参照するよう同期させる。

---

## 4. 変更対象ファイル一覧（フェーズ2）

### バージョン更新（5ファイル: `2.18.0` → `2.18.1` / `2.18.1.0`）
- `Cargo.toml`
- `package.json`
- `tauri.conf.json`
- `nsis/installer.nsi`
- `docs/DEVELOPMENT.md`

### 仕様書更新
- `docs/spec.md`
  - 不可視文字の改行マーク（`↵`）・段落内改行マーク（`↓`）仕様および行の折り返し仕様に、折り返し有効時は記号単独で折り返されない旨を追記する。

### ソースコード修正
- `src/frontend/style.css`
  - `--cm-line-pad-right` 導入、`.cm-lineWrapping .cm-line` の右余白確保、`.cm-content.cm-lineWrapping` の `overflow-x: clip`、`.cm-lineWrapping .cm-invisible-newline, .cm-lineWrapping .cm-invisible-softbreak` の幅ゼロ化スタイル追加。
- `src/frontend/js/ui/codemirror.js`
  - `baseTheme` 内の `.cm-line` パディング定義を `padding: "0 var(--cm-line-pad-right, 16px) 0 var(--cm-line-pad-left, 16px)"` へ同期。

### ドキュメント・履歴（実装・検証完了後）
- `docs/wrap-newline-marker/task.md`（作業進捗に応じて随時更新）
- `docs/wrap-newline-marker/walkthrough.md`
- `docs/history.md`（`Ver 2.18.1` の変更履歴を最上部に追記）

---

## 5. 検証計画

1. **ビルドチェック**
   - `npm run build`（フロントエンドビルド）がエラーなく完了すること。
   - `cargo check`（Rust バックエンド）がエラーなく通ること。
2. **動作確認（アプリ起動時）**
   - **単独折り返し防止**: 折り返し ON + 不可視文字 ON の状態で、全角・半角テキストが行幅ちょうどに達した行末の `↵` および `↓`（`Shift + Enter`）が次行へ落ちず、同じ行の右端に描画されること。
   - **追従動作**: 上記の状態から 1 文字追加した際、通常どおりその文字が次行へ折り返され、記号も末尾に追従すること。
   - **ズーム・行間追従**: フォントサイズ拡大（最大 `72px` 含む）・縮小、行間変更（`1.0` 〜 `3.0`）でも `↵` / `↓` が見切れず、縦位置がズレず、横スクロールバーが出ないこと。
   - **不可視文字 ON/OFF の整合**: `Alt + W` で不可視文字表示を ON/OFF しても本文の折り返し位置が変わらないこと。
   - **折り返し OFF 時の維持**: `Alt + Z` で折り返しを無効にした場合は、従来どおり横スクロール終端に `↵` / `↓` が見切れず表示されること。
   - **編集操作の安全性**: 空行、複数行にまたがる折り返し行、行末へのカーソル移動（`End` / 矢印キー）、テキスト選択、コピー＆ペースト、IME 入力に異常がないこと。
