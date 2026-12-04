import { describe, expect, it } from "vitest";
import {
  costMicros,
  formatUsd,
  getBudget,
  priceOf,
  recordCall,
  setSetting,
  worstCaseMicros,
} from "../worker/costs";
import { makeEnv } from "./helpers";

describe("costs", () => {
  it("prices usage in micro-dollars, cache included", () => {
    // Haiku: $0.10 in, $0.50 out, $0.01 cache read, $0.125 cache write per MTok.
    expect(costMicros("claude-haiku-5-5", { input_tokens: 1000, output_tokens: 200 })).toBe(200);
    expect(
      costMicros("claude-opus-5-5", {
        input_tokens: 100,
        output_tokens: 100,
        cache_read_input_tokens: 1000,
        cache_creation_input_tokens: 1000,
      }),
    ).toBe(400 + 2000 + 200 + 5000);
  });

  it("prices an unknown model as the dearest, so caps still hold", () => {
    expect(priceOf("claude-something-new")).toEqual(priceOf("claude-opus-5-5"));
  });

  it("bounds a call by its max_tokens", () => {
    expect(worstCaseMicros("claude-haiku-5-5", 3000, 2000)).toBe(
      Math.ceil(2500 * 0.1 + 2000 * 0.5),
    );
  });

  it("reads caps from settings over env, and subtracts the ledger", async () => {
    const env = makeEnv({ DAILY_BUDGET_CENTS: "10", MONTHLY_BUDGET_CENTS: "100" });
    await recordCall(env.DB, {
      runId: null,
      day: "2026-12-04",
      tier: "cheap",
      model: "claude-opus-5-5",
      usage: { input_tokens: 10_000, output_tokens: 1_000 },
      stopReason: "end_turn",
    });
    let b = await getBudget(env.DB, env, "2026-12-04");
    expect(b.daySpentMicros).toBe(60_000);
    expect(b.leftMicros).toBe(100_000 - 60_000);
    await setSetting(env.DB, "daily_cents", "5");
    b = await getBudget(env.DB, env, "2026-12-04");
    expect(b.leftMicros).toBe(0);
    expect((await getBudget(env.DB, env, "2026-12-05")).daySpentMicros).toBe(0);
  });

  it("formats small amounts readably", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(200)).toBe("$0.0002");
    expect(formatUsd(1_250_000)).toBe("$1.25");
  });
});
