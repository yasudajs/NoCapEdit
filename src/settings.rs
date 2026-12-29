use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

// デフォルト設定
const DEFAULT_THEME: &str = "dark";
const DEFAULT_FONT_SIZE: u32 = 20;
const DEFAULT_FONT_FAMILY: &str = "default";
const DEFAULT_LINE_HEIGHT: f32 = 1.5;
const DEFAULT_TAB_BEHAVIOR: &str = "tab4";
const DEFAULT_SAVE_MODE: &str = "auto";
const DEFAULT_FILE_ORGANIZATION: bool = true;
const DEFAULT_ENCODING: &str = "UTF-8";
const DEFAULT_EOL: &str = "CRLF";

// パス・ファイル関連設定
pub const APP_DIR_NAME: &str = "NoCapEdit";
pub const HOME_DIR_NAME: &str = "nce";

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AppSettings {
    pub home_folder: PathBuf,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_line_height")]
    pub line_height: f32,
    #[serde(default = "default_tab_behavior")]
    pub tab_behavior: String,
    #[serde(default = "default_save_mode")]
    pub save_mode: String,
    #[serde(default = "default_char_count_mode")]
    pub char_count_mode: String,
    #[serde(default = "default_word_wrap")]
    pub word_wrap: bool,
    #[serde(default = "default_line_numbers")]
    pub line_numbers: bool,
    #[serde(default = "default_ruler")]
    pub ruler: bool,
    #[serde(default = "default_indent_guides")]
    pub indent_guides: bool,
    #[serde(default = "default_invisible_characters")]
    pub invisible_characters: bool,
    #[serde(default = "default_eof_marker")]
    pub eof_marker: bool,
    #[serde(default = "default_auto_indent")]
    pub auto_indent: bool,
    #[serde(default = "default_auto_close_brackets")]
    pub auto_close_brackets: bool,
    #[serde(default = "default_file_organization_legacy")]
    pub file_organization: bool,
    #[serde(default = "default_encoding")]
    pub default_encoding: String,
    #[serde(default = "default_eol")]
    pub default_eol: String,
    #[serde(default)]
    pub print_settings: PrintSettings,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct PrintSettings {
    #[serde(default)]
    pub remember: bool,
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_print_font_size_pt")]
    pub font_size_pt: f32,
    #[serde(default = "default_line_height")]
    pub line_height: f32,
    #[serde(default)]
    pub line_numbers: bool,
    #[serde(default = "default_selection_line_number_mode")]
    pub selection_line_number_mode: String,
    #[serde(default = "default_paper_size")]
    pub paper_size: String,
    #[serde(default = "default_orientation")]
    pub orientation: String,
    #[serde(default = "default_margin_mm")]
    pub margin_top_mm: u32,
    #[serde(default = "default_margin_mm")]
    pub margin_bottom_mm: u32,
    #[serde(default = "default_margin_mm")]
    pub margin_left_mm: u32,
    #[serde(default = "default_margin_mm")]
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

fn default_print_font_size_pt() -> f32 {
    10.5
}

fn default_selection_line_number_mode() -> String {
    "original".to_string()
}

fn default_paper_size() -> String {
    "A4".to_string()
}

fn default_orientation() -> String {
    "portrait".to_string()
}

fn default_margin_mm() -> u32 {
    20
}

impl Default for PrintSettings {
    fn default() -> Self {
        Self {
            remember: false,
            font_family: default_font_family(),
            font_size_pt: default_print_font_size_pt(),
            line_height: default_line_height(),
            line_numbers: false,
            selection_line_number_mode: default_selection_line_number_mode(),
            paper_size: default_paper_size(),
            orientation: default_orientation(),
            margin_top_mm: default_margin_mm(),
            margin_bottom_mm: default_margin_mm(),
            margin_left_mm: default_margin_mm(),
            margin_right_mm: default_margin_mm(),
            header_left: String::new(),
            header_center: String::new(),
            header_right: String::new(),
            footer_left: String::new(),
            footer_center: String::new(),
            footer_right: String::new(),
        }
    }
}

pub fn sanitize_print_font_size_pt(val: f32) -> f32 {
    if val.is_finite() {
        val.clamp(6.0, 72.0)
    } else {
        default_print_font_size_pt()
    }
}

pub fn sanitize_print_line_height(val: f32) -> f32 {
    if val.is_finite() {
        val.clamp(1.0, 3.0)
    } else {
        default_line_height()
    }
}

pub fn sanitize_selection_line_number_mode(mode: &str) -> String {
    match mode {
        "original" | "renumber" => mode.to_string(),
        _ => default_selection_line_number_mode(),
    }
}

pub fn sanitize_paper_size(size: &str) -> String {
    match size {
        "A4" | "A3" | "A5" | "B4-JIS" | "B5-JIS" | "B5-ISO" | "Letter" | "Legal" => {
            size.to_string()
        }
        _ => default_paper_size(),
    }
}

pub fn sanitize_orientation(orientation: &str) -> String {
    match orientation {
        "portrait" | "landscape" => orientation.to_string(),
        _ => default_orientation(),
    }
}

pub fn has_any_margin_text(left: &str, center: &str, right: &str) -> bool {
    !left.trim().is_empty() || !center.trim().is_empty() || !right.trim().is_empty()
}

impl PrintSettings {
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

        let margin_min = if has_any_margin_text(&self.header_left, &self.header_center, &self.header_right)
            || has_any_margin_text(&self.footer_left, &self.footer_center, &self.footer_right)
        {
            12
        } else {
            0
        };

        self.margin_top_mm = self.margin_top_mm.clamp(margin_min, 50);
        self.margin_bottom_mm = self.margin_bottom_mm.clamp(margin_min, 50);
        self.margin_left_mm = self.margin_left_mm.clamp(margin_min, 50);
        self.margin_right_mm = self.margin_right_mm.clamp(margin_min, 50);
    }
}

fn default_theme() -> String {
    DEFAULT_THEME.to_string()
}

fn default_font_size() -> u32 {
    DEFAULT_FONT_SIZE
}

fn default_font_family() -> String {
    DEFAULT_FONT_FAMILY.to_string()
}

fn default_line_height() -> f32 {
    DEFAULT_LINE_HEIGHT
}

fn default_tab_behavior() -> String {
    DEFAULT_TAB_BEHAVIOR.to_string()
}

fn default_save_mode() -> String {
    DEFAULT_SAVE_MODE.to_string()
}

fn default_char_count_mode() -> String {
    "with_newline".to_string()
}

fn default_word_wrap() -> bool {
    true
}

fn default_line_numbers() -> bool {
    false
}

fn default_ruler() -> bool {
    false
}

fn default_indent_guides() -> bool {
    false
}

fn default_invisible_characters() -> bool {
    false
}

fn default_eof_marker() -> bool {
    true
}

fn default_auto_indent() -> bool {
    true
}

fn default_auto_close_brackets() -> bool {
    true
}

fn default_file_organization_legacy() -> bool {
    false
}

fn default_encoding() -> String {
    DEFAULT_ENCODING.to_string()
}

fn default_eol() -> String {
    DEFAULT_EOL.to_string()
}

pub fn sanitize_encoding(enc: &str) -> String {
    match enc {
        "UTF-8" | "UTF-8(BOM)" | "Shift_JIS" | "EUC-JP" | "UTF-16LE" | "UTF-16BE" => {
            enc.to_string()
        }
        _ => DEFAULT_ENCODING.to_string(),
    }
}

pub fn sanitize_eol(eol: &str) -> String {
    match eol {
        "CRLF" | "LF" | "CR" => eol.to_string(),
        _ => DEFAULT_EOL.to_string(),
    }
}

#[derive(Debug, Serialize)]
pub struct SettingsResponse {
    pub home_folder: String,
    pub theme: String,
    pub font_size: u32,
    pub font_family: String,
    pub line_height: f32,
    pub tab_behavior: String,
    pub save_mode: String,
    pub char_count_mode: String,
    pub word_wrap: bool,
    pub line_numbers: bool,
    pub ruler: bool,
    pub indent_guides: bool,
    pub invisible_characters: bool,
    pub eof_marker: bool,
    pub auto_indent: bool,
    pub auto_close_brackets: bool,
    pub file_organization: bool,
    pub default_encoding: String,
    pub default_eol: String,
    pub print_settings: PrintSettings,
    pub is_first_launch: bool,
    pub home_folder_exists: bool,
    pub app_version: String,
}

impl AppSettings {
    pub fn config_path() -> PathBuf {
        let app_data = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
        app_data.join(APP_DIR_NAME).join("config.json")
    }

    pub fn load() -> Self {
        let mut settings = if let Ok(content) = fs::read_to_string(Self::config_path()) {
            if let Ok(s) = serde_json::from_str(&content) {
                s
            } else {
                Self::default()
            }
        } else {
            Self::default()
        };

        // 異常値防止: フロントエンドの選択可能範囲と一致させてサニタイズ
        settings.font_size = settings.font_size.clamp(8, 72);
        settings.line_height = settings.line_height.clamp(1.0, 3.0);
        settings.tab_behavior = match settings.tab_behavior.as_str() {
            "tab" | "tab4" => "tab4".to_string(),
            "tab2" => "tab2".to_string(),
            "space4" => "space4".to_string(),
            "space2" => "space2".to_string(),
            _ => DEFAULT_TAB_BEHAVIOR.to_string(),
        };
        settings.default_encoding = sanitize_encoding(&settings.default_encoding);
        settings.default_eol = sanitize_eol(&settings.default_eol);
        settings.print_settings.sanitize();

        settings
    }

    pub fn save(&self) -> Result<(), Box<dyn std::error::Error>> {
        let config_path = Self::config_path();
        if let Some(parent) = config_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(self)?;
        fs::write(config_path, json)?;
        Ok(())
    }

    pub fn exists() -> bool {
        Self::config_path().exists()
    }
}

impl Default for AppSettings {
    fn default() -> Self {
        let documents = dirs::document_dir()
            .unwrap_or_else(|| {
                let profile = std::env::var("USERPROFILE")
                    .or_else(|_| std::env::var("HOME"))
                    .unwrap_or_else(|_| ".".to_string());
                PathBuf::from(profile)
            });
        Self {
            home_folder: documents.join(HOME_DIR_NAME),
            theme: default_theme(),
            font_size: default_font_size(),
            font_family: default_font_family(),
            line_height: default_line_height(),
            tab_behavior: default_tab_behavior(),
            save_mode: default_save_mode(),
            char_count_mode: default_char_count_mode(),
            word_wrap: default_word_wrap(),
            line_numbers: default_line_numbers(),
            ruler: default_ruler(),
            indent_guides: default_indent_guides(),
            invisible_characters: default_invisible_characters(),
            eof_marker: default_eof_marker(),
            auto_indent: default_auto_indent(),
            auto_close_brackets: default_auto_close_brackets(),
            file_organization: DEFAULT_FILE_ORGANIZATION,
            default_encoding: default_encoding(),
            default_eol: default_eol(),
            print_settings: PrintSettings::default(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_settings_clamp_ranges() {
        let mut s = AppSettings::default();

        // 下限超過テスト
        s.font_size = 0;
        s.line_height = 0.5;
        s.font_size = s.font_size.clamp(8, 72);
        s.line_height = s.line_height.clamp(1.0, 3.0);
        assert_eq!(s.font_size, 8);
        assert_eq!(s.line_height, 1.0);

        // 上限超過テスト
        s.font_size = 999;
        s.line_height = 10.0;
        s.font_size = s.font_size.clamp(8, 72);
        s.line_height = s.line_height.clamp(1.0, 3.0);
        assert_eq!(s.font_size, 72);
        assert_eq!(s.line_height, 3.0);
    }

    #[test]
    fn test_line_numbers_default_and_deserialize() {
        // デフォルト値は false
        let s = AppSettings::default();
        assert_eq!(s.line_numbers, false);

        // JSONからline_numbersが欠落していてもfalseにフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.line_numbers, false);

        // JSONでtrueが指定されている場合はtrueとしてパース
        let json_true = r#"{"home_folder":"C:\\temp","line_numbers":true}"#;
        let parsed_true: AppSettings = serde_json::from_str(json_true).unwrap();
        assert_eq!(parsed_true.line_numbers, true);
    }

    #[test]
    fn test_ruler_default_and_deserialize() {
        // デフォルト値は false
        let s = AppSettings::default();
        assert_eq!(s.ruler, false);

        // JSONからrulerが欠落していてもfalseにフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.ruler, false);

        // JSONでtrueが指定されている場合はtrueとしてパース
        let json_true = r#"{"home_folder":"C:\\temp","ruler":true}"#;
        let parsed_true: AppSettings = serde_json::from_str(json_true).unwrap();
        assert_eq!(parsed_true.ruler, true);
    }

    #[test]
    fn test_indent_guides_default_and_deserialize() {
        // デフォルト値は false
        let s = AppSettings::default();
        assert_eq!(s.indent_guides, false);

        // JSONからindent_guidesが欠落していてもfalseにフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.indent_guides, false);

        // JSONでtrueが指定されている場合はtrueとしてパース
        let json_true = r#"{"home_folder":"C:\\temp","indent_guides":true}"#;
        let parsed_true: AppSettings = serde_json::from_str(json_true).unwrap();
        assert_eq!(parsed_true.indent_guides, true);
    }

    #[test]
    fn test_invisible_characters_default_and_deserialize() {
        // デフォルト値は false
        let s = AppSettings::default();
        assert_eq!(s.invisible_characters, false);

        // JSONからinvisible_charactersが欠落していてもfalseにフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.invisible_characters, false);

        // JSONでtrueが指定されている場合はtrueとしてパース
        let json_true = r#"{"home_folder":"C:\\temp","invisible_characters":true}"#;
        let parsed_true: AppSettings = serde_json::from_str(json_true).unwrap();
        assert_eq!(parsed_true.invisible_characters, true);
    }

    #[test]
    fn test_eof_marker_default_and_deserialize() {
        // デフォルト値は true
        let s = AppSettings::default();
        assert_eq!(s.eof_marker, true);

        // JSONからeof_markerが欠落していてもtrueにフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.eof_marker, true);

        // JSONでfalseが指定されている場合はfalseとしてパース
        let json_false = r#"{"home_folder":"C:\\temp","eof_marker":false}"#;
        let parsed_false: AppSettings = serde_json::from_str(json_false).unwrap();
        assert_eq!(parsed_false.eof_marker, false);
    }

    #[test]
    fn test_tab_behavior_default_and_sanitize() {
        // デフォルト値は "tab4"
        let s = AppSettings::default();
        assert_eq!(s.tab_behavior, "tab4");

        // 過去バージョンの "tab" を "tab4" に正規化
        let mut s_old = AppSettings {
            tab_behavior: "tab".to_string(),
            ..AppSettings::default()
        };
        s_old.tab_behavior = match s_old.tab_behavior.as_str() {
            "tab" | "tab4" => "tab4".to_string(),
            "tab2" => "tab2".to_string(),
            "space4" => "space4".to_string(),
            "space2" => "space2".to_string(),
            _ => DEFAULT_TAB_BEHAVIOR.to_string(),
        };
        assert_eq!(s_old.tab_behavior, "tab4");

        // "tab2", "space4", "space2" はそのまま保持
        for valid in &["tab2", "space4", "space2", "tab4"] {
            let sanitized = match *valid {
                "tab" | "tab4" => "tab4".to_string(),
                "tab2" => "tab2".to_string(),
                "space4" => "space4".to_string(),
                "space2" => "space2".to_string(),
                _ => DEFAULT_TAB_BEHAVIOR.to_string(),
            };
            assert_eq!(sanitized, *valid);
        }

        // 不正値は "tab4" にフォールバック
        let invalid = "invalid_behavior";
        let fallback = match invalid {
            "tab" | "tab4" => "tab4".to_string(),
            "tab2" => "tab2".to_string(),
            "space4" => "space4".to_string(),
            "space2" => "space2".to_string(),
            _ => DEFAULT_TAB_BEHAVIOR.to_string(),
        };
        assert_eq!(fallback, "tab4");
    }

    #[test]
    fn test_auto_indent_and_brackets_default_and_deserialize() {
        // デフォルト値はどちらも true
        let s = AppSettings::default();
        assert_eq!(s.auto_indent, true);
        assert_eq!(s.auto_close_brackets, true);

        // JSONから欠落していても true にフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.auto_indent, true);
        assert_eq!(parsed.auto_close_brackets, true);

        // JSONで false が指定されている場合は false としてパース
        let json_false = r#"{"home_folder":"C:\\temp","auto_indent":false,"auto_close_brackets":false}"#;
        let parsed_false: AppSettings = serde_json::from_str(json_false).unwrap();
        assert_eq!(parsed_false.auto_indent, false);
        assert_eq!(parsed_false.auto_close_brackets, false);
    }

    #[test]
    fn test_file_organization_default_and_deserialize() {
        // 新規デフォルト値は true（有効）
        let s = AppSettings::default();
        assert_eq!(s.file_organization, true);

        // 既存 config.json（file_organization キー欠落）は false（無効）にフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.file_organization, false);

        // 明示的に true / false が指定されている場合はそのままパース
        let json_true = r#"{"home_folder":"C:\\temp","file_organization":true}"#;
        let parsed_true: AppSettings = serde_json::from_str(json_true).unwrap();
        assert_eq!(parsed_true.file_organization, true);

        let json_false = r#"{"home_folder":"C:\\temp","file_organization":false}"#;
        let parsed_false: AppSettings = serde_json::from_str(json_false).unwrap();
        assert_eq!(parsed_false.file_organization, false);
    }

    #[test]
    fn test_default_encoding_and_eol_deserialize_and_sanitize() {
        let s = AppSettings::default();
        assert_eq!(s.default_encoding, "UTF-8");
        assert_eq!(s.default_eol, "CRLF");

        // 既存 config.json（キー欠落）は UTF-8 / CRLF にフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.default_encoding, "UTF-8");
        assert_eq!(parsed.default_eol, "CRLF");

        // 明示指定時はそのままパース
        let json_custom = r#"{"home_folder":"C:\\temp","default_encoding":"Shift_JIS","default_eol":"LF"}"#;
        let parsed_custom: AppSettings = serde_json::from_str(json_custom).unwrap();
        assert_eq!(parsed_custom.default_encoding, "Shift_JIS");
        assert_eq!(parsed_custom.default_eol, "LF");

        // サニタイズ
        assert_eq!(sanitize_encoding("UTF-8(BOM)"), "UTF-8(BOM)");
        assert_eq!(sanitize_encoding("UNKNOWN"), "UTF-8");
        assert_eq!(sanitize_eol("CR"), "CR");
        assert_eq!(sanitize_eol("UNKNOWN"), "CRLF");
    }

    #[test]
    fn test_print_settings_default_and_deserialize() {
        let s = AppSettings::default();
        assert_eq!(s.print_settings.remember, false);
        assert_eq!(s.print_settings.paper_size, "A4");
        assert_eq!(s.print_settings.margin_top_mm, 20);

        // 旧 config.json（print_settings キー欠落）でも安全にデフォルトへフォールバック
        let json_missing = r#"{"home_folder":"C:\\temp"}"#;
        let parsed: AppSettings = serde_json::from_str(json_missing).unwrap();
        assert_eq!(parsed.print_settings, PrintSettings::default());
    }

    #[test]
    fn test_print_settings_sanitize_and_margin_limits() {
        let mut p = PrintSettings {
            remember: true,
            font_family: "   ".to_string(),
            font_size_pt: 2.0,
            line_height: 9.0,
            line_numbers: true,
            selection_line_number_mode: "invalid".to_string(),
            paper_size: "B99".to_string(),
            orientation: "diagonal".to_string(),
            margin_top_mm: 3,
            margin_bottom_mm: 5,
            margin_left_mm: 100,
            margin_right_mm: 0,
            header_left: "&f".to_string(),
            header_center: "".to_string(),
            header_right: "".to_string(),
            footer_left: "".to_string(),
            footer_center: "&p/&a".to_string(),
            footer_right: "".to_string(),
        };

        p.sanitize();
        assert_eq!(p.font_family, "default");
        assert_eq!(p.font_size_pt, 6.0);
        assert_eq!(p.line_height, 3.0);
        assert_eq!(p.selection_line_number_mode, "original");
        assert_eq!(p.paper_size, "A4");
        assert_eq!(p.orientation, "portrait");
        // ヘッダー・フッター入力があるため上下左右余白の最小値は 12mm
        assert_eq!(p.margin_top_mm, 12);
        assert_eq!(p.margin_bottom_mm, 12);
        assert_eq!(p.margin_left_mm, 50);
        assert_eq!(p.margin_right_mm, 12);

        // ヘッダー・フッターが空なら 0mm まで許可される
        p.header_left.clear();
        p.footer_center.clear();
        p.margin_top_mm = 0;
        p.margin_bottom_mm = 0;
        p.margin_right_mm = 0;
        p.sanitize();
        assert_eq!(p.margin_top_mm, 0);
        assert_eq!(p.margin_bottom_mm, 0);
        assert_eq!(p.margin_right_mm, 0);
    }
}
