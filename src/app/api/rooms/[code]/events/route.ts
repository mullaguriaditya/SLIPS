import { GameError } from "@/game/engine";
import { errorResponse, type RouteCtx } from "@/server/http";
import { normalizeCode, touchPresence, viewFor } from "@/server/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TICK_MS = 900;
const PRESENCE_EVERY_MS = 8_000;
const KEEPALIVE_EVERY_MS = 15_000;
const SWEEP_EVERY_MS = 30_000;
/** End the stream periodically; the browser reconnects automatically. */
const MAX_STREAM_MS = 5 * 60_000;

/**
 * Server-Sent Events stream. Pushes a fresh, player-specific view whenever
 * something changes (turns, passes, joins, online status, ...).
 */
export async function GET(request: Request, ctx: RouteCtx) {
  const { code: rawCode } = await ctx.params;
  const code = normalizeCode(rawCode);
  const url = new URL(request.url);
  const playerId = url.searchParams.get("pid") ?? "";
  const token = url.searchParams.get("token") ?? "";

  // Validate up-front so bad credentials get a proper HTTP error.
  try {
    const first = await viewFor(code, playerId, token);
    if (!first) return Response.json({ error: "Room closed or expired" }, { status: 404 });
  } catch (err) {
    return errorResponse(err);
  }

  const encoder = new TextEncoder();
  let stopped = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const startedAt = Date.now();
      let lastJson = "";
      let lastPresence = 0;
      let lastWrite = Date.now();
      let lastSweep = Date.now();

      const write = (chunk: string) => {
        controller.enqueue(encoder.encode(chunk));
        lastWrite = Date.now();
      };
      const stop = () => {
        if (stopped) return;
        stopped = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      request.signal.addEventListener("abort", stop);

      write("retry: 2000\n\n");

      while (!stopped && Date.now() - startedAt < MAX_STREAM_MS) {
        try {
          const now = Date.now();
          if (now - lastPresence > PRESENCE_EVERY_MS) {
            lastPresence = now;
            await touchPresence(code, playerId);
          }
          const sweep = now - lastSweep > SWEEP_EVERY_MS;
          if (sweep) lastSweep = now;
          const view = await viewFor(code, playerId, token, sweep);
          if (!view) {
            write(`event: closed\ndata: {}\n\n`);
            break;
          }
          const json = JSON.stringify(view);
          if (json !== lastJson) {
            lastJson = json;
            write(`data: ${JSON.stringify({ view, serverTime: Date.now() })}\n\n`);
          } else if (Date.now() - lastWrite > KEEPALIVE_EVERY_MS) {
            write(`: keepalive\n\n`);
          }
        } catch (err) {
          if (err instanceof GameError && err.status === 403) {
            write(`event: denied\ndata: {}\n\n`);
            break;
          }
          console.error("events stream error", err);
        }
        await new Promise((resolve) => setTimeout(resolve, TICK_MS));
      }
      stop();
    },
    cancel() {
      stopped = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
