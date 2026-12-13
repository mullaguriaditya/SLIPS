import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  announce,
  backToLobby,
  createRoom,
  GameError,
  joinRoom,
  pass,
  placeAll,
  placeHand,
  playAgain,
  removePlayer,
  setDirection,
  startGame,
} from "../../../src/game/engine.ts";
import { secureRng } from "../../../src/game/logic.ts";
import type { Direction, GameState, Player } from "../../../src/game/types.ts";
import { toView, type RoomView } from "../../../src/game/view.ts";

const ROOM_TTL_MINUTES = Number(Deno.env.get("ROOM_TTL_MINUTES")) || 120;
const ONLINE_WINDOW_MS = 20_000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

let admin: SupabaseClient | null = null;

function getAdmin(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase Edge Function secrets are not configured.");
  admin ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: corsHeaders });
}

function errorResponse(error: unknown): Response {
  if (error instanceof GameError) return json({ error: error.message }, error.status);
  console.error(error);
  return json({ error: "Something went wrong on the server" }, 500);
}

function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function makeCode(): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[secureRng(CODE_ALPHABET.length)]).join("");
}

function ensureRoomSlipNames(state: GameState): GameState {
  if (state.players.every((player) => player.slipName)) return state;
  const next = structuredClone(state);
  const used = new Set<string>();
  for (const player of next.players) {
    used.add(player.name.trim().replace(/\s+/g, " ").toLocaleLowerCase());
    if (player.slipName) used.add(player.slipName.trim().replace(/\s+/g, " ").toLocaleLowerCase());
  }
  next.players.forEach((player, index) => {
    if (player.slipName) return;
    let slipName = `Slip ${index + 1}`;
    let suffix = index + 1;
    while (used.has(slipName.toLocaleLowerCase())) {
      suffix += 1;
      slipName = `Slip ${suffix}`;
    }
    player.slipName = slipName;
    used.add(slipName.toLocaleLowerCase());
  });
  return next;
}

async function sweepExpired(): Promise<void> {
  const { error } = await getAdmin().rpc("sweep_expired_rooms", {
    p_ttl_minutes: ROOM_TTL_MINUTES,
  });
  if (error) throw error;
}

interface LoadedRoom {
  state: GameState;
  version: number;
}

async function loadRoom(code: string): Promise<LoadedRoom | null> {
  const { data, error } = await getAdmin()
    .from("rooms")
    .select("state, version")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { state: ensureRoomSlipNames(data.state as GameState), version: data.version };
}

async function loadLiveRoom(code: string): Promise<LoadedRoom | null> {
  await sweepExpired();
  return loadRoom(code);
}

async function publishUpdate(code: string, version: number): Promise<void> {
  const channel = getAdmin().channel(`room:${code}`);
  try {
    const status = await channel.send({
      type: "broadcast",
      event: "update",
      payload: { version },
    });
    if (status !== "ok") console.error(`Realtime broadcast failed for ${code}: ${status}`);
  } catch (error) {
    console.error(`Realtime broadcast failed for ${code}`, error);
  } finally {
    await getAdmin().removeChannel(channel);
  }
}

async function createRoomRecord(hostName: string, hostSlipName: string) {
  await sweepExpired();
  const playerId = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  const token = crypto.randomUUID();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = makeCode();
    const state = createRoom({
      code,
      hostName,
      hostSlipName,
      hostId: playerId,
      hostToken: token,
      now: Date.now(),
    });
    const { data, error } = await getAdmin()
      .from("rooms")
      .insert({ code, state, version: 1 })
      .select("code")
      .maybeSingle();
    if (error?.code === "23505") continue;
    if (error) throw error;
    if (!data) continue;
    await touchPresence(code, playerId);
    await publishUpdate(code, 1);
    return {
      code,
      playerId,
      token,
      name: state.players[0].name,
      slipName: state.players[0].slipName,
    };
  }
  throw new GameError("Couldn't create a room, please try again", 500);
}

function authenticate(state: GameState, playerId: string, token: string): Player {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player || !token || player.token !== token) {
    throw new GameError("You are not part of this room", 403);
  }
  return player;
}

async function mutateRoom<T>(
  code: string,
  transition: (state: GameState) => { state: GameState; result?: T },
): Promise<{ state: GameState; version: number; result: T | undefined }> {
  await sweepExpired();
  for (let attempt = 0; attempt < 8; attempt++) {
    const loaded = await loadRoom(code);
    if (!loaded) throw new GameError("Room not found", 404);
    const out = transition(loaded.state);
    const version = loaded.version + 1;
    const { data, error } = await getAdmin()
      .from("rooms")
      .update({ state: out.state, version, updated_at: new Date().toISOString() })
      .eq("code", code)
      .eq("version", loaded.version)
      .select("version")
      .maybeSingle();
    if (error) throw error;
    if (!data) continue;
    await publishUpdate(code, version);
    return { state: out.state, version, result: out.result };
  }
  throw new GameError("This room is busy. Please try again.", 409);
}

async function touchPresence(code: string, playerId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("presence")
    .upsert(
      { room_code: code, player_id: playerId, last_seen: new Date().toISOString() },
      { onConflict: "room_code,player_id" },
    );
  if (error) throw error;
}

async function loadPresence(code: string): Promise<Map<string, number>> {
  const { data, error } = await getAdmin()
    .from("presence")
    .select("player_id, last_seen")
    .eq("room_code", code);
  if (error) throw error;
  const now = Date.now();
  return new Map(
    (data ?? []).map((entry) => [entry.player_id, Math.max(0, now - Date.parse(entry.last_seen))]),
  );
}

function onlineChecker(ages: Map<string, number>) {
  return (playerId: string) => (ages.get(playerId) ?? Number.POSITIVE_INFINITY) < ONLINE_WINDOW_MS;
}

