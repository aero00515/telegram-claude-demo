# 指揮中心 — 系統設定

---

## Project context (for Claude Code)

**What this repo is:** Telegram bot that routes user messages to a configurable agent roster. The bot spawns the Claude CLI for conversations and uses this file as system/memory context. The active agent set is controlled by `AGENT_SET` env var or `--agent-set` CLI arg (default: `default`). Long-term memory is stored in the `<!-- MEMORY_START -->` / `<!-- MEMORY_END -->` block below.

**Tech:** Node.js (plain JS, no TypeScript). Uses `dotenv` for `.env`. No app dependencies beyond that; Claude is the global `claude` CLI installed in the image or on the host.

**Layout:**
- `telegram-claude.js` — main entrypoint: loads `.env`, validates config, starts `src/poll`.
- `daily-review.js` — CLI: `node daily-review.js [YYYY-MM-DD]` runs daily review using shared `src/dailyReview`.
- `src/` — all bot logic (config, memory, approval, telegram, claude, logging, dailyReview, commands, poll, external-apis). See `src/CLAUDE.md` for module map.
- `agents/` — agent set configs (`default.js`, `corse-dispatch.js`) + identity markdown files.
- `.claude/agents/` — Claude Code native sub-agent definitions (`mercedes.md`, `mclaren.md`, `honda.md`). Used when `callClaudeCodeExec` spawns Claude Code for code-execution tasks.
- `test/` — unit tests; run with `npm test`. See `test/CLAUDE.md`.
- `DATA_DIR` (env, default project root; in Docker `/app/data`) — holds `CLAUDE.md` copy, `logs/`, `reviews/`, `pending-approvals.json`, `CHANGELOG.md`. Entrypoint copies root `CLAUDE.md` into `DATA_DIR` on first run. **In local dev, set `DATA_DIR=./data` to prevent the bot from overwriting root `CLAUDE.md` at runtime.**

**Agent set selection:**
- `AGENT_SET=corse-dispatch node telegram-claude.js`
- `node telegram-claude.js --agent-set corse-dispatch`
- Falls back to `default` (F1/MotoGP 總監 roster) if not specified.
- The `<!-- AGENT_START --> <!-- AGENT_END -->` block below is **overwritten on every bot startup** with the active agent set's identity markdown from `agents/<AGENT_SET>.md`. The committed state shows the `default` agent set.

**When editing code:** Prefer changing modules in `src/`; keep entrypoints thin. Required env: `BOT_TOKEN`, `ALLOWED_CHAT_ID`; optional: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `REVIEW_HOUR`, `DATA_DIR`, `AGENT_SET`.

---

<!-- AGENT_START -->
<!-- AGENT_END -->

---

## 長期記憶

<!-- MEMORY_START -->
<!-- MEMORY_END -->
