# タスクリスト: 段落内改行（`↓` / `Shift+Enter`）および Word / WordPress クリップボード連携

- [x] 作業用ブランチ（`feat/soft-line-break`）を作成し、`implementation_plan.md` を `docs/soft-line-break/` へ移動
- [x] バージョン番号管理 5 ファイルを `2.16.0` に更新
- [x] `docs/spec.md` を最新版（v2.16.0 仕様）に更新
- [ ] `src/frontend/js/utils/softBreakClipboard.js` の実装（HTML ↔ 内部テキスト変換）
- [ ] `src/frontend/js/ui/codemirror.js` の実装（`Shift+Enter`・`↓` 描画・カーソル/削除制御・クリップボード連携・文字数カウント）
- [ ] `src/frontend/style.css` の更新（`.cm-invisible-softbreak`）
- [ ] `src/frontend/help.html` / `src/frontend/i18n.js` / `docs/SHORTCUTS.md` の更新
- [ ] ビルド確認・単体変換ロジック検証
- [ ] `docs/soft-line-break/walkthrough.md` 作成および `docs/history.md` 更新
