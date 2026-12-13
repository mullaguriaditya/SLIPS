import { randomInt, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db, firestore } from "@/db";
import { presence, rooms } from "@/db/schema";
import { createRoom, GameError, joinRoom, seatOf } from "@/game/engine";
import type { GameState, Player } from "@/game/types";
import { toView, type RoomView } from "@/game/view";

/** Rooms with no activity (no actions, nobody connected) for this long expire. */
export const ROOM_TTL_MINUTES = Number(process.env.ROOM_TTL_MINUTES) || 120;
/** A player counts as online if their device pinged within this window. */
export const ONLINE_WINDOW_MS = 20_000;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let schemaReady: Promise<void> | null = null;
const useFirestore = !!firestore;
const useMemory = !db && !firestore;

type MemoryRoom = { state: GameState; version: number; updatedAt: number };
type FirestoreRoom = {
  state: GameState;
  version: number;
  updatedAt?: Timestamp | Date | number;
  presence?: Record<string, Timestamp | Date | number>;
};

function timestampMillis(value: Timestamp | Date | number | undefined): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return typeof value === "number" ? value : 0;
}

const memoryDir = join(tmpdir(), "slips-multiplayer");
const memoryFile = join(memoryDir, "rooms.json");

const globalForMemory = globalThis as typeof globalThis & {
  __slipsMemoryRooms?: Map<string, MemoryRoom>;
  __slipsMemoryPresence?: Map<string, Map<string, number>>;
};

function loadMemorySnapshot(): {
  rooms: Map<string, MemoryRoom>;
  presence: Map<string, Map<string, number>>;
} {
  if (!existsSync(memoryFile)) {
    return { rooms: new Map(), presence: new Map() };
  }
  try {
    const snapshot = JSON.parse(readFileSync(memoryFile, "utf8")) as {
      rooms?: [string, MemoryRoom][];
      presence?: [string, [string, number][]][];
    };
    return {
      rooms: new Map(
        (snapshot.rooms ?? []).map(([code, room]) => [
          code,
          { ...room, state: ensureRoomSlipNames(room.state) },
        ]),
      ),
      presence: new Map((snapshot.presence ?? []).map(([code, entries]) => [code, new Map(entries)])),
    };
  } catch {
    return { rooms: new Map(), presence: new Map() };
  }
}

