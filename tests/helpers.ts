import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Deps } from "../worker/agent";
import type { AppEnv } from "../worker/env";
import type { Llm, Message, Params } from "../worker/llm";

/**
 * A real SQLite database (FTS5 included) behind the slice of the D1 API this
 * app uses, built from the real migrations. node:sqlite ships with Node 22.
 */
export function createD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  const dir = join(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(join(dir, file), "utf8"));
  }
  const plain = (row: unknown) => (row ? { ...(row as object) } : null);
  const statement = (sql: string, params: unknown[] = []): unknown => ({
    bind: (...p: unknown[]) => statement(sql, p),
    all: async () => ({
      results: sqlite
        .prepare(sql)
        .all(...(params as never[]))
        .map(plain),
      success: true,
      meta: {},
    }),
    first: async (column?: string) => {
      const row = plain(sqlite.prepare(sql).get(...(params as never[]))) as Record<
        string,
        unknown
      > | null;
      return row && column ? row[column] : row;
    },
    run: async () => {
      const r = sqlite.prepare(sql).run(...(params as never[]));
      return {
        success: true,
        results: [],
        meta: { changes: r.changes, last_row_id: r.lastInsertRowid },
      };
    },
  });
  return { prepare: (sql: string) => statement(sql) } as unknown as D1Database;
}

export const makeEnv = (over: Partial<AppEnv> = {}): AppEnv => ({
  DB: createD1(),
  TIMEZONE: "UTC",
  ANTHROPIC_API_KEY: "test",
  OWNER_PASSWORD: "correct horse",
  SESSION_SECRET: "s".repeat(32),
  ...over,
});

/** A scripted model: each call takes the next reply. Records every request. */
export function fakeLlm(...replies: ((p: Params) => Partial<Message>)[]) {
  const calls: Params[] = [];
  const llm: Llm & { calls: Params[] } = {
    calls,
    async create(params) {
      calls.push(structuredClone(params));
      const next = replies[Math.min(calls.length - 1, replies.length - 1)];
      if (!next) throw new Error("fake llm: no reply scripted");
      return {
        id: `msg_${calls.length}`,
        type: "message",
        role: "assistant",
        model: params.model,
        stop_reason: "end_turn",
        usage: {
          input_tokens: 1000,
          output_tokens: 100,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
        ...next(params),
      } as Message;
    },
  };
  return llm;
}

export const text = (t: string) => () =>
  ({ content: [{ type: "text", text: t }] }) as Partial<Message>;

let toolId = 0;
export const tool = (name: string, input: Record<string, unknown>) => () =>
  ({
    stop_reason: "tool_use",
    content: [{ type: "tool_use", id: `toolu_${++toolId}`, name, input }],
  }) as Partial<Message>;

export const deps = (env: AppEnv, llm: Llm, now = new Date()): Deps => ({
  db: env.DB,
  env,
  llm,
  now,
});

export const later = () => Date.now() + 25_000;
