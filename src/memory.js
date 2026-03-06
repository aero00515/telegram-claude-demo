'use strict';

const fs = require('fs');
const config = require('./config');

const { CLAUDE_MD, CATEGORIES } = config;

function readClaudeMd() {
  return fs.readFileSync(CLAUDE_MD, 'utf8');
}

function parseMemories(md) {
  const block = md.match(/<!-- MEMORY_START -->([\s\S]*?)<!-- MEMORY_END -->/);
  if (!block || !block[1].trim()) return [];
  return block[1].trim().split('\n').map((line) => {
    const m = line.match(/^\[(\d+)\|([^|]+)\|([^\]]+)\] (.+)$/);
    if (!m) return null;
    return { id: parseInt(m[1], 10), category: m[2], createdAt: m[3], content: m[4] };
  }).filter(Boolean);
}

function nextMemoryId(entries) {
  return entries.length === 0 ? 1 : Math.max(...entries.map((e) => e.id)) + 1;
}

function writeMemories(entries) {
  const md = readClaudeMd();
  const lines = entries.map((e) => `[${e.id}|${e.category}|${e.createdAt}] ${e.content}`).join('\n');
  const block = lines
    ? `<!-- MEMORY_START -->\n${lines}\n<!-- MEMORY_END -->`
    : `<!-- MEMORY_START -->\n<!-- MEMORY_END -->`;
  fs.writeFileSync(CLAUDE_MD, md.replace(/<!-- MEMORY_START -->[\s\S]*?<!-- MEMORY_END -->/, block), 'utf8');
}

function addMemory(content, category = '一般') {
  const entries = parseMemories(readClaudeMd());
  const entry = { id: nextMemoryId(entries), category, content, createdAt: new Date().toISOString() };
  writeMemories([...entries, entry]);
  return entry;
}

function deleteMemory(id) {
  const entries = parseMemories(readClaudeMd());
  const filtered = entries.filter((e) => e.id !== id);
  if (filtered.length === entries.length) return false;
  writeMemories(filtered);
  return true;
}

function updateAgentSection(agentSection) {
  const md = readClaudeMd();
  const updated = md.replace(
    /<!-- AGENT_START -->[\s\S]*?<!-- AGENT_END -->/,
    `<!-- AGENT_START -->\n${agentSection}\n<!-- AGENT_END -->`
  );
  if (updated !== md) {
    fs.writeFileSync(CLAUDE_MD, updated, 'utf8');
    console.log('[memory] Agent section updated in CLAUDE.md');
  }
}

function formatMemoryList() {
  const entries = parseMemories(readClaudeMd());
  if (entries.length === 0) return '長期記憶目前為空。';
  const grouped = {};
  for (const e of entries) {
    if (!grouped[e.category]) grouped[e.category] = [];
    grouped[e.category].push(e);
  }
  return Object.entries(grouped)
    .map(([cat, list]) => `【${cat}】\n${list.map((e) => `  [${e.id}] ${e.content}`).join('\n')}`)
    .join('\n\n');
}

module.exports = {
  readClaudeMd,
  parseMemories,
  nextMemoryId,
  writeMemories,
  addMemory,
  deleteMemory,
  formatMemoryList,
  updateAgentSection,
};
