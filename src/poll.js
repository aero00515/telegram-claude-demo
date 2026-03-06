'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const config = require('./config');
const memory = require('./memory');
const approval = require('./approval');
const telegram = require('./telegram');
const logging = require('./logging');
const claude = require('./claude');
const externalApis = require('./external-apis');
const dailyReview = require('./dailyReview');
const sessions = require('./sessions');
const { createHandleCommand } = require('./commands');

const {
  ALLOWED_CHAT_ID,
  MAX_HISTORY_TURNS,
  AGENTS,
  BOT_NAME,
  AGENT_SET,
  AGENT_SECTION,
} = config;
const sendMessage = telegram.sendMessage.bind(telegram);
const startTypingLoop = telegram.startTypingLoop.bind(telegram);
const editMessage = telegram.editMessage.bind(telegram);
const deleteMessage = telegram.deleteMessage.bind(telegram);
const getTelegramFileUrl = telegram.getTelegramFileUrl.bind(telegram);
const downloadFile = telegram.downloadFile.bind(telegram);
const apiRequest = telegram.apiRequest.bind(telegram);
const handleApproval = approval.handleApproval.bind(approval);
const sendInsight = approval.sendInsight.bind(approval);
const loadApprovals = approval.loadApprovals.bind(approval);
const readClaudeMd = memory.readClaudeMd.bind(memory);
const parseMemories = memory.parseMemories.bind(memory);
const updateAgentSection = memory.updateAgentSection.bind(memory);
const detectAgent = logging.detectAgent.bind(logging);
const logConversation = logging.logConversation.bind(logging);

let offset = 0;
// histories: per-chat image context only (text context is managed by Claude CLI sessions)
const histories = new Map();
const activeTasks = new Map();
const handleCommand = createHandleCommand(histories, sessions);

const SKIP_PERMISSIONS = process.argv.includes('--dangerously-skip-permissions');
const REVIEW_HOUR = config.getReviewHourFromArgv(process.argv);

function isAllowed(chat) {
  const id = ALLOWED_CHAT_ID;
  if (id.startsWith('@')) return chat.username === id.slice(1);
  return String(chat.id) === String(id);
}

