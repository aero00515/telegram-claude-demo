'use strict';

const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const config = require('./config');
const stock = require('./stock');

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

// ── JWT (Service Account) ───────────────────────────────────────────────────

function base64urlEncode(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function createServiceAccountJwt(credentials) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: credentials.client_email,
    sub: credentials.client_email,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
    scope: SHEETS_SCOPE,
  };
  const headerB64 = base64urlEncode(JSON.stringify(header));
  const payloadB64 = base64urlEncode(JSON.stringify(payload));
  const signatureInput = `${headerB64}.${payloadB64}`;
  const privateKey = (credentials.private_key || '').replace(/\\n/g, '\n');
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(signatureInput);
  const sig = sign.sign(privateKey, 'base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${signatureInput}.${sig}`;
}

function getAccessToken(credentialsPath) {
  const raw = fs.readFileSync(credentialsPath, 'utf8');
  const credentials = JSON.parse(raw);
  const jwt = createServiceAccountJwt(credentials);
  return new Promise((resolve, reject) => {
    const body = `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`;
    const req = https.request(
      TOKEN_URL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.access_token) return resolve(parsed.access_token);
            reject(new Error(parsed.error_description || parsed.error || data));
          } catch (e) {
            reject(new Error('Token response parse failed: ' + data.slice(0, 200)));
          }
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error('Token request timeout'));
    });
    req.end(body);
  });
}

// ── Sheets API (values) ──────────────────────────────────────────────────────

function sheetsRequest(method, path, accessToken, body) {
  const url = new URL(path, SHEETS_BASE + '/');
  const pathWithSearch = url.pathname.slice(1) + url.search;
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: url.hostname,
      path: '/' + pathWithSearch,
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    };
    if (body) {
      const str = typeof body === 'string' ? body : JSON.stringify(body);
      opts.headers['Content-Length'] = Buffer.byteLength(str);
    }
    const req = https.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(data ? JSON.parse(data) : {});
          } catch {
            resolve(data);
          }
        } else {
          reject(new Error(`Sheets API ${res.statusCode}: ${data.slice(0, 300)}`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(20000, () => {
      req.destroy();
      reject(new Error('Sheets API timeout'));
    });
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

function readValues(spreadsheetId, range, accessToken) {
  const rangeEnc = encodeURIComponent(range);
  return sheetsRequest('GET', `${spreadsheetId}/values/${rangeEnc}`, accessToken).then((res) => res.values || []);
}

function writeValues(spreadsheetId, range, values, accessToken) {
  const rangeEnc = encodeURIComponent(range);
  const body = { values, valueInputOption: 'USER_ENTERED' };
  return sheetsRequest('PUT', `${spreadsheetId}/values/${rangeEnc}?valueInputOption=USER_ENTERED`, accessToken, body);
}

// ── Update prices (symbol column → price column) ─────────────────────────────

function normalizeSymbol(symbol) {
  const s = String(symbol).toUpperCase().trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) return s + '.TW';
  return s;
}

/**
 * Read symbol column from sheet, fetch quotes, write price column.
 * Uses config: SPREADSHEET_ID, SHEET_NAME, STOCK_SYMBOL_COLUMN, STOCK_PRICE_COLUMN.
 * Symbol column is read from row 2 onward (row 1 = header). Empty cells skipped.
 */
async function updatePricesInSheet() {
  const credentialsPath = config.GOOGLE_SHEETS_CREDENTIALS;
  const spreadsheetId = config.SPREADSHEET_ID;
  const sheetName = config.SHEET_NAME;
  const symbolCol = config.STOCK_SYMBOL_COLUMN;
  const priceCol = config.STOCK_PRICE_COLUMN;

  if (!credentialsPath || !spreadsheetId) {
    throw new Error('GOOGLE_SHEETS_CREDENTIALS and SPREADSHEET_ID required');
  }
  if (!fs.existsSync(credentialsPath)) {
    throw new Error('GOOGLE_SHEETS_CREDENTIALS file not found: ' + credentialsPath);
  }

  const accessToken = await getAccessToken(credentialsPath);
  const readRange = `${sheetName}!${symbolCol}2:${symbolCol}1000`;
  const rows = await readValues(spreadsheetId, readRange, accessToken);
  const rowSymbols = rows.map((row) => {
    const cell = (row && row[0] != null ? String(row[0]).trim() : '') || '';
    return normalizeSymbol(cell);
  });
  const uniqueSymbols = [...new Set(rowSymbols.filter((s) => s))];
  if (uniqueSymbols.length === 0) {
    console.log('[sheets] No symbols in column ' + symbolCol + ', skip update');
    return;
  }

  const quotes = await stock.fetchQuotes(uniqueSymbols);
  const priceBySymbol = new Map(quotes.map((q) => [q.symbol, q.regularMarketPrice]));
  const values = rowSymbols.map((sym) => {
    if (!sym) return [''];
    const price = priceBySymbol.get(sym);
    if (price != null && !Number.isNaN(price)) return [price];
    return [''];
  });

  const startRow = 2;
  const endRow = startRow + values.length - 1;
  const writeRange = `${sheetName}!${priceCol}${startRow}:${priceCol}${endRow}`;
  await writeValues(spreadsheetId, writeRange, values, accessToken);
  const updatedCount = values.filter((v) => v[0] !== '').length;
  console.log('[sheets] Updated ' + updatedCount + ' prices in ' + writeRange);
}

module.exports = {
  getAccessToken,
  readValues,
  writeValues,
  updatePricesInSheet,
};
