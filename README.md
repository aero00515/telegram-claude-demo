# Telegram Claude 總監 Bot

Telegram bot that routes tasks to a director-style agent roster (F1/MotoGP themed). Uses the Claude CLI for conversations and supports daily review with approval flow.

## Docker: where Claude runs

**Claude Code runs inside the same container as the bot.** The image installs the `claude` CLI globally; the bot spawns it as a subprocess. You do **not** need to run Claude on the host or in a separate container. One `docker compose up` starts a single container that has both the Node bot and the `claude` binary.

- **Same container (current):** One service, one container. Simple, no extra networking.
- **Outside Docker:** Not used. The bot in Docker cannot call a `claude` process on the host without extra setup (e.g. mounting the host binary), which is brittle.
- **Separate “Claude” container:** Possible if you later add an HTTP wrapper around the CLI and point the bot at it; not required for `docker compose up` to work.

## Run locally

1. Install Node.js 20+ and the Claude CLI:

   ```bash
   npm install -g @anthropic-ai/claude-code
   ```

2. Copy `.env.example` to `.env` and fill in `BOT_TOKEN` and `ALLOWED_CHAT_ID`.

3. Start the bot:

   ```bash
   node telegram-claude.js --dangerously-skip-permissions
   ```

4. Optional: run daily review for a date:

   ```bash
   node daily-review.js [YYYY-MM-DD]
   ```

## Project layout

- `telegram-claude.js` — main entrypoint (starts the poll loop)
- `daily-review.js` — CLI to run daily review for a given date
- `src/` — modules: config, memory, approval, telegram, claude, logging, dailyReview, commands, poll, external-apis
