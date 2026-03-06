'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const telegram = require('./telegram');
const memory = require('./memory');

const { APPROVALS_FILE, REVIEWS_DIR, CHANGELOG_FILE, CLAUDE_MD, CLEARANCE_LABEL } = config;
const { sendMessage } = telegram;
const { readClaudeMd } = memory;

function genAckId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(5);
  return Array.from(bytes, (b) => chars[b % 36]).join('');
}

function loadApprovals() {
  try {
    if (fs.existsSync(APPROVALS_FILE)) return JSON.parse(fs.readFileSync(APPROVALS_FILE, 'utf8'));
  } catch (e) {
    console.error('[Approvals] 載入失敗:', e.message);
  }
  return {};
}

let _saveApprovalsChain = Promise.resolve();
function saveApprovals(approvals) {
  _saveApprovalsChain = _saveApprovalsChain.then(() => {
    fs.writeFileSync(APPROVALS_FILE, JSON.stringify(approvals, null, 2), 'utf8');
  });
  return _saveApprovalsChain;
}

async function createApproval(chatId, type, description, data) {
  const id = genAckId();
  const approvals = loadApprovals();
  approvals[id] = { id, type, description, data, createdAt: new Date().toISOString(), status: 'pending' };
  await saveApprovals(approvals);

  const msg =
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `${CLEARANCE_LABEL} 審核請求\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `📋 提案 #${id}\n\n` +
    `${description}\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `複製以下 prefix 後回覆：\n\n` +
    `[ACK-${id}]\n\n` +
    `✅ [ACK-${id}] approve\n` +
    `❌ [ACK-${id}] reject\n` +
    `🔄 [ACK-${id}] reject 調整方向...\n` +
    `━━━━━━━━━━━━━━━━━━━━━━`;

  await sendMessage(chatId, msg);
  return id;
}

async function handleApproval(chatId, ackId, action, direction) {
  const approvals = loadApprovals();
  const approval = approvals[ackId];

  if (!approval) {
    await sendMessage(chatId, `❌ 找不到審核請求 [ACK-${ackId}]`);
    return;
  }
  if (approval.status !== 'pending') {
    await sendMessage(chatId, `⚠️ [ACK-${ackId}] 已處理（${approval.status}）`);
    return;
  }

  const now = new Date().toISOString();

  if (action === 'approve') {
    approval.status = 'approved';
    approval.resolvedAt = now;
    await saveApprovals(approvals);
    await applyApproval(chatId, approval);
  } else {
    approval.status = 'rejected';
    approval.direction = direction || '';
    approval.resolvedAt = now;
    await saveApprovals(approvals);

    const today = now.slice(0, 10);
    const rejectionNote = `\n\n## 🔄 拒絕紀錄 [ACK-${ackId}]\n- 提案：${approval.description}\n- 調整方向：${direction || '（未說明）'}\n- 時間：${now}\n`;
    const reviewFile = path.join(REVIEWS_DIR, `${today}.md`);
    if (fs.existsSync(reviewFile)) {
      fs.appendFileSync(reviewFile, rejectionNote);
    }

    await sendMessage(
      chatId,
      `🔄 [ACK-${ackId}] 已拒絕。\n` +
      `${direction ? `方向：${direction}\n` : ''}` +
      `\n${CLEARANCE_LABEL} 已記錄，下次迭代時納入考量。`
    );
  }
}

