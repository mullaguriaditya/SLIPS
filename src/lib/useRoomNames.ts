"use client";

import { useEffect, useState } from "react";
import { ApiError, getRoomNames, type RoomNames } from "./client";

export function useRoomNames(code: string | null) {
  const [names, setNames] = useState<RoomNames>({ playerNames: [], slipNames: [] });
  const [loadedCode, setLoadedCode] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    if (!code) return;

    let active = true;
    const refresh = async () => {
      try {
        const nextNames = await getRoomNames(code);
        if (!active) return;
        setNames(nextNames);
        setLoadedCode(code);
        setLoadError(null);
      } catch (err) {
        if (!active) return;
        setLoadError({
          code,
          message: err instanceof ApiError ? err.message : "Couldn't load names in this room.",
        });
      }
    };

    void refresh();
    const interval = window.setInterval(() => void refresh(), 3000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [code]);

  return {
    names: code ? names : { playerNames: [], slipNames: [] },
    loaded: !!code && loadedCode === code,
    error: code && loadError?.code === code ? loadError.message : null,
  };
}
