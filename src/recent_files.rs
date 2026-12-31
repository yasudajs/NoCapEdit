use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tempfile::NamedTempFile;

use crate::settings::APP_DIR_NAME;

pub const MAX_RECENT_FILES: usize = 100;
const RECENT_FILES_VERSION: u32 = 1;
const RECENT_FILES_NAME: &str = "recent_files.json";

fn default_version() -> u32 {
    RECENT_FILES_VERSION
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq)]
pub struct RecentFilesStore {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub items: Vec<String>,
}

impl Default for RecentFilesStore {
    fn default() -> Self {
        Self {
            version: RECENT_FILES_VERSION,
            items: Vec::new(),
        }
    }
}

pub fn recent_files_path() -> PathBuf {
    let app_data = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    app_data.join(APP_DIR_NAME).join(RECENT_FILES_NAME)
}

fn normalize_path_key(path: &str) -> String {
    let trimmed = path.trim();
    if cfg!(windows) {
        trimmed.replace('/', "\\").to_lowercase()
    } else {
        trimmed.to_string()
    }
}

fn sanitize_items(raw_items: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for item in raw_items {
        let trimmed = item.trim();
        if trimmed.is_empty() {
            continue;
        }
        let key = normalize_path_key(trimmed);
        if seen.insert(key) {
            result.push(trimmed.to_string());
            if result.len() >= MAX_RECENT_FILES {
                break;
            }
        }
    }
    result
}

fn load_store_at(store_path: &Path) -> RecentFilesStore {
    let Ok(content) = fs::read_to_string(store_path) else {
        return RecentFilesStore::default();
    };
    let Ok(mut store) = serde_json::from_str::<RecentFilesStore>(&content) else {
        return RecentFilesStore::default();
    };
    store.version = RECENT_FILES_VERSION;
    store.items = sanitize_items(store.items);
    store
}