async function sendInsight(chatId, title, body) {
  await sendMessage(
    chatId,
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `🟢 ${CLEARANCE_LABEL} 系統通報\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `📋 ${title}\n\n` +
    `${body}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━`
  );
}

async function applyApproval(chatId, approval) {
  if (approval.type === 'claude-md-update') {
    const { section, currentText, proposedText, reason } = approval.data;
    const md = readClaudeMd();
    if (!md.includes(currentText)) {
      await sendMessage(chatId, `⚠️ [ACK-${approval.id}] 套用失敗：CLAUDE.md 內容已變動，請手動確認。`);
      return;
    }
    fs.writeFileSync(CLAUDE_MD, md.replace(currentText, proposedText), 'utf8');

    const log =
      `\n## ${new Date().toISOString().slice(0, 10)} [ACK-${approval.id}]\n` +
      `**類型**：CLAUDE.md 更新\n` +
      `**區塊**：${section}\n` +
      `**原因**：${reason}\n` +
      `**變更**：\n\`\`\`\n- ${currentText}\n+ ${proposedText}\n\`\`\`\n`;
    fs.appendFileSync(CHANGELOG_FILE, log);

    await sendMessage(
      chatId,
      `✅ [ACK-${approval.id}] 已套用。\n區塊「${section}」已更新，記錄至 CHANGELOG.md。`
    );
  } else if (approval.type === 'code-execution') {
    const { plan, files, prompt, cwd } = approval.data || {};
    const { callClaudeCodeExec } = require('./claude');
    const { execSync } = require('child_process');
    const projectRoot = path.resolve(path.join(__dirname, '..'));
    let execCwd = path.resolve(cwd || projectRoot);
    try {
      execCwd = fs.realpathSync(execCwd);
    } catch (_) {
      execCwd = projectRoot;
    }
    const isUnderRoot = execCwd === projectRoot || execCwd.startsWith(projectRoot + path.sep);
    if (!isUnderRoot) {
      await sendMessage(chatId, `❌ [ACK-${approval.id}] 執行失敗：cwd 必須在專案目錄內。`);
      return;
    }

    await sendMessage(chatId, `⚙️ [ACK-${approval.id}] 梅賽德斯開始執行...\n\n📋 ${plan}`);

    // Record before SHA for diff
    let beforeSha = null;
    try {
      beforeSha = execSync('git rev-parse HEAD', { cwd: execCwd }).toString().trim();
    } catch (_) { /* non-git dir */ }

    // Spawn Claude Code
    const execPrompt = prompt || `請依照以下計畫執行程式碼變更，不要詢問確認，直接執行：\n${plan}\n\n影響檔案：${(files || []).join(', ')}`;
    let execResult;
    try {
      const { promise } = callClaudeCodeExec(execPrompt, { cwd: execCwd });
      execResult = await promise;
    } catch (err) {
      approval.executionError = err.message;
      await saveApprovals({ ...loadApprovals(), [approval.id]: approval });
      await sendMessage(chatId, `❌ [ACK-${approval.id}] 執行失敗：${err.message}`);
      return;
    }

    if (execResult.code !== 0) {
      approval.executionError = execResult.errOutput;
      await saveApprovals({ ...loadApprovals(), [approval.id]: approval });
      await sendMessage(
        chatId,
        `❌ [ACK-${approval.id}] Claude Code 回傳錯誤（code=${execResult.code}）：\n${execResult.errOutput || '（無錯誤訊息）'}`
      );
      return;
    }

    // Get diff
    let diffOutput = '';
    if (beforeSha) {
      try {
        const committed = execSync(`git diff ${beforeSha}..HEAD`, { cwd: execCwd }).toString().trim();
        const working = execSync('git diff HEAD', { cwd: execCwd }).toString().trim();
        diffOutput = [committed, working].filter(Boolean).join('\n');
      } catch (_) { /* git not available */ }
    }

    const diffSection = diffOutput
      ? `\n\n📝 變更 diff：\n\`\`\`diff\n${diffOutput.slice(0, 3000)}\n\`\`\``
      : '\n\n（無 git 變更記錄）';

    await sendMessage(
      chatId,
      `✅ [ACK-${approval.id}] 梅賽德斯執行完畢。\n\n📋 計畫：${plan}${diffSection}`
    );

    const log =
      `\n## ${new Date().toISOString().slice(0, 10)} [ACK-${approval.id}]\n` +
      `**類型**：code-execution\n` +
      `**計畫**：${plan}\n` +
      `**結果**：成功\n`;
    fs.appendFileSync(CHANGELOG_FILE, log);
  } else if (approval.type === 'generic') {
    await sendMessage(chatId, `✅ [ACK-${approval.id}] 已核准。`);
  } else {
    await sendMessage(chatId, `✅ [ACK-${approval.id}] 已核准（類型：${approval.type}）。`);
  }
}

module.exports = {
  genAckId,
  loadApprovals,
  saveApprovals,
  createApproval,
  handleApproval,
  applyApproval,
  sendInsight,
};
