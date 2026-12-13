import { joinRoomRecord, normalizeCode } from "@/server/rooms";
import { errorResponse, readJson, type RouteCtx } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: RouteCtx) {
  try {
    const { code } = await ctx.params;
    const body = await readJson(request);
    const token = typeof body.token === "string" ? body.token : null;
    const joined = await joinRoomRecord(
      normalizeCode(code),
      String(body.name ?? ""),
      String(body.slipName ?? ""),
      token,
    );
    return Response.json({ ...joined, code: normalizeCode(code) });
  } catch (err) {
    return errorResponse(err);
  }
}
