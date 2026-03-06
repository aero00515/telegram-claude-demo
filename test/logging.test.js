'use strict';

const path = require('path');

function loadLogging(agentSet) {
  // Clear cached modules that depend on AGENT_SET
  for (const key of Object.keys(require.cache)) {
    if (key.includes(path.sep + 'src' + path.sep) || key.includes(path.sep + 'agents' + path.sep)) {
      delete require.cache[key];
    }
  }
  process.env.AGENT_SET = agentSet;
  return {
    logging: require('../src/logging'),
    config: require('../src/config'),
  };
}

// ── racing ────────────────────────────────────────────────────────────────────
function testRacing() {
  const { logging: { detectAgent }, config: { REPORT_EMOJI } } = loadLogging('racing');
  if (REPORT_EMOJI !== '🏁') throw new Error('racing REPORT_EMOJI should be 🏁, got ' + REPORT_EMOJI);

  let agent;
  agent = detectAgent(`🏁 [紅牛] 回報\nsome text`);
  if (agent !== '紅牛') throw new Error('[racing] bracket: expected 紅牛, got ' + agent);

  agent = detectAgent('根據梅賽德斯工程團隊分析，建議採用以下架構...');
  if (agent !== '梅賽德斯') throw new Error('[racing] fuzzy: expected 梅賽德斯, got ' + agent);

  agent = detectAgent('No agent header here.');
  if (agent !== '未知') throw new Error('[racing] unknown: expected 未知, got ' + agent);

  console.log('  racing: passed');
}

// ── corse-dispatch ────────────────────────────────────────────────────────────
function testCorseDispatch() {
  const { logging: { detectAgent }, config: { REPORT_EMOJI } } = loadLogging('corse-dispatch');
  if (REPORT_EMOJI !== '🏁') throw new Error('corse-dispatch REPORT_EMOJI should be 🏁, got ' + REPORT_EMOJI);

  let agent;
  agent = detectAgent(`🏁 [Marcus] · [Intelligence Unit] 回報\nsome text`);
  if (agent !== 'Marcus · Intelligence Unit') throw new Error('[corse-dispatch] person·unit: expected Marcus · Intelligence Unit, got ' + agent);

  agent = detectAgent('Klaus 分析了系統架構並給出建議...');
  if (agent !== 'Klaus · Engineering') throw new Error('[corse-dispatch] fuzzy person: expected Klaus · Engineering, got ' + agent);

  console.log('  corse-dispatch: passed');
}

// ── disney ────────────────────────────────────────────────────────────────────
function testDisney() {
  const { logging: { detectAgent }, config: { REPORT_EMOJI } } = loadLogging('disney');
  if (REPORT_EMOJI !== '🎭') throw new Error('disney REPORT_EMOJI should be 🎭, got ' + REPORT_EMOJI);

  let agent;
  agent = detectAgent(`🎭 [杯麵] 回報\nsome text`);
  if (agent !== '杯麵') throw new Error('[disney] bracket: expected 杯麵, got ' + agent);

  agent = detectAgent('✨✨✨✨✨✨✨✨✨✨✨✨\n🎭 [唐老鴨] 回報\n✨✨✨✨✨✨✨✨✨✨✨✨\n數據分析結果...');
  if (agent !== '唐老鴨') throw new Error('[disney] bracket multi-line: expected 唐老鴨, got ' + agent);

  agent = detectAgent('樂佩建議從用戶情感出發重新設計文案...');
  if (agent !== '樂佩') throw new Error('[disney] fuzzy: expected 樂佩, got ' + agent);

  agent = detectAgent('🏁 [紅牛] 回報\nwrong emoji');
  if (agent === '紅牛') throw new Error('[disney] should NOT match 🏁 emoji, got ' + agent);

  console.log('  disney: passed');
}

console.log('logging.test.js:');
testRacing();
testCorseDispatch();
testDisney();
console.log('logging.test.js: all passed');
