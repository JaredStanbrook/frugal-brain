# Changelog

## [Unreleased]

- Markdown export: Notes → Export as Markdown (`/export.md`) downloads the brain, or the current
  search, kind or tag filter, as one file to use in any chat model.
- Time zone set to Australia/Perth; the daily cron moved to 23:00 UTC (7am Perth).

## [0.1.0] - 2026-12-04

First release.

- Capture over WhatsApp, email and the web: tasks with due dates, notes, journal entries,
  ideas and links, with hashtags as tags. Full-text search over everything.
- Model ladder: rules, then Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5, with escalation by
  the model or by prefix (`think:`, `opus:`).
- Guardrails: daily and monthly caps checked before every call, a priced ledger, step limits,
  a deadline, an hourly cap, a pause switch, sender allowlists, webhook dedupe, and owner
  approval for outgoing email.
- Morning digest (no model) and a Sunday weekly review (cheap rung by default).
- Owner web pages: Today, Notes, Usage, Settings.
