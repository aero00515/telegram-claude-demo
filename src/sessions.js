'use strict';

const fs = require('fs');
const crypto = require('crypto');
const config = require('./config');

const { SESSIONS_FILE } = config;

function load() {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function save(data) {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(data, null, 2));
}

function getSession(chatId) {
  return load()[String(chatId)] || null;
}

function createSession(chatId) {
  const sessionId = crypto.randomUUID();
  const data = load();
  data[String(chatId)] = sessionId;
  save(data);
  return sessionId;
}

function clearSession(chatId) {
  const data = load();
  delete data[String(chatId)];
  save(data);
}

module.exports = { getSession, createSession, clearSession };
