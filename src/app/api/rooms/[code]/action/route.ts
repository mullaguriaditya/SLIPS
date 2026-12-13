import { runAction } from "@/server/actions";
import { normalizeCode } from "@/server/rooms";
import { errorResponse, readJson, type RouteCtx } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: RouteCtx) {
  try {
    const { code } = await ctx.params;
    const body = await readJson(request);
    const result = await runAction(
      normalizeCode(code),
      String(body.playerId ?? ""),
      String(body.token ?? ""),
      body,
    );
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return errorResponse(err);
  }
}
