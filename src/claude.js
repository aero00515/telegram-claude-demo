'use strict';

const path = require('path');
const { spawn } = require('child_process');

const projectRoot = path.join(__dirname, '..');

/** System instruction to enforce reply format for agent detection and UX. */
const REPLY_FORMAT_INSTRUCTION =
  '[System: 回覆必須嚴格使用總監格式。單一 Agent 時：先寫「━━━━━━━━━━━━━━━━━━━━━━」、接著「🏁 [車隊名稱] 回報」、車隊內容、最後「🎯 總監驗證」。多 Agent 時依序標示各「🏁 [車隊名稱] 回報」。車隊名稱必須用方括號且與 CLAUDE.md 中定義一致（如 梅賽德斯、麥拉倫、本田）。]\n\n';

function claudeEnv() {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  return env;
}

function callClaudeStream(prompt, onChunk, { skipPermissions = false, timeoutMs = 300000, allowedTools = [], sessionId = null, newSessionId = null, persistSession = true, cwd = projectRoot, enforceReplyFormat = false } = {}) {
  const effectivePrompt = enforceReplyFormat ? REPLY_FORMAT_INSTRUCTION + prompt : prompt;

  const args = ['--print'];
  if (skipPermissions) args.push('--dangerously-skip-permissions');
  if (!persistSession) args.push('--no-session-persistence');
  // Session management: resume existing or assign a new UUID.
  if (sessionId) {
    args.push('--resume', sessionId);
  } else if (newSessionId) {
    args.push('--session-id', newSessionId);
  }
  // --allowedTools is varargs and would consume the prompt if appended as positional arg.
  // When allowedTools are specified, pass prompt via stdin instead.
  const useStdin = allowedTools.length > 0 || sessionId != null || newSessionId != null;
  if (allowedTools.length > 0) args.push('--allowedTools', allowedTools.join(','));
  if (!useStdin) args.push(effectivePrompt);

  console.log(`[Claude] spawn: claude ${args.join(' ')} ${useStdin ? '<prompt via stdin>' : ''} (${effectivePrompt.length}chars)`);
  console.log(`[Claude] cwd=${cwd} skipPermissions=${skipPermissions} timeout=${timeoutMs}ms`);

  const child = spawn('claude', args, { cwd, env: claudeEnv() });
  if (useStdin) {
    child.stdin.write(effectivePrompt);
  }
  child.stdin.end();
  let output = '';
  let errOutput = '';

  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
    if (onChunk) onChunk(output);
  });
  child.stderr.on('data', (chunk) => {
    const s = chunk.toString();
    errOutput += s;
    process.stderr.write(`[Claude stderr] ${s}`);
  });

  const timeoutHandle = setTimeout(() => child.kill('SIGTERM'), timeoutMs);

  const promise = new Promise((resolve) => {
    child.on('close', (code, signal) => {
      clearTimeout(timeoutHandle);
      console.log(`[Claude] close: code=${code} signal=${signal} output=${output.trim().length}chars errOutput=${errOutput.trim().length}chars`);
      if (errOutput.trim()) console.error(`[Claude] stderr dump:\n${errOutput.trim()}`);
      resolve({ output: output.trim(), errOutput: errOutput.trim(), code, signal });
    });
    child.on('error', (err) => {
      clearTimeout(timeoutHandle);
      console.error(`[Claude] spawn error: ${err.message}`);
      resolve({ output: '', errOutput: err.message, code: -1, signal: null });
    });
  });

  return { child, promise };
}

function callClaudeCodeExec(prompt, { cwd = projectRoot, timeoutMs = 600000 } = {}) {
  return callClaudeStream(prompt, null, {
    skipPermissions: true,
    persistSession: false,
    cwd,
    timeoutMs,
  });
}

module.exports = {
  claudeEnv,
  callClaudeStream,
  callClaudeCodeExec,
};
