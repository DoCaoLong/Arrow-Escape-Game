import "server-only";
import { NextRequest, NextResponse } from "next/server";
export const headers = { "Cache-Control": "no-store, max-age=0" };
export const json = (data: unknown, status = 200) =>
    NextResponse.json(data, { status, headers });
export const fail = (status: number, error: string) =>
    json({ error }, status);
export function guard(req: NextRequest) {
    if (req.headers.get("sec-fetch-site") === "cross-site")
        return fail(403, "Cross-site request rejected");
    if (!req.headers.get("content-type")?.includes("application/json"))
        return fail(415, "JSON required");
    return null;
}
export async function readBody(
    req: NextRequest,
): Promise<{ body?: any; error?: NextResponse }> {
    const raw = await req.text();
    if (raw.length > 8192) return { error: fail(413, "Request too large") };
    try {
        return { body: JSON.parse(raw) };
    } catch {
        return { error: fail(400, "Invalid JSON") };
    }
}
export const cookieOpts = (req: NextRequest, maxAge: number) => ({
    httpOnly: true,
    sameSite: "strict" as const,
    secure:
        process.env.NODE_ENV === "production" &&
        req.nextUrl.protocol === "https:",
    path: "/",
    maxAge,
});
