# src/ — Module map (for Claude Code)

This directory contains all bot logic. Entrypoints (`telegram-claude.js`, `daily-review.js`) only validate config and require the right module.

## Three-layer agent/skill architecture

Three separate layers describe "who does what"; they run in different contexts:

| Layer | Location | Runtime | Purpose |
|-------|----------|---------|---------|
| **Bot identity** | Root `CLAUDE.md` (block `<!-- AGENT_START -->` … `<!-- AGENT_END -->`), filled from `agents/<AGENT_SET>.md` at startup | Telegram bot's Claude CLI session | Defines 總監/Jarvis persona, team roster (紅牛、梅賽德斯、本田…), reply format, trigger hints. Every user message goes to this single Claude context. |
| **Code-execution subagents** | `.claude/agents/*.md` (e.g. `mercedes.md`, `mclaren.md`, `honda.md`) | Claude Code CLI when `callClaudeCodeExec` runs (after user approves a `code-execution-request`) | Used only for approved code runs. Each file describes one subagent (e.g. 梅賽德斯 for dev, 麥拉倫 for browser). The bot does not route normal chat here. |
| **Skills** | User `~/.claude/skills/` or project `.claude/skills/` (e.g. `brave-browser/SKILL.md`) | Cursor IDE / Claude Code in the editor | Tool lists and instructions (browser MCP, Trello, Google Workspace). The Telegram bot spawns `claude` CLI and does **not** load Cursor skills; skills apply in-editor only. |

Overlap is intentional: e.g. "本田" in CLAUDE.md handles Calendar/Trello in chat; `honda.md` in `.claude/agents/` is used when an approved task needs those tools in a code-execution run.

## Dependency order (no cycles)

1. **config.js** — Env and paths; `validate()`, `getReviewHourFromArgv()`, `formatAgentLabel()`. Loads agent set from `agents/<AGENT_SET>.js`. Exports: `BOT_NAME`, `AGENTS`, `AGENT_SET`, `AGENT_SECTION`, `CLEARANCE_LABEL`. Deps: agents/ dir, path.
2. **memory.js** — CLAUDE.md read/write; `parseMemories`, `addMemory`, `deleteMemory`, `formatMemoryList`, `writeMemories`, `updateAgentSection`. Deps: config, fs.
3. **scheduler.js** — Shared scheduled-task state and timers: `todayTaipei`, `markTaskRan`, `hasRanToday`, `msUntilHour`, `scheduleAtHour`, `getNextRunTime`, `checkMissedOnStartup`. Deps: config, fs, path.
4. **logging.js** — `detectAgent` (bracket format + fuzzy fallback from `AGENTS`), `logConversation`. Deps: config, fs, path.
5. **telegram.js** — Telegram API: `apiRequest`, `sendMessage`, `startTypingLoop`, `editMessage`, `deleteMessage`, `getTelegramFileUrl`, `downloadFile`. Deps: config, https, fs.
6. **approval.js** — load/save approvals (serialized writes), genAckId, createApproval, handleApproval, applyApproval, sendInsight (uses `CLEARANCE_LABEL`). Types: `claude-md-update`, `code-execution` (cwd validated to project root), `generic`. Lazy-requires `./claude` for code-execution. Deps: config, telegram, memory, fs, path.
7. **claude.js** — `callClaudeStream` (optional `enforceReplyFormat`), `callClaudeCodeExec`. Deps: path, child_process.
8. **external-apis.js** — transcribeVoice (Whisper), analyzeImageWithClaude. Deps: config, memory, https, fs, path.
9. **dailyReview.js** — runDailyReview, scheduleNextReview, getNextReviewTime, runFeatureCheck, runMorningBriefing, runNewsDigest, checkMissedOnStartup. Uses scheduler for timers. Deps: config, telegram, approval, memory, claude, scheduler, fs, path.
10. **stock.js** — Yahoo Finance v8; watchlist CRUD; `formatQuote`, `formatMarketSummary`; Taipei-time scheduled runs: `runStockHourlyCheck`, `scheduleStockChecks`; TW close optionally calls sheets.updatePricesInSheet. Deps: config, telegram, fs, path, https.
11. **sheets.js** — Google Sheets API v4 (Service Account JWT); `updatePricesInSheet()` reads symbol column, fetches quotes via stock, writes price column. Deps: config, stock, fs, https, crypto.
12. **commands.js** — createHandleCommand(histories), HELP_TEXT. Deps: config, memory, approval, telegram, dailyReview, stock.
13. **poll.js** — isAllowed, processUpdate, poll, start(). Deps: config, memory, approval, telegram, logging, claude, externalApis, dailyReview, stock, commands, fs, path, os.

## Conventions

- All modules use `'use strict'`.
- Config and paths come from `config.js` only; do not read `process.env` for `BOT_TOKEN`/`ALLOWED_CHAT_ID`/`AGENT_SET` elsewhere. Exception: `external-apis.js` re-reads `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` directly as a fallback for those optional keys.
- Telegram/approval/memory are shared; do not duplicate their logic in new files.
- `agents/` dir is a dependency of `config.js` only. All other modules get agent identity via `BOT_NAME`, `AGENTS`, `AGENT_SECTION`, `CLEARANCE_LABEL` from config.
