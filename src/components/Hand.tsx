"use client";

import { matchingFourName } from "@/game/hand";
import type { Slip } from "@/game/types";
import { SlipCard } from "./Slip";

interface HandProps {
  hand: Slip[];
  openIds: Set<string>;
  selectedId: string | null;
  onSlipClick: (slip: Slip) => void;
}

/**
 * Your slips. Four matching slips gather into a neatly fanned, highlighted stack.
 */
export function Hand({ hand, openIds, selectedId, onSlipClick }: HandProps) {
  const fourName = matchingFourName(hand);
  const group = fourName ? hand.filter((s) => s.name === fourName).slice(0, 4) : [];
  const groupIds = new Set(group.map((s) => s.id));
  const rest = hand.filter((s) => !groupIds.has(s.id));
  let index = 0;

  const renderSlip = (slip: Slip, forceOpen: boolean) => (
    <SlipCard
      key={slip.id}
      slip={slip}
      index={index++}
      open={forceOpen || openIds.has(slip.id)}
      selected={selectedId === slip.id}
      onClick={() => onSlipClick(slip)}
    />
  );

  return (
    <div className="hand" role="group" aria-label="Your slips">
      {group.length > 0 && (
        <div className="hand-group" data-four="true">
          {group.map((s) => renderSlip(s, true))}
        </div>
      )}
      {rest.map((s) => renderSlip(s, false))}
    </div>
  );
}
