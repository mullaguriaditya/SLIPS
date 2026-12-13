import {
  announce,
  backToLobby,
  GameError,
  pass,
  placeAll,
  placeHand,
  playAgain,
  removePlayer,
  setDirection,
  startGame,
} from "@/game/engine";
import type { Direction } from "@/game/types";
import {
  authenticate,
  deleteRoom,
  loadRoom,
  mutateRoom,
  removePresence,
  touchPresence,
} from "./rooms";

export interface ActionBody {
  type?: unknown;
  slipId?: unknown;
  direction?: unknown;
  targetId?: unknown;
}

/** Validates and applies one player action. Returns true if the room was closed. */
export async function runAction(
  code: string,
  playerId: string,
  token: string,
  body: ActionBody,
): Promise<{ closed: boolean }> {
  const type = typeof body.type === "string" ? body.type : "";
  const now = Date.now();

  if (type === "ping") {
    await mutatePing(code, playerId, token);
    return { closed: false };
  }

  if (type === "end") {
    await mutateRoom(code, (state) => {
      authenticate(state, playerId, token);
      if (state.hostId !== playerId) throw new GameError("Only the host can end the room", 403);
      return { state };
    });
    await deleteRoom(code);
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
          state: placeHand(
            state,
            playerId,
            body.targetId ? String(body.targetId) : playerId,
          ),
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
  else await touchPresence(code, playerId).catch(() => undefined);
  return { closed: false };
}

async function mutatePing(code: string, playerId: string, token: string) {
  // Authenticate without writing game state, then record presence.
  const loaded = await loadRoom(code);
  if (!loaded) throw new GameError("Room not found", 404);
  authenticate(loaded.state, playerId, token);
  await touchPresence(code, playerId);
}
