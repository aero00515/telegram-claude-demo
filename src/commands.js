'use strict';

const config = require('./config');
const memory = require('./memory');
const approval = require('./approval');
const telegram = require('./telegram');
const dailyReview = require('./dailyReview');
const stock = require('./stock');

const { AGENTS, CATEGORIES, MAX_HISTORY_TURNS, REVIEW_HOUR, BOT_NAME, CLEARANCE_LABEL, formatAgentLabel } = config;
const { sendMessage } = telegram;
const { loadApprovals } = approval;
const { readClaudeMd, parseMemories, addMemory, deleteMemory, formatMemoryList, writeMemories } = memory;

const HELP_TEXT =
  `${BOT_NAME} 指令一覽：\n\n` +
  `🏁 Agent 陣容\n` +
  AGENTS.map(formatAgentLabel).join('\n') +
  `\n\n📚 長期記憶（寫入 CLAUDE.md，永久保存）\n` +
  `/記憶            — 顯示所有長期記憶\n` +
  `/記住 <內容>     — 儲存記憶（類別：一般）\n` +
  `/記住 <類別> <內容> — 指定類別儲存\n` +
  `  可用類別：一般、偏好、任務、專案、重要\n` +
  `/忘記 <id>       — 刪除指定記憶\n\n` +
  `📈 股票追蹤\n` +
  `/股票 <代號>     — 即時查詢股票（美股：AAPL，台股：2330 或 2330.TW）\n` +
  `/追蹤 <代號>     — 加入追蹤清單\n` +
  `/取消追蹤 <代號> — 從追蹤清單移除\n` +
  `/股票清單        — 顯示追蹤清單與當前行情\n\n` +
  `💬 對話管理\n` +
  `/清除            — 清除本次對話記錄\n` +
  `/狀態            — 顯示記憶與對話統計\n` +
  `/審核清單        — 顯示所有待審核提案\n` +
  `/日報 [日期]     — 手動觸發日報分析（預設今日）\n` +
  `/排程            — 查看下次自動日報時間\n\n` +
  `🔄 審核回覆格式\n` +
  `[ACK-XXXXX] approve\n` +
  `[ACK-XXXXX] reject\n` +
  `[ACK-XXXXX] reject <調整方向>\n\n` +
  `🚩  🚩 / /停止 / /紅旗 — 強制終止當前任務（紅旗制度）\n` +
  `⚠️  /重置         — 清除對話記錄＋所有長期記憶\n` +
  `❓  /幫助         — 顯示此說明`;

