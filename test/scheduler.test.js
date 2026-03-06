'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-scheduler-'));
const stateFile = path.join(tmpDir, '.scheduled-runs.json');
process.env.DATA_DIR = tmpDir;
delete require.cache[require.resolve('../src/config')];
delete require.cache[require.resolve('../src/scheduler')];
const scheduler = require('../src/scheduler');

function testMsUntilHour() {
  const ms = scheduler.msUntilHour(23);
  if (typeof ms !== 'number' || ms < 0) throw new Error('msUntilHour(23) should be non-negative: ' + ms);
}

function testTodayTaipei() {
  const today = scheduler.todayTaipei();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('todayTaipei should be YYYY-MM-DD: ' + today);
}

function testMarkTaskRanAndHasRanToday() {
  const key = 'test_task_' + Date.now();
  if (scheduler.hasRanToday(key)) throw new Error('New key should not have run today');
  scheduler.markTaskRan(key);
  if (!scheduler.hasRanToday(key)) throw new Error('After markTaskRan should have run today');
}

testMsUntilHour();
testTodayTaipei();
testMarkTaskRanAndHasRanToday();

try {
  const stateFile = path.join(tmpDir, '.scheduled-runs.json');
  if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  fs.rmdirSync(tmpDir);
} catch (_) {}

console.log('scheduler.test.js: all passed');
