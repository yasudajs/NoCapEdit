use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tempfile::NamedTempFile;

use crate::print_presets::{delete_preset, list_presets, load_preset, save_preset, PrintPresetData};
use crate::recent_files;
use crate::save_dialog::{show_save_dialog_with_options, DialogFilterInput, SaveDialogResult};
use crate::settings::{sanitize_encoding, sanitize_eol, AppSettings, SettingsResponse};
use crate::FILE_EXTENSION;

#[derive(Debug, Serialize)]
pub struct FileInfo {
    pub file_name: String,
    pub file_path: String,
}

fn normalize_crlf(content: &str) -> String {
    normalize_eol(content, Some("CRLF"))
}

fn normalize_eol(content: &str, eol: Option<&str>) -> String {
    let lf = content.replace("\r\n", "\n").replace('\r', "\n");
    match eol {
        Some("LF") | Some("lf") => lf,
        Some("CR") | Some("cr") => lf.replace('\n', "\r"),
        _ => lf.replace('\n', "\r\n"),
    }
}

fn detect_eol(content: &str, default_eol: Option<&str>) -> String {
    let mut crlf_count = 0usize;
    let mut lf_count = 0usize;
    let mut cr_count = 0usize;

    let bytes = content.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'\r' => {
                if i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
                    crlf_count += 1;
                    i += 2;
                    continue;
                } else {
                    cr_count += 1;
                }
            }
            b'\n' => {
                lf_count += 1;
            }
            _ => {}
        }
        i += 1;
    }

    if crlf_count == 0 && lf_count == 0 && cr_count == 0 {
        return default_eol
            .map(sanitize_eol)
            .unwrap_or_else(|| "CRLF".to_string());
    }

    if crlf_count >= lf_count && crlf_count >= cr_count {
        "CRLF".to_string()
    } else if lf_count >= cr_count {
        "LF".to_string()
    } else {
        "CR".to_string()
    }
}

fn is_valid_month(mm: &str) -> bool {
    matches!(mm.parse::<u32>(), Ok(1..=12))
}

fn parse_timestamp_year_month(timestamp: &str) -> Option<(String, String)> {
    let bytes = timestamp.as_bytes();
    if bytes.len() != 15 || bytes[8] != b'_' {
        return None;
    }
    if !bytes[0..8].iter().all(|b| b.is_ascii_digit())
        || !bytes[9..15].iter().all(|b| b.is_ascii_digit())
    {
        return None;
    }
    let yyyy = &timestamp[0..4];
    let mm = &timestamp[4..6];
    if !is_valid_month(mm) {
        return None;
    }
    Some((yyyy.to_string(), mm.to_string()))
}

fn parse_organizable_file_year_month(file_name: &str) -> Option<(String, String)> {
    let bare_name = file_name.strip_prefix('@').unwrap_or(file_name);
    let stem = bare_name.strip_suffix(FILE_EXTENSION)?;
    let (ts_part, seq_part) = match stem.len() {
        15 => (stem, None),
        17..=18 => {
            if stem.as_bytes()[15] != b'_' {
                return None;
            }
            (&stem[..15], Some(&stem[16..]))
        }
        _ => return None,
    };

    if let Some(seq) = seq_part {
        if seq.is_empty() || !seq.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
    }

    parse_timestamp_year_month(ts_part)
}

fn resolve_target_dir(home_folder: &Path, timestamp: &str, file_organization: bool) -> PathBuf {
    if file_organization {
        if let Some((yyyy, mm)) = parse_timestamp_year_month(timestamp) {
            return home_folder.join(yyyy).join(mm);
        }
    }
    home_folder.to_path_buf()
}

fn cleanup_empty_parent_dirs(file_path: &Path, home_folder: &Path) {
    let Ok(canonical_home) = fs::canonicalize(home_folder) else {
        return;
    };

    let mut current = file_path.parent();
    for _ in 0..2 {
        let Some(dir) = current else {
            break;
        };
        let Ok(canonical_dir) = fs::canonicalize(dir) else {
            break;
        };
        if canonical_dir == canonical_home || !canonical_dir.starts_with(&canonical_home) {
            break;
        }
        if fs::remove_dir(dir).is_err() {
            break;
        }
        current = dir.parent();
    }
}

fn next_available_file_path(home_folder: &Path, timestamp: &str) -> Result<(String, PathBuf), String> {
    let base = timestamp.to_string();
    let mut index = 0u32;

    loop {
        let file_name = if index == 0 {
            format!("{}{}", base, FILE_EXTENSION)
        } else {
            format!("{}_{}{}", base, index, FILE_EXTENSION)
        };

        let file_path = home_folder.join(&file_name);
        if !file_path.exists() {
            return Ok((file_name, file_path));
        }

        index += 1;
        if index > 9 {
            return Err("fs.error.maxLimitReached".to_string());
        }
    }
}