fn save_store_at(store_path: &Path, store: &RecentFilesStore) -> Result<(), String> {
    let parent = store_path
        .parent()
        .ok_or_else(|| "Invalid recent files path".to_string())?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;

    let mut sanitized = RecentFilesStore {
        version: RECENT_FILES_VERSION,
        items: sanitize_items(store.items.clone()),
    };
    sanitized.items.truncate(MAX_RECENT_FILES);

    let json = serde_json::to_string_pretty(&sanitized).map_err(|e| e.to_string())?;
    let mut tmp = NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    tmp.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    tmp.persist(store_path).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_recent_files() -> Vec<String> {
    load_store_at(&recent_files_path()).items
}

pub fn add_recent_file(file_path: &str) -> Result<Vec<String>, String> {
    add_recent_file_at(&recent_files_path(), file_path)
}

pub fn remove_recent_file(file_path: &str) -> Result<Vec<String>, String> {
    remove_recent_file_at(&recent_files_path(), file_path)
}

pub fn replace_recent_file(old_path: &str, new_path: &str) -> Result<Vec<String>, String> {
    replace_recent_file_at(&recent_files_path(), old_path, new_path)
}

pub fn replace_recent_files_batch(pairs: &[(String, String)]) -> Result<Vec<String>, String> {
    replace_recent_files_batch_at(&recent_files_path(), pairs)
}

pub fn clear_recent_files() -> Result<(), String> {
    clear_recent_files_at(&recent_files_path())
}

fn add_recent_file_at(store_path: &Path, file_path: &str) -> Result<Vec<String>, String> {
    let trimmed = file_path.trim();
    let mut store = load_store_at(store_path);
    if trimmed.is_empty() {
        return Ok(store.items);
    }

    let target_key = normalize_path_key(trimmed);
    store
        .items
        .retain(|item| normalize_path_key(item) != target_key);
    store.items.insert(0, trimmed.to_string());
    store.items.truncate(MAX_RECENT_FILES);

    save_store_at(store_path, &store)?;
    Ok(store.items)
}

fn remove_recent_file_at(store_path: &Path, file_path: &str) -> Result<Vec<String>, String> {
    let trimmed = file_path.trim();
    let mut store = load_store_at(store_path);
    if trimmed.is_empty() {
        return Ok(store.items);
    }

    let target_key = normalize_path_key(trimmed);
    let before_len = store.items.len();
    store
        .items
        .retain(|item| normalize_path_key(item) != target_key);
    if store.items.len() != before_len {
        save_store_at(store_path, &store)?;
    }
    Ok(store.items)
}

fn replace_recent_file_at(
    store_path: &Path,
    old_path: &str,
    new_path: &str,
) -> Result<Vec<String>, String> {
    let old_trimmed = old_path.trim();
    let new_trimmed = new_path.trim();
    let mut store = load_store_at(store_path);
    if old_trimmed.is_empty() || new_trimmed.is_empty() {
        return Ok(store.items);
    }

    let old_key = normalize_path_key(old_trimmed);
    let mut changed = false;
    for item in &mut store.items {
        if normalize_path_key(item) == old_key {
            *item = new_trimmed.to_string();
            changed = true;
        }
    }

    if changed {
        store.items = sanitize_items(store.items);
        save_store_at(store_path, &store)?;
    }
    Ok(store.items)
}

fn replace_recent_files_batch_at(
    store_path: &Path,
    pairs: &[(String, String)],
) -> Result<Vec<String>, String> {
    let mut store = load_store_at(store_path);
    if pairs.is_empty() || store.items.is_empty() {
        return Ok(store.items);
    }

    let mut changed = false;
    for item in &mut store.items {
        let item_key = normalize_path_key(item);
        for (old_path, new_path) in pairs {
            let old_trimmed = old_path.trim();
            let new_trimmed = new_path.trim();
            if old_trimmed.is_empty() || new_trimmed.is_empty() {
                continue;
            }
            if item_key == normalize_path_key(old_trimmed) {
                *item = new_trimmed.to_string();
                changed = true;
                break;
            }
        }
    }

    if changed {
        store.items = sanitize_items(store.items);
        save_store_at(store_path, &store)?;
    }
    Ok(store.items)
}

fn clear_recent_files_at(store_path: &Path) -> Result<(), String> {
    let store = RecentFilesStore::default();
    save_store_at(store_path, &store)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_add_and_lru_move_to_front() {
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");

        assert!(load_store_at(&store_path).items.is_empty());

        add_recent_file_at(&store_path, r"C:\work\a.txt").unwrap();
        add_recent_file_at(&store_path, r"C:\work\b.txt").unwrap();
        let items = add_recent_file_at(&store_path, r"C:\work\a.txt").unwrap();
        assert_eq!(items, vec![r"C:\work\a.txt", r"C:\work\b.txt"]);
    }

    #[test]
    fn test_windows_case_and_slash_dedup() {
        if !cfg!(windows) {
            return;
        }
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");

        add_recent_file_at(&store_path, r"C:\Work\Note.nctx").unwrap();
        let items = add_recent_file_at(&store_path, "c:/work/note.nctx").unwrap();
        assert_eq!(items, vec!["c:/work/note.nctx"]);
    }

    #[test]
    fn test_max_100_items_truncation() {
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");

        for i in 0..115 {
            add_recent_file_at(&store_path, &format!(r"C:\docs\file_{}.txt", i)).unwrap();
        }
        let items = load_store_at(&store_path).items;
        assert_eq!(items.len(), MAX_RECENT_FILES);
        assert_eq!(items[0], r"C:\docs\file_114.txt");
        assert_eq!(items[99], r"C:\docs\file_15.txt");
    }

    #[test]
    fn test_remove_and_clear() {
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");

        add_recent_file_at(&store_path, r"C:\a.txt").unwrap();
        add_recent_file_at(&store_path, r"C:\b.txt").unwrap();

        let items = remove_recent_file_at(&store_path, r"C:\a.txt").unwrap();
        assert_eq!(items, vec![r"C:\b.txt"]);

        clear_recent_files_at(&store_path).unwrap();
        assert!(load_store_at(&store_path).items.is_empty());
    }

    #[test]
    fn test_replace_single_and_dedup() {
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");

        add_recent_file_at(&store_path, r"C:\docs\@memo.nctx").unwrap();
        add_recent_file_at(&store_path, r"C:\docs\memo.nctx").unwrap();

        // memo.nctx が先頭、@memo.nctx が2番目にある状態で @memo.nctx -> memo.nctx へ置換すると重複が統合される
        let items =
            replace_recent_file_at(&store_path, r"C:\docs\@memo.nctx", r"C:\docs\memo.nctx")
                .unwrap();
        assert_eq!(items, vec![r"C:\docs\memo.nctx"]);
    }

    #[test]
    fn test_replace_batch() {
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");

        add_recent_file_at(&store_path, r"C:\nce\20261201_100000.nctx").unwrap();
        add_recent_file_at(&store_path, r"C:\nce\20261202_100000.nctx").unwrap();
        add_recent_file_at(&store_path, r"C:\other\keep.txt").unwrap();

        let pairs = vec![
            (
                r"C:\nce\20261201_100000.nctx".to_string(),
                r"C:\nce\2026\12\20261201_100000.nctx".to_string(),
            ),
            (
                r"C:\nce\20261202_100000.nctx".to_string(),
                r"C:\nce\2026\12\20261202_100000.nctx".to_string(),
            ),
        ];
        let items = replace_recent_files_batch_at(&store_path, &pairs).unwrap();
        assert_eq!(
            items,
            vec![
                r"C:\other\keep.txt",
                r"C:\nce\2026\12\20261202_100000.nctx",
                r"C:\nce\2026\12\20261201_100000.nctx",
            ]
        );
    }

    #[test]
    fn test_corrupted_json_fallback() {
        let temp_dir = TempDir::new().unwrap();
        let store_path = temp_dir.path().join("recent_files.json");
        fs::write(&store_path, "{ broken json ").unwrap();

        let store = load_store_at(&store_path);
        assert!(store.items.is_empty());
    }
}
