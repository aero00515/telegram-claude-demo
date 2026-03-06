'use strict';

const https = require('https');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const telegram = require('./telegram');

const { DATA_DIR, ALLOWED_CHAT_ID } = config;
const { sendMessage } = telegram;
const WATCHLIST_FILE = path.join(DATA_DIR, 'stock-watchlist.json');

let stockCheckTimer = null;

const TW_INDICES = ['^TWII'];
const US_INDICES = ['^GSPC', '^IXIC'];

// ── Watchlist persistence ─────────────────────────────────────────────────────

function getWatchlist() {
  try {
    return JSON.parse(fs.readFileSync(WATCHLIST_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function saveWatchlist(list) {
  fs.writeFileSync(WATCHLIST_FILE, JSON.stringify(list, null, 2), 'utf8');
}

/**
 * Normalise user input: pure digits → Taiwan stock (append .TW).
 * e.g. "2330" → "2330.TW", "AAPL" → "AAPL", "^GSPC" → "^GSPC"
 */
function normalizeSymbol(symbol) {
  const s = symbol.toUpperCase().trim();
  if (/^\d+$/.test(s)) return s + '.TW';
  return s;
}

function isTWSymbol(symbol) {
  return symbol.endsWith('.TW') || symbol.endsWith('.TWO') || symbol === '^TWII';
}

function addToWatchlist(symbol) {
  const sym = normalizeSymbol(symbol);
  const list = getWatchlist();
  if (list.includes(sym)) return { ok: false, sym, reason: '已在追蹤清單中' };
  list.push(sym);
  saveWatchlist(list);
  return { ok: true, sym };
}

function removeFromWatchlist(symbol) {
  const sym = normalizeSymbol(symbol);
  const list = getWatchlist();
  const idx = list.indexOf(sym);
  if (idx === -1) return { ok: false, sym, reason: '不在追蹤清單中' };
  list.splice(idx, 1);
  saveWatchlist(list);
  return { ok: true, sym };
}

/** All TW-type symbols in watchlist (excl. indices) */
function getTWWatchlist() {
  return getWatchlist().filter((s) => isTWSymbol(s) && !TW_INDICES.includes(s));
}

/** All US-type symbols in watchlist (excl. indices) */
function getUSWatchlist() {
  return getWatchlist().filter((s) => !isTWSymbol(s) && !US_INDICES.includes(s));
}

// ── Yahoo Finance API (v8 chart, no auth required) ───────────────────────────

function fetchSingleQuote(symbol) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'query1.finance.yahoo.com',
      path: `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          const result = parsed?.chart?.result?.[0];
          if (!result) return resolve(null);
          const meta = result.meta;
          const ohlc = result.indicators?.quote?.[0] || {};
          const openPrice = ohlc.open?.[0] ?? null;
          const prev = meta.chartPreviousClose ?? meta.regularMarketPrice;
          const price = meta.regularMarketPrice;
          const change = price - prev;
          const changePct = prev ? (change / prev) * 100 : 0;
          // Change from today's open (for intraday 1% check)
          const openChange = openPrice != null ? price - openPrice : null;
          const openChangePct = openPrice ? (openChange / openPrice) * 100 : null;
          resolve({
            symbol: meta.symbol,
            shortName: meta.shortName || meta.longName || meta.symbol,
            longName: meta.longName,
            currency: meta.currency,
            regularMarketPrice: price,
            regularMarketOpen: openPrice,
            regularMarketChange: change,
            regularMarketChangePercent: changePct,
            openChangePct,            // % change from today's open (intraday)
            regularMarketDayHigh: meta.regularMarketDayHigh,
            regularMarketDayLow: meta.regularMarketDayLow,
            fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh,
            fiftyTwoWeekLow: meta.fiftyTwoWeekLow,
            marketState: meta.marketState,
          });
        } catch (e) {
          reject(new Error(`${symbol} 解析失敗: ` + data.slice(0, 100)));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(12000, () => {
      req.destroy();
      reject(new Error(`${symbol} 請求逾時`));
    });
    req.end();
  });
}

/** Fetch multiple symbols in parallel. Returns only successful results. */
function fetchQuotes(symbols) {
  if (!symbols || symbols.length === 0) return Promise.resolve([]);
  const unique = [...new Set(symbols)];
  return Promise.all(unique.map((s) => fetchSingleQuote(s).catch(() => null)))
    .then((results) => results.filter(Boolean));
}

// ── Formatting ────────────────────────────────────────────────────────────────

function currencyPrefix(currency) {
  if (currency === 'TWD') return 'NT$';
  if (currency === 'USD') return '$';
  return (currency || '') + ' ';
}

function formatQuote(q) {
  const name = q.shortName || q.longName || q.symbol;
  const cur = currencyPrefix(q.currency);
  const price = q.regularMarketPrice != null ? q.regularMarketPrice.toFixed(2) : 'N/A';
  const pct = q.regularMarketChangePercent != null ? q.regularMarketChangePercent.toFixed(2) : '0.00';
  const chg = q.regularMarketChange != null ? q.regularMarketChange.toFixed(2) : '0.00';
  const dayH = q.regularMarketDayHigh != null ? q.regularMarketDayHigh.toFixed(2) : 'N/A';
  const dayL = q.regularMarketDayLow != null ? q.regularMarketDayLow.toFixed(2) : 'N/A';
  const wkH = q.fiftyTwoWeekHigh != null ? q.fiftyTwoWeekHigh.toFixed(2) : 'N/A';
  const wkL = q.fiftyTwoWeekLow != null ? q.fiftyTwoWeekLow.toFixed(2) : 'N/A';

  const arrow = parseFloat(pct) >= 0 ? '📈' : '📉';
  const sign = parseFloat(chg) >= 0 ? '+' : '';

  return (
    `${arrow} ${q.symbol}（${name}）\n` +
    `價格：${cur}${price}（${sign}${chg} / ${sign}${pct}%）\n` +
    `今日區間：${cur}${dayL} / ${cur}${dayH}\n` +
    `52週高低：${cur}${wkL} / ${cur}${wkH}`
  );
}

/**
 * Build a full market summary string for a list of quotes.
 * Indices appear first, then watchlist stocks.
 */
function formatMarketSummary(quotes, title) {
  if (!quotes || quotes.length === 0) return `${title}\n\n（無法取得資料）`;
  const lines = quotes.map(formatQuote);
  return `${title}\n\n${lines.join('\n\n')}`;
}

// ── Scheduled stock checks (Taipei time) ───────────────────────────────────────

function getTaipeiHour() {
  return parseInt(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei', hour: 'numeric', hour12: false }),
    10
  );
}

function getTaipeiMinute() {
  return parseInt(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei', minute: '2-digit' }),
    10
  );
}

function isTaipeiWeekend() {
  const day = new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' });
  return day === 'Sat' || day === 'Sun';
}

/** Milliseconds until next :00 or :30 in Taipei (so we run at 13:30 for TW close). */
function msUntilNextTaipeiHalfHour() {
  const m = getTaipeiMinute();
  const deltaMin = m < 30 ? 30 - m : 60 - m;
  return deltaMin * 60 * 1000;
}

async function runStockPreMarket(market) {
  const watchlist = market === 'TW' ? getTWWatchlist() : getUSWatchlist();
  const indices = market === 'TW' ? TW_INDICES : US_INDICES;
  const symbols = [...indices, ...watchlist];
  const label = market === 'TW' ? '台股盤前' : '美股盤前';
  console.log(`[股票] ${label} 報告...`);
  try {
    const quotes = await fetchQuotes(symbols);
    if (quotes.length === 0) return;
    const title = `📊 ${label}分析（${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}）`;
    await sendMessage(ALLOWED_CHAT_ID, formatMarketSummary(quotes, title));
  } catch (e) {
    console.error(`[股票] ${label} 失敗:`, e.message);
  }
}

async function runStockClose(market) {
  const watchlist = market === 'TW' ? getTWWatchlist() : getUSWatchlist();
  const indices = market === 'TW' ? TW_INDICES : US_INDICES;
  const symbols = [...indices, ...watchlist];
  const label = market === 'TW' ? '台股收盤' : '美股收盤';
  console.log(`[股票] ${label} 報告...`);
  try {
    const quotes = await fetchQuotes(symbols);
    if (quotes.length === 0) return;
    const title = `🏁 ${label}總結（${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}）`;
    await sendMessage(ALLOWED_CHAT_ID, formatMarketSummary(quotes, title));
  } catch (e) {
    console.error(`[股票] ${label} 失敗:`, e.message);
  }
  if (market === 'TW' && config.SPREADSHEET_ID && config.GOOGLE_SHEETS_CREDENTIALS) {
    const sheets = require('./sheets');
    sheets.updatePricesInSheet().catch((e) => console.error('[股票] Sheet 市價更新失敗:', e.message));
  }
}

async function runStockIntradayCheck(market) {
  const watchlist = market === 'TW' ? getTWWatchlist() : getUSWatchlist();
  const indices = market === 'TW' ? TW_INDICES : US_INDICES;
  if (watchlist.length === 0) return;
  const symbols = [...indices, ...watchlist];
  try {
    const quotes = await fetchQuotes(symbols);
    const movers = quotes.filter((q) => {
      if (indices.includes(q.symbol)) return false;
      const pct = q.openChangePct != null ? q.openChangePct : (q.regularMarketChangePercent || 0);
      return Math.abs(pct) >= 1.0;
    });
    if (movers.length === 0) return;
    const indiceQuotes = quotes.filter((q) => indices.includes(q.symbol));
    const label = market === 'TW' ? '台股' : '美股';
    const timeStr = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit' });
    let msg = `⚠️ ${label}盤中警示（${timeStr}）\n\n`;
    msg += `以下個股漲跌幅超過 1%：\n\n${movers.map(formatQuote).join('\n\n')}`;
    if (indiceQuotes.length > 0) {
      msg += `\n\n📈 大盤指數：\n${indiceQuotes.map(formatQuote).join('\n\n')}`;
    }
    await sendMessage(ALLOWED_CHAT_ID, msg);
  } catch (e) {
    console.error(`[股票] 盤中檢查失敗:`, e.message);
  }
}

/**
 * Runs every :00 and :30 Taipei time. TW: 08 盤前, 09–12 盤中, 13:30 收盤. US: 21 盤前, 22–03 盤中, 04 收盤.
 */
async function runStockHourlyCheck() {
  const watchlist = getWatchlist();
  if (watchlist.length === 0) return;
  if (isTaipeiWeekend()) return;
  const h = getTaipeiHour();
  const min = getTaipeiMinute();
  if (h === 8) {
    await runStockPreMarket('TW').catch((e) => console.error('[股票] TW盤前失敗:', e.message));
  } else if (h >= 9 && h <= 12) {
    await runStockIntradayCheck('TW').catch((e) => console.error('[股票] TW盤中失敗:', e.message));
  } else if (h === 13 && min === 30) {
    await runStockClose('TW').catch((e) => console.error('[股票] TW收盤失敗:', e.message));
  }
  if (h === 21) {
    await runStockPreMarket('US').catch((e) => console.error('[股票] US盤前失敗:', e.message));
  } else if (h >= 22 || h <= 3) {
    await runStockIntradayCheck('US').catch((e) => console.error('[股票] US盤中失敗:', e.message));
  } else if (h === 4) {
    await runStockClose('US').catch((e) => console.error('[股票] US收盤失敗:', e.message));
  }
}

function scheduleStockChecks() {
  if (stockCheckTimer) clearTimeout(stockCheckTimer);
  const ms = msUntilNextTaipeiHalfHour();
  stockCheckTimer = setTimeout(async () => {
    await runStockHourlyCheck().catch((e) => console.error('[股票] 每小時檢查錯誤:', e.message));
    scheduleStockChecks();
  }, ms);
  const nextTime = new Date(Date.now() + ms);
  console.log(`[股票] 下次檢查：${nextTime.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`);
}

module.exports = {
  getWatchlist,
  saveWatchlist,
  addToWatchlist,
  removeFromWatchlist,
  normalizeSymbol,
  isTWSymbol,
  getTWWatchlist,
  getUSWatchlist,
  fetchQuotes,
  formatQuote,
  formatMarketSummary,
  TW_INDICES,
  US_INDICES,
  WATCHLIST_FILE,
  runStockHourlyCheck,
  scheduleStockChecks,
};