#[tauri::command]
pub fn get_settings() -> SettingsResponse {
    let settings = AppSettings::load();
    SettingsResponse {
        home_folder: settings.home_folder.to_string_lossy().to_string(),
        theme: settings.theme,
        font_size: settings.font_size,
        font_family: settings.font_family,
        line_height: settings.line_height,
        tab_behavior: settings.tab_behavior,
        save_mode: settings.save_mode,
        char_count_mode: settings.char_count_mode,
        word_wrap: settings.word_wrap,
        line_numbers: settings.line_numbers,
        ruler: settings.ruler,
        indent_guides: settings.indent_guides,
        invisible_characters: settings.invisible_characters,
        eof_marker: settings.eof_marker,
        auto_indent: settings.auto_indent,
        auto_close_brackets: settings.auto_close_brackets,
        file_organization: settings.file_organization,
        default_encoding: settings.default_encoding,
        default_eol: settings.default_eol,
        print_settings: settings.print_settings,
        is_first_launch: !AppSettings::exists(),
        home_folder_exists: settings.home_folder.exists(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[tauri::command]
pub fn save_settings(
    mut settings: AppSettings,
) -> Result<(), String> {
    // ホームフォルダが存在しなければ作成
    fs::create_dir_all(&settings.home_folder).map_err(|e| e.to_string())?;
    settings.print_settings.sanitize();
    
    settings.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_and_save_file(
    home_folder: PathBuf,
    timestamp: String,
    content: String,
    file_organization: Option<bool>,
    encoding: Option<String>,
    eol: Option<String>,
) -> Result<FileInfo, String> {
    let target_dir = resolve_target_dir(&home_folder, &timestamp, file_organization.unwrap_or(false));
    fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    let (file_name, file_path) = next_available_file_path(&target_dir, &timestamp)?;

    // 指定の文字コード・改行コードで正規化してアトミック書き込み
    let encoded_bytes = encode_content(&content, encoding.as_deref(), eol.as_deref());
    let mut tmp = NamedTempFile::new_in(&target_dir).map_err(|e| e.to_string())?;
    tmp.write_all(&encoded_bytes).map_err(|e| e.to_string())?;
    tmp.persist(&file_path).map_err(|e| e.to_string())?;

    Ok(FileInfo {
        file_name,
        file_path: file_path.to_string_lossy().to_string(),
    })
}

#[derive(Debug, Serialize)]
pub struct ReadFileResult {
    pub content: String,
    pub encoding: String,
    pub eol: String,
}

#[derive(Debug, Serialize)]
pub struct UnmappableCheckResult {
    pub count: usize,
    pub samples: Vec<String>,
}

fn detect_and_decode(bytes: &[u8]) -> (String, String) {
    if bytes.is_empty() {
        return (String::new(), "UTF-8".to_string());
    }

    // 1. BOM チェック
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        if let Ok(s) = std::str::from_utf8(&bytes[3..]) {
            return (s.to_string(), "UTF-8(BOM)".to_string());
        }
    } else if bytes.starts_with(&[0xFF, 0xFE]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
            .collect();
        if let Ok(s) = String::from_utf16(&u16s) {
            return (s, "UTF-16LE".to_string());
        }
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|chunk| u16::from_be_bytes([chunk[0], chunk[1]]))
            .collect();
        if let Ok(s) = String::from_utf16(&u16s) {
            return (s, "UTF-16BE".to_string());
        }
    }

    // 2. UTF-8 (BOMなし) 厳格判定
    if let Ok(s) = std::str::from_utf8(bytes) {
        return (s.to_string(), "UTF-8".to_string());
    }

    // 3. Shift_JIS (CP932) 判定
    if let Some(s) =
        encoding_rs::SHIFT_JIS.decode_without_bom_handling_and_without_replacement(bytes)
    {
        return (s.to_string(), "Shift_JIS".to_string());
    }

    // 4. EUC-JP 判定
    if let Some(s) =
        encoding_rs::EUC_JP.decode_without_bom_handling_and_without_replacement(bytes)
    {
        return (s.to_string(), "EUC-JP".to_string());
    }

    // 5. フォールバック: Shift_JIS で置換デコード、または UTF-8 lossy
    let (cow_fallback, _, had_errors) = encoding_rs::SHIFT_JIS.decode(bytes);
    if !had_errors {
        return (cow_fallback.to_string(), "Shift_JIS".to_string());
    }

    (String::from_utf8_lossy(bytes).to_string(), "UTF-8".to_string())
}

fn decode_with_encoding(bytes: &[u8], encoding: &str) -> String {
    match encoding {
        "UTF-8(BOM)" | "UTF-8" => {
            let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
            String::from_utf8_lossy(slice).to_string()
        }
        "Shift_JIS" | "shift_jis" | "sjis" | "CP932" => {
            let (cow, _, _) = encoding_rs::SHIFT_JIS.decode(bytes);
            cow.into_owned()
        }
        "EUC-JP" | "euc-jp" => {
            let (cow, _, _) = encoding_rs::EUC_JP.decode(bytes);
            cow.into_owned()
        }
        "UTF-16LE" | "utf-16le" => {
            let slice = bytes.strip_prefix(&[0xFF, 0xFE]).unwrap_or(bytes);
            let (cow, _) = encoding_rs::UTF_16LE.decode_without_bom_handling(slice);
            cow.into_owned()
        }
        "UTF-16BE" | "utf-16be" => {
            let slice = bytes.strip_prefix(&[0xFE, 0xFF]).unwrap_or(bytes);
            let (cow, _) = encoding_rs::UTF_16BE.decode_without_bom_handling(slice);
            cow.into_owned()
        }
        _ => String::from_utf8_lossy(bytes).to_string(),
    }
}

fn encode_content(content: &str, encoding: Option<&str>, eol: Option<&str>) -> Vec<u8> {
    let normalized = normalize_eol(content, eol);
    match encoding {
        Some("UTF-8(BOM)") => {
            let mut bytes = vec![0xEF, 0xBB, 0xBF];
            bytes.extend_from_slice(normalized.as_bytes());
            bytes
        }
        Some("Shift_JIS") | Some("shift_jis") | Some("sjis") | Some("CP932") => {
            let (encoded, _, _) = encoding_rs::SHIFT_JIS.encode(&normalized);
            encoded.into_owned()
        }
        Some("EUC-JP") | Some("euc-jp") => {
            let (encoded, _, _) = encoding_rs::EUC_JP.encode(&normalized);
            encoded.into_owned()
        }
        Some("UTF-16LE") | Some("utf-16le") => {
            let mut bytes = vec![0xFF, 0xFE];
            for c in normalized.encode_utf16() {
                bytes.extend_from_slice(&c.to_le_bytes());
            }
            bytes
        }
        Some("UTF-16BE") | Some("utf-16be") => {
            let mut bytes = vec![0xFE, 0xFF];
            for c in normalized.encode_utf16() {
                bytes.extend_from_slice(&c.to_be_bytes());
            }
            bytes
        }
        _ => normalized.into_bytes(),
    }
}

const MAX_FILE_SIZE_BYTES: u64 = 10 * 1024 * 1024; // 10MB

fn is_binary(bytes: &[u8]) -> bool {
    // UTF-16 BOM付き（FF FE または FE FF）の場合はNULLバイトが含まれるがテキストとして許容
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        return false;
    }
    // 先頭8KB以内の NULL バイト (0x00) を検査
    let check_len = bytes.len().min(8192);
    bytes[..check_len].contains(&0x00)
}

#[tauri::command]
pub fn read_text_file(
    file_path: PathBuf,
    default_eol: Option<String>,
) -> Result<ReadFileResult, String> {
    let metadata = fs::metadata(&file_path).map_err(|e| e.to_string())?;
    if metadata.len() > MAX_FILE_SIZE_BYTES {
        return Err("fs.error.fileTooLarge".to_string());
    }

    let bytes = fs::read(&file_path).map_err(|e| e.to_string())?;
    if is_binary(&bytes) {
        return Err("fs.error.binaryFileNotSupported".to_string());
    }

    let (content, encoding) = detect_and_decode(&bytes);
    let eol = detect_eol(&content, default_eol.as_deref());
    Ok(ReadFileResult {
        content,
        encoding,
        eol,
    })
}

#[tauri::command]
pub fn read_text_file_with_encoding(
    file_path: PathBuf,
    encoding: String,
    default_eol: Option<String>,
) -> Result<ReadFileResult, String> {
    let metadata = fs::metadata(&file_path).map_err(|e| e.to_string())?;
    if metadata.len() > MAX_FILE_SIZE_BYTES {
        return Err("fs.error.fileTooLarge".to_string());
    }

    let bytes = fs::read(&file_path).map_err(|e| e.to_string())?;
    let sanitized = sanitize_encoding(&encoding);
    if sanitized != "UTF-16LE" && sanitized != "UTF-16BE" && is_binary(&bytes) {
        return Err("fs.error.binaryFileNotSupported".to_string());
    }

    let content = decode_with_encoding(&bytes, &sanitized);
    let eol = detect_eol(&content, default_eol.as_deref());
    Ok(ReadFileResult {
        content,
        encoding: sanitized,
        eol,
    })
}

#[tauri::command]
pub fn check_unmappable_chars(content: String, encoding: String) -> UnmappableCheckResult {
    let target = match encoding.as_str() {
        "Shift_JIS" | "shift_jis" | "sjis" | "CP932" => Some(encoding_rs::SHIFT_JIS),
        "EUC-JP" | "euc-jp" => Some(encoding_rs::EUC_JP),
        _ => None,
    };

    let Some(enc) = target else {
        return UnmappableCheckResult {
            count: 0,
            samples: Vec::new(),
        };
    };

    let mut count = 0usize;
    let mut samples = Vec::new();
    let mut buf = [0u8; 4];

    for ch in content.chars() {
        let ch_str = ch.encode_utf8(&mut buf);
        let (_, _, had_errors) = enc.encode(ch_str);
        if had_errors {
            count += 1;
            if samples.len() < 5 {
                let s = ch_str.to_string();
                if !samples.contains(&s) {
                    samples.push(s);
                }
            }
        }
    }

    UnmappableCheckResult { count, samples }
}

#[tauri::command]
pub fn save_text_file(
    file_path: PathBuf,
    content: String,
    encoding: Option<String>,
    eol: Option<String>,
) -> Result<(), String> {
    let parent = file_path
        .parent()
        .ok_or_else(|| "fs.error.invalidPath".to_string())?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;

    let encoded_bytes = encode_content(&content, encoding.as_deref(), eol.as_deref());
    let mut tmp = NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    tmp.write_all(&encoded_bytes).map_err(|e| e.to_string())?;
    tmp.persist(&file_path).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn delete_text_file(
    file_path: PathBuf,
    home_folder: Option<PathBuf>,
) -> Result<(), String> {
    if file_path.exists() {
        fs::remove_file(&file_path).map_err(|e| e.to_string())?;
    }
    if let Some(ref home) = home_folder {
        cleanup_empty_parent_dirs(&file_path, home);
    }
    Ok(())
}

#[tauri::command]
pub fn rename_text_file(old_path: PathBuf, new_path: PathBuf) -> Result<(), String> {
    if old_path == new_path {
        return Ok(());
    }
    if !old_path.exists() {
        return Err("fs.error.sourceNotFound".to_string());
    }
    if new_path.exists() {
        return Err("fs.error.targetAlreadyExists".to_string());
    }
    fs::rename(&old_path, &new_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct MovedFileInfo {
    pub old_path: String,
    pub new_path: String,
    pub file_name: String,
}

#[derive(Debug, Serialize)]
pub struct OrganizeResult {
    pub moved: Vec<MovedFileInfo>,
    pub skipped_count: usize,
    pub log_file_name: Option<String>,
}

struct SkippedFileInfo {
    file_name: String,
    target_path: String,
    reason: String,
}

fn collect_organizable_files(home_folder: &Path) -> Result<Vec<(String, PathBuf, String, String)>, String> {
    if !home_folder.exists() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(home_folder).map_err(|e| e.to_string())?;
    let mut files = Vec::new();

    for entry in entries {
        let Ok(entry) = entry else {
            continue;
        };
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if !file_type.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        if let Some((yyyy, mm)) = parse_organizable_file_year_month(&file_name) {
            files.push((file_name, entry.path(), yyyy, mm));
        }
    }

    files.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(files)
}

fn write_organize_skipped_log(
    home_folder: &Path,
    timestamp: &str,
    skipped: &[SkippedFileInfo],
) -> Result<String, String> {
    let mut index = 0u32;
    let (log_name, log_path) = loop {
        let candidate = if index == 0 {
            format!("file_organize_skipped_{}.txt", timestamp)
        } else {
            format!("file_organize_skipped_{}_{}.txt", timestamp, index)
        };
        let path = home_folder.join(&candidate);
        if !path.exists() {
            break (candidate, path);
        }
        index += 1;
    };

    let mut lines = vec![
        "NoCapEdit ファイル整理 スキップ一覧".to_string(),
        format!("実行日時: {}", timestamp),
        format!("対象フォルダ: {}", home_folder.to_string_lossy()),
        format!("スキップ件数: {}", skipped.len()),
        String::new(),
    ];

    for item in skipped {
        lines.push(format!("- {}", item.file_name));
        lines.push(format!("  移動先: {}", item.target_path));
        lines.push(format!("  理由: {}", item.reason));
    }

    let content = normalize_crlf(&lines.join("\n"));
    let mut tmp = NamedTempFile::new_in(home_folder).map_err(|e| e.to_string())?;
    tmp.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    tmp.persist(&log_path).map_err(|e| e.to_string())?;

    Ok(log_name)
}

#[tauri::command]
pub fn count_organizable_files(home_folder: PathBuf) -> Result<usize, String> {
    let files = collect_organizable_files(&home_folder)?;
    Ok(files.len())
}

#[tauri::command]
pub fn organize_existing_files(
    home_folder: PathBuf,
    timestamp: String,
) -> Result<OrganizeResult, String> {
    let files = collect_organizable_files(&home_folder)?;
    let mut moved = Vec::new();
    let mut skipped = Vec::new();

    for (file_name, old_path, yyyy, mm) in files {
        let target_dir = home_folder.join(&yyyy).join(&mm);
        let target_path = target_dir.join(&file_name);

        if target_path.exists() {
            skipped.push(SkippedFileInfo {
                file_name,
                target_path: target_path.to_string_lossy().to_string(),
                reason: "移動先に同名ファイルが既に存在します".to_string(),
            });
            continue;
        }

        if let Err(e) = fs::create_dir_all(&target_dir) {
            skipped.push(SkippedFileInfo {
                file_name,
                target_path: target_path.to_string_lossy().to_string(),
                reason: e.to_string(),
            });
            continue;
        }

        match fs::rename(&old_path, &target_path) {
            Ok(()) => {
                moved.push(MovedFileInfo {
                    old_path: old_path.to_string_lossy().to_string(),
                    new_path: target_path.to_string_lossy().to_string(),
                    file_name,
                });
            }
            Err(e) => {
                skipped.push(SkippedFileInfo {
                    file_name,
                    target_path: target_path.to_string_lossy().to_string(),
                    reason: e.to_string(),
                });
            }
        }
    }

    let skipped_count = skipped.len();
    let log_file_name = if skipped_count > 0 {
        Some(write_organize_skipped_log(&home_folder, &timestamp, &skipped)?)
    } else {
        None
    };

    Ok(OrganizeResult {
        moved,
        skipped_count,
        log_file_name,
    })
}

#[tauri::command]
pub fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
pub fn get_launch_file() -> Option<String> {
    crate::cli::parse_launch_file_arg()
}

#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
pub struct SystemFontInfo {
    family: String,
    display_name: String,
    is_monospace: bool,
}

fn extract_font_names(families: &[(String, fontdb::Language)]) -> Option<(String, String)> {
    let family = families.first()?.0.clone();
    let display_name = families
        .iter()
        .find(|(_, lang)| *lang == fontdb::Language::Japanese_Japan)
        .map(|(name, _)| name.clone())
        .unwrap_or_else(|| family.clone());
    Some((family, display_name))
}

fn collect_unique_fonts(entries: Vec<SystemFontInfo>) -> Vec<SystemFontInfo> {
    let mut map: std::collections::HashMap<String, SystemFontInfo> = std::collections::HashMap::new();
    for entry in entries {
        map.entry(entry.family.clone())
            .and_modify(|existing| {
                if entry.is_monospace {
                    existing.is_monospace = true;
                }
                if existing.display_name == existing.family && entry.display_name != entry.family {
                    existing.display_name = entry.display_name.clone();
                }
            })
            .or_insert(entry);
    }

    let mut fonts: Vec<SystemFontInfo> = map.into_values().collect();
    fonts.sort_by(|a, b| {
        a.display_name
            .to_lowercase()
            .cmp(&b.display_name.to_lowercase())
            .then_with(|| a.family.to_lowercase().cmp(&b.family.to_lowercase()))
    });
    fonts
}

#[tauri::command]
pub fn get_system_fonts() -> Vec<SystemFontInfo> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();

    let entries: Vec<SystemFontInfo> = db
        .faces()
        .filter_map(|face| {
            extract_font_names(&face.families).map(|(family, display_name)| SystemFontInfo {
                family,
                display_name,
                is_monospace: face.monospaced,
            })
        })
        .collect();

    collect_unique_fonts(entries)
}

#[tauri::command]
pub fn apply_theme(window: tauri::Window, theme: String) -> Result<(), String> {
    let is_dark = theme != "light";
    crate::theme::apply_to_window(&window, is_dark)
}

#[tauri::command]
pub fn is_debug() -> bool {
    cfg!(debug_assertions)
}

#[tauri::command]
pub fn list_print_presets(home_folder: PathBuf) -> Result<Vec<String>, String> {
    list_presets(&home_folder)
}

#[tauri::command]
pub fn load_print_preset(home_folder: PathBuf, name: String) -> Result<PrintPresetData, String> {
    load_preset(&home_folder, &name)
}

#[tauri::command]
pub fn save_print_preset(
    home_folder: PathBuf,
    name: String,
    preset: PrintPresetData,
) -> Result<(), String> {
    save_preset(&home_folder, &name, &preset)
}

#[tauri::command]
pub fn delete_print_preset(home_folder: PathBuf, name: String) -> Result<(), String> {
    delete_preset(&home_folder, &name)
}

#[tauri::command]
pub fn get_recent_files() -> Vec<String> {
    recent_files::load_recent_files()
}

#[tauri::command]
pub fn add_recent_file(file_path: String) -> Result<Vec<String>, String> {
    recent_files::add_recent_file(&file_path)
}

#[tauri::command]
pub fn remove_recent_file(file_path: String) -> Result<Vec<String>, String> {
    recent_files::remove_recent_file(&file_path)
}

#[tauri::command]
pub fn replace_recent_file(old_path: String, new_path: String) -> Result<Vec<String>, String> {
    recent_files::replace_recent_file(&old_path, &new_path)
}

#[tauri::command]
pub fn replace_recent_files_batch(pairs: Vec<(String, String)>) -> Result<Vec<String>, String> {
    recent_files::replace_recent_files_batch(&pairs)
}

#[tauri::command]
pub fn clear_recent_files() -> Result<(), String> {
    recent_files::clear_recent_files()
}

#[tauri::command]
pub fn check_file_exists(file_path: String) -> bool {
    let trimmed = file_path.trim();
    if trimmed.is_empty() {
        return false;
    }
    Path::new(trimmed).is_file()
}

#[cfg(target_os = "windows")]
fn wake_up_mouse_cursor() {
    use windows_sys::Win32::Foundation::POINT;
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, SetCursorPos};

    unsafe {
        let mut pt = POINT { x: 0, y: 0 };
        if GetCursorPos(&mut pt) != 0 {
            SetCursorPos(pt.x, pt.y);
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn wake_up_mouse_cursor() {}

#[tauri::command]
pub async fn show_save_dialog(
    window: tauri::Window,
    default_path: Option<String>,
    filters: Vec<DialogFilterInput>,
    default_encoding: Option<String>,
    default_eol: Option<String>,
    encoding_label: Option<String>,
    eol_label: Option<String>,
    encoding_option_labels: Option<Vec<String>>,
    eol_option_labels: Option<Vec<String>>,
) -> Result<Option<SaveDialogResult>, String> {
    // Windows の「文字の入力中にポインターを非表示にする」状態を強制解除するため、
    // ダイアログ起動直前および OS のコモンダイアログウィンドウが生成・前面化されるタイミング（100ms後）に
    // カーソル位置を再セットして確実に可視化を促す
    wake_up_mouse_cursor();
    tauri::async_runtime::spawn(async {
        tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
        wake_up_mouse_cursor();
    });

    show_save_dialog_with_options(
        window,
        default_path,
        filters,
        sanitize_encoding(default_encoding.as_deref().unwrap_or("UTF-8")),
        sanitize_eol(default_eol.as_deref().unwrap_or("CRLF")),
        encoding_label.unwrap_or_else(|| "文字コード:".to_string()),
        eol_label.unwrap_or_else(|| "改行コード:".to_string()),
        encoding_option_labels,
        eol_option_labels,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use tempfile::TempDir;

    #[test]
    fn test_next_available_file_path_single_digit_sequence() {
        let temp_dir = TempDir::new().unwrap();
        let temp_path = temp_dir.path();

        let ts = "20260816_120000";

        // 1. 重複なし
        let (name0, path0) = next_available_file_path(temp_path, ts).unwrap();
        assert_eq!(name0, format!("{}.nctx", ts));
        File::create(&path0).unwrap();

        // 2. 1回目重複 -> _1
        let (name1, path1) = next_available_file_path(temp_path, ts).unwrap();
        assert_eq!(name1, format!("{}_1.nctx", ts));
        File::create(&path1).unwrap();

        // 3. 2〜9回目重複 -> _2 .. _9
        for i in 2..=9 {
            let (name, path) = next_available_file_path(temp_path, ts).unwrap();
            assert_eq!(name, format!("{}_{}.nctx", ts, i));
            File::create(&path).unwrap();
        }

        // 4. 10回目重複（上限超過） -> エラー
        let err = next_available_file_path(temp_path, ts).unwrap_err();
        assert_eq!(err, "fs.error.maxLimitReached");
    }

    #[test]
    fn test_save_text_file_atomic_overwrite() {
        let temp_dir = TempDir::new().unwrap();
        let file_path = temp_dir.path().join("test.nctx");

        // 1. 初回保存
        save_text_file(file_path.clone(), "Hello\nWorld".to_string(), None, None).unwrap();
        let content1 = fs::read_to_string(&file_path).unwrap();
        assert_eq!(content1, "Hello\r\nWorld");

        // 2. 上書き保存
        save_text_file(file_path.clone(), "Updated\r\nContent".to_string(), None, None).unwrap();
        let content2 = fs::read_to_string(&file_path).unwrap();
        assert_eq!(content2, "Updated\r\nContent");
    }

    #[test]
    fn test_encoding_roundtrip_all_variants() {
        let temp_dir = TempDir::new().unwrap();
        let sample = "こんにちは\nNoCapEdit\u{000B}\nテスト";

        for (enc, eol) in [
            ("UTF-8", "CRLF"),
            ("UTF-8(BOM)", "LF"),
            ("Shift_JIS", "CRLF"),
            ("EUC-JP", "LF"),
            ("UTF-16LE", "CR"),
            ("UTF-16BE", "CRLF"),
        ] {
            let file_path = temp_dir
                .path()
                .join(format!("test_{}_{}.txt", enc.replace('(', "_").replace(')', ""), eol));
            save_text_file(
                file_path.clone(),
                sample.to_string(),
                Some(enc.to_string()),
                Some(eol.to_string()),
            )
            .unwrap();

            if enc == "EUC-JP" {
                let read_res =
                    read_text_file_with_encoding(file_path, enc.to_string(), None).unwrap();
                assert_eq!(read_res.encoding, enc);
                assert_eq!(read_res.eol, eol);
                assert_eq!(read_res.content, "こんにちは\nNoCapEdit\u{000B}\nテスト");
            } else {
                let read_res = read_text_file(file_path, None).unwrap();
                assert_eq!(read_res.encoding, enc);
                assert_eq!(read_res.eol, eol);

                let expected_content = match eol {
                    "LF" => "こんにちは\nNoCapEdit\u{000B}\nテスト",
                    "CR" => "こんにちは\rNoCapEdit\u{000B}\rテスト",
                    _ => "こんにちは\r\nNoCapEdit\u{000B}\r\nテスト",
                };
                assert_eq!(read_res.content, expected_content);
            }
        }
    }

    #[test]
    fn test_detect_eol_majority_and_empty() {
        assert_eq!(detect_eol("a\r\nb\r\nc\nd", None), "CRLF");
        assert_eq!(detect_eol("a\nb\nc\r\nd", None), "LF");
        assert_eq!(detect_eol("a\rb\rc\nd", None), "CR");
        assert_eq!(detect_eol("no newline here", Some("LF")), "LF");
        assert_eq!(detect_eol("no newline here", None), "CRLF");
    }

    #[test]
    fn test_check_unmappable_chars() {
        // UTF系は常に0件
        let utf_res = check_unmappable_chars("絵文字🍣テスト".to_string(), "UTF-8".to_string());
        assert_eq!(utf_res.count, 0);
        assert!(utf_res.samples.is_empty());

        // Shift_JIS で表現不能な絵文字を検出
        let sjis_res =
            check_unmappable_chars("Hello 🍣🎉🍣 World".to_string(), "Shift_JIS".to_string());
        assert_eq!(sjis_res.count, 3);
        assert_eq!(sjis_res.samples, vec!["🍣".to_string(), "🎉".to_string()]);

        // EUC-JP でも表現不能文字を検出
        let euc_res = check_unmappable_chars("テスト①🍣".to_string(), "EUC-JP".to_string());
        assert!(euc_res.count >= 1);
    }

    #[test]
    fn test_resolve_target_dir() {
        let home = PathBuf::from("C:\\Users\\test\\Documents\\nce");

        // 有効かつ正常なタイムスタンプ -> home/yyyy/mm
        assert_eq!(
            resolve_target_dir(&home, "20261216_143103", true),
            home.join("2026").join("12")
        );

        // 無効 -> home 直下
        assert_eq!(
            resolve_target_dir(&home, "20261216_143103", false),
            home
        );

        // 不正な月（13月、00月）や不正フォーマット -> home 直下へフォールバック
        assert_eq!(
            resolve_target_dir(&home, "20261316_143103", true),
            home
        );
        assert_eq!(
            resolve_target_dir(&home, "20260016_143103", true),
            home
        );
        assert_eq!(
            resolve_target_dir(&home, "invalid_ts", true),
            home
        );
    }

    #[test]
    fn test_count_organizable_files() {
        let temp_dir = TempDir::new().unwrap();
        let home = temp_dir.path();

        // 対象ファイル
        File::create(home.join("20261216_143103.nctx")).unwrap();
        File::create(home.join("20261216_143103_1.nctx")).unwrap();
        File::create(home.join("20250101_000000_12.nctx")).unwrap();

        // 対象外ファイル（任意名、不正月、別拡張子、サブフォルダ内）
        File::create(home.join("memo.nctx")).unwrap();
        File::create(home.join("20261301_000000.nctx")).unwrap();
        File::create(home.join("20261216_143103.txt")).unwrap();
        File::create(home.join("file_organize_skipped_20261216_143103.txt")).unwrap();
        fs::create_dir_all(home.join("2026").join("12")).unwrap();
        File::create(home.join("2026").join("12").join("20261201_100000.nctx")).unwrap();

        let count = count_organizable_files(home.to_path_buf()).unwrap();
        assert_eq!(count, 3);
    }

    #[test]
    fn test_organize_existing_files_success_and_conflict() {
        let temp_dir = TempDir::new().unwrap();
        let home = temp_dir.path();

        // 1. 全成功ケース（ログ未作成）
        File::create(home.join("20261101_090000.nctx")).unwrap();
        let res1 = organize_existing_files(home.to_path_buf(), "20261216_150000".to_string()).unwrap();
        assert_eq!(res1.moved.len(), 1);
        assert_eq!(res1.skipped_count, 0);
        assert!(res1.log_file_name.is_none());
        assert!(!home.join("20261101_090000.nctx").exists());
        assert!(home.join("2026").join("11").join("20261101_090000.nctx").exists());

        // 2. 同名衝突スキップケース（ログ作成）
        fs::create_dir_all(home.join("2026").join("12")).unwrap();
        fs::write(home.join("2026").join("12").join("20261216_143103.nctx"), "existing").unwrap();
        fs::write(home.join("20261216_143103.nctx"), "duplicate").unwrap();
        fs::write(home.join("20261216_143200.nctx"), "movable").unwrap();

        let res2 = organize_existing_files(home.to_path_buf(), "20261216_150100".to_string()).unwrap();
        assert_eq!(res2.moved.len(), 1);
        assert_eq!(res2.moved[0].file_name, "20261216_143200.nctx");
        assert_eq!(res2.skipped_count, 1);
        let log_name = res2.log_file_name.expect("log file should be created");
        assert_eq!(log_name, "file_organize_skipped_20261216_150100.txt");
        assert!(home.join(&log_name).exists());
        // 既存ファイルは上書きされない
        assert_eq!(
            fs::read_to_string(home.join("2026").join("12").join("20261216_143103.nctx")).unwrap(),
            "existing"
        );
        // 衝突した直下ファイルもそのまま残る
        assert!(home.join("20261216_143103.nctx").exists());
    }

    #[test]
    fn test_cleanup_empty_parent_dirs_and_guards() {
        let temp_dir = TempDir::new().unwrap();
        let home = temp_dir.path().join("nce");
        fs::create_dir_all(&home).unwrap();

        // 1. 空 mm + 空 yyyy が削除され、home は保護される
        let dir_2026_12 = home.join("2026").join("12");
        fs::create_dir_all(&dir_2026_12).unwrap();
        let file1 = dir_2026_12.join("20261216_100000.nctx");
        File::create(&file1).unwrap();
        delete_text_file(file1, Some(home.clone())).unwrap();
        assert!(!dir_2026_12.exists());
        assert!(!home.join("2026").exists());
        assert!(home.exists());

        // 2. 同月に他ファイルがある場合は mm も yyyy も残る
        let dir_2026_11 = home.join("2026").join("11");
        fs::create_dir_all(&dir_2026_11).unwrap();
        let file2 = dir_2026_11.join("20261101_100000.nctx");
        let file3 = dir_2026_11.join("20261102_100000.nctx");
        File::create(&file2).unwrap();
        File::create(&file3).unwrap();
        delete_text_file(file2, Some(home.clone())).unwrap();
        assert!(dir_2026_11.exists());
        assert!(file3.exists());

        // 3. 同年に他月がある場合は mm のみ消え yyyy は残る
        let dir_2026_10 = home.join("2026").join("10");
        fs::create_dir_all(&dir_2026_10).unwrap();
        let file4 = dir_2026_10.join("20261001_100000.nctx");
        File::create(&file4).unwrap();
        delete_text_file(file4, Some(home.clone())).unwrap();
        assert!(!dir_2026_10.exists());
        assert!(home.join("2026").exists());

        // 4. home 外のファイルは空フォルダ削除を行わない
        let external_dir = temp_dir.path().join("external").join("sub");
        fs::create_dir_all(&external_dir).unwrap();
        let ext_file = external_dir.join("20261216_100000.nctx");
        File::create(&ext_file).unwrap();
        delete_text_file(ext_file, Some(home.clone())).unwrap();
        assert!(external_dir.exists());
    }

    #[test]
    fn test_extract_font_names_prefers_japanese_display_name() {
        let families = vec![
            ("MS Mincho".to_string(), fontdb::Language::English_UnitedStates),
            ("ＭＳ 明朝".to_string(), fontdb::Language::Japanese_Japan),
        ];
        let result = extract_font_names(&families).unwrap();
        assert_eq!(result.0, "MS Mincho");
        assert_eq!(result.1, "ＭＳ 明朝");
    }

    #[test]
    fn test_extract_font_names_falls_back_to_primary_family() {
        let families = vec![
            ("Consolas".to_string(), fontdb::Language::English_UnitedStates),
        ];
        let result = extract_font_names(&families).unwrap();
        assert_eq!(result.0, "Consolas");
        assert_eq!(result.1, "Consolas");
        assert!(extract_font_names(&[]).is_none());
    }

    #[test]
    fn test_collect_unique_fonts_merges_and_sorts_case_insensitively() {
        let entries = vec![
            SystemFontInfo {
                family: "Yu Gothic".to_string(),
                display_name: "Yu Gothic".to_string(),
                is_monospace: false,
            },
            SystemFontInfo {
                family: "Yu Gothic".to_string(),
                display_name: "游ゴシック".to_string(),
                is_monospace: false,
            },
            SystemFontInfo {
                family: "consolas".to_string(),
                display_name: "consolas".to_string(),
                is_monospace: false,
            },
            SystemFontInfo {
                family: "consolas".to_string(),
                display_name: "consolas".to_string(),
                is_monospace: true,
            },
            SystemFontInfo {
                family: "Arial".to_string(),
                display_name: "Arial".to_string(),
                is_monospace: false,
            },
        ];

        let fonts = collect_unique_fonts(entries);
        assert_eq!(fonts.len(), 3);
        assert_eq!(fonts[0].family, "Arial");
        assert_eq!(fonts[1].family, "consolas");
        assert!(fonts[1].is_monospace);
        assert_eq!(fonts[2].family, "Yu Gothic");
        assert_eq!(fonts[2].display_name, "游ゴシック");
    }
}

