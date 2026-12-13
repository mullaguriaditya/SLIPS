import { normalizeCode, touchPresence, viewFor } from "@/server/rooms";
import { errorResponse, type RouteCtx } from "@/server/http";

export const dynamic = "force-dynamic";

/** One-shot snapshot. Used as a fallback if the live stream is unavailable. */
export async function GET(request: Request, ctx: RouteCtx) {
  try {
    const { code: rawCode } = await ctx.params;
    const code = normalizeCode(rawCode);
    const url = new URL(request.url);
    const playerId = url.searchParams.get("pid") ?? "";
    const token = url.searchParams.get("token") ?? "";
    const view = await viewFor(code, playerId, token);
    if (!view) return Response.json({ error: "Room closed or expired" }, { status: 404 });
    await touchPresence(code, playerId);
    return Response.json({ view, serverTime: Date.now() });
  } catch (err) {
    return errorResponse(err);
  }
}
