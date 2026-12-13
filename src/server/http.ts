import { GameError } from "@/game/engine";

export function errorResponse(err: unknown): Response {
  if (err instanceof GameError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  console.error(err);
  return Response.json({ error: "Something went wrong on the server" }, { status: 500 });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export type RouteCtx = { params: Promise<{ code: string }> };
