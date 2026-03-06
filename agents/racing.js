'use strict';

const fs = require('fs');
const path = require('path');

module.exports = {
  botName: '總監',
  reportEmoji: '🏁',
  agentSection: fs.readFileSync(path.join(__dirname, 'racing.md'), 'utf8'),
  agents: [
    { emoji: '🏎️', name: '紅牛',       team: 'Red Bull Racing',        role: '競品調查・數據分析・市場研究' },
    { emoji: '🏎️', name: '法拉利',     team: 'Scuderia Ferrari',        role: '文案撰寫・創意發想・品牌溝通' },
    { emoji: '🏎️', name: '梅賽德斯',   team: 'Mercedes-AMG Petronas',   role: '程式開發・系統架構・技術文件' },
    { emoji: '🏎️', name: '麥拉倫',     team: 'McLaren Racing',          role: '快速執行・即時查詢・速答' },
    { emoji: '🏎️', name: '阿爾派',     team: 'BWT Alpine F1',           role: '長期規劃・路線圖・優先排序' },
    { emoji: '🏍️', name: '杜卡迪',     team: 'Ducati Lenovo Team',      role: '效能優化・瓶頸分析・調校改善' },
    { emoji: '🏍️', name: '本田',       team: 'Repsol Honda',            role: '行程協調・會議安排・流程標準化' },
    { emoji: '🏍️', name: 'Aprilia',    team: 'Aprilia Racing',          role: '錯誤排查・危機應對・根本原因分析' },
    { emoji: '🟢', name: '阿斯頓馬丁', team: 'Aston Martin Aramco',     role: '人工審核・提案確認・變更授權', type: 'clearance' },
  ],
};