function ensureRoomSlipNames(state: GameState): GameState {
  if (state.players.every((player) => player.slipName)) return state;
  const next = structuredClone(state);
  const used = new Set<string>();
  for (const player of next.players) {
    used.add(player.name.trim().replace(/\s+/g, " ").toLocaleLowerCase());
    if (player.slipName) {
      used.add(player.slipName.trim().replace(/\s+/g, " ").toLocaleLowerCase());
    }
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

function saveMemorySnapshot(): void {
  if (!useMemory) return;
  try {
    mkdirSync(memoryDir, { recursive: true });
    writeFileSync(
      memoryFile,
      JSON.stringify({
        rooms: [...memoryRooms],
        presence: [...memoryPresence].map(([code, entries]) => [code, [...entries]]),
      }),
      "utf8",
    );
  } catch {
    // The app can still run with the in-process map if disk persistence fails.
  }
}

const snapshot = globalForMemory.__slipsMemoryRooms
  ? null
  : loadMemorySnapshot();
const memoryRooms =
  globalForMemory.__slipsMemoryRooms ?? snapshot?.rooms ?? new Map<string, MemoryRoom>();
const memoryPresence =
  globalForMemory.__slipsMemoryPresence ?? snapshot?.presence ?? new Map<string, Map<string, number>>();
globalForMemory.__slipsMemoryRooms = memoryRooms;
globalForMemory.__slipsMemoryPresence = memoryPresence;

/** Creates the tables if they don't exist yet, so a fresh database just works. */
export function ensureSchema(): Promise<void> {
  if (useMemory || useFirestore) return Promise.resolve();
  schemaReady ??= (async () => {
    await db!.execute(sql`
      create table if not exists rooms (
        code varchar(6) primary key,
        state jsonb not null,
        version integer not null default 0,
        updated_at timestamptz not null default now()
      )`);
    await db!.execute(sql`
      create table if not exists presence (
        room_code varchar(6) not null,
        player_id varchar(32) not null,
        last_seen timestamptz not null default now(),
        primary key (room_code, player_id)
      )`);
  })().catch((err) => {
    schemaReady = null;
    throw err;
  });
  return schemaReady;
}

function makeCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** Deletes rooms that have been idle for longer than the TTL. */
async function sweepExpired(onlyCode?: string): Promise<void> {
  if (useMemory) {
    const now = Date.now();
    const ttl = ROOM_TTL_MINUTES * 60_000;
    const codes = onlyCode ? [onlyCode] : [...memoryRooms.keys()];
    for (const code of codes) {
      const room = memoryRooms.get(code);
      if (!room) continue;
      const presence = memoryPresence.get(code);
      const lastSeen = presence?.size
        ? Math.max(room.updatedAt, ...presence.values())
        : room.updatedAt;
      if (now - lastSeen >= ttl) {
        memoryRooms.delete(code);
        memoryPresence.delete(code);
      }
    }
    saveMemorySnapshot();
    return;
  }
  if (useFirestore) {
    const now = Date.now();
    const refs = onlyCode
      ? [firestore!.collection("rooms").doc(onlyCode)]
      : (await firestore!.collection("rooms").get()).docs.map((doc) => doc.ref);
    await Promise.all(
      refs.map((ref) =>
        firestore!.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(ref);
          if (!snapshot.exists) return;
          const data = snapshot.data() as FirestoreRoom;
          const lastSeen = Math.max(
            timestampMillis(data.updatedAt),
            ...Object.values(data.presence ?? {}).map(timestampMillis),
          );
          if (now - lastSeen >= ROOM_TTL_MINUTES * 60_000) transaction.delete(ref);
        }),
      ),
    );
    return;
  }
  const only = onlyCode ? sql`and r.code = ${onlyCode}` : sql``;
  await db!.execute(sql`
    delete from rooms r
    where greatest(
      r.updated_at,
      coalesce((select max(p.last_seen) from presence p where p.room_code = r.code), r.updated_at)
    ) < now() - make_interval(mins => ${ROOM_TTL_MINUTES})
    ${only}`);
  await db!.execute(sql`
    delete from presence p where not exists (select 1 from rooms r where r.code = p.room_code)`);
}

export async function createRoomRecord(
  hostName: string,
  hostSlipName: string,
): Promise<{ code: string; playerId: string; token: string; name: string; slipName: string }> {
  await ensureSchema();
  await sweepExpired();
  const playerId = randomUUID().replace(/-/g, "").slice(0, 10);
  const token = randomUUID();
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
    if (useMemory) {
      if (memoryRooms.has(code)) continue;
      memoryRooms.set(code, { state, version: 1, updatedAt: Date.now() });
      await touchPresence(code, playerId);
      saveMemorySnapshot();
      return { code, playerId, token, name: state.players[0].name, slipName: state.players[0].slipName };
    }
    if (useFirestore) {
      const ref = firestore!.collection("rooms").doc(code);
      const now = Timestamp.fromMillis(Date.now());
      const inserted = await firestore!.runTransaction(async (transaction) => {
        const existing = await transaction.get(ref);
        if (existing.exists) return false;
        transaction.create(ref, {
          state,
          version: 1,
          updatedAt: now,
          presence: { [playerId]: now },
        });
        return true;
      });
      if (inserted) {
        return { code, playerId, token, name: state.players[0].name, slipName: state.players[0].slipName };
      }
      continue;
    }
    const inserted = await db!
      .insert(rooms)
      .values({ code, state, version: 1 })
      .onConflictDoNothing()
      .returning({ code: rooms.code });
    if (inserted.length) {
      await touchPresence(code, playerId);
      return { code, playerId, token, name: state.players[0].name, slipName: state.players[0].slipName };
    }
  }
  throw new GameError("Couldn't create a room, please try again", 500);
}

