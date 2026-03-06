#!/usr/bin/env node
'use strict';

/**
 * daily-review.js
 * 分析當日對話 log，產生迭代建議，透過阿斯頓馬丁送審。
 * 用法：node daily-review.js [YYYY-MM-DD]
 */

require('dotenv').config();
const config = require('./src/config');
config.validate();

const dailyReview = require('./src/dailyReview');

const targetDate = process.argv[2] || new Date().toISOString().slice(0, 10);

dailyReview.runDailyReview(targetDate).catch((err) => {
  console.error('[日報] 錯誤:', err.message);
  process.exit(1);
});
