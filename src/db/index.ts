import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type ServiceAccount,
} from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ?? new Pool({ connectionString: databaseUrl }))
  : null;

if (databaseUrl && process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool!;
}

export const db = pool ? drizzle(pool) : null;

const firebaseProjectId =
  process.env.FIREBASE_PROJECT_ID ??
  process.env.GOOGLE_CLOUD_PROJECT ??
  process.env.GCLOUD_PROJECT;
const firebaseServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const firebaseApp =
  !databaseUrl && firebaseProjectId
    ? getApps().find((app) => app.name === "[DEFAULT]") ??
      initializeApp({
        credential: firebaseServiceAccount
          ? cert(JSON.parse(firebaseServiceAccount) as ServiceAccount)
          : applicationDefault(),
        projectId: firebaseProjectId,
      })
    : null;

export const firestore = firebaseApp ? getFirestore(firebaseApp) : null;
