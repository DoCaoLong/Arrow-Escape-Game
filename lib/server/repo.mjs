// Persistence: MongoDB when MONGODB_URI is set, otherwise an in-memory fallback (dev/tests).
import { randomBytes } from "node:crypto";
import { defaultLimits, validateLimits } from "./limits.mjs";
const KEY = Symbol.for("arrow-escape.repo.v2");
const nameKey = (name) => name.toLowerCase();
const publicPlayer = (p) => p && { name: p.name, progress: p.progress ?? {}, last: p.last ?? null, saved: p.saved ? { mode: p.savedMode, level: p.savedLevel } : null };
const adminRow = (p, w) => ({ name: p.name, nameKey: p.nameKey, progress: p.progress ?? {}, last: p.last ?? null, saved: p.saved ? { mode: p.savedMode, level: p.savedLevel } : null, createdAt: p.createdAt, lastActive: p.lastActive ?? null, wins: w?.wins ?? 0, best: w?.best ?? null });
const betterScore = (old, next) => !old || next.timeMs < old.timeMs;

function memoryRepo() {
    const players = new Map(), scores = new Map();
    let limits = defaultLimits();
    return {
        kind: "memory",
        async getPlayerByToken(token) { for (const p of players.values()) if (p.token === token) return p; return null; },
        async loginPlayer(name) {
            const k = nameKey(name);
            let p = players.get(k);
            if (!p) players.set(k, (p = { token: randomBytes(24).toString("hex"), name, nameKey: k, progress: {}, last: null, createdAt: Date.now() }));
            p.lastActive = Date.now();
            return p;
        },
        async setLast(token, mode, level) { const p = await this.getPlayerByToken(token); if (p) { p.last = { mode, level }; p.lastActive = Date.now(); } },
        async saveSession(token, data, mode, level) { const p = await this.getPlayerByToken(token); if (p) { p.saved = data; p.savedMode = data ? mode : null; p.savedLevel = data ? level : null; } },
        async listPlayers(search = "") {
            const wins = new Map();
            for (const s of scores.values()) { const w = wins.get(s.nameKey) ?? { wins: 0, best: null }; w.wins++; w.best = w.best === null ? s.timeMs : Math.min(w.best, s.timeMs); wins.set(s.nameKey, w); }
            return [...players.values()].filter((p) => p.nameKey.includes(search.toLowerCase())).sort((a, b) => (b.lastActive ?? 0) - (a.lastActive ?? 0)).slice(0, 200).map((p) => adminRow(p, wins.get(p.nameKey)));
        },
        async playerDetail(key) {
            const p = players.get(key);
            if (!p) return null;
            return { player: adminRow(p), scores: [...scores.values()].filter((s) => s.nameKey === key).sort((a, b) => b.at - a.at).slice(0, 100).map(({ mode, level, timeMs, mistakes, at }) => ({ mode, level, timeMs, mistakes, at })) };
        },
        async clearedLevels(key) {
            const out = { easy: [], medium: [], hard: [] };
            for (const s of scores.values()) if (s.nameKey === key) out[s.mode]?.push(s.level);
            return out;
        },
        async stats() { return { players: players.size, scores: scores.size, saved: [...players.values()].filter((p) => p.saved).length }; },
        async recordWin(p, { mode, level, timeMs, mistakes }) {
            const cur = players.get(p.nameKey);
            if (cur) { cur.progress[mode] = Math.max(cur.progress[mode] ?? 0, level); cur.last = { mode, level }; cur.lastActive = Date.now(); }
            const k = `${p.nameKey}|${mode}|${level}`, doc = { nameKey: p.nameKey, name: p.name, mode, level, timeMs, mistakes, at: Date.now() };
            if (betterScore(scores.get(k), doc)) scores.set(k, doc);
        },
        async topScores(mode, level, n = 10) {
            return [...scores.values()].filter((s) => s.mode === mode && s.level === level).sort((a, b) => a.timeMs - b.timeMs).slice(0, n).map(({ name, timeMs, mistakes }) => ({ name, timeMs, mistakes }));
        },
        async getLimits() { return limits; },
        async setLimits(v) { limits = v; },
    };
}

