'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');
const telegram = require('./telegram');
const approval = require('./approval');
const memory = require('./memory');
const claude = require('./claude');
const scheduler = require('./scheduler');

const { LOGS_DIR, REVIEWS_DIR, ALLOWED_CHAT_ID, BOT_NAME, CLEARANCE_LABEL, CHANGELOG_FILE } = config;
const { sendMessage } = telegram;
const { loadApprovals, saveApprovals, genAckId } = approval;
const { readClaudeMd } = memory;
const { callClaudeStream } = claude;
const { markTaskRan, scheduleAtHour, getNextRunTime, checkMissedOnStartup: schedulerCheckMissed } = scheduler;

function getNextReviewTime() {
  return getNextRunTime('daily_review');
}

async function runDailyReview(targetDate) {
  const date = targetDate || scheduler.todayTaipei();
  const logFile = path.join(LOGS_DIR, `${date}.jsonl`);
  const reviewFile = path.join(REVIEWS_DIR, `${date}.md`);
  console.log(`[日報] 開始分析：${date}`);

  let logs = [];
  if (fs.existsSync(logFile)) {
    logs = fs.readFileSync(logFile, 'utf8')
      .split('\n').filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  if (logs.length === 0) {
    await sendMessage(ALLOWED_CHAT_ID, `📊 ${date} 日報\n\n今日無對話記錄，無需迭代。`);
    return;
  }

  const agentCount = {};
  let unknownCount = 0;
  let slowCount = 0;
  for (const log of logs) {
    agentCount[log.agent] = (agentCount[log.agent] || 0) + 1;
    if (log.agent === '未知') unknownCount++;
    if (log.responseMs > 30000) slowCount++;
  }

  const agentSummary = Object.entries(agentCount)
    .sort((a, b) => b[1] - a[1])
    .map(([a, c]) => `- ${a}：${c} 次`)
    .join('\n');

  const responseTimes = logs.map((l) => l.responseMs).filter(Boolean);
  const avgResponseMs = responseTimes.length
    ? Math.round(responseTimes.reduce((s, v) => s + v, 0) / responseTimes.length)
    : 0;
  const maxResponseMs = responseTimes.length ? Math.max(...responseTimes) : 0;

  let previousRejections = '';
  if (fs.existsSync(reviewFile)) {
    const existing = fs.readFileSync(reviewFile, 'utf8');
    const rejMatch = existing.match(/## 🔄 拒絕紀錄[\s\S]+/g);
    if (rejMatch) previousRejections = rejMatch.join('\n');
  }

  let recentChangelog = '';
  if (fs.existsSync(CHANGELOG_FILE)) {
    const changelogContent = fs.readFileSync(CHANGELOG_FILE, 'utf8');
    recentChangelog = changelogContent.slice(-4000);
  }

  const logSample = logs.slice(-30).map((l) =>
    `[${l.ts.slice(11, 16)}] Agent:${l.agent} | ${l.responseMs}ms | 用戶:${l.user.slice(0, 60)} | 摘要:${l.responseSummary.slice(0, 80)}`
  ).join('\n');

  const analysisPrompt =
    `你是系統分析師，分析 ${BOT_NAME} Telegram Bot 的每日對話，提出精準的迭代建議。\n\n` +
    `## 今日統計（${date}）\n` +
    `總對話：${logs.length}，未識別Agent：${unknownCount}，慢回應（>30s）：${slowCount}\n` +
    `平均回應：${avgResponseMs}ms，最長回應：${maxResponseMs}ms\n` +
    `Agent分布：\n${agentSummary}\n\n` +
    `## 對話樣本（最近30筆）\n${logSample}\n\n` +
    `## 當前 CLAUDE.md\n${readClaudeMd()}\n\n` +
    (previousRejections ? `## 過去拒絕方向（不可重複）\n${previousRejections}\n\n` : '') +
    (recentChangelog ? `## 近期已套用變更（CHANGELOG 節錄，請勿提出與以下區塊/變更類型重複的建議）\n${recentChangelog}\n\n` : '') +
    `## 任務\n` +
    `分析對話數據，產出最多4項建議。每項建議必須有2次以上數據支持。\n\n` +
    `**不可建議**：僅在 Agent「觸發情境」中新增關鍵詞。此類建議無助於未識別率（系統已強制回覆格式）。\n\n` +
    `可建議的範圍：\n` +
    `1. **Agent 指派層 (agent)**：錯派、子任務遺漏、工作風格偏離（勿僅新增觸發關鍵詞）\n` +
    `2. **回覆格式層 (format)**：格式規範執行不一致、格式冗長或不足\n` +
    `3. **系統行為層 (system)**：慢回應模式、錯誤類型、補跑機制說明\n` +
    `4. **用戶體驗層 (ux)**：常見流程痛點、高頻需求未被滿足\n` +
    `5. **Prompt 工程層 (prompt)**：系統 prompt 或 Claude 呼叫方式調整建議（無須改 CLAUDE.md；description 與 reason 說明即可，currentText/proposedText 可留空）\n\n` +
    `輸出格式（JSON array，不含其他文字）：\n` +
    `[{"section":"區塊名稱","reason":"數據依據","currentText":"CLAUDE.md 原文（prompt 層可空字串）","proposedText":"替換後文字（prompt 層可空字串）","description":"50字說明","layer":"agent|format|system|ux|prompt"}]\n` +
    `若數據不足回傳：[]`;

  const { promise: reviewPromise } = callClaudeStream(analysisPrompt, null, { skipPermissions: true, timeoutMs: 300000, persistSession: false });
  const result = await reviewPromise;
  const rawOutput = result.output;

  let proposals = [];
  try {
    const jsonMatch = rawOutput.match(/\[[\s\S]*\]/);
    if (jsonMatch) proposals = JSON.parse(jsonMatch[0]);
  } catch (e) {
    console.error('[日報] 解析建議失敗:', e.message);
  }

  // Deduplication: drop proposals that are only "add 觸發情境 keywords" for a section already in CHANGELOG
  const changelogSections = recentChangelog ? (recentChangelog.match(/\*\*區塊\*\*[：:]\s*([^\n]+)/g) || []).map((s) => s.replace(/\*\*區塊\*\*[：:]\s*/, '').trim()) : [];
  proposals = proposals.filter((p) => {
    if (p.layer === 'prompt') return true;
    const isTriggerOnly = /觸發情境|關鍵詞|關鍵字/.test(p.reason || '') && /觸發情境.*「.*」/.test((p.proposedText || '') + (p.currentText || ''));
    const sectionInChangelog = changelogSections.some((sec) => (p.section || '').indexOf(sec) !== -1 || sec.indexOf(p.section) !== -1);
    if (isTriggerOnly && sectionInChangelog) return false;
    return true;
  });

  const promptOnlyProposals = proposals.filter((p) => p.layer === 'prompt');
  const approvalProposals = proposals.filter((p) => p.layer !== 'prompt' && (p.currentText || '').trim() && (p.proposedText || '').trim());

  const layerLabel = { agent: 'Agent指派', format: '回覆格式', system: '系統行為', ux: '用戶體驗', prompt: 'Prompt工程' };
  const reviewContent =
    `# 日報 ${date}\n\n## 統計\n- 總對話：${logs.length}\n${agentSummary}\n` +
    `- 未識別：${unknownCount}，慢回應：${slowCount}\n` +
    `- 平均回應：${avgResponseMs}ms，最長：${maxResponseMs}ms\n\n` +
    `## 迭代建議（${proposals.length} 項）\n` +
    (proposals.length === 0 ? '今日數據不足，無建議。\n'
      : proposals.map((p, i) =>
          `### 提案${i + 1}：${p.section}（${layerLabel[p.layer] || p.layer || '未分類'}）\n**原因**：${p.reason}\n**說明**：${p.description}\n`
        ).join('\n')) +
    (promptOnlyProposals.length > 0 ? `\n\n## Prompt 工程建議（僅供參考，不產生審核）\n${promptOnlyProposals.map((p) => `- **${p.section}**：${p.description}\n  依據：${p.reason}`).join('\n')}` : '') +
    `\n---\n生成：${new Date().toISOString()}\n`;
  fs.writeFileSync(reviewFile, reviewContent, 'utf8');
  markTaskRan('daily_review');

  const layerCounts = proposals.reduce((acc, p) => {
    const k = layerLabel[p.layer] || p.layer || '未分類';
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  const layerSummary = Object.entries(layerCounts).map(([k, v]) => `${k}×${v}`).join('、');

  await sendMessage(ALLOWED_CHAT_ID,
    `📊 ${date} 日報\n\n對話：${logs.length} 次 ｜ 均${avgResponseMs}ms\n\nAgent 使用：\n${agentSummary}\n\n迭代建議：${proposals.length} 項${layerSummary ? `（${layerSummary}）` : ''}`
  );

  if (promptOnlyProposals.length > 0) {
    await sendMessage(ALLOWED_CHAT_ID, `📋 Prompt 工程建議 ${promptOnlyProposals.length} 項（見日報檔案，不產生審核）。`);
  }

  if (approvalProposals.length === 0) {
    await sendMessage(ALLOWED_CHAT_ID, `${CLEARANCE_LABEL}：今日無須審核的 CLAUDE.md 調整，系統維持現狀。`);
    return;
  }

  const approvals = loadApprovals();
  for (const p of approvalProposals) {
    const id = genAckId();
    approvals[id] = {
      id,
      type: 'claude-md-update',
      description: `【${p.section}】${p.description}\n\n原因：${p.reason}`,
      data: { section: p.section, reason: p.reason, currentText: p.currentText, proposedText: p.proposedText },
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    await sendMessage(ALLOWED_CHAT_ID,
      `━━━━━━━━━━━━━━━━━━━━━━\n${CLEARANCE_LABEL} 審核請求\n━━━━━━━━━━━━━━━━━━━━━━\n` +
      `📋 提案 #${id}\n區塊：${p.section}（${layerLabel[p.layer] || p.layer || '未分類'}）\n說明：${p.description}\n依據：${p.reason}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n複製以下 prefix 後回覆：\n\n[ACK-${id}]\n\n` +
      `✅ [ACK-${id}] approve\n❌ [ACK-${id}] reject\n🔄 [ACK-${id}] reject 調整方向...\n` +
      `━━━━━━━━━━━━━━━━━━━━━━`
    );
  }
  await saveApprovals(approvals);
  console.log(`[日報] 完成，${approvalProposals.length} 項待審核。`);
}

function scheduleNextReview(reviewHour) {
  scheduleAtHour('daily_review', reviewHour, () => runDailyReview(), '日報');
}

async function checkMissedOnStartup(tasks) {
  await schedulerCheckMissed(tasks, { sendMessage, allowedChatId: ALLOWED_CHAT_ID });
}

module.exports = {
  runDailyReview,
  scheduleNextReview,
  getNextReviewTime,
  checkMissedOnStartup,
};
