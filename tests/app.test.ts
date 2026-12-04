import { describe, expect, it } from "vitest";
import { app } from "../worker/index";
import { issueSession } from "../worker/auth";
import { hmacHex } from "../worker/crypto";
import { makeEnv } from "./helpers";

const ORIGIN = "http://localhost";
const ctx = () => {
  const pending: Promise<unknown>[] = [];
  return {
    pending,
    waitUntil: (p: Promise<unknown>) => pending.push(p),
    passThroughOnException() {},
    props: {},
  };
};

describe("web app", () => {
  it("sends strangers to the login page and lets the owner in", async () => {
    const env = makeEnv({ ANTHROPIC_API_KEY: undefined });
    expect((await app.request("/", {}, env)).headers.get("location")).toBe("/login");
    const bad = await app.request(
      "/login",
      {
        method: "POST",
        headers: { origin: ORIGIN },
        body: new URLSearchParams({ password: "nope" }),
      },
      env,
    );
    expect(await bad.text()).toContain("Wrong password.");
    const good = await app.request(
      "/login",
      {
        method: "POST",
        headers: { origin: ORIGIN },
        body: new URLSearchParams({ password: "correct horse" }),
      },
      env,
    );
    expect(good.status).toBe(302);
    expect(good.headers.get("set-cookie")).toMatch(/^fb_session=.*HttpOnly/);
  });

  it("refuses cross-site form posts", async () => {
    const env = makeEnv();
    const res = await app.request(
      "/login",
      {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: new URLSearchParams({ password: "x" }),
      },
      env,
    );
    expect(res.status).toBe(403);
  });

  it("renders every page and answers the composer for free", async () => {
    const env = makeEnv({ ANTHROPIC_API_KEY: undefined });
    const cookie = `fb_session=${await issueSession(env)}`;
    for (const path of ["/", "/notes", "/notes?q=milk", "/usage", "/settings"]) {
      const res = await app.request(path, { headers: { cookie } }, env);
      expect(res.status, path).toBe(200);
      expect(await res.text(), path).toContain("<!doctype html>");
    }
    const res = await app.request(
      "/inbox",
      {
        method: "POST",
        headers: { cookie, origin: ORIGIN, "hx-request": "true" },
        body: new URLSearchParams({ text: "todo: buy milk" }),
      },
      env,
    );
    expect(await res.text()).toContain("Saved task #1.");
    expect(res.headers.get("hx-trigger")).toBe("refresh");
    const notes = await (await app.request("/notes?q=milk", { headers: { cookie } }, env)).text();
    expect(notes).toContain("buy milk");
    const home = await (await app.request("/", { headers: { cookie } }, env)).text();
    expect(home).toContain("AI answers are off until ANTHROPIC_API_KEY is set");
  });

  it("takes signed WhatsApp messages from the owner only", async () => {
    const env = makeEnv({ WHATSAPP_APP_SECRET: "s3", OWNER_WHATSAPP: "+61 400 111 222" });
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    id: "w1",
                    from: "61400111222",
                    type: "text",
                    text: { body: "note: from phone" },
                  },
                  { id: "w2", from: "15550001111", type: "text", text: { body: "note: stranger" } },
                ],
              },
            },
          ],
        },
      ],
    });
    const unsigned = await app.request("/whatsapp", { method: "POST", body }, env, ctx() as never);
    expect(unsigned.status).toBe(401);
    const c = ctx();
    const res = await app.request(
      "/whatsapp",
      {
        method: "POST",
        body,
        headers: { "x-hub-signature-256": `sha256=${await hmacHex("s3", body)}` },
      },
      env,
      c as never,
    );
    expect(res.status).toBe(200);
    await Promise.all(c.pending);
    const rows = await env.DB.prepare("SELECT body, source FROM notes").all();
    expect(rows.results).toEqual([{ body: "from phone", source: "whatsapp" }]);
  });
  it("exports notes as a Markdown download for the owner only", async () => {
    const env = makeEnv({ ANTHROPIC_API_KEY: undefined, TIMEZONE: "Australia/Perth" });
    expect((await app.request("/export.md", {}, env)).headers.get("location")).toBe("/login");
    const cookie = `fb_session=${await issueSession(env)}`;
    for (const text of ["todo: buy milk #shop", "note: oat milk is best", "idea: garden shed"]) {
      await app.request(
        "/inbox",
        {
          method: "POST",
          headers: { cookie, origin: ORIGIN },
          body: new URLSearchParams({ text }),
        },
        env,
      );
    }
    const res = await app.request("/export.md", { headers: { cookie } }, env);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="frugal-brain-\d{4}-\d{2}-\d{2}\.md"$/,
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    const all = await res.text();
    expect(all).toContain("3 entries.");
    expect(all).toContain("- [ ] buy milk #shop");
    const milk = await (
      await app.request("/export.md?q=milk&kind=note", { headers: { cookie } }, env)
    ).text();
    expect(milk).toContain('1 entry, filtered by search "milk", kind note.');
    expect(milk).toContain("oat milk");
    expect(milk).not.toContain("buy milk");
    const notesPage = await (
      await app.request("/notes?tag=shop", { headers: { cookie } }, env)
    ).text();
    expect(notesPage).toContain('href="/export.md?tag=shop"');
  });
});
