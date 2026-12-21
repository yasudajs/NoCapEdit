use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Deserialize)]
pub struct DialogFilterInput {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct SaveDialogResult {
    pub file_path: String,
    pub encoding: String,
    pub eol: String,
}

pub const ENCODING_OPTIONS: [&str; 6] = [
    "UTF-8",
    "UTF-8(BOM)",
    "Shift_JIS",
    "EUC-JP",
    "UTF-16LE",
    "UTF-16BE",
];

pub const EOL_OPTIONS: [&str; 3] = ["CRLF", "LF", "CR"];

#[cfg(target_os = "windows")]
mod win_impl {
    use super::*;
    use std::ffi::c_void;
    use windows::core::{ComInterface, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{ERROR_CANCELLED, HWND};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
    use windows::Win32::UI::Shell::{
        FileSaveDialog, IFileDialogCustomize, IFileSaveDialog, IShellItem,
        SHCreateItemFromParsingName, FOS_FORCEFILESYSTEM, FOS_OVERWRITEPROMPT, FOS_PATHMUSTEXIST,
        SIGDN_FILESYSPATH,
    };

    const CTRL_EOL_LABEL: u32 = 1001;
    const CTRL_EOL_COMBO: u32 = 1002;
    const CTRL_ENCODING_LABEL: u32 = 1003;
    const CTRL_ENCODING_COMBO: u32 = 1004;

    struct ComGuard;
    impl Drop for ComGuard {
        fn drop(&mut self) {
            unsafe {
                CoUninitialize();
            }
        }
    }

    pub fn show_save_dialog(
        parent_hwnd_raw: isize,
        default_path: Option<String>,
        filters: Vec<DialogFilterInput>,
        default_encoding: String,
        default_eol: String,
        encoding_label: String,
        eol_label: String,
        encoding_option_labels: Option<Vec<String>>,
        eol_option_labels: Option<Vec<String>>,
    ) -> Result<Option<SaveDialogResult>, String> {
        unsafe {
            let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            if hr.is_err() {
                return Err(format!("CoInitializeEx failed: {:?}", hr));
            }
            let _com_guard = ComGuard;

            let dialog: IFileSaveDialog =
                CoCreateInstance(&FileSaveDialog, None, CLSCTX_INPROC_SERVER)
                    .map_err(|e| e.to_string())?;

            let mut options = dialog.GetOptions().map_err(|e| e.to_string())?;
            options |= FOS_OVERWRITEPROMPT | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST;
            dialog.SetOptions(options).map_err(|e| e.to_string())?;

            // 初期フォルダ・ファイル名
            if let Some(ref path_str) = default_path {
                let p = Path::new(path_str);
                if let Some(parent) = p.parent() {
                    if parent.exists() {
                        let dir_hstr = HSTRING::from(parent.as_os_str());
                        if let Ok(item) =
                            SHCreateItemFromParsingName::<_, _, IShellItem>(&dir_hstr, None)
                        {
                            let _ = dialog.SetFolder(&item);
                        }
                    }
                }
                if let Some(file_name) = p.file_name() {
                    let name_hstr = HSTRING::from(file_name);
                    let _ = dialog.SetFileName(&name_hstr);
                }
            }

            // 拡張子フィルター
            // HSTRING のライフタイムを Show 完了まで維持する
            let filter_storage: Vec<(HSTRING, HSTRING, String)> = filters
                .iter()
                .map(|f| {
                    let pattern = f
                        .extensions
                        .iter()
                        .map(|ext| {
                            if ext == "*" {
                                "*.*".to_string()
                            } else {
                                format!("*.{}", ext.trim_start_matches('.'))
                            }
                        })
                        .collect::<Vec<_>>()
                        .join(";");
                    let first_ext = f
                        .extensions
                        .first()
                        .map(|s| s.trim_start_matches('.').to_string())
                        .unwrap_or_default();
                    (HSTRING::from(&f.name), HSTRING::from(pattern), first_ext)
                })
                .collect();

            if !filter_storage.is_empty() {
                let specs: Vec<COMDLG_FILTERSPEC> = filter_storage
                    .iter()
                    .map(|(name, spec, _)| COMDLG_FILTERSPEC {
                        pszName: PCWSTR(name.as_ptr()),
                        pszSpec: PCWSTR(spec.as_ptr()),
                    })
                    .collect();
                dialog.SetFileTypes(&specs).map_err(|e| e.to_string())?;
                let _ = dialog.SetFileTypeIndex(1);
                if let Some((_, _, first_ext)) = filter_storage.first() {
                    if !first_ext.is_empty() && first_ext != "*" {
                        let def_ext = HSTRING::from(first_ext);
                        let _ = dialog.SetDefaultExtension(&def_ext);
                    }
                }
            }

            // カスタムコントロール（改行コード・文字コードのドロップダウン）
            let customize: IFileDialogCustomize = dialog.cast().map_err(|e| e.to_string())?;

            // 改行コードグループ
            customize
                .StartVisualGroup(CTRL_EOL_LABEL, &HSTRING::from(&eol_label))
                .map_err(|e| e.to_string())?;
            customize
                .AddComboBox(CTRL_EOL_COMBO)
                .map_err(|e| e.to_string())?;
            for (idx, eol) in EOL_OPTIONS.iter().enumerate() {
                let label = eol_option_labels
                    .as_ref()
                    .and_then(|labels| {
                        if labels.len() == EOL_OPTIONS.len() {
                            labels.get(idx).map(|s| s.as_str())
                        } else {
                            None
                        }
                    })
                    .unwrap_or(*eol);
                customize
                    .AddControlItem(CTRL_EOL_COMBO, idx as u32, &HSTRING::from(label))
                    .map_err(|e| e.to_string())?;
            }
            let default_eol_idx = EOL_OPTIONS
                .iter()
                .position(|&x| x == default_eol)
                .unwrap_or(0) as u32;
            customize
                .SetSelectedControlItem(CTRL_EOL_COMBO, default_eol_idx)
                .map_err(|e| e.to_string())?;
            customize.EndVisualGroup().map_err(|e| e.to_string())?;

            // 文字コードグループ
            customize
                .StartVisualGroup(CTRL_ENCODING_LABEL, &HSTRING::from(&encoding_label))
                .map_err(|e| e.to_string())?;
            customize
                .AddComboBox(CTRL_ENCODING_COMBO)
                .map_err(|e| e.to_string())?;
            for (idx, enc) in ENCODING_OPTIONS.iter().enumerate() {
                let label = encoding_option_labels
                    .as_ref()
                    .and_then(|labels| {
                        if labels.len() == ENCODING_OPTIONS.len() {
                            labels.get(idx).map(|s| s.as_str())
                        } else {
                            None
                        }
                    })
                    .unwrap_or(*enc);
                customize
                    .AddControlItem(CTRL_ENCODING_COMBO, idx as u32, &HSTRING::from(label))
                    .map_err(|e| e.to_string())?;
            }
            let default_enc_idx = ENCODING_OPTIONS
                .iter()
                .position(|&x| x == default_encoding)
                .unwrap_or(0) as u32;
            customize
                .SetSelectedControlItem(CTRL_ENCODING_COMBO, default_enc_idx)
                .map_err(|e| e.to_string())?;
            customize.EndVisualGroup().map_err(|e| e.to_string())?;

            let hwnd = HWND(parent_hwnd_raw);
            if let Err(err) = dialog.Show(hwnd) {
                if err.code() == ERROR_CANCELLED.to_hresult() {
                    return Ok(None);
                }
                return Err(err.to_string());
            }

            let item = dialog.GetResult().map_err(|e| e.to_string())?;
            let path_pwstr = item
                .GetDisplayName(SIGDN_FILESYSPATH)
                .map_err(|e| e.to_string())?;
            let file_path = path_pwstr.to_string().map_err(|e| e.to_string())?;
            CoTaskMemFree(Some(path_pwstr.as_ptr() as *const c_void));

            let selected_eol_idx = customize
                .GetSelectedControlItem(CTRL_EOL_COMBO)
                .unwrap_or(default_eol_idx) as usize;
            let selected_enc_idx = customize
                .GetSelectedControlItem(CTRL_ENCODING_COMBO)
                .unwrap_or(default_enc_idx) as usize;

            let eol = EOL_OPTIONS
                .get(selected_eol_idx)
                .copied()
                .unwrap_or("CRLF")
                .to_string();
            let encoding = ENCODING_OPTIONS
                .get(selected_enc_idx)
                .copied()
                .unwrap_or("UTF-8")
                .to_string();

            Ok(Some(SaveDialogResult {
                file_path,
                encoding,
                eol,
            }))
        }
    }
}

pub async fn show_save_dialog_with_options(
    window: tauri::Window,
    default_path: Option<String>,
    filters: Vec<DialogFilterInput>,
    default_encoding: String,
    default_eol: String,
    encoding_label: String,
    eol_label: String,
    encoding_option_labels: Option<Vec<String>>,
    eol_option_labels: Option<Vec<String>>,
) -> Result<Option<SaveDialogResult>, String> {
    #[cfg(target_os = "windows")]
    {
        let parent_hwnd_raw = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let res = win_impl::show_save_dialog(
                parent_hwnd_raw,
                default_path,
                filters,
                default_encoding,
                default_eol,
                encoding_label,
                eol_label,
                encoding_option_labels,
                eol_option_labels,
            );
            let _ = tx.send(res);
        });
        rx.await.map_err(|e| e.to_string())?
    }

    #[cfg(not(target_os = "windows"))]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let mut builder = tauri::api::dialog::FileDialogBuilder::new().set_parent(&window);
        if let Some(ref path_str) = default_path {
            let p = Path::new(path_str);
            if let Some(parent) = p.parent() {
                if parent.exists() {
                    builder = builder.set_directory(parent);
                }
            }
            if let Some(file_name) = p.file_name().and_then(|n| n.to_str()) {
                builder = builder.set_file_name(file_name);
            }
        }
        for filter in &filters {
            let ext_refs: Vec<&str> = filter.extensions.iter().map(|s| s.as_str()).collect();
            builder = builder.add_filter(&filter.name, &ext_refs);
        }
        builder.save_file(move |file_path| {
            let _ = tx.send(file_path.map(|p| SaveDialogResult {
                file_path: p.to_string_lossy().to_string(),
                encoding: default_encoding,
                eol: default_eol,
            }));
        });
        rx.await.map_err(|e| e.to_string())
    }
}
