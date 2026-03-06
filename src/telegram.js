'use strict';

const https = require('https');
const fs = require('fs');
const config = require('./config');

const { BOT_TOKEN } = config;

function apiRequestOnce(method, params = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(params);
    const options = {
      hostname: 'api.telegram.org',
      path: `/bot${BOT_TOKEN}/${method}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('解析失敗: ' + data));
        }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function apiRequest(method, params = {}, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      return await apiRequestOnce(method, params);
    } catch (err) {
      const transient = ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE', 'ECONNREFUSED'].includes(err.code);
      if (transient && i < retries - 1) {
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
        continue;
      }
      throw err;
    }
  }
}

async function sendMessage(chatId, text) {
  for (let i = 0; i < text.length; i += 4000) {
    const res = await apiRequest('sendMessage', { chat_id: chatId, text: text.slice(i, i + 4000) });
    if (!res.ok) throw new Error(`sendMessage 失敗: ${JSON.stringify(res)}`);
  }
}

async function sendTypingAction(chatId) {
  try {
    await apiRequest('sendChatAction', { chat_id: chatId, action: 'typing' });
  } catch {}
}

function startTypingLoop(chatId) {
  sendTypingAction(chatId);
  const iv = setInterval(() => sendTypingAction(chatId), 4000);
  return () => clearInterval(iv);
}

async function editMessage(chatId, messageId, text) {
  try {
    await apiRequest('editMessageText', { chat_id: chatId, message_id: messageId, text: text.slice(0, 4096) });
  } catch {}
}

async function deleteMessage(chatId, messageId) {
  try {
    await apiRequest('deleteMessage', { chat_id: chatId, message_id: messageId });
  } catch {}
}

async function getTelegramFileUrl(fileId) {
  const res = await apiRequest('getFile', { file_id: fileId });
  if (!res.ok) throw new Error('無法獲取 Telegram 檔案資訊');
  return `https://api.telegram.org/file/bot${BOT_TOKEN}/${res.result.file_path}`;
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
      file.on('error', (err) => {
        fs.unlink(dest, () => {});
        reject(err);
      });
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

module.exports = {
  apiRequest,
  apiRequestOnce,
  sendMessage,
  sendTypingAction,
  startTypingLoop,
  editMessage,
  deleteMessage,
  getTelegramFileUrl,
  downloadFile,
};
