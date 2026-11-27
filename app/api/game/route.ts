import "server-only";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { transact, resume, snapshot, GameError } from "../../../lib/server/store.mjs";
import { getRepo } from "../../../lib/server/repo.mjs";
import { limitFor, isUnlocked } from "../../../lib/server/limits.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "ae_session";
const headers = { "Cache-Control": "no-store, max-age=0" };

// Hot-path latency: keep DB work off the move request. Player docs and limits are cached briefly,
// and session snapshots are written in the background (coalesced, in order, per player).
type Repo = Awaited<ReturnType<typeof getRepo>>;
const G = globalThis as any;
const players: Map<string, { at: number; doc: any }> = (G.__aePlayers ??= new Map());
const limitsCache: { at: number; value: any } = (G.__aeLimits ??= { at: 0, value: null });
const saving: Map<string, { running: boolean; next: any[] | null }> = (G.__aeSaving ??= new Map());
async function cachedPlayer(repo: Repo, token: string) {
    const hit = players.get(token);
    if (hit && Date.now() - hit.at < 60_000) return hit.doc;
    const doc = await repo.getPlayerByToken(token);
    if (doc) {
        if (players.size > 2000) players.clear();
        players.set(token, { at: Date.now(), doc });
    } else players.delete(token);
    return doc;
}
async function cachedLimits(repo: Repo) {
    if (!limitsCache.value || Date.now() - limitsCache.at > 5_000) {
        limitsCache.value = await repo.getLimits();
        limitsCache.at = Date.now();
    }
    return limitsCache.value;
}
function persist(repo: Repo, token: string, data: string | null, mode?: string, level?: number) {
    let q = saving.get(token);
    if (!q) saving.set(token, (q = { running: false, next: null }));
    q.next = [data, mode, level];
    if (q.running) return;
    q.running = true;
    const queue = q;
    void (async () => {
        try {
            while (queue.next) {
                const [d, m, l] = queue.next;
                queue.next = null;
                try {
                    await repo.saveSession(token, d, m, l);
                } catch (e) {
                    console.error("[api/game] saveSession", e);
                }
            }
        } finally {
            queue.running = false;
            if (!queue.next) saving.delete(token);
        }
    })();
}
export async function POST(req: NextRequest) {
    if (req.headers.get("sec-fetch-site") === "cross-site")
        return NextResponse.json(
            { error: "Cross-site request rejected" },
            { status: 403, headers },
        );
    if (!req.headers.get("content-type")?.includes("application/json"))
        return NextResponse.json(
            { error: "JSON required" },
            { status: 415, headers },
        );
    let owner = req.cookies.get(COOKIE)?.value;
    if (!owner || !/^[a-f0-9]{48}$/.test(owner))
        owner = randomBytes(24).toString("hex");
    try {
        const raw = await req.text();
        if (raw.length > 4096)
            return NextResponse.json(
                { error: "Request too large" },
                { status: 413, headers },
            );
        let body: unknown;
        try {
            body = JSON.parse(raw);
        } catch {
            return NextResponse.json(
                { error: "Invalid JSON" },
                { status: 400, headers },
            );
        }
        const repo = await getRepo();
        const pToken = req.cookies.get("ae_player")?.value;
        const player =
            pToken && /^[a-f0-9]{48}$/.test(pToken)
                ? await cachedPlayer(repo, pToken)
                : null;
        const b = body as { action?: unknown; level?: number; mode?: string };
        const isStart = b?.action === "start";
        if ((isStart || b?.action === "resume") && !player)
            return NextResponse.json(
                { error: "Hãy nhập tên người chơi trước" },
                { status: 401, headers },
            );
        if (b?.action === "resume") {
            // resume needs the freshest saved snapshot: bypass the cache and drop the stale entry
            const fresh = await repo.getPlayerByToken(player!.token);
            players.delete(player!.token);
            const r = fresh ? resume(owner, fresh.token, fresh.saved) : null;
            if (!r)
                return NextResponse.json(
                    { error: "Không có tiến trình đã lưu" },
                    { status: 404, headers },
                );
            const rr = NextResponse.json(r, { headers });
            rr.cookies.set(COOKIE, owner, {
                httpOnly: true,
                sameSite: "strict",
                secure:
                    process.env.NODE_ENV === "production" &&
                    req.nextUrl.protocol === "https:",
                path: "/",
                maxAge: 7200,
            });
            return rr;
        }
        if (isStart && player && Number.isInteger(b.level) && !isUnlocked(player.progress, b.mode, b.level))
            return NextResponse.json(
                { error: "Màn này chưa mở khóa. Hãy hoàn thành màn trước." },
                { status: 403, headers },
            );
        const limitMs = isStart
            ? limitFor(await cachedLimits(repo), b.mode, b.level)
            : 0;
        const out = transact(owner, body, Date.now(), {
            limitMs,
            player: player?.token,
        }) as {
            state: any;
            result?: { removed?: boolean };
        };
        if (player) {
            const st = out.state;
            if (isStart)
                void repo
                    .setLast(player.token, st.mode, st.level)
                    .catch((e: unknown) => console.error("[api/game] setLast", e));
            if (st.status === "won" && out.result?.removed) {
                // the cached player object is shared: update it so the next level unlocks immediately
                player.progress ??= {};
                player.progress[st.mode] = Math.max(player.progress[st.mode] ?? 0, st.level);
                await repo.recordWin(player, {
                    mode: st.mode,
                    level: st.level,
                    timeMs: st.elapsedMs,
                    mistakes: st.mistakes,
                });
            }
            if (st.status === "playing" && b?.action !== "state")
                persist(repo, player.token, snapshot(owner), st.mode, st.level);
            else if (st.status !== "playing") persist(repo, player.token, null);
        }
        const response = NextResponse.json(out, { headers });
        response.cookies.set(COOKIE, owner, {
            httpOnly: true,
            sameSite: "strict",
            secure:
                process.env.NODE_ENV === "production" &&
                req.nextUrl.protocol === "https:",
            path: "/",
            maxAge: 7200,
        });
        return response;
    } catch (e) {
        if (!(e instanceof GameError)) console.error("[api/game]", e);
        const status = e instanceof GameError ? e.status : 500;
        return NextResponse.json(
            { error: e instanceof GameError ? e.message : "Server error" },
            { status, headers },
        );
    }
}
