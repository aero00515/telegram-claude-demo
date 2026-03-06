'use strict';

const path = require('path');

const projectRoot = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || projectRoot;

function clampHour(val, defaultVal) {
  const n = parseInt(val, 10);
  if (Number.isNaN(n) || n < 0 || n > 23) return defaultVal;
  return n;
}

const BOT_TOKEN = process.env.BOT_TOKEN;
const ALLOWED_CHAT_ID = process.env.ALLOWED_CHAT_ID;
const REVIEW_HOUR = clampHour(process.env.REVIEW_HOUR, 22);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || null;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || null;

// Optional: Google Sheets (Service Account) — for TW close price update
const _sheetsCredsRaw = process.env.GOOGLE_SHEETS_CREDENTIALS || '';
const GOOGLE_SHEETS_CREDENTIALS = _sheetsCredsRaw
  ? path.isAbsolute(_sheetsCredsRaw)
    ? _sheetsCredsRaw
    : path.join(projectRoot, _sheetsCredsRaw)
  : '';
const SPREADSHEET_ID = process.env.SPREADSHEET_ID || '';
const SHEET_NAME = process.env.SHEET_NAME || 'Sheet1';
const STOCK_SYMBOL_COLUMN = (process.env.STOCK_SYMBOL_COLUMN || 'A').toUpperCase().replace(/[^A-Z]/g, '') || 'A';
const STOCK_PRICE_COLUMN = (process.env.STOCK_PRICE_COLUMN || 'L').toUpperCase().replace(/[^A-Z]/g, '') || 'L';

const CLAUDE_MD = path.join(DATA_DIR, 'CLAUDE.md');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const REVIEWS_DIR = path.join(DATA_DIR, 'reviews');
const APPROVALS_FILE = path.join(DATA_DIR, 'pending-approvals.json');
const CHANGELOG_FILE = path.join(DATA_DIR, 'CHANGELOG.md');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

const MAX_HISTORY_TURNS = 20;

// ── Agent set loading ─────────────────────────────────────────────────────────

function getAgentSetFromArgv(argv = process.argv) {
  const idx = argv.indexOf('--agent-set');
  if (idx !== -1 && argv[idx + 1]) return argv[idx + 1];
  return null;
}

const AGENT_SET = process.env.AGENT_SET || getAgentSetFromArgv() || 'disney';

let agentConfig;
try {
  agentConfig = require(path.join(projectRoot, 'agents', AGENT_SET));
} catch (e) {
  console.error(`[config] Unknown AGENT_SET "${AGENT_SET}", falling back to disney`);
  agentConfig = require(path.join(projectRoot, 'agents', 'disney'));
}

const BOT_NAME = agentConfig.botName;
const REPORT_EMOJI = agentConfig.reportEmoji || '🏁';
const AGENT_SECTION = agentConfig.agentSection;
const AGENTS = agentConfig.agents;

// The clearance agent handles approvals; identified by type: 'clearance'
const _clearanceAgent = AGENTS.find((a) => a.type === 'clearance') || AGENTS[AGENTS.length - 1];
const CLEARANCE_LABEL = _clearanceAgent.person
  ? `${_clearanceAgent.emoji} ${_clearanceAgent.person} · ${_clearanceAgent.name}`
  : `${_clearanceAgent.emoji} ${_clearanceAgent.name}`;

// ── Display helpers ───────────────────────────────────────────────────────────

/** Format a single agent for /help and /status listing */
function formatAgentLabel(a) {
  return a.person
    ? `${a.emoji} ${a.person} · ${a.team} — ${a.role}`
    : `${a.emoji} ${a.name}（${a.team}）— ${a.role}`;
}

// ── Misc ──────────────────────────────────────────────────────────────────────

const CATEGORIES = ['一般', '偏好', '任務', '專案', '重要'];

function validate(requireBot = true) {
  if (!requireBot) return;
  const missing = [];
  if (!BOT_TOKEN || BOT_TOKEN.trim() === '') missing.push('BOT_TOKEN');
  if (!ALLOWED_CHAT_ID || ALLOWED_CHAT_ID.trim() === '') missing.push('ALLOWED_CHAT_ID');
  if (missing.length > 0) {
    console.error('Missing required environment variables: ' + missing.join(', '));
    console.error('Set them in .env or export before running. See .env.example.');
    process.exit(1);
  }
}

function getReviewHourFromArgv(argv = process.argv) {
  const reviewAtArg = argv.indexOf('--review-at');
  if (reviewAtArg !== -1 && argv[reviewAtArg + 1] != null) {
    return clampHour(argv[reviewAtArg + 1], REVIEW_HOUR);
  }
  return REVIEW_HOUR;
}

module.exports = {
  clampHour,
  BOT_TOKEN,
  ALLOWED_CHAT_ID,
  DATA_DIR,
  CLAUDE_MD,
  LOGS_DIR,
  REVIEWS_DIR,
  APPROVALS_FILE,
  CHANGELOG_FILE,
  SESSIONS_FILE,
  REVIEW_HOUR,
  OPENAI_API_KEY,
  ANTHROPIC_API_KEY,
  GOOGLE_SHEETS_CREDENTIALS,
  SPREADSHEET_ID,
  SHEET_NAME,
  STOCK_SYMBOL_COLUMN,
  STOCK_PRICE_COLUMN,
  MAX_HISTORY_TURNS,
  AGENT_SET,
  BOT_NAME,
  AGENT_SECTION,
  AGENTS,
  REPORT_EMOJI,
  CLEARANCE_LABEL,
  CATEGORIES,
  formatAgentLabel,
  validate,
  getReviewHourFromArgv,
  getAgentSetFromArgv,
};
