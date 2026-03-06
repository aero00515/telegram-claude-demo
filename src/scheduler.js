'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

const { DATA_DIR } = config;
const SCHEDULED_STATE_FILE = path.join(DATA_DIR, '.scheduled-runs.json');

const nextRunTimes = new Map();
const timers = new Map();

function todayTaipei() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
}

function readScheduledState() {
  try {
    return JSON.parse(fs.readFileSync(SCHEDULED_STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function markTaskRan(taskKey) {
  const state = readScheduledState();
  state[taskKey] = todayTaipei();
  fs.writeFileSync(SCHEDULED_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function hasRanToday(taskKey) {
  return readScheduledState()[taskKey] === todayTaipei();
}

function msUntilHour(hour) {
  const now = new Date();
  const next = new Date();
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next - now;
}

/**
 * Schedule a task to run at the given hour (local server time) every day.
 * @param {string} key - Task key for state (e.g. 'daily_review')
 * @param {number} hour - Hour 0-23
 * @param {() => Promise<void>} run - Async function to run
 * @param {string} label - Label for logging
 */
function scheduleAtHour(key, hour, run, label) {
  if (timers.has(key)) clearTimeout(timers.get(key));
  const ms = msUntilHour(hour);
  const next = new Date(Date.now() + ms);
  nextRunTimes.set(key, next);
  const timer = setTimeout(async () => {
    await run().catch((e) => console.error(`[${label}] 執行錯誤:`, e.message));
    scheduleAtHour(key, hour, run, label);
  }, ms);
  timers.set(key, timer);
  console.log(`[${label}] 下次執行：${next.toLocaleString('zh-TW')}（每日 ${hour}:00）`);
}

function getNextRunTime(key) {
  return nextRunTimes.get(key) || null;
}

/**
 * Run any tasks that were missed today (e.g. after server restart).
 * @param {Array<{ key: string, hour: number, cutoffHour?: number, run: () => Promise<void>, label: string }>} tasks
 * @param {{ sendMessage: (chatId, text) => Promise<void>, allowedChatId: string|number }} telegram
 */
async function checkMissedOnStartup(tasks, telegram) {
  const now = new Date();
  const currentHour = now.getHours() + now.getMinutes() / 60;
  const { sendMessage, allowedChatId } = telegram;
  for (const { key, hour, cutoffHour, run, label } of tasks) {
    if (currentHour >= hour && !hasRanToday(key)) {
      if (cutoffHour != null && currentHour >= cutoffHour) {
        console.log(`[補跑] ${label} (${hour}:00) 已過截止時間 ${cutoffHour}:00，跳過並押日期。`);
        markTaskRan(key);
        continue;
      }
      console.log(`[補跑] ${label} (${hour}:00) 今日未執行，立即補跑...`);
      await sendMessage(allowedChatId, `⚠️ 系統重啟後補跑：${label}`);
      await run().catch((e) => console.error(`[補跑] ${label} 失敗:`, e.message));
    }
  }
}

module.exports = {
  todayTaipei,
  readScheduledState,
  markTaskRan,
  hasRanToday,
  msUntilHour,
  scheduleAtHour,
  getNextRunTime,
  checkMissedOnStartup,
  SCHEDULED_STATE_FILE,
};
