"use client";

import type { RoomView } from "@/game/view";
import { avatarFor } from "@/lib/avatar";
import { SlipFace } from "./Slip";

/**
 * The stack of hands, with the announcer at the bottom. Rendered bottom-up so
 * it visibly grows upwards as hands are placed.
 */
export function StackView({ view }: { view: RoomView }) {
  const byId = new Map(view.players.map((p) => [p.id, p]));
  return (
    <ol className="m-0 flex list-none flex-col-reverse gap-2 p-0" aria-label="Stack of hands, bottom first">
      {view.stackOrder.map((id, i) => {
        const p = byId.get(id);
        if (!p) return null;
        const placed = p.placed;
        const isNext = i === view.stacked && view.phase === "stacking";
        const points = view.points[i];
        return (
          <li
            key={id}
            className={`${placed ? "stack-card" : ""} flex items-center gap-3 rounded-2xl border px-3 py-2 ${
              placed
                ? "border-line bg-cardsolid shadow-md"
                : isNext
                  ? "border-2 border-dashed border-accent bg-card"
                  : "border-dashed border-line bg-card opacity-70"
            }`}
            style={placed ? { marginInline: `${(i % 2) * 4}px ${((i + 1) % 2) * 4}px` } : undefined}
          >
            <div className="w-16 flex-none text-center sm:w-20">
              <div className="text-lg font-extrabold tabular-nums text-accent sm:text-2xl">{points}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-soft">
                {i === 0 ? "bottom" : `layer ${i + 1}`}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center gap-1.5 font-extrabold">
                <span aria-hidden>{avatarFor(p.name)}</span>
                <span className="truncate">{p.name}</span>
                {id === view.announcerId && (
                  <span className="rounded-full bg-good px-2 py-0.5 text-[10px] font-extrabold uppercase text-white dark:text-black">
                    announced
                  </span>
                )}
              </div>
              {placed && p.hand ? (
                <div className="flex flex-wrap gap-1.5">
                  {p.hand.map((s) => (
                    <SlipFace key={s.id} name={s.name} size={34} />
                  ))}
                </div>
              ) : (
                <div className="text-sm text-soft">
                  {isNext ? (p.online ? "Placing hand…" : "Offline — host can place it") : "Waiting…"}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
