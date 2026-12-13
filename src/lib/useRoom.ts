"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomView } from "@/game/view";
import type { Session } from "./client";

export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "closed" | "denied";

interface Packet {
  view: RoomView;
  serverTime: number;
}

/**
 * Subscribes to the live room stream (Server-Sent Events) with a polling
 * fallback, so the table keeps updating even on flaky networks.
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
    let lastMessage = Date.now();
    const qs = `pid=${encodeURIComponent(pid)}&token=${encodeURIComponent(token)}`;

    const apply = (packet: Packet) => {
      lastMessage = Date.now();
      skew.current = packet.serverTime - Date.now();
      setView((prev) => (prev && prev.version > packet.view.version ? prev : packet.view));
      setStatus("live");
    };

    const es = new EventSource(`/api/rooms/${code}/events?${qs}`);
    es.onmessage = (e) => {
      try {
        apply(JSON.parse(e.data) as Packet);
      } catch {
        /* ignore malformed packet */
      }
    };
    es.onerror = () => {
      if (!disposed) setStatus((s) => (s === "closed" || s === "denied" ? s : "reconnecting"));
    };
    es.addEventListener("closed", () => {
      setStatus("closed");
      es.close();
    });
    es.addEventListener("denied", () => {
      setStatus("denied");
      es.close();
    });

    // Fallback: if the stream goes quiet, fetch a snapshot.
    const poll = window.setInterval(async () => {
      if (disposed || Date.now() - lastMessage < 7000) return;
      try {
        const res = await fetch(`/api/rooms/${code}/state?${qs}`, { cache: "no-store" });
        if (res.status === 404) return setStatus("closed");
        if (res.status === 403) return setStatus("denied");
        if (res.ok) apply((await res.json()) as Packet);
      } catch {
        setStatus((s) => (s === "closed" || s === "denied" ? s : "reconnecting"));
      }
    }, 4000);

    // Reconnect promptly when the tab comes back to the foreground.
    const onVisible = () => {
      if (document.visibilityState === "visible" && es.readyState === EventSource.CLOSED) {
        window.location.reload();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      es.close();
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [code, pid, token]);

  return { view, status, skew };
}
