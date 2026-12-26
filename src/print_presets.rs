use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tempfile::NamedTempFile;

use crate::settings::{
    has_any_margin_text, sanitize_orientation, sanitize_paper_size, sanitize_print_font_size_pt,
    sanitize_print_line_height, sanitize_selection_line_number_mode,
};

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct PrintPresetData {
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_font_size_pt")]
    pub font_size_pt: f32,
    #[serde(default = "default_line_height")]
    pub line_height: f32,
    #[serde(default)]
    pub line_numbers: bool,
    #[serde(default = "default_selection_mode")]
    pub selection_line_number_mode: String,
    #[serde(default = "default_paper_size")]
    pub paper_size: String,
    #[serde(default = "default_orientation")]
    pub orientation: String,
    #[serde(default = "default_margin")]
    pub margin_top_mm: u32,
    #[serde(default = "default_margin")]
    pub margin_bottom_mm: u32,
    #[serde(default = "default_margin")]
    pub margin_left_mm: u32,
    #[serde(default = "default_margin")]
    pub margin_right_mm: u32,
    #[serde(default)]
    pub header_left: String,
    #[serde(default)]
    pub header_center: String,
    #[serde(default)]
    pub header_right: String,
    #[serde(default)]
    pub footer_left: String,
    #[serde(default)]
    pub footer_center: String,
    #[serde(default)]
    pub footer_right: String,
}

fn default_font_family() -> String {
    "default".to_string()
}

fn default_font_size_pt() -> f32 {
    10.5
}

fn default_line_height() -> f32 {
    1.5
}

fn default_selection_mode() -> String {
    "original".to_string()
}

fn default_paper_size() -> String {
    "A4".to_string()
}

fn default_orientation() -> String {
    "portrait".to_string()
}

fn default_margin() -> u32 {
    20
}

impl Default for PrintPresetData {
    fn default() -> Self {
        Self {
            font_family: default_font_family(),
            font_size_pt: default_font_size_pt(),
            line_height: default_line_height(),
            line_numbers: false,
            selection_line_number_mode: default_selection_mode(),
            paper_size: default_paper_size(),
            orientation: default_orientation(),
            margin_top_mm: default_margin(),
            margin_bottom_mm: default_margin(),
            margin_left_mm: default_margin(),
            margin_right_mm: default_margin(),
            header_left: String::new(),
            header_center: String::new(),
            header_right: String::new(),
            footer_left: String::new(),
            footer_center: String::new(),
            footer_right: String::new(),
        }
    }
}

impl PrintPresetData {
    pub fn sanitize(&mut self) {
        if self.font_family.trim().is_empty() {
            self.font_family = default_font_family();
        }
        self.font_size_pt = sanitize_print_font_size_pt(self.font_size_pt);
        self.line_height = sanitize_print_line_height(self.line_height);
        self.selection_line_number_mode =
            sanitize_selection_line_number_mode(&self.selection_line_number_mode);
        self.paper_size = sanitize_paper_size(&self.paper_size);
        self.orientation = sanitize_orientation(&self.orientation);

        let top_min =
            if has_any_margin_text(&self.header_left, &self.header_center, &self.header_right) {
                12
            } else {
                0
            };
        let bottom_min =
            if has_any_margin_text(&self.footer_left, &self.footer_center, &self.footer_right) {
                12
            } else {
                0
            };

        self.margin_top_mm = self.margin_top_mm.clamp(top_min, 50);
        self.margin_bottom_mm = self.margin_bottom_mm.clamp(bottom_min, 50);
        self.margin_left_mm = self.margin_left_mm.clamp(0, 50);
        self.margin_right_mm = self.margin_right_mm.clamp(0, 50);
    }
}

pub fn presets_dir(home_folder: &Path) -> PathBuf {
    home_folder.join("config").join("print")
}

pub fn validate_preset_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 100 {
        return Err("print.preset.error.invalidName".to_string());
    }
    if trimmed == "." || trimmed == ".." || trimmed.ends_with('.') {
        return Err("print.preset.error.invalidName".to_string());
    }

    const FORBIDDEN_CHARS: [char; 9] = ['\\', '/', ':', '*', '?', '"', '<', '>', '|'];
    if trimmed
        .chars()
        .any(|c| c.is_control() || FORBIDDEN_CHARS.contains(&c))
    {
        return Err("print.preset.error.invalidName".to_string());
    }

    let upper = trimmed.to_ascii_uppercase();
    let base = upper.split('.').next().unwrap_or("");
    const RESERVED_NAMES: [&str; 22] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
        "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if RESERVED_NAMES.contains(&base) {
        return Err("print.preset.error.invalidName".to_string());
    }

    Ok(trimmed.to_string())
}