async function viewFor(code: string, playerId: string, token: string): Promise<RoomView | null> {
  const loaded = await loadLiveRoom(code);
  if (!loaded) return null;
  authenticate(loaded.state, playerId, token);
  const ages = await loadPresence(code);
  return toView(loaded.state, playerId, loaded.version, onlineChecker(ages));
}

async function joinRoomRecord(
  code: string,
  name: string,
  slipName: string,
  existingToken: string | null,
) {
  const live = await loadLiveRoom(code);
  if (!live) throw new GameError("Room not found. Check the team code.", 404);
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  const token = crypto.randomUUID();
  const { result } = await mutateRoom<{ player: Player; rejoined: boolean }>(code, (state) => {
    const joined = joinRoom(state, { name, slipName, id, token, existingToken });
    return { state: joined.state, result: { player: joined.player, rejoined: joined.rejoined } };
  });
  const player = result!.player;
  await touchPresence(code, player.id);
  return {
    playerId: player.id,
    token: player.token,
    rejoined: result!.rejoined,
    name: player.name,
    slipName: player.slipName,
  };
}

async function removePresence(code: string, playerId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("presence")
    .delete()
    .eq("room_code", code)
    .eq("player_id", playerId);
  if (error) throw error;
}

interface ActionBody {
  type?: unknown;
  slipId?: unknown;
  direction?: unknown;
  targetId?: unknown;
}

async function runAction(
  code: string,
  playerId: string,
  token: string,
  body: ActionBody,
): Promise<{ closed: boolean }> {
  const type = typeof body.type === "string" ? body.type : "";
  const now = Date.now();

  if (type === "ping") {
    const loaded = await loadRoom(code);
    if (!loaded) throw new GameError("Room not found", 404);
    authenticate(loaded.state, playerId, token);
    await touchPresence(code, playerId);
    return { closed: false };
  }

  if (type === "end") {
    await mutateRoom(code, (state) => {
      authenticate(state, playerId, token);
      if (state.hostId !== playerId) throw new GameError("Only the host can end the room", 403);
      return { state };
    });
    const { error } = await getAdmin().from("rooms").delete().eq("code", code);
    if (error) throw error;
    return { closed: true };
  }

  await mutateRoom(code, (state) => {
    authenticate(state, playerId, token);
    switch (type) {
      case "setDirection":
        return { state: setDirection(state, playerId, body.direction as Direction) };
      case "start":
        return { state: startGame(state, playerId, now) };
      case "pass":
        return { state: pass(state, playerId, String(body.slipId ?? ""), now) };
      case "announce":
        return { state: announce(state, playerId, now) };
      case "place":
        return {
          state: placeHand(state, playerId, body.targetId ? String(body.targetId) : playerId),
        };
      case "placeAll":
        return { state: placeAll(state, playerId) };
      case "playAgain":
        return { state: playAgain(state, playerId, now) };
      case "toLobby":
        return { state: backToLobby(state, playerId) };
      case "leave":
        return { state: removePlayer(state, playerId, playerId) };
      case "kick":
        return { state: removePlayer(state, playerId, String(body.targetId ?? "")) };
      default:
        throw new GameError("Unknown action");
    }
  });

  if (type === "leave") await removePresence(code, playerId);
  else await touchPresence(code, playerId);
  return { closed: false };
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const url = new URL(request.url);
  const functionPath = url.pathname.includes("/slips-api")
    ? url.pathname.slice(url.pathname.indexOf("/slips-api") + "/slips-api".length)
    : url.pathname.replace(/^\/functions\/v1/, "");
  const route = functionPath.replace(/\/+$/, "") || "/";
  const parts = route.split("/").filter(Boolean);

  try {
    if (request.method === "GET" && route === "/health") {
      getAdmin();
      return json({ ok: true, storage: "supabase" });
    }

    if (parts[0] !== "rooms") return json({ error: "Not found" }, 404);

    if (parts.length === 1 && request.method === "POST") {
      const body = await readJson(request);
      return json(await createRoomRecord(String(body.name ?? ""), String(body.slipName ?? "")));
    }

    if (parts.length === 3 && parts[2] === "join" && request.method === "POST") {
      const code = normalizeCode(parts[1]);
      const body = await readJson(request);
      const token = typeof body.token === "string" ? body.token : null;
      const joined = await joinRoomRecord(
        code,
        String(body.name ?? ""),
        String(body.slipName ?? ""),
        token,
      );
      return json({ ...joined, code });
    }

    if (parts.length === 3 && parts[2] === "action" && request.method === "POST") {
      const code = normalizeCode(parts[1]);
      const body = await readJson(request);
      const result = await runAction(
        code,
        String(body.playerId ?? ""),
        String(body.token ?? ""),
        body,
      );
      return json({ ok: true, ...result });
    }

    if (parts.length === 3 && parts[2] === "state" && request.method === "GET") {
      const code = normalizeCode(parts[1]);
      const playerId = url.searchParams.get("pid") ?? "";
      const token = url.searchParams.get("token") ?? "";
      const view = await viewFor(code, playerId, token);
      if (!view) return json({ error: "Room closed or expired" }, 404);
      await touchPresence(code, playerId);
      return json({ view, serverTime: Date.now() });
    }

    if (parts.length === 3 && parts[2] === "names" && request.method === "GET") {
      const code = normalizeCode(parts[1]);
      const room = await loadLiveRoom(code);
      if (!room) return json({ error: "Room not found" }, 404);
      return json({
        playerNames: room.state.players.map((player) => player.name),
        slipNames: room.state.players.map((player) => player.slipName),
      });
    }

    return json({ error: "Not found" }, 404);
  } catch (error) {
    return errorResponse(error);
  }
});