export interface LoadedRoom {
  state: GameState;
  version: number;
}

export async function loadRoom(code: string): Promise<LoadedRoom | null> {
  await ensureSchema();
  if (useMemory) {
    const room = memoryRooms.get(code);
    if (!room) return null;
    room.state = ensureRoomSlipNames(room.state);
    return { state: room.state, version: room.version };
  }
  if (useFirestore) {
    const snapshot = await firestore!.collection("rooms").doc(code).get();
    if (!snapshot.exists) return null;
    const data = snapshot.data() as FirestoreRoom;
    return { state: ensureRoomSlipNames(data.state), version: data.version };
  }
  const [row] = await db!
    .select({ state: rooms.state, version: rooms.version, updatedAt: rooms.updatedAt })
    .from(rooms)
    .where(eq(rooms.code, code));
  if (!row) return null;
  return { state: ensureRoomSlipNames(row.state), version: row.version };
}

export async function listRoomNames(
  code: string,
): Promise<{ playerNames: string[]; slipNames: string[] } | null> {
  const room = await loadLiveRoom(code);
  return room
    ? {
        playerNames: room.state.players.map((player) => player.name),
        slipNames: room.state.players.map((player) => player.slipName),
      }
    : null;
}

/** Expires the room if idle, then loads it. */
export async function loadLiveRoom(code: string): Promise<LoadedRoom | null> {
  await ensureSchema();
  await sweepExpired(code);
  return loadRoom(code);
}

/** Map of playerId -> milliseconds since last seen. */
export async function loadPresence(code: string): Promise<Map<string, number>> {
  if (useMemory) {
    const presence = memoryPresence.get(code) ?? new Map<string, number>();
    const now = Date.now();
    const map = new Map<string, number>();
    for (const [playerId, lastSeen] of presence) map.set(playerId, now - lastSeen);
    return map;
  }
  if (useFirestore) {
    const snapshot = await firestore!.collection("rooms").doc(code).get();
    const data = snapshot.data() as FirestoreRoom | undefined;
    const now = Date.now();
    const map = new Map<string, number>();
    for (const [playerId, seenAt] of Object.entries(data?.presence ?? {})) {
      map.set(playerId, Math.max(0, now - timestampMillis(seenAt)));
    }
    return map;
  }
  const result = await db!.execute(sql`
    select player_id, (extract(epoch from (now() - last_seen)) * 1000)::float8 as age_ms
    from presence where room_code = ${code}`);
  const map = new Map<string, number>();
  for (const row of result.rows as { player_id: string; age_ms: number }[]) {
    map.set(row.player_id, Number(row.age_ms));
  }
  return map;
}

export async function touchPresence(code: string, playerId: string): Promise<void> {
  if (useMemory) {
    const presence = memoryPresence.get(code) ?? new Map<string, number>();
    presence.set(playerId, Date.now());
    memoryPresence.set(code, presence);
    const room = memoryRooms.get(code);
    if (room) room.updatedAt = Date.now();
    saveMemorySnapshot();
    return;
  }
  if (useFirestore) {
    const now = Timestamp.now();
    await firestore!.collection("rooms").doc(code).update({
      [`presence.${playerId}`]: now,
      updatedAt: now,
    });
    return;
  }
  await db!
    .insert(presence)
    .values({ roomCode: code, playerId, lastSeen: new Date() })
    .onConflictDoUpdate({
      target: [presence.roomCode, presence.playerId],
      set: { lastSeen: sql`now()` },
    });
}

export function onlineChecker(ages: Map<string, number>) {
  return (playerId: string) => (ages.get(playerId) ?? Infinity) < ONLINE_WINDOW_MS;
}

