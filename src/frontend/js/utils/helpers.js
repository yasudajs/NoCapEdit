export const AUTO_FILE_REGEX = /^\d{8}_\d{6}(?:_\d+)?\.nctx$/;

export function generateTabId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }
    return 'tab-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function getFileNameFromPath(path) {
    if (!path) {
        return '';
    }
    const normalized = path.replace(/\\/g, '/');
    const chunks = normalized.split('/');
    return chunks[chunks.length - 1] || '';
}

export function isAutoCreatedFileName(fileName) {
    return AUTO_FILE_REGEX.test(fileName);
}

export function isReadOnlyFileName(fileName) {
    return typeof fileName === 'string' && fileName.startsWith('@');
}

export function toggleReadOnlyFileName(fileName, toReadOnly) {
    if (typeof fileName !== 'string') return '';
    const hasPrefix = fileName.startsWith('@');
    if (toReadOnly) {
        return hasPrefix ? fileName : `@${fileName}`;
    }
    return hasPrefix ? fileName.slice(1) : fileName;
}

export function isPathInsideFolder(filePath, folderPath) {
    if (!filePath || !folderPath) return false;
    const normFile = filePath.replace(/\\/g, '/').toLowerCase();
    const normFolder = folderPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    if (!normFolder) return false;
    return normFile.startsWith(`${normFolder}/`);
}

export function compareVersions(v1, v2) {
    const parts1 = String(v1).split('.').map(Number);
    const parts2 = String(v2).split('.').map(Number);
    for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
        const p1 = parts1[i] || 0;
        const p2 = parts2[i] || 0;
        if (p1 > p2) return 1;
        if (p1 < p2) return -1;
    }
    return 0;
}

export function generateTimestamp() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${yyyy}${mm}${dd}_${hh}${min}${ss}`;
}

