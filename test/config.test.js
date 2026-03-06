'use strict';

const path = require('path');
const config = require('../src/config');

function testFormatAgentLabelDefault() {
  const a = { emoji: '🏎️', name: '梅賽德斯', team: 'Mercedes-AMG Petronas', role: '程式開發' };
  const out = config.formatAgentLabel(a);
  if (!out.includes('梅賽德斯') || !out.includes('Mercedes') || !out.includes('程式開發')) {
    throw new Error('formatAgentLabel default mismatch: ' + out);
  }
}

function testFormatAgentLabelCorseDispatch() {
  const a = { emoji: '⚡', name: 'Rapid', person: 'Zak', team: 'Rapid Response Unit', role: '快速執行' };
  const out = config.formatAgentLabel(a);
  if (!out.includes('Zak') || !out.includes('Rapid') || !out.includes('快速執行')) {
    throw new Error('formatAgentLabel corse-dispatch mismatch: ' + out);
  }
}

function testGetReviewHourFromArgv() {
  const out = config.getReviewHourFromArgv(['node', 'script.js']);
  if (typeof out !== 'number' || out < 0 || out > 23) {
    throw new Error('getReviewHourFromArgv default should be 0-23: ' + out);
  }
}

function testAgentSetExports() {
  if (!config.AGENTS || !Array.isArray(config.AGENTS)) throw new Error('AGENTS must be array');
  if (!config.BOT_NAME || typeof config.BOT_NAME !== 'string') throw new Error('BOT_NAME required');
  if (!config.CLEARANCE_LABEL || typeof config.CLEARANCE_LABEL !== 'string') throw new Error('CLEARANCE_LABEL required');
}

function testClampHour() {
  if (config.clampHour(12, 22) !== 12) throw new Error('valid 12 should stay 12');
  if (config.clampHour(0, 22) !== 0) throw new Error('valid 0 should stay 0');
  if (config.clampHour(23, 22) !== 23) throw new Error('valid 23 should stay 23');
  if (config.clampHour(24, 22) !== 22) throw new Error('24 should clamp to default 22');
  if (config.clampHour(-1, 22) !== 22) throw new Error('-1 should clamp to default 22');
  if (config.clampHour('x', 22) !== 22) throw new Error('NaN should clamp to default 22');
}

testFormatAgentLabelDefault();
testFormatAgentLabelCorseDispatch();
testGetReviewHourFromArgv();
testAgentSetExports();
testClampHour();
console.log('config.test.js: all passed');
