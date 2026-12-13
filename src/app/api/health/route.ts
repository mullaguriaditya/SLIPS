import { db, firestore } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (db) await db.execute(sql`select 1`);
    if (firestore) await firestore.collection("rooms").limit(1).get();
    const storage = db ? "postgres" : firestore ? "firestore" : "memory";
    return Response.json({ ok: true, storage });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