export function authenticate(state: GameState, playerId: string, token: string): Player {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !token || player.token !== token) {
    throw new GameError("You are not part of this room", 403);
  }
  return player;
}

/** Builds the view for one authenticated player. */
export async function viewFor(
  code: string,
  playerId: string,
  token: string,
  sweep = true,
): Promise<RoomView | null> {
  const loaded = sweep ? await loadLiveRoom(code) : await loadRoom(code);
  if (!loaded) return null;
  authenticate(loaded.state, playerId, token);
  const ages = await loadPresence(code);
  return toView(loaded.state, playerId, loaded.version, onlineChecker(ages));
}

/** Runs a transition under a row lock, saving the new state atomically. */
export async function mutateRoom<T = void>(
  code: string,
  fn: (state: GameState) => { state: GameState; result?: T },
): Promise<{ state: GameState; version: number; result: T | undefined }> {
  await ensureSchema();
  await sweepExpired(code);
  if (useMemory) {
    const room = memoryRooms.get(code);
    if (!room) throw new GameError("Room not found", 404);
    room.state = ensureRoomSlipNames(room.state);
    const out = fn(room.state);
    const version = room.version + 1;
    room.state = out.state;
    room.version = version;
    room.updatedAt = Date.now();
    saveMemorySnapshot();
    return { state: out.state, version, result: out.result };
  }
  if (useFirestore) {
    return firestore!.runTransaction(async (transaction) => {
      const ref = firestore!.collection("rooms").doc(code);
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new GameError("Room not found", 404);
      const data = snapshot.data() as FirestoreRoom;
      const out = fn(ensureRoomSlipNames(data.state));
      const version = data.version + 1;
      transaction.update(ref, {
        state: out.state,
        version,
        updatedAt: Timestamp.now(),
      });
      return { state: out.state, version, result: out.result };
    });
  }
  return db!.transaction(async (tx) => {
    const [row] = await tx.select().from(rooms).where(eq(rooms.code, code)).for("update");
    if (!row) throw new GameError("Room not found", 404);
    const out = fn(ensureRoomSlipNames(row.state));
    const version = row.version + 1;
    await tx
      .update(rooms)
      .set({ state: out.state, version, updatedAt: new Date() })
      .where(eq(rooms.code, code));
    return { state: out.state, version, result: out.result };
  });
}

export async function joinRoomRecord(
  code: string,
  name: string,
  slipName: string,
  existingToken: string | null,
): Promise<{
  playerId: string;
  token: string;
  rejoined: boolean;
  name: string;
  slipName: string;
}> {
  const live = await loadLiveRoom(code);
  if (!live) throw new GameError("Room not found. Check the team code.", 404);
  const id = randomUUID().replace(/-/g, "").slice(0, 10);
  const token = randomUUID();
  const { result } = await mutateRoom<{ player: Player; rejoined: boolean }>(code, (state) => {
    const joined = joinRoom(state, {
      name,
      slipName,
      id,
      token,
      existingToken,
    });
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

export async function deleteRoom(code: string): Promise<void> {
  if (useMemory) {
    memoryRooms.delete(code);
    memoryPresence.delete(code);
    saveMemorySnapshot();
    return;
  }
  if (useFirestore) {
    await firestore!.collection("rooms").doc(code).delete();
    return;
  }
  await db!.delete(rooms).where(eq(rooms.code, code));
  await db!.delete(presence).where(eq(presence.roomCode, code));
}

export async function removePresence(code: string, playerId: string): Promise<void> {
  if (useMemory) {
    memoryPresence.get(code)?.delete(playerId);
    saveMemorySnapshot();
    return;
  }
  if (useFirestore) {
    await firestore!.collection("rooms").doc(code).update({
      [`presence.${playerId}`]: FieldValue.delete(),
    });
    return;
  }
  await db!
    .delete(presence)
    .where(and(eq(presence.roomCode, code), eq(presence.playerId, playerId)));
}

export { seatOf };