async function processUpdate(update) {
  const msg = update.message || update.edited_message;
  if (!msg) return;

  const hasText = !!msg.text;
  const hasVoice = !!(msg.voice || msg.audio);
  const hasPhoto = !!(msg.photo || (msg.document && msg.document.mime_type && msg.document.mime_type.startsWith('image/')));
  if (!hasText && !hasVoice && !hasPhoto) return;

  const { chat } = msg;
  if (!isAllowed(chat)) {
    console.log(`[BLOCKED] chat_id=${chat.id} username=${chat.username || 'none'}`);
    return;
  }

  let text = hasText ? msg.text.trim() : '';
  const chatId = chat.id;
  const key = String(chatId);
  console.log(`[IN] ${hasVoice ? '[voice]' : hasPhoto ? '[photo]' : text}`);

  if (hasText) {
    const ackMatch = text.match(/^\[ACK-([A-Z0-9]{5})\]\s*(approve|reject)([\s\S]*)$/i);
    if (ackMatch) {
      await handleApproval(chatId, ackMatch[1], ackMatch[2].toLowerCase(), ackMatch[3].trim());
      return;
    }
  }

  const isRedFlag = hasText && (text === '🚩' || text === '/停止' || text === '/紅旗' || text === '/stop');
  if (isRedFlag) {
    const task = activeTasks.get(key);
    if (task) {
      task.stopTyping();
      task.child.kill('SIGTERM');
      if (task.statusMsgId) await deleteMessage(chatId, task.statusMsgId);
      activeTasks.delete(key);
      await sendMessage(chatId, '🚩 紅旗！已強制終止當前任務。\n\n所有車隊已回到維修站，賽道清空。');
    } else {
      await sendMessage(chatId, '🚩 目前沒有進行中的任務。');
    }
    return;
  }

  if (hasText && text.startsWith('/')) {
    const handled = await handleCommand(chatId, text);
    if (handled) return;
  }

  if (activeTasks.has(key)) {
    await sendMessage(chatId, '⏳ 上一個任務仍在進行中。\n\n發送 🚩 可強制停止。');
    return;
  }

  const history = histories.get(key) || [];

  if (hasPhoto) {
    const photoObj = msg.photo ? msg.photo[msg.photo.length - 1] : null;
    const fileId = photoObj ? photoObj.file_id : msg.document.file_id;
    const caption = msg.caption || '';
    const displayText = caption || '[圖片]';
    console.log(`[processUpdate] 圖片分析 chatId=${chatId} caption="${caption}"`);

    const stopTyping = startTypingLoop(chatId);
    const statusRes = await apiRequest('sendMessage', { chat_id: chatId, text: '🔍 圖片分析中...' });
    const statusMsgId = statusRes?.result?.message_id;
    const t0 = Date.now();

    let tmpFile = null;
    try {
      const fileUrl = await getTelegramFileUrl(fileId);
      const ext = fileUrl.includes('.png') ? '.png' : fileUrl.includes('.webp') ? '.webp' : '.jpg';
      tmpFile = path.join(os.tmpdir(), `tgphoto_${Date.now()}${ext}`);
      await downloadFile(fileUrl, tmpFile);

      const reply = await externalApis.analyzeImageWithClaude(tmpFile, caption, history);
      stopTyping();
      await deleteMessage(chatId, statusMsgId);
      await sendMessage(chatId, reply);

      const agent = detectAgent(reply);
      logConversation(chatId, displayText, agent, reply, Date.now() - t0);
      history.push({ role: 'user', content: displayText });
      history.push({ role: 'assistant', content: reply });
      while (history.length > MAX_HISTORY_TURNS * 2) history.splice(0, 2);
      histories.set(key, history);
    } catch (err) {
      stopTyping();
      await deleteMessage(chatId, statusMsgId);
      await sendMessage(chatId, `❌ 圖片分析失敗：${err.message}`);
    } finally {
      if (tmpFile) fs.unlink(tmpFile, () => {});
    }
    return;
  }

  if (hasVoice) {
    const voiceObj = msg.voice || msg.audio;
    const mimeType = voiceObj.mime_type || 'audio/ogg';
    console.log(`[processUpdate] 語音轉文字 chatId=${chatId} mime=${mimeType}`);

    const stopTyping = startTypingLoop(chatId);
    const statusRes = await apiRequest('sendMessage', { chat_id: chatId, text: '🎙️ 語音識別中...' });
    const statusMsgId = statusRes?.result?.message_id;

    let tmpFile = null;
    try {
      const fileUrl = await getTelegramFileUrl(voiceObj.file_id);
      const extMap = { 'audio/ogg': '.ogg', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/wav': '.wav', 'audio/webm': '.webm' };
      const ext = extMap[mimeType] || '.ogg';
      tmpFile = path.join(os.tmpdir(), `tgvoice_${Date.now()}${ext}`);
      await downloadFile(fileUrl, tmpFile);

      const transcript = await externalApis.transcribeVoice(tmpFile, mimeType);
      stopTyping();
      await deleteMessage(chatId, statusMsgId);

      if (!transcript) {
        await sendMessage(chatId, '⚠️ 語音轉文字需要設定 OPENAI_API_KEY 環境變數。');
        return;
      }

      await sendMessage(chatId, `🎙️ 語音識別：「${transcript}」`);
      text = transcript;
    } catch (err) {
      stopTyping();
      await deleteMessage(chatId, statusMsgId);
      await sendMessage(chatId, `❌ 語音識別失敗：${err.message}`);
      return;
    } finally {
      if (tmpFile) fs.unlink(tmpFile, () => {});
    }
  }

  // Session management: resume existing Claude CLI session or create a new one.
  let sessionId = sessions.getSession(chatId);
  let newSessionId = null;
  if (!sessionId) {
    newSessionId = sessions.createSession(chatId);
    console.log(`[processUpdate] 新 session chatId=${chatId} uuid=${newSessionId}`);
  } else {
    console.log(`[processUpdate] 恢復 session chatId=${chatId} uuid=${sessionId}`);
  }

  console.log(`[processUpdate] 開始處理 chatId=${chatId} text="${text.slice(0, 60)}"`);
  const stopTyping = startTypingLoop(chatId);
  const statusRes = await apiRequest('sendMessage', { chat_id: chatId, text: `⏳ ${BOT_NAME} 正在協調...` });
  const statusMsgId = statusRes?.result?.message_id;
  console.log(`[processUpdate] 狀態訊息已送出 msgId=${statusMsgId}`);

  const t0 = Date.now();
  let currentOutput = '';
  let lastEditTime = 0;
  const FRAMES = ['⏳', '🔄', '⚙️', '🏎️'];

  const { child, promise } = claude.callClaudeStream(text, (output) => {
    currentOutput = output;
  }, { skipPermissions: SKIP_PERMISSIONS, sessionId, newSessionId, enforceReplyFormat: true });

  activeTasks.set(key, { child, stopTyping, statusMsgId });

  const statusTimer = setInterval(async () => {
    if (!activeTasks.has(key)) return;
    const now = Date.now();
    if (now - lastEditTime < 1800) return;
    lastEditTime = now;
    const elapsed = Math.floor((Date.now() - t0) / 1000);
    const thinkingLine = currentOutput.trim()
      ? currentOutput.trim().split(/\n/).pop().slice(-60) || currentOutput.trim().slice(-60)
      : '（尚未輸出）';
    if (currentOutput.length > 50) {
      const preview = currentOutput.slice(-400);
      await editMessage(chatId, statusMsgId, `🔄 生成中... ⏱ ${elapsed}s\n💭 當前思考：${thinkingLine}\n\n${preview}`);
    } else {
      const frame = FRAMES[Math.floor(elapsed / 3) % FRAMES.length];
      await editMessage(chatId, statusMsgId, `${frame} ${BOT_NAME} 正在協調部隊...\n⏱ 已等待 ${elapsed} 秒`);
    }
  }, 2000);

  try {
    const result = await promise;
    clearInterval(statusTimer);

    if (!activeTasks.has(key)) return;

    stopTyping();
    activeTasks.delete(key);
    await deleteMessage(chatId, statusMsgId);

    console.log(`[processUpdate] claude 完成 code=${result.code} outputLen=${result.output.length}`);
    if (result.code !== 0 && result.errOutput) {
      console.error(`[processUpdate] claude 錯誤: ${result.errOutput}`);
      // If resume failed (session expired or missing), reset and notify via Aston Martin.
      if (sessionId && /session|resume|not found/i.test(result.errOutput)) {
        sessions.clearSession(chatId);
        await sendInsight(
          chatId,
          '對話 Session 已重置',
          `先前的對話 session 無法恢復（可能已過期或遺失）。\n\n已自動建立新 session，對話脈絡將從當前訊息重新開始。\n\n如需保留重要內容，請使用 /記住 指令。`
        );
      } else {
        await sendMessage(chatId, `❌ Claude 錯誤：\n${result.errOutput}`);
      }
      return;
    }

    const reply = result.output || '（無回應）';
    const responseMs = Date.now() - t0;

    // Intercept code-execution-request block emitted by Mercedes
    const codeExecMatch = reply.match(/```code-execution-request\s*([\s\S]*?)```/);
    if (codeExecMatch) {
      try {
        const reqData = JSON.parse(codeExecMatch[1].trim());
        const displayReply = reply.replace(/```code-execution-request[\s\S]*?```/, '').trim();
        if (displayReply) await sendMessage(chatId, displayReply);
        await approval.createApproval(
          chatId,
          'code-execution',
          `計畫：${reqData.plan}`,
          { ...reqData, cwd: reqData.cwd || path.join(__dirname, '..') }
        );
      } catch (parseErr) {
        console.error('[poll] code-execution-request parse 失敗:', parseErr.message);
        await sendMessage(chatId, reply);
      }
    } else {
      await sendMessage(chatId, reply);
    }

    const agent = detectAgent(reply);
    logConversation(chatId, text, agent, reply, responseMs);
  } catch (err) {
    clearInterval(statusTimer);
    if (activeTasks.has(key)) {
      stopTyping();
      activeTasks.delete(key);
    }
    await deleteMessage(chatId, statusMsgId);
    await sendMessage(chatId, `❌ 執行錯誤：${err.message}`);
  }
}

async function poll() {
  const entries = parseMemories(readClaudeMd());
  const approvals = loadApprovals();
  const pendingCount = Object.values(approvals).filter((a) => a.status === 'pending').length;
  updateAgentSection(AGENT_SECTION);
  console.log(`${BOT_NAME} 已啟動，AGENT_SET=${AGENT_SET}，開始輪詢...`);
  console.log(`Agent 陣容：${AGENTS.length} 隊（${AGENTS.map((a) => (a.person ? `${a.person} · ${a.name}` : a.name)).join('、')}）`);
  console.log(`長期記憶：${entries.length} 條 (CLAUDE.md)`);
  console.log(`待審核提案：${pendingCount} 項`);
  console.log(`權限模式：${SKIP_PERMISSIONS ? '⚠️  dangerously-skip-permissions' : '✅ 標準（需授權）'}`);

  dailyReview.scheduleNextReview(REVIEW_HOUR);

  dailyReview.checkMissedOnStartup([
    { key: 'daily_review', hour: REVIEW_HOUR, run: dailyReview.runDailyReview, label: '日報' },
  ]).catch((e) => console.error('[補跑] 檢查失敗:', e.message));

  while (true) {
    try {
      const res = await apiRequest('getUpdates', {
        offset,
        timeout: 30,
        allowed_updates: ['message', 'edited_message', 'callback_query'],
      });
      if (!res.ok) {
        console.error('[API 錯誤]', JSON.stringify(res));
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      for (const update of res.result) {
        offset = update.update_id + 1;
        processUpdate(update).catch((err) => console.error('[processUpdate 錯誤]', err.message));
      }
    } catch (err) {
      if (err.code === 'ECONNRESET') {
        console.log('[輪詢] 連線重置，重新輪詢...');
      } else {
        console.error('[輪詢錯誤]', err.code || '', err.message);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function start() {
  poll();
}

module.exports = {
  start,
  poll,
};
