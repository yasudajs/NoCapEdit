# 検索マッチの方向キー移動対応・ヘルプ表記修正 実装計画書

## 1. 概要・対象バージョン

- **機能名**: 検索マッチの方向キー（`↑` / `↓`）移動対応およびヘルプ表記修正
- **対象バージョン**: `v2.24.0` → `v2.24.1`（UX 改善・ヘルプ表記修正のため PATCH バージョンアップ）
- **作業ブランチ名（予定）**: `fix/find-arrow-navigation`

---

## 2. 仕様

### 2.1 検索入力欄（`#findInput`）での方向キー移動
- `ArrowDown`（修飾キーなし、かつ `!e.isComposing`）:
  - `e.preventDefault()` を実行し、次のマッチへ移動（`findNext()`）する。
- `ArrowUp`（修飾キーなし、かつ `!e.isComposing`）:
  - `e.preventDefault()` を実行し、前のマッチへ移動（`findPrev()`）する。
- **IME 入力・変換中の安全ガード**:
  - 日本語 IME の変換候補選択で `↑` / `↓` や確定の `Enter` を押した際に誤って検索移動が発火しないよう、`!e.isComposing` ガードを適用する（既存の `Enter` 処理にも `!e.isComposing` を付与する）。
- **置換入力欄（`#replaceInput`）での方向キー移動**:
  - 検索入力欄と同様に、`ArrowDown`（修飾キーなし、かつ `!e.isComposing`）で次のマッチへ移動（`findNext()`）、`ArrowUp`（修飾キーなし、かつ `!e.isComposing`）で前のマッチへ移動（`findPrev()`）する。

### 2.2 ヘルプ画面・ショートカット一覧・ツールチップの表記統一
- **`src/frontend/help.html`**:
  - 「次のマッチへ移動」のキー表記を `Enter / ▼` → `Enter / [↓]` に変更する。
  - 「前のマッチへ移動」のキー表記を `Shift + Enter / ▲` → `Shift + Enter / [↑]` に変更する。
- **`src/frontend/i18n.js`**:
  - `ui.find.prev`: `"前を検索 (Shift+Enter / ↑)"`
  - `ui.find.next`: `"次を検索 (Enter / ↓)"`
- **`src/frontend/index.html`**:
  - `#findPrevBtn` / `#findNextBtn` の初期 `title` 属性も上記に合わせて同期する。
- **`docs/SHORTCUTS.md` / `docs/spec.md`**:
  - 検索バーで `↓` / `↑` キーによるマッチ移動に対応した旨を追記・反映する。

---

## 3. 変更対象ファイル一覧

- バージョン番号更新（5ファイル → `2.24.1` / `2.24.1.0`）:
  - `Cargo.toml`
  - `package.json`
  - `tauri.conf.json`
  - `nsis/installer.nsi`
  - `docs/DEVELOPMENT.md`
- 実装・UI・多言語ファイル:
  - `src/frontend/js/ui/findReplace.js`
  - `src/frontend/help.html`
  - `src/frontend/index.html`
  - `src/frontend/i18n.js`
- ドキュメント:
  - `docs/spec.md`
  - `docs/SHORTCUTS.md`
  - `docs/history.md`

---

## 4. 検証計画

- **ビルド確認**:
  - `npm.cmd run build`（Vite フロントエンドビルド成功）
  - `cargo check`（Tauri バックエンドのコンパイル確認）
- **手動動作確認**:
  - 検索バー（`Ctrl + F` / `Ctrl + H`）の検索入力欄で `↓` / `↑` キーにより次・前のマッチへ移動できること。
  - 検索入力欄で IME 変換中に `↓` / `↑` や `Enter` を押しても誤ってマッチ移動せず、通常通り変換候補選択・確定ができること。
  - ヘルプ画面（`F1`）の検索・置換セクションが `Enter / [↓]`、`Shift + Enter / [↑]` と表示されていること。
  - 検索バーの `▲` / `▼` ボタンのツールチップが新しい表記になっていること。
