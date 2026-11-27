import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { getRepo } from "../../../lib/server/repo.mjs";
import { validateLimits } from "../../../lib/server/limits.mjs";
import {
    cookieOpts,
    fail,
    guard,
    json,
    readBody,
} from "../../../lib/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "ae_admin";
const tokenFor = (pw: string) =>
    createHmac("sha256", pw).update("arrow-escape-admin-v1").digest("hex");
const safeEq = (a: string, b: string) =>
    a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fails: number[] = [];
const isAdmin = (req: NextRequest) => {
    const pw = process.env.ADMIN_PASSWORD;
    const c = req.cookies.get(COOKIE)?.value;
    return !!pw && !!c && safeEq(c, tokenFor(pw));
};
export async function POST(req: NextRequest) {
    const bad = guard(req);
    if (bad) return bad;
    const pw = process.env.ADMIN_PASSWORD;
    if (!pw || pw.length < 8)
        return fail(503, "Admin disabled: set ADMIN_PASSWORD (>= 8 ký tự)");
    const { body, error } = await readBody(req);
    if (error) return error;
    try {
        if (body?.action === "login") {
            const now = Date.now();
            while (fails.length && now - fails[0] > 60000) fails.shift();
            if (fails.length >= 5) return fail(429, "Thử lại sau 1 phút");
            if (
                typeof body.password !== "string" ||
                !safeEq(tokenFor(body.password), tokenFor(pw))
            ) {
                fails.push(now);
                return fail(401, "Sai mật khẩu");
            }
            const res = json({ ok: true });
            res.cookies.set(COOKIE, tokenFor(pw), cookieOpts(req, 8 * 3600));
            return res;
        }
        if (body?.action === "logout") {
            const res = json({ ok: true });
            res.cookies.set(COOKIE, "", cookieOpts(req, 0));
            return res;
        }
        if (!isAdmin(req)) return fail(401, "Chưa đăng nhập admin");
        const repo = await getRepo();
        if (body?.action === "get")
            return json({ limits: await repo.getLimits(), storage: repo.kind });
        if (body?.action === "overview") return json({ stats: await repo.stats(), storage: repo.kind });
        if (body?.action === "players") {
            const q = typeof body.search === "string" ? body.search.slice(0, 40) : "";
            return json({ players: await repo.listPlayers(q) });
        }
        if (body?.action === "player") {
            const d =
                typeof body.nameKey === "string"
                    ? await repo.playerDetail(body.nameKey.slice(0, 40))
                    : null;
            return d ? json(d) : fail(404, "Không tìm thấy người chơi");
        }
        if (body?.action === "set") {
            const limits = validateLimits(body.limits);
            if (!limits) return fail(400, "Dữ liệu thời gian không hợp lệ");
            await repo.setLimits(limits);
            return json({ limits });
        }
        return fail(400, "Invalid action");
    } catch {
        return fail(503, "Database unavailable");
    }
}
