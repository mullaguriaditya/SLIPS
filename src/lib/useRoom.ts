"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomView } from "@/game/view";
import type { Session } from "./client";
import { getEdgeApiHeaders, getEdgeApiUrl, getSupabaseClient } from "./supabase";

export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "closed" | "denied";

interface Packet {
  view: RoomView;
  serverTime: number;
}

/**
 * Receives Supabase Realtime change notifications and periodically fetches a
 * player-specific snapshot. The database state itself is never broadcast.
 */
export function useRoom(session: Session | null) {
  const [view, setView] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  /** serverTime - localTime, to compare server timestamps with the local clock. */
  const skew = useRef(0);

  const code = session?.code;
  const pid = session?.playerId;
  const token = session?.token;

  useEffect(() => {
    if (!code || !pid || !token) return;
    let disposed = false;
    const qs = `pid=${encodeURIComponent(pid)}&token=${encodeURIComponent(token)}`;
    let refreshing = false;

    const apply = (packet: Packet) => {
      skew.current = packet.serverTime - Date.now();
      setView((prev) => (prev && prev.version > packet.view.version ? prev : packet.view));
      setStatus("live");
    };

    const refresh = async () => {
      if (disposed || refreshing) return;
      refreshing = true;
      try {
        const res = await fetch(`${getEdgeApiUrl(`/rooms/${code}/state`)}?${qs}`, {
          cache: "no-store",
          headers: getEdgeApiHeaders(),
        });
        if (res.status === 404) return setStatus("closed");
        if (res.status === 403) return setStatus("denied");
        if (res.ok) apply((await res.json()) as Packet);
        else setStatus("reconnecting");
      } catch {
        setStatus((s) => (s === "closed" || s === "denied" ? s : "reconnecting"));
      } finally {
        refreshing = false;
      }
    };
    const channel = getSupabaseClient()
      .channel(`room:${code}`)
      .on("broadcast", { event: "update" }, () => void refresh())
      .subscribe((state) => {
        if (state === "SUBSCRIBED") void refresh();
        else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
          setStatus((s) => (s === "closed" || s === "denied" ? s : "reconnecting"));
        }
      });

    void refresh();
    const poll = window.setInterval(() => void refresh(), 4000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void getSupabaseClient().removeChannel(channel);
    };
  }, [code, pid, token]);

  return { view, status, skew };
}
