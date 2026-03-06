'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

const { LOGS_DIR, AGENTS, REPORT_EMOJI } = config;

/** Build fuzzy-match candidates: [{ searchTerms, label }], sorted by max term length descending to prefer longer matches (e.g. 阿斯頓馬丁 before 馬丁). */
function getFuzzyCandidates() {
  const candidates = [];
  for (const a of AGENTS) {
    const label = a.person ? `${a.person} · ${a.name}` : a.name;
    const terms = [a.name, a.team];
    if (a.person) terms.push(a.person);
    const maxLen = Math.max(...terms.filter(Boolean).map((t) => t.length));
    candidates.push({ searchTerms: terms, label, maxLen });
  }
  candidates.sort((x, y) => y.maxLen - x.maxLen);
  return candidates.map(({ searchTerms, label }) => ({ searchTerms, label }));
}

const fuzzyCandidates = getFuzzyCandidates();

function detectAgent(response) {
  // Try bracket format: <reportEmoji> [車隊] 回報 or <reportEmoji> [Person] · [Unit] 回報 (corse-dispatch)
  const bracketMatch = response.match(new RegExp(`${REPORT_EMOJI} \\[([^\\]]+)\\](?:\\s*·\\s*\\[([^\\]]+)\\])? 回報`));
  if (bracketMatch) return bracketMatch[2] ? `${bracketMatch[1]} · ${bracketMatch[2]}` : bracketMatch[1];
  // Fallback: no-bracket format actually emitted: <reportEmoji> 車隊名稱回報（no space before 回報）
  const noBracketMatch = response.match(new RegExp(`${REPORT_EMOJI} ([^·\\n]+?)回報`));
  if (noBracketMatch) return noBracketMatch[1].trim();
  // Fuzzy fallback: match known agent names/teams/persons in response (prefer first longest match)
  const normalized = response.slice(0, 2000);
  for (const { searchTerms, label } of fuzzyCandidates) {
    for (const term of searchTerms) {
      if (!term || term.length < 2) continue;
      if (normalized.includes(term)) return label;
    }
  }
  return '未知';
}

function logConversation(chatId, userMsg, agent, response, responseMs) {
  const today = new Date().toISOString().slice(0, 10);
  const logFile = path.join(LOGS_DIR, `${today}.jsonl`);
  const entry = {
    id: Math.random().toString(36).slice(2, 11),
    ts: new Date().toISOString(),
    chatId: String(chatId),
    user: userMsg,
    agent,
    responseSummary: response.slice(0, 300),
    responseMs,
  };
  fs.appendFileSync(logFile, JSON.stringify(entry) + '\n');
}

module.exports = {
  detectAgent,
  logConversation,
};
