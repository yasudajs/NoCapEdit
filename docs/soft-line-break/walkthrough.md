# ウォークスルー: 段落内改行（`↓` / `Shift+Enter`）および Word / WordPress クリップボード連携（Ver 2.16.0）

## 1. 実装概要

Word からのテキストコピー時に通常改行（`↵`）と段落内改行（`↓`）を区別して取り込み、さらに WordPress 等への貼り付け時にも通常改行＝段落変更（`<p>`）、`Shift + Enter`＝段落内改行（`<br>`）としてそのまま機能するよう対応しました。

---

## 2. 主な変更内容

### 2.1 クリップボード HTML ↔ 内部テキスト変換ユーティリティ
- **[softBreakClipboard.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/utils/softBreakClipboard.js)**（新規作成）
  - **コピー / カット出力（`serializeToClipboardHtml`, `stripSoftBreakMarkers`）**:
    - 改行を含むテキストをコピー / カットする際、`text/plain` には内部マーカー `U+000B` を除いたクリーンなテキストを書き込み、同時に `text/html` へ通常改行＝`<p>...</p>`、段落内改行＝`<br>` に変換した HTML（`data-nocapedit-softbreak="true"` 付き）を設定します。
    - 改行を含まない単一行のコピーでは HTML 段落ラップを行わず、単語コピー等の貼り付けを阻害しません。
  - **ペースト取り込み（`shouldParseClipboardHtml`, `parseClipboardHtmlToText`, `normalizePlainTextSoftBreaks`）**:
    - Word 由来 HTML（`MsoNormal` / `urn:schemas-microsoft-com:office:word` 等）、NoCapEdit 由来 HTML、一般のリッチテキストの `<p>` / `<br>` 構造を解析し、段落区切りを `\n`、`<br>` を `\u000B\n` に変換します（Word 特有の `<o:p>&nbsp;</o:p>` や空段落のセンチネル `<br>` も考慮）。
    - `<pre>` 等のコードエディタ由来の HTML はプレーンテキスト優先として誤変換を防止します。
    - プレーンテキスト内の単独 `U+000B` や `U+2028`（Line Separator）も `\u000B\n` に正規化します。

### 2.2 エディタ入力・描画・カーソル・削除制御
- **[codemirror.js](file:///d:/antigravity/NoCapEdit/src/frontend/js/ui/codemirror.js)**
  - **`Shift + Enter` コマンド（`customInsertSoftBreak`）**: 行末に `U+000B` + 改行を挿入（IME 変換中は無効。自動インデント有効時は前行の行頭空白を引き継ぎ）。
  - **不可視文字表示 ON/OFF 時の描画（`invisibleCharactersPlugin`, `hiddenSoftBreakPlugin`）**:
    - ON（`Alt + W`）時は段落内改行の行末に `↓`（`SoftBreakWidget`）を表示し、重複する `↵` は非表示にします。
    - OFF 時も `hiddenSoftBreakPlugin` により `U+000B` を幅ゼロの空要素（`.cm-softbreak-hidden`）に置換し、豆腐文字や余分な空白が出ないよう制御します。
  - **カーソル・削除制御（`softBreakCursorFilter`, `customBackspaceSoftBreak`, `customDeleteSoftBreak`）**:
    - 行末の `U+000B` の直後に単一カーソルが入り込まないよう `TransactionFilter` で補正し、矢印キーやクリック操作を通常の改行と同等に保ちます。
    - `Backspace` / `Delete` で `\u000B\n` を 1 回で一括削除できます。
  - **文字数カウント・選択文字列取得（`getCursorMetrics`, `getSelectionText`）**:
    - ステータスバーの文字数カウントおよび検索ボックス自動採用用の選択文字列取得から内部マーカー `U+000B` を除外しました。

### 2.3 スタイル・ヘルプ・ドキュメント・バージョン更新
- **[style.css](file:///d:/antigravity/NoCapEdit/src/frontend/style.css)**: `.cm-invisible-softbreak` および `.cm-softbreak-hidden` スタイルを追加。
- **[help.html](file:///d:/antigravity/NoCapEdit/src/frontend/help.html)**, **[i18n.js](file:///d:/antigravity/NoCapEdit/src/frontend/i18n.js)**, **[SHORTCUTS.md](file:///d:/antigravity/NoCapEdit/docs/SHORTCUTS.md)**: `Shift + Enter`（段落内改行）の記載を追加。
- **[spec.md](file:///d:/antigravity/NoCapEdit/docs/spec.md)**: `v2.16.0` 仕様として段落内改行・不可視文字表示・クリップボード連携仕様を追記。
- **バージョン管理 5 ファイル**（`Cargo.toml`, `package.json`, `tauri.conf.json`, `nsis/installer.nsi`, `docs/DEVELOPMENT.md`）: `2.16.0` へ更新。

---

## 3. 検証結果

- **フロントエンドビルド（`npm.cmd run build`）**: 成功（172 modules transformed、エラーなし）。
- **変換ロジック単体テスト（Node.js）**: `stripSoftBreakMarkers` / `normalizePlainTextSoftBreaks` / `serializeToClipboardHtml` / `shouldParseClipboardHtml` / `parseClipboardHtmlToText`（Word HTML 解析および NoCapEdit HTML ラウンドトリップ含む）の全アサーションがパス（`ALL_SOFT_BREAK_CLIPBOARD_TESTS_PASSED`）。

---

## 4. アプリ実機でのご確認ポイント

実機アプリを起動して、以下をご確認いただけますと幸いです。
1. `Alt + W` で不可視文字表示を ON にし、`Enter` で `↵`、`Shift + Enter` で `↓` が表示されること（OFF にすると両方消えて通常の改行と同じ見た目になること）。
2. `↓` の行末でのカーソル移動（`←`/`→`/`End`/クリック）や `Backspace`/`Delete` が自然に動作すること、および文字数カウントに余分な 1 文字が増えないこと。
3. `.txt` で保存してタブを閉じ、再度開いたときも `↵` と `↓` の区別が維持されること。
4. Word から通常改行と `Shift + Enter` を含む文章をコピーして NoCapEdit に貼り付けた際、`↵` と `↓` が区別されること。
5. NoCapEdit から WordPress（ブロックエディタ等）にコピー＆ペーストした際、通常改行が段落変更、段落内改行が `<br>` になること（また、メモ帳等へ貼った際に制御文字が残らないこと）。
