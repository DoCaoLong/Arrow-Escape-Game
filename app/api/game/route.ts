import "server-only";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { transact, resume, snapshot, GameError } from "../../../lib/server/store.mjs";
import { getRepo } from "../../../lib/server/repo.mjs";
import { limitFor } from "../../../lib/server/limits.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "ae_session";
const headers = { "Cache-Control": "no-store, max-age=0" };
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
                ? await repo.getPlayerByToken(pToken)
                : null;
        const b = body as { action?: unknown; level?: number; mode?: string };
        const isStart = b?.action === "start";
        if ((isStart || b?.action === "resume") && !player)
            return NextResponse.json(
                { error: "Hãy nhập tên người chơi trước" },
                { status: 401, headers },
            );
        if (b?.action === "resume") {
            const r = resume(owner, player!.token, player!.saved);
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
        const limitMs = isStart
            ? limitFor(await repo.getLimits(), b.mode, b.level)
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
            if (isStart) await repo.setLast(player.token, st.mode, st.level);
            if (st.status === "won" && out.result?.removed)
                await repo.recordWin(player, {
                    mode: st.mode,
                    level: st.level,
                    timeMs: st.elapsedMs,
                    mistakes: st.mistakes,
                });
            if (st.status === "playing" && b?.action !== "state")
                await repo.saveSession(
                    player.token,
                    snapshot(owner),
                    st.mode,
                    st.level,
                );
            else if (st.status !== "playing" && player.saved)
                await repo.saveSession(player.token, null);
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
