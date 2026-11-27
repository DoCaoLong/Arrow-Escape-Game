// Time limits per mode/level. Rows are ranges; a later matching row overrides an earlier one. seconds = 0 means unlimited.
export const MODES = ["easy", "medium", "hard"];
export const MAX_LEVEL = 400;
export const defaultLimits = () => ({ easy: [], medium: [], hard: [] });
export function validateLimits(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const out = defaultLimits();
    for (const mode of MODES) {
        const rows = input[mode];
        if (!Array.isArray(rows) || rows.length > 50) return null;
        for (const r of rows) {
            if (!r || typeof r !== "object") return null;
            const { from, to, seconds } = r;
            if (!Number.isInteger(from) || !Number.isInteger(to) || !Number.isInteger(seconds)) return null;
            if (from < 1 || to > MAX_LEVEL || from > to || seconds < 0 || seconds > 86400) return null;
            out[mode].push({ from, to, seconds });
        }
    }
    return out;
}
export function limitFor(limits, mode, level) {
    let seconds = 0;
    for (const r of limits?.[mode] ?? []) if (level >= r.from && level <= r.to) seconds = r.seconds;
    return seconds * 1000;
}
export function normalizeName(raw) {
    if (typeof raw !== "string") return null;
    const name = raw.normalize("NFC").trim().replace(/\s+/g, " ");
    return /^[\p{L}\p{N} _.-]{2,20}$/u.test(name) ? name : null;
}
// Level unlocking: level 1 is always open; level N opens after clearing level N-1 (progress = highest cleared).
export const maxUnlocked = (progress, mode) => Math.min(MAX_LEVEL, (Number(progress?.[mode]) || 0) + 1);
export const isUnlocked = (progress, mode, level) => Number.isInteger(level) && level >= 1 && level <= maxUnlocked(progress, mode);
