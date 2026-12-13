"use client";

import { useEffect, useState } from "react";
import { HomeScreen } from "./HomeScreen";
import { RoomClient } from "./RoomClient";

function roomCodeFromLocation(): string | null {
  const pathCode = window.location.pathname.match(/^\/room\/([^/]+)\/?$/)?.[1];
  const queryCode = new URLSearchParams(window.location.search).get("room");
  const code = (pathCode ?? queryCode)?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return code || null;
}

export function ClientRouter() {
  const [code, setCode] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const updateRoute = () => {
      setCode(roomCodeFromLocation());
      setReady(true);
    };
    updateRoute();
    window.addEventListener("popstate", updateRoute);
    return () => window.removeEventListener("popstate", updateRoute);
  }, []);

  const navigateHome = () => {
    window.history.pushState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  const navigateToRoom = (roomCode: string) => {
    window.history.pushState(null, "", `/room/${roomCode}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  if (!ready) return <HomeScreen onNavigateToRoom={navigateToRoom} />;
  return code ? (
    <RoomClient code={code} onNavigateHome={navigateHome} />
  ) : (
    <HomeScreen onNavigateToRoom={navigateToRoom} />
  );
}
