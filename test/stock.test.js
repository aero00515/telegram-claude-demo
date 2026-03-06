'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const stock = require('../src/stock');

function testNormalizeSymbol() {
  if (stock.normalizeSymbol('2330') !== '2330.TW') throw new Error('2330 should become 2330.TW');
  if (stock.normalizeSymbol('aapl') !== 'AAPL') throw new Error('aapl should become AAPL');
  if (stock.normalizeSymbol('  ^GSPC  ') !== '^GSPC') throw new Error('trim and preserve ^GSPC');
}

function testFormatQuote() {
  const q = {
    symbol: 'AAPL',
    shortName: 'Apple',
    currency: 'USD',
    regularMarketPrice: 175.5,
    regularMarketChange: 2.5,
    regularMarketChangePercent: 1.44,
    regularMarketDayHigh: 176,
    regularMarketDayLow: 174,
    fiftyTwoWeekHigh: 200,
    fiftyTwoWeekLow: 150,
  };
  const out = stock.formatQuote(q);
  if (!out.includes('AAPL') || !out.includes('Apple') || !out.includes('175.50') || !out.includes('1.44')) {
    throw new Error('formatQuote mismatch: ' + out.slice(0, 80));
  }
}

function testFormatMarketSummary() {
  const quotes = [];
  const out = stock.formatMarketSummary(quotes, 'Test Title');
  if (!out.includes('Test Title') || !out.includes('無法取得資料')) {
    throw new Error('formatMarketSummary empty mismatch: ' + out);
  }
  const one = [
    { symbol: 'X', shortName: 'X', currency: 'USD', regularMarketPrice: 1, regularMarketChange: 0, regularMarketChangePercent: 0, regularMarketDayHigh: 1, regularMarketDayLow: 1, fiftyTwoWeekHigh: 1, fiftyTwoWeekLow: 1 },
  ];
  const out2 = stock.formatMarketSummary(one, 'One');
  if (!out2.includes('One') || !out2.includes('X')) throw new Error('formatMarketSummary one quote: ' + out2);
}

function testIsTWSymbol() {
  if (!stock.isTWSymbol('2330.TW')) throw new Error('2330.TW is TW');
  if (!stock.isTWSymbol('123.TWO')) throw new Error('123.TWO is TW');
  if (stock.isTWSymbol('AAPL')) throw new Error('AAPL is not TW');
}

testNormalizeSymbol();
testFormatQuote();
testFormatMarketSummary();
testIsTWSymbol();
console.log('stock.test.js: all passed');
