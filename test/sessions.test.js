'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-sessions-'));
const sessionsFile = path.join(tmpDir, 'sessions.json');
fs.writeFileSync(sessionsFile, '{}', 'utf8');

process.env.DATA_DIR = tmpDir;
delete require.cache[require.resolve('../src/config')];
delete require.cache[require.resolve('../src/sessions')];
const sessions = require('../src/sessions');

const testChatId = 987654321012;

function testGetSessionEmpty() {
  const s = sessions.getSession(testChatId);
  if (s !== null) throw new Error('Expected null for new chat, got ' + s);
}

function testCreateSessionAndGet() {
  const id = sessions.createSession(testChatId);
  if (!id || typeof id !== 'string' || id.length < 10) throw new Error('Expected UUID-like id: ' + id);
  const got = sessions.getSession(testChatId);
  if (got !== id) throw new Error('Expected session id ' + id + ', got ' + got);
}

function testClearSession() {
  sessions.clearSession(testChatId);
  const s = sessions.getSession(testChatId);
  if (s !== null) throw new Error('Expected null after clear, got ' + s);
}

testGetSessionEmpty();
testCreateSessionAndGet();
testClearSession();

try {
  fs.unlinkSync(sessionsFile);
  fs.rmdirSync(tmpDir);
} catch (_) {}

console.log('sessions.test.js: all passed');