function createHandleCommand(histories, sessions) {
  return async function handleCommand(chatId, text) {
    const key = String(chatId);

    if (text === '/幫助' || text === '/help') {
      await sendMessage(chatId, HELP_TEXT);
      return true;
    }

    if (text === '/記憶' || text === '/memory') {
      await sendMessage(chatId, '📚 長期記憶（來自 CLAUDE.md）：\n\n' + formatMemoryList());
      return true;
    }

    if (text.startsWith('/記住') || text.startsWith('/remember')) {
      const raw = text.replace(/^\/(記住|remember)\s*/, '').trim();
      if (!raw) {
        await sendMessage(chatId, '用法：/記住 <內容> 或 /記住 <類別> <內容>');
        return true;
      }
      let category = '一般';
      let content = raw;
      const parts = raw.split(' ');
      if (parts.length > 1 && CATEGORIES.includes(parts[0])) {
        category = parts.shift();
        content = parts.join(' ');
      }
      const entry = addMemory(content, category);
      await sendMessage(chatId, `✅ 已記住 [${entry.id}]【${category}】${content}\n（已寫入 CLAUDE.md）`);
      return true;
    }

    if (text.startsWith('/忘記') || text.startsWith('/forget')) {
      const id = parseInt(text.replace(/^\/(忘記|forget)\s*/, '').trim(), 10);
      if (isNaN(id)) {
        await sendMessage(chatId, '用法：/忘記 <id>，id 請從 /記憶 查詢');
        return true;
      }
      const ok = deleteMemory(id);
      await sendMessage(chatId, ok ? `🗑 已從 CLAUDE.md 刪除記憶 [${id}]` : `找不到記憶 [${id}]`);
      return true;
    }

    if (text === '/清除' || text === '/clear') {
      histories.delete(key);
      if (sessions) sessions.clearSession(chatId);
      await sendMessage(chatId, '💬 對話記錄已清除。下一則訊息將開始全新 session。');
      return true;
    }

    if (text === '/審核清單' || text === '/approvals') {
      const approvals = loadApprovals();
      const pending = Object.values(approvals).filter((a) => a.status === 'pending');
      if (pending.length === 0) {
        await sendMessage(chatId, '✅ 目前沒有待審核的提案。');
      } else {
        const list = pending.map((a) =>
          `[ACK-${a.id}] ${a.description.slice(0, 80)}...\n建立時間：${a.createdAt.slice(0, 10)}`
        ).join('\n\n');
        await sendMessage(chatId, `📋 待審核提案（${pending.length} 項）：\n\n${list}`);
      }
      return true;
    }

    if (text === '/狀態' || text === '/status') {
      const history = histories.get(key) || [];
      const entries = parseMemories(readClaudeMd());
      const approvals = loadApprovals();
      const pendingCount = Object.values(approvals).filter((a) => a.status === 'pending').length;
      const turns = history.length / 2;
      const grouped = CATEGORIES.map((c) => {
        const n = entries.filter((e) => e.category === c).length;
        return n > 0 ? `  ${c}: ${n} 條` : null;
      }).filter(Boolean).join('\n');
      const agentList = AGENTS.map(formatAgentLabel).join('\n');
      const nextReviewTime = dailyReview.getNextReviewTime();
      await sendMessage(
        chatId,
        `📊 ${BOT_NAME} 狀態\n\n` +
        `🏁 Agent 陣容（${AGENTS.length} 隊）\n${agentList}\n\n` +
        `💬 對話記錄：${turns} 輪（上限 ${MAX_HISTORY_TURNS}）\n` +
        `📚 長期記憶：${entries.length} 條（CLAUDE.md）\n${grouped || '  （空）'}\n` +
        `🟢 待審核提案：${pendingCount} 項\n` +
        `🕐 下次日報：${nextReviewTime ? nextReviewTime.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '未排程'}`
      );
      return true;
    }

    if (text === '/重置' || text === '/reset') {
      const entries = parseMemories(readClaudeMd());
      await sendMessage(
        chatId,
        `⚠️ 此操作將清除所有長期記憶（${entries.length} 條）與對話記錄，無法復原。\n\n確認執行請輸入：/重置 確認`
      );
      return true;
    }

    if (text === '/重置 確認' || text === '/reset confirm') {
      histories.delete(key);
      if (sessions) sessions.clearSession(chatId);
      writeMemories([]);
      await sendMessage(chatId, '⚠️ 已重置：對話記錄、Session 與所有長期記憶已清除。');
      return true;
    }

    if (text.startsWith('/日報') || text.startsWith('/review')) {
      const dateArg = text.split(' ')[1] || null;
      await sendMessage(chatId, `${CLEARANCE_LABEL} 啟動日報分析${dateArg ? `（${dateArg}）` : '（今日）'}，請稍候...`);
      dailyReview.runDailyReview(dateArg).catch((e) =>
        sendMessage(chatId, `❌ 日報執行錯誤：${e.message}`)
      );
      return true;
    }

    if (text === '/排程' || text === '/schedule') {
      const nextReviewTime = dailyReview.getNextReviewTime();
      const next = nextReviewTime
        ? nextReviewTime.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
        : '尚未排程';
      await sendMessage(
        chatId,
        `🕐 排程狀態\n\n每日自動日報：${REVIEW_HOUR}:00\n下次執行：${next}\n\n手動執行：/日報\n指定日期：/日報 2026-03-07`
      );
      return true;
    }

    // ── Stock commands ──────────────────────────────────────────────────────────

    if (text.startsWith('/股票清單') || text === '/watchlist') {
      const list = stock.getWatchlist();
      if (list.length === 0) {
        await sendMessage(chatId, '📋 追蹤清單為空。\n\n使用 /追蹤 <代號> 加入股票。\n例：/追蹤 AAPL 或 /追蹤 2330');
        return true;
      }
      await sendMessage(chatId, '⏳ 正在獲取報價...');
      try {
        const allSymbols = [...stock.TW_INDICES, ...stock.US_INDICES, ...list];
        const quotes = await stock.fetchQuotes(allSymbols);
        const quoteMap = Object.fromEntries(quotes.map((q) => [q.symbol, q]));

        const lines = [];
        const twList = list.filter(stock.isTWSymbol);
        const usList = list.filter((s) => !stock.isTWSymbol(s));

        const twIdx = stock.TW_INDICES.map((s) => quoteMap[s]).filter(Boolean);
        if (twIdx.length > 0) lines.push('🇹🇼 台灣大盤\n' + twIdx.map(stock.formatQuote).join('\n\n'));
        if (twList.length > 0) {
          lines.push('🇹🇼 台股追蹤\n' + twList.map((s) => quoteMap[s] ? stock.formatQuote(quoteMap[s]) : `${s}：無法獲取`).join('\n\n'));
        }
        const usIdx = stock.US_INDICES.map((s) => quoteMap[s]).filter(Boolean);
        if (usIdx.length > 0) lines.push('🇺🇸 美國大盤\n' + usIdx.map(stock.formatQuote).join('\n\n'));
        if (usList.length > 0) {
          lines.push('🇺🇸 美股追蹤\n' + usList.map((s) => quoteMap[s] ? stock.formatQuote(quoteMap[s]) : `${s}：無法獲取`).join('\n\n'));
        }

        await sendMessage(chatId, `📋 股票追蹤清單（${list.length} 支）\n\n${lines.join('\n\n')}`);
      } catch (e) {
        await sendMessage(chatId, `❌ 獲取報價失敗：${e.message}`);
      }
      return true;
    }

    if (text.startsWith('/股票 ') || text.startsWith('/stock ')) {
      const symbol = text.replace(/^\/(股票|stock)\s+/, '').trim();
      if (!symbol) {
        await sendMessage(chatId, '用法：/股票 <代號>\n例：/股票 AAPL 或 /股票 2330');
        return true;
      }
      const sym = stock.normalizeSymbol(symbol);
      await sendMessage(chatId, `⏳ 查詢 ${sym} 中...`);
      try {
        const quotes = await stock.fetchQuotes([sym]);
        if (quotes.length === 0) {
          await sendMessage(chatId, `❌ 找不到 ${sym} 的報價資料。\n請確認代號正確（台股格式：2330.TW 或直接輸入 2330）`);
        } else {
          await sendMessage(chatId, stock.formatQuote(quotes[0]));
        }
      } catch (e) {
        await sendMessage(chatId, `❌ 查詢失敗：${e.message}`);
      }
      return true;
    }

    if (text.startsWith('/追蹤 ') || text.startsWith('/track ')) {
      const symbol = text.replace(/^\/(追蹤|track)\s+/, '').trim();
      if (!symbol) {
        await sendMessage(chatId, '用法：/追蹤 <代號>\n例：/追蹤 AAPL 或 /追蹤 2330');
        return true;
      }
      const result = stock.addToWatchlist(symbol);
      if (!result.ok) {
        await sendMessage(chatId, `⚠️ ${result.sym} ${result.reason}`);
      } else {
        const list = stock.getWatchlist();
        await sendMessage(chatId, `✅ 已加入追蹤：${result.sym}\n目前清單（${list.length} 支）：${list.join('、')}`);
      }
      return true;
    }

    if (text.startsWith('/取消追蹤 ') || text.startsWith('/untrack ')) {
      const symbol = text.replace(/^\/(取消追蹤|untrack)\s+/, '').trim();
      if (!symbol) {
        await sendMessage(chatId, '用法：/取消追蹤 <代號>\n例：/取消追蹤 AAPL 或 /取消追蹤 2330.TW');
        return true;
      }
      const result = stock.removeFromWatchlist(symbol);
      if (!result.ok) {
        await sendMessage(chatId, `⚠️ ${result.sym} ${result.reason}`);
      } else {
        const list = stock.getWatchlist();
        const remaining = list.length > 0 ? list.join('、') : '（空）';
        await sendMessage(chatId, `🗑 已取消追蹤：${result.sym}\n剩餘清單（${list.length} 支）：${remaining}`);
      }
      return true;
    }

    return false;
  };
}

module.exports = {
  createHandleCommand,
  HELP_TEXT,
};
