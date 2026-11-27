import "server-only";
import { NextRequest } from "next/server";
import { getRepo, publicPlayer } from "../../../lib/server/repo.mjs";
import { normalizeName } from "../../../lib/server/limits.mjs";
import {
    cookieOpts,
    fail,
    guard,
    json,
    readBody,
} from "../../../lib/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "ae_player";
async function withCleared(repo: Awaited<ReturnType<typeof getRepo>>, p: any) {
    const pub: any = publicPlayer(p);
    if (pub) pub.cleared = await repo.clearedLevels(p.nameKey);
    return pub;
}
async function current(req: NextRequest) {
    const token = req.cookies.get(COOKIE)?.value;
    if (!token || !/^[a-f0-9]{48}$/.test(token)) return null;
    return (await getRepo()).getPlayerByToken(token);
}
export async function GET(req: NextRequest) {
    try {
        const p = await current(req);
        return json({ player: p ? await withCleared(await getRepo(), p) : null });
    } catch {
        return fail(503, "Database unavailable");
    }
}
export async function POST(req: NextRequest) {
    const bad = guard(req);
    if (bad) return bad;
    const { body, error } = await readBody(req);
    if (error) return error;
    try {
        if (body?.action === "logout") {
            const res = json({ player: null });
            res.cookies.set(COOKIE, "", cookieOpts(req, 0));
            return res;
        }
        if (body?.action !== "login") return fail(400, "Invalid action");
        const name = normalizeName(body.name);
        if (!name)
            return fail(400, "Tên 2–20 ký tự: chữ, số, khoảng trắng, _ . -");
        const repo = await getRepo();
        const player = await repo.loginPlayer(name);
        const res = json({ player: await withCleared(repo, player) });
        res.cookies.set(COOKIE, player.token, cookieOpts(req, 365 * 86400));
        return res;
    } catch {
        return fail(503, "Database unavailable");
    }
}
