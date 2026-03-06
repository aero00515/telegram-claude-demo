# test/ — Unit tests (for Claude Code)

Tests use Node built-in only (no test framework). Run all with:

```bash
npm test
```

Which runs, in order:

- **memory.test.js** — `parseMemories()`, `nextMemoryId()`.
- **approval.test.js** — `genAckId()` format (length 5, uppercase, alphanumeric).
- **logging.test.js** — `detectAgent()` (bracket format, corse-dispatch, unknown, fuzzy fallback).
- **config.test.js** — `formatAgentLabel()`, `getReviewHourFromArgv()`, `clampHour()`, agent set exports.
- **stock.test.js** — `normalizeSymbol()`, `formatQuote()`, `formatMarketSummary()`, `isTWSymbol()`.
- **sessions.test.js** — `getSession()` / `createSession()` / `clearSession()` with temp DATA_DIR.
- **scheduler.test.js** — `msUntilHour()`, `todayTaipei()`, `markTaskRan()` / `hasRanToday()` with temp DATA_DIR.

Config and scheduler/sessions tests use a temp directory (and clear require cache) where needed. No env is required for the rest; `validate()` is not run by the test runner.
