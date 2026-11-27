import "server-only";
import { NextRequest } from "next/server";
import { getRepo } from "../../../lib/server/repo.mjs";
import { fail, json } from "../../../lib/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
    const mode = req.nextUrl.searchParams.get("mode") ?? "";
    const level = Number(req.nextUrl.searchParams.get("level"));
    if (
        !["easy", "medium", "hard"].includes(mode) ||
        !Number.isInteger(level) ||
        level < 1 ||
        level > 400
    )
        return fail(400, "Invalid mode or level");
    try {
        return json({
            scores: await (await getRepo()).topScores(mode, level, 10),
        });
    } catch {
        return fail(503, "Database unavailable");
    }
}
