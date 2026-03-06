#!/usr/bin/env node
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const config = require('../src/config');
const sheets = require('../src/sheets');

if (!config.GOOGLE_SHEETS_CREDENTIALS) {
  console.error('GOOGLE_SHEETS_CREDENTIALS 未設定');
  process.exit(1);
}
if (!require('fs').existsSync(config.GOOGLE_SHEETS_CREDENTIALS)) {
  console.error('GOOGLE_SHEETS_CREDENTIALS 檔案不存在:', config.GOOGLE_SHEETS_CREDENTIALS);
  process.exit(1);
}

const range = `${config.SHEET_NAME}!A1:L10`;

sheets
  .getAccessToken(config.GOOGLE_SHEETS_CREDENTIALS)
  .then((token) => sheets.readValues(config.SPREADSHEET_ID, range, token))
  .then((values) => {
    console.log('試算表讀取成功，共', values.length, '列');
    console.log('前幾列內容（A1:L10）：');
    values.forEach((row, i) => console.log('  列', i + 1, ':', row));
  })
  .catch((e) => {
    console.error('讀取失敗:', e.message);
    process.exit(1);
  });
