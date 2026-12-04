import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ask } from "../worker/agent";
import { anthropicLlm } from "../worker/llm";
import { deps, later, makeEnv } from "./helpers";

// The real SDK, pointed at a local stub through the AI Gateway setting, to
// check what actually goes over the wire.
const seen: { headers: Record<string, unknown>; body: any }[] = [];
const server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw);
    seen.push({ headers: req.headers, body });
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: body.model,
        content: [{ type: "text", text: "wire ok" }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: {
          input_tokens: 10,
          output_tokens: 5,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      }),
    );
  });
});
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("the request on the wire", () => {
  it("sends model, effort, strict tools, caching and the refusal fallback", async () => {
    const env = makeEnv({ ANTHROPIC_API_KEY: "sk-test", AI_GATEWAY_URL: base });
    const runId = (await env.DB.prepare(
      "INSERT INTO runs (trigger, route, question) VALUES ('web','smart','q') RETURNING id",
    ).first<{ id: number }>())!.id;
    const r = await ask(deps(env, anthropicLlm(env)), {
      question: "think about it",
      tier: "smart",
      runId,
      deadline: later(),
    });
    expect(r.answer).toBe("wire ok");

    const [{ headers, body }] = seen;
    // SDK 1.x sends API keys as a bearer token.
    expect(headers.authorization).toBe("Bearer sk-test");
    expect(headers["anthropic-beta"]).toBe("server-side-fallback-2026-07-01");
    expect(body).toMatchObject({
      model: "claude-sonnet-5-5",
      max_tokens: 4000,
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      fallbacks: "default",
    });
    expect(body.thinking).toBeUndefined(); // adaptive by default on these models
    expect(body.betas).toBeUndefined(); // sent as the header, not in the body
    expect(body.tools.every((t: { strict: boolean }) => t.strict)).toBe(true);
  });
});
