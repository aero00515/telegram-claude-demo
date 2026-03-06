'use strict';

const https = require('https');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const memory = require('./memory');

const { OPENAI_API_KEY, ANTHROPIC_API_KEY, BOT_NAME } = config;

const VISION_MODEL = process.env.CLAUDE_VISION_MODEL || 'claude-sonnet-4-6';
const { readClaudeMd } = memory;

async function transcribeVoice(filePath, mimeType = 'audio/ogg') {
  const key = OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  if (!key) return null;

  const fileData = fs.readFileSync(filePath);
  const ext = path.extname(filePath) || '.ogg';
  const boundary = '----WhisperBoundary' + Date.now();

  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\nwhisper-1\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\nzh\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio${ext}"\r\nContent-Type: ${mimeType}\r\n\r\n`),
    fileData,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.openai.com',
      path: '/v1/audio/transcriptions',
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data).text || null);
        } catch (e) {
          reject(new Error('Whisper 解析失敗: ' + data));
        }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function analyzeImageWithClaude(imagePath, caption, history) {
  const key = ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('未設定 ANTHROPIC_API_KEY，無法分析圖片');

  const imageData = fs.readFileSync(imagePath);
  const base64 = imageData.toString('base64');
  const ext = path.extname(imagePath).toLowerCase().replace('.', '');
  const mimeMap = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
  const mediaType = mimeMap[ext] || 'image/jpeg';

  const messages = [];
  for (const h of history) {
    messages.push({ role: h.role === 'user' ? 'user' : 'assistant', content: h.content });
  }

  const userContent = [
    { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
  ];
  if (caption) userContent.push({ type: 'text', text: caption });
  else userContent.push({ type: 'text', text: `請分析這張圖片的內容，並以 ${BOT_NAME} 身份回報（選派最適合的 Agent 回報）。` });

  messages.push({ role: 'user', content: userContent });

  const systemPrompt = readClaudeMd();
  const body = JSON.stringify({ model: VISION_MODEL, max_tokens: 8096, system: systemPrompt, messages });

  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) return reject(new Error(parsed.error.message));
          const text = parsed.content?.[0]?.text || '（無回應）';
          resolve(text);
        } catch (e) {
          reject(new Error('Anthropic API 解析失敗: ' + data));
        }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

module.exports = {
  transcribeVoice,
  analyzeImageWithClaude,
};
