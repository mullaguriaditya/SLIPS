import { createRoomRecord } from "@/server/rooms";
import { errorResponse, readJson } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const created = await createRoomRecord(
      String(body.name ?? ""),
      String(body.slipName ?? ""),
    );
    return Response.json(created);
  } catch (err) {
    return errorResponse(err);
  }
}
