/**
 * The model ladder above the rules. Each rung is a model, an effort level and
 * hard limits on output and steps. Thinking is left adaptive (the default on
 * these models) and held down with `effort`: the model thinks less, or not at
 * all, on easy turns, and max_tokens still bounds thinking plus answer.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { AppEnv } from "./env";
import { config } from "./env";
import type { Tier } from "./rules";

export type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type Message = Anthropic.Beta.Messages.BetaMessage;

/** The one method the agent needs, so tests can swap in a scripted fake. */
export interface Llm {
  create(params: Params, opts: { timeout: number }): Promise<Message>;
  /** Why no call can be made (a missing key), so the agent says so instead of failing. */
  unavailable?: string;
}

export interface Rung {
  tier: Tier;
  model: string;
  effort: "low" | "medium" | "high";
  maxTokens: number;
  maxSteps: number;
}

export function rung(env: AppEnv, tier: Tier): Rung {
  const { models } = config(env);
  switch (tier) {
    case "cheap":
      return { tier, model: models.cheap, effort: "low", maxTokens: 2000, maxSteps: 4 };
    case "smart":
      return { tier, model: models.smart, effort: "medium", maxTokens: 4000, maxSteps: 6 };
    case "heavy":
      return { tier, model: models.heavy, effort: "high", maxTokens: 8000, maxSteps: 6 };
  }
}

export const TIERS: Tier[] = ["cheap", "smart", "heavy"];

/** Models with Anthropic's server-side refusal fallback. Haiku has none. */
const HAS_FALLBACK = /^claude-(opus|sonnet|fable|mythos)-/;

/** Request options that depend on the model, kept in one place. */
export const modelExtras = (model: string): Partial<Params> =>
  HAS_FALLBACK.test(model)
    ? // A policy decline is retried on Anthropic's default fallback model
      // inside the same call, instead of the owner getting a refusal.
      { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
    : {};

export function anthropicLlm(env: AppEnv): Llm {
  if (!env.ANTHROPIC_API_KEY) {
    return {
      unavailable: "ANTHROPIC_API_KEY is not set",
      create: () => Promise.reject(new Error("ANTHROPIC_API_KEY is not set")),
    };
  }
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    // AI Gateway speaks the same API, so only the base URL changes.
    baseURL: env.AI_GATEWAY_URL || undefined,
    // One retry: a reply that arrives a minute late on WhatsApp is worse
    // than one that says "try again".
    maxRetries: 1,
  });
  return { create: (params, opts) => client.beta.messages.create(params, opts) };
}