pub fn list_presets(home_folder: &Path) -> Result<Vec<String>, String> {
    let dir = presets_dir(home_folder);
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;
    let mut names = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension().and_then(|s| s.to_str()) {
                if ext.eq_ignore_ascii_case("json") {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        names.push(stem.to_string());
                    }
                }
            }
        }
    }
    names.sort();
    Ok(names)
}

pub fn load_preset(home_folder: &Path, name: &str) -> Result<PrintPresetData, String> {
    let valid_name = validate_preset_name(name)?;
    let path = presets_dir(home_folder).join(format!("{}.json", valid_name));
    let content = fs::read_to_string(&path).map_err(|_| "print.preset.error.notFound".to_string())?;
    let mut data: PrintPresetData =
        serde_json::from_str(&content).map_err(|_| "print.preset.error.corrupted".to_string())?;
    data.sanitize();
    Ok(data)
}

pub fn save_preset(home_folder: &Path, name: &str, preset: &PrintPresetData) -> Result<(), String> {
    let valid_name = validate_preset_name(name)?;
    let dir = presets_dir(home_folder);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    let mut sanitized = preset.clone();
    sanitized.sanitize();
    let json = serde_json::to_string_pretty(&sanitized).map_err(|e| e.to_string())?;

    let target_path = dir.join(format!("{}.json", valid_name));
    let mut tmp = NamedTempFile::new_in(&dir).map_err(|e| e.to_string())?;
    tmp.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    tmp.persist(&target_path).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_preset(home_folder: &Path, name: &str) -> Result<(), String> {
    let valid_name = validate_preset_name(name)?;
    let path = presets_dir(home_folder).join(format!("{}.json", valid_name));
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_validate_preset_name() {
        assert_eq!(validate_preset_name(" ページ中央設定 ").unwrap(), "ページ中央設定");
        assert!(validate_preset_name("").is_err());
        assert!(validate_preset_name("   ").is_err());
        assert!(validate_preset_name("..").is_err());
        assert!(validate_preset_name("a/b").is_err());
        assert!(validate_preset_name("a\\b").is_err());
        assert!(validate_preset_name("a:b").is_err());
        assert!(validate_preset_name("CON").is_err());
        assert!(validate_preset_name("nul.txt").is_err());
        assert!(validate_preset_name("trailing.").is_err());
    }

    #[test]
    fn test_preset_crud_and_corrupted_json() {
        let temp_dir = TempDir::new().unwrap();
        let home = temp_dir.path();

        // 初期状態は空
        assert_eq!(list_presets(home).unwrap(), Vec::<String>::new());

        // 保存＆一覧＆読み込み（サニタイズ確認含む）
        let preset = PrintPresetData {
            font_family: "ＭＳ 明朝".to_string(),
            font_size_pt: 8.5,
            line_height: 1.4,
            line_numbers: true,
            selection_line_number_mode: "renumber".to_string(),
            paper_size: "B5-JIS".to_string(),
            orientation: "landscape".to_string(),
            margin_top_mm: 5,
            margin_bottom_mm: 20,
            margin_left_mm: 15,
            margin_right_mm: 15,
            header_left: "&f".to_string(),
            header_center: "".to_string(),
            header_right: "".to_string(),
            footer_left: "".to_string(),
            footer_center: "&p/&a".to_string(),
            footer_right: "".to_string(),
        };
        save_preset(home, "コード印刷", &preset).unwrap();
        assert_eq!(list_presets(home).unwrap(), vec!["コード印刷".to_string()]);

        let loaded = load_preset(home, "コード印刷").unwrap();
        assert_eq!(loaded.font_family, "ＭＳ 明朝");
        assert_eq!(loaded.paper_size, "B5-JIS");
        assert_eq!(loaded.margin_top_mm, 12); // ヘッダーありのため12mmへ引き上げ

        // 破損JSONのエラーハンドリング
        let bad_path = presets_dir(home).join("broken.json");
        fs::write(&bad_path, "{ invalid json").unwrap();
        assert_eq!(
            load_preset(home, "broken").unwrap_err(),
            "print.preset.error.corrupted"
        );

        // 削除
        delete_preset(home, "コード印刷").unwrap();
        delete_preset(home, "broken").unwrap();
        assert_eq!(list_presets(home).unwrap(), Vec::<String>::new());
    }
}
