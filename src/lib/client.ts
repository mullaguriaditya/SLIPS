"use client";

import { getEdgeApiHeaders, getEdgeApiUrl } from "./supabase";

export interface Session {
  code: string;
  playerId: string;
  token: string;
  name: string;
  slipName: string;
}

const sessionKey = (code: string) => `slips:session:${code.toUpperCase()}`;
const NAME_KEY = "slips:name";
const SLIP_NAME_KEY = "slips:slip-name";

export interface RoomNames {
  playerNames: string[];
  slipNames: string[];
}

export function loadSession(code: string): Session | null {
  try {
    const raw = localStorage.getItem(sessionKey(code));
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function loadSavedSlipName(): string {
  try {
    return localStorage.getItem(SLIP_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveSession(session: Session) {
  try {
    localStorage.setItem(sessionKey(session.code), JSON.stringify(session));
    localStorage.setItem(NAME_KEY, session.name);
    localStorage.setItem(SLIP_NAME_KEY, session.slipName);
  } catch {
    /* storage unavailable */
  }
}

export function clearSession(code: string) {
  try {
    localStorage.removeItem(sessionKey(code));
  } catch {
    /* ignore */
  }
}

export function loadSavedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    const headers = new Headers(getEdgeApiHeaders());
    new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
    res = await fetch(getEdgeApiUrl(url), {
      ...init,
      headers,
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong", res.status);
  return data as T;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export async function createRoom(name: string, slipName: string): Promise<Session> {
  const data = await request<Session>(
    "/rooms",
    post({ name, slipName }),
  );
  return data;
}

export async function joinRoom(code: string, name: string, slipName: string): Promise<Session> {
  const existing = loadSession(code);
  const data = await request<Session>(
    `/rooms/${encodeURIComponent(code)}/join`,
    post({ name, slipName, token: existing?.token ?? null }),
  );
  return data;
}

export async function getRoomNames(code: string): Promise<RoomNames> {
  const data = await request<RoomNames>(
    `/rooms/${encodeURIComponent(code)}/names`,
    { cache: "no-store" },
  );
  return data;
}

export type ActionBody =
  | { type: "ping" | "start" | "announce" | "placeAll" | "playAgain" | "toLobby" | "leave" | "end" }
  | { type: "setDirection"; direction: "clockwise" | "anticlockwise" }
  | { type: "pass"; slipId: string }
  | { type: "kick"; targetId: string }
  | { type: "place"; targetId?: string };

export function sendAction(session: Session, action: ActionBody) {
  return request<{ ok: true; closed: boolean }>(
    `/rooms/${encodeURIComponent(session.code)}/action`,
    post({ ...action, playerId: session.playerId, token: session.token }),
  );
}

export function shareUrl(code: string): string {
  return `${window.location.origin}/room/${code}`;
}
