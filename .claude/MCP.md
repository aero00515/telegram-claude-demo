# MCP setup for telegram-claude

## chrome-devtools (Brave)

Project `.mcp.json` configures `chrome-devtools-mcp` with `--browser-url=http://127.0.0.1:9222`.

To use Brave:

1. Launch Brave with remote debugging: `Brave --remote-debugging-port=9222` (or add the flag to your Brave shortcut).
2. Ensure no other app is using port 9222.

The skill `.claude/skills/brave-browser/SKILL.md` is used when Claude Code runs in Cursor; the Telegram bot does not load MCP config.

## Google Workspace (Calendar / Gmail)

Morning briefing (`runMorningBriefing`) and Honda agent tasks expect Google Calendar and Gmail MCP tools. These are **not** defined in this repo’s `.mcp.json`.

To enable morning briefing with Calendar/Gmail:

1. Add a Google Workspace MCP server to your environment (e.g. in Cursor’s user MCP config or a server that exposes Calendar/Gmail tools).
2. Ensure the `claude` CLI used by the bot can reach that MCP when running scheduled tasks (e.g. same machine and env as the bot).

If no Google MCP is available, the bot will report "MCP 工具暫時無法使用" and retry later.
