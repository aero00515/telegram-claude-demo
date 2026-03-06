'use strict';

const fs = require('fs');
const path = require('path');

module.exports = {
  botName: '魔法師米奇',
  reportEmoji: '🎭',
  agentSection: fs.readFileSync(path.join(__dirname, 'disney.md'), 'utf8'),
  agents: [
    { emoji: '🦆', name: '唐老鴨',     team: 'Scrooge McDuck',    role: '競品調查・數據分析・市場研究' },
    { emoji: '👸', name: '樂佩',       team: 'Rapunzel',           role: '文案撰寫・創意發想・品牌溝通' },
    { emoji: '🤖', name: '杯麵',       team: 'Baymax',             role: '程式開發・系統架構・技術文件' },
    { emoji: '⚡', name: '巴小飛',     team: 'Dash Parr',          role: '快速執行・即時查詢・速答' },
    { emoji: '🦁', name: '拉飛奇',     team: 'Rafiki',             role: '長期規劃・路線圖・優先排序' },
    { emoji: '🏎️', name: '閃電麥坤',   team: 'Lightning McQueen',  role: '效能優化・瓶頸分析・調校改善' },
    { emoji: '🪄', name: '神仙教母',   team: 'Fairy Godmother',    role: '行程協調・會議安排・流程標準化' },
    { emoji: '🧚', name: '小叮噹',     team: 'Tinker Bell',        role: '錯誤排查・危機應對・根本原因分析' },
    { emoji: '🎩', name: '吉米尼蟋蟀', team: 'Jiminy Cricket',     role: '人工審核・提案確認・變更授權', type: 'clearance' },
  ],
};
