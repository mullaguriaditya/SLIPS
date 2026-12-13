"use client";

import { useState } from "react";
import { sendAction, shareUrl, type Session } from "@/lib/client";
import { setMuted, useMuted } from "@/lib/sound";

interface TopBarProps {
  session: Session;
  isHost: boolean;
  phase: string;
  onLeft: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    el.remove();
    return ok;
  }
}

export function CodeActions({ code }: { code: string }) {
  const [note, setNote] = useState("");
  const flash = (msg: string) => {
    setNote(msg);
    window.setTimeout(() => setNote(""), 1800);
  };
  const share = async () => {
    const url = shareUrl(code);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Join my Slips game",
          text: `Join my game of Slips! Team code: ${code}`,
          url,
        });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    flash((await copyText(url)) ? "Link copied!" : "Couldn't copy");
  };
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <button
        type="button"
        className="btn btn-secondary"
        onClick={async () => flash((await copyText(code)) ? "Code copied!" : "Couldn't copy")}
        aria-label={`Copy team code ${code.split("").join(" ")}`}
      >
        <span aria-hidden>📋</span> Copy code
      </button>
      <button type="button" className="btn btn-secondary" onClick={share}>
        <span aria-hidden>🔗</span> Share link
      </button>
      <span role="status" aria-live="polite" className="min-w-[6.5rem] text-sm font-bold text-good">
        {note}
      </span>
    </div>
  );
}

export function TopBar({ session, isHost, phase, onLeft }: TopBarProps) {
  const muted = useMuted();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const leaveOrEnd = async () => {
    if (isHost) {
      if (!window.confirm("End this room for everyone?")) return;
      setBusy(true);
      try {
        await sendAction(session, { type: "end" });
      } catch {
        /* the room may already be gone */
      }
    } else if (phase === "lobby") {
      setBusy(true);
      try {
        await sendAction(session, { type: "leave" });
      } catch {
        /* ignore */
      }
    }
    onLeft();
  };

  return (
    <header className="flex items-center justify-between gap-2 py-3">
      <div className="flex items-center gap-2">
        <span
          className="paper grid h-9 w-9 place-items-center text-xl"
          style={{ filter: "drop-shadow(0 2px 2px rgba(60,35,10,.3))" }}
          aria-hidden
        >
          ✂️
        </span>
        <span className="text-xl font-extrabold tracking-tight">Slips</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary !min-h-11 !px-3 font-mono tracking-[0.2em]"
          title="Copy team code"
          aria-label={`Team code ${session.code.split("").join(" ")}. Press to copy.`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(session.code);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            } catch {
              /* ignore */
            }
          }}
        >
          {copied ? "Copied ✓" : session.code}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          aria-pressed={muted}
          aria-label={muted ? "Unmute sounds" : "Mute sounds"}
          title={muted ? "Unmute" : "Mute"}
          onClick={() => setMuted(!muted)}
        >
          <span aria-hidden>{muted ? "🔇" : "🔊"}</span>
        </button>
        <button
          type="button"
          className="btn btn-secondary !min-h-11 !px-3 text-sm"
          onClick={leaveOrEnd}
          disabled={busy}
        >
          {isHost ? "End room" : phase === "lobby" ? "Leave" : "Exit"}
        </button>
      </div>
    </header>
  );
}
