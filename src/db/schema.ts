import { integer, jsonb, pgTable, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";
import type { GameState } from "@/game/types";

/** One row per room. `state` is the full authoritative game state. */
export const rooms = pgTable("rooms", {
  code: varchar("code", { length: 6 }).primaryKey(),
  state: jsonb("state").$type<GameState>().notNull(),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Last time each player's device was seen connected. */
export const presence = pgTable(
  "presence",
  {
    roomCode: varchar("room_code", { length: 6 }).notNull(),
    playerId: varchar("player_id", { length: 32 }).notNull(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roomCode, t.playerId] })],
);