async function mongoRepo(uri) {
    const { MongoClient } = await import("mongodb");
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    const db = client.db(process.env.MONGODB_DB || "arrow_escape");
    const players = db.collection("players"), scores = db.collection("scores"), settings = db.collection("settings");
    await Promise.all([
        players.createIndex({ token: 1 }, { unique: true }),
        players.createIndex({ nameKey: 1 }, { unique: true }),
        scores.createIndex({ nameKey: 1, mode: 1, level: 1 }, { unique: true }),
        scores.createIndex({ mode: 1, level: 1, timeMs: 1 }),
    ]);
    return {
        kind: "mongodb",
        getPlayerByToken: (token) => players.findOne({ token }),
        async loginPlayer(name) {
            const k = nameKey(name);
            await players.updateOne({ nameKey: k }, { $setOnInsert: { token: randomBytes(24).toString("hex"), name, nameKey: k, progress: {}, last: null, createdAt: new Date() }, $set: { lastActive: new Date() } }, { upsert: true });
            return players.findOne({ nameKey: k });
        },
        async setLast(token, mode, level) { await players.updateOne({ token }, { $set: { last: { mode, level }, lastActive: new Date() } }); },
        async saveSession(token, data, mode, level) { await players.updateOne({ token }, { $set: data ? { saved: data, savedMode: mode, savedLevel: level } : { saved: null, savedMode: null, savedLevel: null } }); },
        async listPlayers(search = "") {
            const esc = search.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const [list, agg] = await Promise.all([
                players.find(search ? { nameKey: { $regex: esc } } : {}).sort({ lastActive: -1, createdAt: -1 }).limit(200).toArray(),
                scores.aggregate([{ $group: { _id: "$nameKey", wins: { $sum: 1 }, best: { $min: "$timeMs" } } }]).toArray(),
            ]);
            const wins = new Map(agg.map((a) => [a._id, a]));
            return list.map((p) => adminRow(p, wins.get(p.nameKey)));
        },
        async playerDetail(key) {
            const p = await players.findOne({ nameKey: key });
            if (!p) return null;
            const list = await scores.find({ nameKey: key }).sort({ at: -1 }).limit(100).project({ _id: 0, mode: 1, level: 1, timeMs: 1, mistakes: 1, at: 1 }).toArray();
            return { player: adminRow(p), scores: list };
        },
        async clearedLevels(key) {
            const out = { easy: [], medium: [], hard: [] };
            for await (const s of scores.find({ nameKey: key }).project({ _id: 0, mode: 1, level: 1 })) out[s.mode]?.push(s.level);
            return out;
        },
        async stats() { return { players: await players.countDocuments(), scores: await scores.countDocuments(), saved: await players.countDocuments({ saved: { $ne: null } }) }; },
        async recordWin(p, { mode, level, timeMs, mistakes }) {
            await players.updateOne({ token: p.token }, { $max: { [`progress.${mode}`]: level }, $set: { last: { mode, level }, lastActive: new Date() } });
            const filter = { nameKey: p.nameKey, mode, level };
            const old = await scores.findOne(filter);
            if (betterScore(old, { timeMs })) await scores.updateOne(filter, { $set: { name: p.name, timeMs, mistakes, at: new Date() } }, { upsert: true });
        },
        topScores: (mode, level, n = 10) => scores.find({ mode, level }).sort({ timeMs: 1 }).limit(n).project({ _id: 0, name: 1, timeMs: 1, mistakes: 1 }).toArray(),
        async getLimits() { const d = await settings.findOne({ _id: "limits" }); return validateLimits(d?.value) ?? defaultLimits(); },
        async setLimits(v) { await settings.updateOne({ _id: "limits" }, { $set: { value: v } }, { upsert: true }); },
    };
}

export function getRepo() {
    const g = globalThis;
    if (!g[KEY]) {
        const uri = process.env.MONGODB_URI;
        g[KEY] = (uri ? mongoRepo(uri) : Promise.resolve(memoryRepo())).catch((e) => { g[KEY] = null; throw e; });
    }
    return g[KEY];
}
export { publicPlayer };
