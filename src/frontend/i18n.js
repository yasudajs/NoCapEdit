// 将来の多言語化（i18n）に向けた準備用ファイル
// UI上で表示する日本語テキストをここに集約し、main.jsからは t('キー名') で呼び出すようにする。

const DICT = {
    ja: {
        // 例: エラーメッセージなど、新しく追加する文字列をここに追記していく
        folder: {
            delete: {
                error: {
                    not_empty: {
                        title: "フォルダ削除エラー",
                        msg: "このフォルダは空ではないため削除できません。\nエクスプローラでフォルダを開いて中身を確認しますか？"
                    }
                }
            }
        },
        main: {
            error: {
                exitFailed: "終了処理失敗",
                initFailed: "初期化エラー: {error}"
            }
        },
        ruler: {
            marker: {
                tooltip: "{col}桁目マーカー (ドラッグで移動、クリックで削除)",
                maxReached: "マーカーの上限（{max}個）に達しています"
            }
        },
        settings: {
            folder: {
                hint: {
                    missing: "保存先フォルダが見つからないため、再設定してください",
                    default: "ここにファイルが保存されます"
                }
            },
            alert: {
                home: {
                    folder: {
                        required: "ホームフォルダを指定してください"
                    }
                }
            },
            font: {
                loading: "フォント読み込み中...",
                searchPlaceholder: "フォント名を検索...",
                noResults: "該当するフォントがありません",
                group: {
                    monospace: "等幅フォント",
                    other: "その他のフォント"
                }
            }
        },
        status: {
            initializing: "準備中...",
            ready: "準備完了",
            loading: {
                fonts: "システムフォントを読み込み中..."
            },
            error: {
                settings: {
                    save: "設定保存エラー"
                },
                font: {
                    load: "フォント読み込み失敗"
                }
            },
            tooltip: {
                changeEol: "改行コードを変更",
                changeEncoding: "文字コードを変更",
                changeReadOnly: "編集モードを変更 (Ctrl+@)"
            },
            menu: {
                eolTitle: "改行コード",
                convertTitle: "文字コードを変更して保存（変換）",
                reopenTitle: "指定の文字コードで開き直す（再読み込み）",
                readOnlyTitle: "編集モード"
            },
            eolOption: {
                CRLF: "CRLF (Windows)",
                LF: "LF (Linux、Mac)",
                CR: "CR (旧Mac)"
            },
            encodingOption: {
                utf8Bom: "UTF-8 (BOM付き)"
            },
            readOnlyOption: {
                write: "Write (書き込み可能)",
                read: "Read (読み取り専用)"
            },
            readOnly: {
                unsavedBlocked: "未保存ファイルは読み取り専用にできません（先に保存してください）",
                enabled: "{fileName} を読み取り専用にしました",
                disabled: "{fileName} の読み取り専用を解除しました"
            },
            reopen: {
                confirmTitle: "文字コードを指定して再読み込み",
                confirmMessage: "未保存の変更があります。破棄して「{encoding}」で開き直しますか？",
                confirmOk: "破棄して開き直す",
                confirmCancel: "キャンセル",
                done: "{fileName} を {encoding} で開き直しました"
            }
        },
        encoding: {
            unmappable: {
                title: "文字コード変換の確認",
                message: "「{encoding}」で表現できない文字が {count} 文字含まれています（例: {samples}）。\nこのまま保存すると代替文字へ置換され、文字化けする可能性があります。",
                okConvert: "このまま置換して変更",
                okSave: "このまま置換して保存する",
                cancel: "キャンセル",
                abortedStatus: "「{encoding}」で表現できない文字があるため保存を保留しました"
            }
        },
        tabs: {
            unsaved: {
                label: "未保存"
            },
            state: {
                saving: "保存中...",
                editing: "編集中",
                saved: "保存済み",
                readOnly: "読み取り専用ファイルです。"
            },
            status: {
                manualSaveHint: "※Ctrl+Sで保存できます",
                ready: "保存準備完了",
                manualSavePrefix: "[手動保存:Ctrl+S] ",
                manualModePrefix: "[手動保存モード] "
            },
            error: {
                noHomeFolder: "ホームフォルダ未設定",
                createFailed: "新規ファイル作成失敗",
                switchFailed: "タブ切替失敗"
            }
        },
        editor: {
            placeholder: "入力準備完了",
            emptyNotice: "＋ を押して新規タブを開いてください",
            metrics: {
                position: "{line}行, {col}列",
                multiSelection: "({count}箇所選択)",
                selection: "{selected} / {total} 文字",
                length: "{total} 文字",
                font: "フォント {size} pt",
                lh: "行間 x {lh}"
            }
        },
        fs: {
            error: {
                noOpenDialog: "ファイル選択ダイアログを利用できません",
                alreadyOpenInTab: "指定されたファイル（{fileName}）は既に別のタブで開かれているため、上書き保存できません。",
                deleteEmptyFile: "空ファイル削除失敗",
                maxLimitReached: "同名ファイル回避の上限に達しました",
                invalidPath: "保存先パスが不正です",
                fileTooLarge: "ファイルサイズが上限（10MB）を超えているため開けません",
                binaryFileNotSupported: "バイナリファイルのため開けません",
                sourceNotFound: "元のファイルが見つかりません",
                targetAlreadyExists: "同じ名前のファイルが既に存在します"
            },
            readOnly: {
                outsideHomeTitle: "ホームフォルダ外のファイル名変更",
                outsideHomeEnableMessage: "このファイルはホームフォルダ外にあります。\nファイル名の先頭に「@」を付けて変更すると、他のアプリからの参照に影響する可能性があります。\n\n読み取り専用にしますか？",
                outsideHomeDisableMessage: "このファイルはホームフォルダ外にあります。\nファイル名の先頭から「@」を外して変更すると、他のアプリからの参照に影響する可能性があります。\n\n読み取り専用を解除しますか？",
                outsideHomeEnableOk: "読み取り専用にする",
                outsideHomeDisableOk: "読み取り専用を解除",
                conflictTitle: "同名ファイルが存在します",
                conflictMessage: "変更先のファイル名「{fileName}」は既に存在します（または別のタブで開かれています）。\n別名で保存しますか？",
                conflictSaveAs: "別名で保存する",
                cancel: "キャンセル",
                renameFailed: "ファイル名の変更に失敗しました: {error}"
            },
                status: {
                    saving: "保存中...",
                    saved: "保存済み",
                    savedAs: "{fileName} として保存しました",
                    saveFailed: "保存失敗",
                    aborted: "処理を中止しました",
                    created: "{prefix}{fileName} を作成",
                    loading: "ファイルを読み込み中...",
                    opened: "{fileName} を開きました",
                    openBatch: "{count}件のファイルを開きました",
                    loadFailed: "ファイル読み込み失敗"
                },
                organize: {
                    confirmTitle: "既存ファイルの整理",
                    confirmMessage: "ホームフォルダ直下にタイムスタンプ名のファイルが {count} 件あります。\n年/月フォルダ（yyyy/mm）に整理しますか？",
                    confirmOk: "整理する",
                    confirmCancel: "しない",
                    statusSuccess: "{moved} 件のファイルを年/月フォルダへ整理しました",
                    statusPartial: "{moved} 件を整理しました（{skipped} 件スキップ）",
                    alertPartialTitle: "ファイル整理結果",
                    alertPartialMessage: "{moved} 件のファイルを整理しました。\n移動できなかった {skipped} 件の一覧をホームフォルダへ出力しました:\n{logFileName}",
                    alertPartialNoLog: "{moved} 件のファイルを整理しました（{skipped} 件は移動できませんでした）。",
                    errorFailed: "ファイル整理に失敗しました: {error}"
                },
            filter: {
                nctx: "NoCapEdit Text (*.nctx)",
                txt: "Text Files (*.txt)",
                csv: "CSV Files (*.csv)",
                all: "すべてのファイル (*.*)"
            },
            dialog: {
                saveError: "保存に失敗しました。\n対象: {fileName}\n理由: {error}"
            },
            saveDialog: {
                eolLabel: "改行コード:",
                encodingLabel: "文字コード:"
            }
        },
        help: {
            title: "ショートカット一覧",
            categories: {
                view: "表示",
                edit: "テキスト編集",
                findReplace: "検索・置換・移動",
                fontAndLineHeight: "フォントサイズ・行間",
                file: "ファイル・タブ操作",
                settings: "設定画面の操作",
                recentFiles: "開いたファイルの履歴の操作",
                other: "その他"
            },
            shortcuts: {
                toggleWordWrap: "行の折り返し切り替え",
                toggleLineNumbers: "行番号の表示切り替え",
                toggleRuler: "ルーラーの表示切り替え",
                toggleIndentGuides: "インデントガイドの表示切り替え",
                toggleInvisibleChars: "不可視文字の表示切り替え",
                softBreak: "段落内改行",
                softBreak: "段落内改行",
                moveLine: "行の上下移動",
                duplicateLine: "行の上下複製",
                deleteLine: "行の削除",
                insertTimestamp: "現在日時の挿入",
                gotoLine: "指定行へのジャンプ",
                gotoLineSub: "※ -値: 行末からの行数へジャンプ、:指定: 指定列へカーソル移動",
                openFind: "検索パネルを開く",
                openReplace: "検索・置換パネルを開く",
                findNextMatch: "次のマッチへ移動",
                findPrevMatch: "前のマッチへ移動",
                toggleMatchCase: "大文字/小文字区別の切り替え",
                replaceOne: "1件置換",
                replaceAll: "すべて置換",
                closeFind: "検索・置換・移動パネルを閉じる",
                indent: "インデント挿入",
                unindent: "インデント削除",
                rectangularSelectMouse: "矩形選択 (マウス)",
                rectangularSelectKeyboard: "矩形選択・縦一列カーソル",
                multiCursorClick: "マルチカーソル追加 / トグル",
                clearMultiSelection: "複数カーソル・矩形選択の解除",
                openFile: "ファイルを開く",
                openRecentFiles: "開いたファイルの履歴を開く",
                print: "印刷",
                save: "手動保存",
                saveAs: "名前をつけて保存",
                toggleReadOnly: "読み取り専用モードの切り替え",
                newTab: "新規タブ追加",
                closeTab: "タブを閉じる",
                openExplorer: "エクスプローラーを開く",
                toggleSettings: "設定画面の開閉",
                settingsFocusNext: "設定項目の移動 (次へ)",
                settingsFocusPrev: "設定項目の移動 (前へ)",
                settingsSelect: "設定値の選択・変更",
                settingsBrowse: "フォルダ選択ダイアログを開く",
                settingsClose: "設定を閉じてエディタに戻る",
                recentFilesToggle: "履歴画面の開閉",
                recentFilesSelect: "履歴項目の移動",
                recentFilesOpen: "選択したファイルを開く",
                recentFilesDelete: "選択した履歴を削除",
                recentFilesClose: "履歴を閉じてエディタに戻る",
                switchTab: "次のタブへ切り替え",
                switchTabPrev: "前のタブへ切り替え",
                zoomIn: "フォントを大きく (拡大)",
                zoomOut: "フォントを小さく (縮小)",
                lineHeightInc: "行間を広げる",
                lineHeightDec: "行間を狭める",
                resetZoom: "フォントサイズ・行間のリセット",
                openHelp: "ヘルプ画面を開く",
                exitApp: "アプリを終了",
                closeHelp: "ヘルプを閉じる"
            },
            footer: {
                devLabel: "開発：",
                devTeam: "安田情報システム@NoCapEditチーム",
                githubLabel: "GitHub："
            },
            keys: {
                ctrlZero: "Ctrl + 0 (ゼロ)",
                ctrlO: "Ctrl + O (オー)",
                ctrlShiftO: "Ctrl + Shift + O (オー)"
            }
        },
        ui: {
            goto: {
                placeholder: "行番号 (例: 15, -5, 10:5)",
                range: "1 〜 {max}",
                jump: "ジャンプ",
                close: "閉じる (Esc)",
                error: {
                    range: "1 〜 {max} 行の範囲で指定してください",
                    invalid: "有効な行番号を入力してください"
                }
            },
            find: {
                placeholder: "検索",
                replacePlaceholder: "置換",
                matchCase: "大文字/小文字を区別 (Alt+C)",
                prev: "前を検索 (Shift+Enter / ↑)",
                next: "次を検索 (Enter / ↓)",
                close: "閉じる (Esc)",
                replace: "置換",
                replaceTitle: "置換 (Alt+Enter)",
                replaceAll: "すべて置換",
                noMatches: "一致なし",
                matchCount: "{current} / {total}",
                replacedCount: "{count} 件を置換しました"
            },
            tooltip: {
                addTab: "新規タブを作成",
                settings: "設定",
                fontSelect: "フォントを変更",
                fontSize: "フォントサイズを変更",
                lineHeight: "行間を変更",
                tabBehavior: "Tabキーの挙動を変更",
                autoIndent: "自動インデントを変更",
                autoCloseBrackets: "括弧の補完を変更",
                saveMode: "保存モードを変更",
                charCount: "文字数カウント方法を変更",
                wordWrap: "行の折り返しを変更",
                lineNumbers: "行番号の表示を変更",
                ruler: "ルーラーの表示を変更",
                indentGuides: "インデントガイドの表示を変更",
                invisibleChars: "不可視文字の表示を変更",
                eofMarker: "ファイル終端（EOF）の表示を変更",
                fileOrganization: "ファイル整理を変更",
                defaultEncoding: "新規作成時のデフォルト文字コードを変更",
                defaultEol: "新規作成時のデフォルト改行コードを変更",
                theme: "テーマを変更"
            },
            dialog: {
                settings: {
                    title: "NoCapEdit - 設定",
                    update: {
                        available: "アップデート可能です:",
                        releaseNotes: "リリースノートを開く"
                    },
                    folder: {
                        label: "ホームフォルダ:",
                        browse: "参照..."
                    },
                    fileOrganization: {
                        label: "ファイル整理:",
                        on: "有効（年/月フォルダに整理）",
                        off: "無効（ホームフォルダ直下）"
                    },
                    font: {
                        label: "フォント:",
                        default: "デフォルト (Monospace)"
                    },
                    fontSize: {
                        label: "フォントサイズ:",
                        defaultOption: "20 pt (デフォルト)"
                    },
                    lineHeight: {
                        label: "行間:",
                        defaultOption: "1.5 (デフォルト)"
                    },
                    tabBehavior: {
                        label: "Tabキーの挙動:",
                        tab4: "タブ文字 (4文字幅)",
                        tab2: "タブ文字 (2文字幅)",
                        space4: "スペース 4文字",
                        space2: "スペース 2文字"
                    },
                    autoIndent: {
                        label: "自動インデント:",
                        on: "有効（自動インデントする）",
                        off: "無効（自動インデントしない）"
                    },
                    autoCloseBrackets: {
                        label: "括弧の補完:",
                        on: "有効（自動補完する）",
                        off: "無効（自動補完しない）"
                    },
                    saveMode: {
                        label: "保存モード:",
                        auto: "自動保存（推奨）",
                        manual: "手動保存(Ctrl+Sで保存)"
                    },
                    defaultEncoding: {
                        label: "デフォルト文字コード:"
                    },
                    defaultEol: {
                        label: "デフォルト改行コード:"
                    },
                    charCount: {
                        label: "文字数カウント:",
                        withNewline: "改行を含む（デフォルト）",
                        noNewline: "文字数のみ（改行を除く）"
                    },
                    wordWrap: {
                        label: "行の折り返し:",
                        on: "有効（折り返す）",
                        off: "無効（折り返さない）"
                    },
                    lineNumbers: {
                        label: "行番号の表示:",
                        off: "無効（表示しない）",
                        on: "有効（表示する）"
                    },
                    ruler: {
                        label: "ルーラーの表示:",
                        off: "無効（表示しない）",
                        on: "有効（表示する）"
                    },
                    indentGuides: {
                        label: "インデントガイドの表示:",
                        off: "無効（表示しない）",
                        on: "有効（表示する）"
                    },
                    invisibleChars: {
                        label: "不可視文字の表示:",
                        off: "無効（表示しない）",
                        on: "有効（表示する）"
                    },
                    eofMarker: {
                        label: "ファイル終端(EOF)の表示:",
                        off: "無効（表示しない）",
                        on: "有効（表示する）"
                    },
                    theme: {
                        label: "テーマ:",
                        dark: "ダーク",
                        softDark: "ソフトダーク",
                        light: "ライト"
                    },
                    footerHint: "💡 Tab: 項目移動 │ ↑↓: 選択 │ Space: 実行 │ Esc: 閉じる"
                },
                error: {
                    title: "エラー",
                    retry: "再試行",
                    saveAs: "別名で保存",
                    cancel: "キャンセル"
                },
                alert: {
                    title: "お知らせ",
                    ok: "OK"
                },
                confirm: {
                    title: "確認",
                    ok: "OK",
                    cancel: "キャンセル"
                },
                print: {
                    title: "印刷設定",
                    closeTitle: "閉じる (Esc)",
                    targetFull: "印刷対象：全文（{lines}行）",
                    targetSelection: "印刷対象：選択範囲（{lines}行）",
                    emptyNotice: "印刷するテキストがありません",
                    preset: {
                        label: "プリセット:",
                        none: "（プリセットを選択 / 新規作成）",
                        create: "作成",
                        save: "保存",
                        delete: "削除",
                        namePlaceholder: "プリセット名を入力...",
                        saveConfirm: "保存",
                        saveCancel: "キャンセル",
                        overwriteConfirmTitle: "プリセットの上書き確認",
                        overwriteConfirmMsg: "プリセット「{name}」は既に存在します。上書きしますか？",
                        deleteConfirmTitle: "プリセットの削除確認",
                        deleteConfirmMsg: "プリセット「{name}」を削除しますか？",
                        error: {
                            invalidName: "プリセット名に使用できない文字が含まれているか、名前が無効です。",
                            notFound: "指定されたプリセットが見つかりません。",
                            corrupted: "プリセットファイルが破損しているため読み込めません。",
                            saveFailed: "プリセットの保存に失敗しました: {error}",
                            deleteFailed: "プリセットの削除に失敗しました: {error}",
                            loadFailed: "プリセットの読み込みに失敗しました: {error}"
                        }
                    },
                    font: {
                        section: "フォント・行間・行番号",
                        family: "フォント:",
                        defaultOption: "デフォルト (Monospace)",
                        sizePt: "サイズ (pt):",
                        lineHeight: "行間:"
                    },
                    lineNumbers: {
                        section: "行番号",
                        enable: "行番号を印刷する",
                        modeOriginal: "エディタの行番号で印刷",
                        modeRenumber: "1から新たに振り直す"
                    },
                    paper: {
                        section: "用紙・余白",
                        reset: "初期値に戻す",
                        size: "用紙サイズ:",
                        sizes: {
                            A4: "A4 (210 × 297 mm)",
                            A3: "A3 (297 × 420 mm)",
                            A5: "A5 (148 × 210 mm)",
                            B4JIS: "B4-JIS (257 × 364 mm)",
                            B5JIS: "B5-JIS (182 × 257 mm)",
                            B5ISO: "B5-ISO (176 × 250 mm)",
                            Letter: "Letter (216 × 279 mm)",
                            Legal: "Legal (216 × 356 mm)"
                        },
                        orientation: "用紙の向き:",
                        portrait: "縦",
                        landscape: "横",
                        marginTop: "上余白 (mm):",
                        marginBottom: "下余白 (mm):",
                        marginLeft: "左余白 (mm):",
                        marginRight: "右余白 (mm):",
                        marginMinHint: "※ヘッダー／フッター入力時は上下左右余白の最小値が 12 mm になります"
                    },
                    headerFooter: {
                        section: "ヘッダー・フッター",
                        clearAll: "オールクリア",
                        headerLabel: "ヘッダー",
                        footerLabel: "フッター",
                        leftPlaceholder: "左",
                        centerPlaceholder: "中央",
                        rightPlaceholder: "右",
                        macroMenuTitle: "項目を挿入",
                        macros: {
                            fileName: "&f  ファイル名",
                            filePath: "&n  パス名",
                            page: "&p  ページ",
                            totalPages: "&a  全ページ",
                            pageOfTotal: "&p / &a  ページ / 全ページ",
                            date: "&d  日付",
                            time: "&t  時刻"
                        }
                    },
                    remember: "設定を記憶する",
                    preview: {
                        title: "プレビュー",
                        meta: "{pages} ページ [{paper} / {orientation}]",
                        truncatedNotice: "※ プレビューは先頭 {max} ページまで表示しています（実際の印刷では全 {total} ページ出力されます）"
                    },
                    actions: {
                        applyEditor: "エディタ設定を反映",
                        close: "閉じる",
                        print: "印刷..."
                    }
                },
                recentFiles: {
                    title: "最近開いたファイル",
                    filterPlaceholder: "ファイル名・パスで絞り込み...",
                    empty: "履歴はまだありません",
                    noMatch: "一致する履歴がありません",
                    count: "{count} 件",
                    filteredCount: "{shown} / {total} 件",
                    clearBtn: "履歴をクリア",
                    removeTitle: "履歴から削除 (Delete)",
                    footerHint: "💡 ↑↓: 選択 │ Enter: 開く │ Del: 削除 │ Esc: 閉じる",
                    clearConfirmTitle: "履歴をクリア",
                    clearConfirmMessage: "開いたファイルの履歴をすべて削除しますか？",
                    clearConfirmOk: "すべて削除",
                    clearConfirmCancel: "キャンセル",
                    notFoundTitle: "ファイルが見つかりません",
                    notFoundMessage: "「{fileName}」が見つかりません（移動または削除された可能性があります）。\nこの項目を履歴から削除しますか？",
                    notFoundOk: "履歴から削除",
                    notFoundCancel: "そのまま残す"
                }
            }
        }
    }
};

let currentLang = 'ja';

export function t(key, params = {}) {
    if (!key || typeof key !== 'string') return key;
    const keys = key.split('.');
    let current = DICT[currentLang];
    for (const k of keys) {
        if (current && typeof current === 'object' && k in current) {
            current = current[k];
        } else {
            return key;
        }
    }
    
    if (typeof current === 'string') {
        let result = current;
        for (const [k, v] of Object.entries(params)) {
            result = result.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
        }
        return result;
    }
    return key;
};

export function applyI18nToDOM() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const text = t(el.dataset.i18n);
        if (text) {
            // テキストノードのみを置換し、内部のタグ（spanやbrなど）を破壊しないように配慮
            // ここではシンプルに textContent を置換する。内部タグがある場合は注意
            el.textContent = text;
        }
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const text = t(el.dataset.i18nTitle);
        if (text) el.title = text;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const text = t(el.dataset.i18nPlaceholder);
        if (text) el.placeholder = text;
    });
};
