'use strict';

const fs = require('fs');
const path = require('path');

module.exports = {
  botName: 'Jarvis',
  reportEmoji: '🏁',
  agentSection: fs.readFileSync(path.join(__dirname, 'corse-dispatch.md'), 'utf8'),
  agents: [
    { emoji: '📡', name: 'Intel',        person: 'Marcus',    team: 'Intelligence Unit',    role: '競品調查・數據分析・市場研究' },
    { emoji: '📣', name: 'Comms',        person: 'Sofia',     team: 'Communications Unit',  role: '文案撰寫・創意發想・品牌溝通' },
    { emoji: '⚙️', name: 'Engineering',  person: 'Klaus',     team: 'Engineering Unit',     role: '程式開發・系統架構・技術文件' },
    { emoji: '⚡', name: 'Rapid',        person: 'Zak',       team: 'Rapid Response Unit',  role: '快速執行・即時查詢・速答' },
    { emoji: '🗺️', name: 'Strategy',    person: 'Laurent',   team: 'Strategy Unit',        role: '長期規劃・路線圖・優先排序' },
    { emoji: '📈', name: 'Performance',  person: 'Valentina', team: 'Performance Unit',     role: '效能優化・瓶頸分析・調校改善' },
    { emoji: '📋', name: 'Ops',          person: 'Kenji',     team: 'Operations Unit',      role: '行程協調・會議安排・流程標準化' },
    { emoji: '🔧', name: 'Recovery',     person: 'Massimo',   team: 'Recovery Unit',        role: '錯誤排查・危機應對・根本原因分析' },
    { emoji: '🔒', name: 'Clearance',    person: 'Sterling',  team: 'Clearance Gate',       role: '人工審核・提案確認・變更授權', type: 'clearance' },
  ],
};
