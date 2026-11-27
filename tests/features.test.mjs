import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { transact } from "../lib/server/store.mjs";
import { validateLimits, limitFor, normalizeName, defaultLimits } from "../lib/server/limits.mjs";
import { getRepo } from "../lib/server/repo.mjs";
const owner = () => randomBytes(24).toString("hex");
test("limits validation and lookup (later row overrides)", () => {
    assert.equal(validateLimits({ easy: [{ from: 5, to: 1, seconds: 3 }], medium: [], hard: [] }), null);
    assert.equal(validateLimits({ easy: [], medium: [] }), null);
    const l = validateLimits({ easy: [{ from: 1, to: 400, seconds: 100 }, { from: 10, to: 20, seconds: 30 }], medium: [], hard: [] });
    assert.equal(limitFor(l, "easy", 5), 100000);
    assert.equal(limitFor(l, "easy", 15), 30000);
    assert.equal(limitFor(l, "hard", 15), 0);
    assert.equal(limitFor(defaultLimits(), "easy", 1), 0);
});
test("player name normalization", () => {
    assert.equal(normalizeName("  Nguyễn  Văn A "), "Nguyễn Văn A");
    assert.equal(normalizeName("a"), null);
    assert.equal(normalizeName("<script>"), null);
    assert.equal(normalizeName(5), null);
});
test("time limit: expires server-side, reports timeout, no win after expiry", () => {
    const o = owner(), now = Date.now();
    const { state } = transact(o, { action: "start", mode: "easy", level: 1, aspect: 1 }, now, { limitMs: 5000 });
    assert.equal(state.limitMs, 5000);
    const r = transact(o, { action: "move", id: state.id, revision: 0, arrowId: state.pieces[0].id }, now + 6000, { limitMs: 0 });
    assert.equal(r.result.timeout, true);
    assert.equal(r.state.status, "lost");
    assert.equal(r.state.timedOut, true);
    assert.equal(transact(o, { action: "state", id: state.id }, now + 7000).state.status, "lost");
});
test("no limit: elapsed time is tracked", () => {
    const o = owner(), now = Date.now();
    const { state } = transact(o, { action: "start", mode: "easy", level: 1, aspect: 1 }, now);
    assert.equal(state.limitMs, 0);
    assert.equal(transact(o, { action: "state", id: state.id }, now + 3000).state.elapsedMs, 3000);
});
test("memory repo: login, progress, best-time leaderboard, limits", async () => {
    const repo = await getRepo();
    assert.equal(repo.kind, "memory");
    const a = await repo.loginPlayer("Tester");
    assert.equal((await repo.loginPlayer("tester")).token, a.token);
    await repo.recordWin(a, { mode: "easy", level: 3, timeMs: 9000, mistakes: 0 });
    await repo.recordWin(a, { mode: "easy", level: 3, timeMs: 12000, mistakes: 1 });
    await repo.recordWin(a, { mode: "easy", level: 3, timeMs: 7000, mistakes: 0 });
    const top = await repo.topScores("easy", 3);
    assert.deepEqual(top.map((s) => s.timeMs), [7000]);
    const p = await repo.getPlayerByToken(a.token);
    assert.equal(p.progress.easy, 3);
    assert.deepEqual(p.last, { mode: "easy", level: 3 });
    const l = validateLimits({ easy: [{ from: 1, to: 2, seconds: 9 }], medium: [], hard: [] });
    await repo.setLimits(l);
    assert.deepEqual(await repo.getLimits(), l);
});
import { snapshot, resume } from "../lib/server/store.mjs";
import { findMovable } from "../lib/server/engine.mjs";
test("resume: live session keeps progress and excludes idle time; restored from saved snapshot", () => {
    const o = owner(), now = Date.now();
    const { state } = transact(o, { action: "start", mode: "easy", level: 1, aspect: 1 }, now, { player: "p1" });
    // remove one arrow that is free: find via state pieces by trying moves until one succeeds
    let cur = state, t = now + 1000, rev = 0, removed = 0;
    for (const piece of state.pieces) {
        const r = transact(o, { action: "move", id: state.id, revision: rev, arrowId: piece.id }, (t += 200), { player: "p1" });
        rev = r.state.revision;
        cur = r.state;
        if (r.result.removed) { removed++; break; }
    }
    assert.equal(removed, 1);
    const saved = snapshot(o);
    assert.ok(typeof saved === "string");
    const live = resume(o, "p1", null, t + 60000);
    assert.equal(live.state.pieces.length, cur.pieces.length);
    assert.ok(live.state.elapsedMs <= cur.elapsedMs + 1000, "idle time not counted");
    assert.equal(resume(o, "other", null, t + 60000), null);
    const o2 = owner();
    const restored = resume(o2, "p1", saved, t + 90000);
    assert.equal(restored.state.pieces.length, cur.pieces.length);
    assert.equal(restored.state.revision, cur.revision);
    assert.ok(restored.state.elapsedMs <= cur.elapsedMs + 1000);
    const next = transact(o2, { action: "state", id: state.id }, t + 90500);
    assert.equal(next.state.status, "playing");
});
