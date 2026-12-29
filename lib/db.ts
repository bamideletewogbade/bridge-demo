import { neon } from "@neondatabase/serverless";
import { SCHEMA } from "./schema";

export type Row = Record<string, any>;
type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

const cache = globalThis as unknown as { __db?: Promise<Query> };

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL;
  let query: Query;

  if (url) {
    const sql = neon(url);
    query = async (text, params = []) => (await sql.query(text, params)) as Row[];
  } else {
    if (process.env.VERCEL) {
      throw new Error("DATABASE_URL is not set. Add a Neon Postgres connection string in Vercel.");
    }
    // Local development: a real Postgres running inside Node, saved to .data/
    const { PGlite } = await import("@electric-sql/pglite");
    const { mkdirSync } = await import("node:fs");
    const dir = process.env.PGLITE_DIR ?? ".data/pglite";
    if (!dir.startsWith("memory://")) mkdirSync(dir, { recursive: true });
    const db = new PGlite(dir);
    query = async (text, params = []) => (await db.query(text, params as any[])).rows as Row[];
  }

  for (const statement of SCHEMA) await query(statement);
  return query;
}

export async function q(text: string, params: unknown[] = []): Promise<Row[]> {
  cache.__db ??= connect().catch((error) => {
    cache.__db = undefined;
    throw error;
  });
  return (await cache.__db)(text, params);
}
