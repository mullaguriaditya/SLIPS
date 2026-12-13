import { errorResponse, type RouteCtx } from "@/server/http";
import { listRoomNames, normalizeCode } from "@/server/rooms";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: RouteCtx) {
  try {
    const { code } = await ctx.params;
    const names = await listRoomNames(normalizeCode(code));
    if (!names) return Response.json({ error: "Room not found" }, { status: 404 });
    return Response.json(names, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
