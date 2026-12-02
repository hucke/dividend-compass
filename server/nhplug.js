import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { searchStocks } from './scraper.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const TOKEN_CACHE_FILE = path.join(DATA_DIR, 'nhplug_token.json');

const BASE_URLS = {
  live: 'https://api.nhplug.com:8443',
  mock: 'https://moapi.nhplug.com:8443'
};

// 🔒 조회 전용(Read-Only) 화이트리스트: 계좌 및 잔고 조회 API만 허용, 주문/거래/이체 원천 차단
const ALLOWED_READ_ONLY_PATHS = new Set([
  '/n2/acctinfo',
  '/krstock/inquiry/v1/balance',
  '/gbstock/inquiry/v1/balance'
]);

const BLOCKED_TRADE_PATTERN =
  /\/(order|ord|buy|sell|cxl|cancel|modify|amend|trade|trd|transfer|withdraw|deposit|loan|credit)/i;

const ACCT_TYPES = {
  '01': { env: 'live', desc: '운영 (일반)' },
  '02': { env: 'live', desc: '운영 (주문대리인)' },
  '03': { env: 'mock', desc: '모의투자' }
};

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) || {};
    }
  } catch (e) {
    console.warn('NHPLUG config read error:', e.message);
  }
  return {};
}

export function getNhPlugCredentials() {
  const envKey = (process.env.NHPLUG_APP_KEY || '').trim();
  const envSecret = (process.env.NHPLUG_APP_SECRET || '').trim();
  const envMode = (process.env.NHPLUG_ENV || '').trim().toLowerCase() === 'mock' ? 'mock' : 'live';

  if (envKey && envSecret) {
    return { appKey: envKey, appSecret: envSecret, env: envMode, source: 'env' };
  }

  const cfg = readConfig();
  const appKey = (cfg.nhplugAppKey || '').trim();
  const appSecret = (cfg.nhplugAppSecret || '').trim();
  const env = cfg.nhplugEnv === 'mock' ? 'mock' : 'live';

  return { appKey, appSecret, env, source: 'config' };
}

export function saveNhPlugCredentials({ appKey, appSecret, env = 'live' }) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const cfg = readConfig();
  cfg.nhplugAppKey = (appKey || '').trim();
  cfg.nhplugAppSecret = (appSecret || '').trim();
  cfg.nhplugEnv = env === 'mock' ? 'mock' : 'live';
  cfg.updatedAt = new Date().toISOString();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
  clearNhTokenCache();
  return { configured: Boolean(cfg.nhplugAppKey && cfg.nhplugAppSecret), env: cfg.nhplugEnv };
}

export function deleteNhPlugCredentials() {
  const cfg = readConfig();
  delete cfg.nhplugAppKey;
  delete cfg.nhplugAppSecret;
  delete cfg.nhplugEnv;
  cfg.updatedAt = new Date().toISOString();
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
  clearNhTokenCache();
}

function getScopeHash(appKey, baseUrl) {
  return crypto.createHash('sha256').update(`${appKey}|${baseUrl}`).digest('hex').slice(0, 12);
}

export function clearNhTokenCache() {
  try {
    if (fs.existsSync(TOKEN_CACHE_FILE)) {
      fs.unlinkSync(TOKEN_CACHE_FILE);
    }
  } catch {}
}

function readTokenCache(scope) {
  try {
    if (!fs.existsSync(TOKEN_CACHE_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(TOKEN_CACHE_FILE, 'utf-8'));
    if (data && data.scope === scope && data.token && data.exp > Date.now() + 30_000) {
      return data.token;
    }
  } catch {}
  return null;
}

function writeTokenCache(scope, token, expiresInSec = 86400) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(
      TOKEN_CACHE_FILE,
      JSON.stringify({
        scope,
        token,
        exp: Date.now() + Number(expiresInSec || 86400) * 1000
      }),
      'utf-8'
    );
  } catch {}
}

/**
 * NH PLUG OAuth2 토큰 발급 (24시간 캐시 재사용)
 */
async function getNhToken(force = false) {
  const { appKey, appSecret, env } = getNhPlugCredentials();
  if (!appKey || !appSecret) {
    throw new Error('나무증권(NH PLUG) App Key와 App Secret을 먼저 설정해주세요.');
  }
  const baseUrl = BASE_URLS[env] || BASE_URLS.live;
  const scope = getScopeHash(appKey, baseUrl);

  if (!force) {
    const cached = readTokenCache(scope);
    if (cached) return { token: cached, baseUrl, env };
  }

  const res = await axios.post(
    `${baseUrl}/oauth2/token`,
    null,
    {
      params: {
        appkey: appKey,
        appsecretkey: appSecret,
        grant_type: 'client_credentials',
        scope: 'oob'
      },
      headers: {
        'content-type': 'application/x-www-form-urlencoded'
      },
      timeout: 10000
    }
  );

  const token = res.data?.access_token;
  if (!token) {
    const msg = res.data?.error_description || res.data?.rsp_msg || '토큰 발급 응답에 access_token이 없습니다.';
    throw new Error(`나무증권 토큰 발급 실패: ${msg}`);
  }

  writeTokenCache(scope, token, res.data?.expires_in || 86400);
  return { token, baseUrl, env };
}

/**
 * NH PLUG 공용 REST 호출 (조회 전용 화이트리스트 가드 적용, 401 시 1회 토큰 재발급)
 */
async function callNhPlug(apiPath, input0 = {}) {
  const normalizedPath = String(apiPath || '').trim();
  if (BLOCKED_TRADE_PATTERN.test(normalizedPath) || !ALLOWED_READ_ONLY_PATHS.has(normalizedPath)) {
    throw new Error(
      `보안 제한: 조회 전용(Read-Only) 모드이므로 거래 및 미허용 API(${normalizedPath})는 호출할 수 없습니다.`
    );
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const { token, baseUrl } = await getNhToken(attempt === 1);
    try {
      const res = await axios.post(
        `${baseUrl}${apiPath}`,
        { Input_0: input0 },
        {
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json; charset=UTF-8'
          },
          timeout: 10000
        }
      );
      return res.data;
    } catch (err) {
      const status = err.response?.status;
      const bodyText = JSON.stringify(err.response?.data || {});
      if (attempt === 0 && (status === 401 || /유효하지\s*않은\s*token/i.test(bodyText))) {
        clearNhTokenCache();
        continue;
      }
      const msg =
        err.response?.data?.rsp_msg ||
        err.response?.data?.error_description ||
        err.response?.data?.error ||
        err.message;
      throw new Error(`나무증권 API 호출 실패 (${apiPath}): ${msg}`);
    }
  }
}

/**
 * 계좌 목록 조회 (POST /n2/acctinfo)
 */
export async function listNhAccounts() {
  const { env } = getNhPlugCredentials();
  const data = await callNhPlug('/n2/acctinfo', {});
  const list = Array.isArray(data?.Output_0) ? data.Output_0 : [];

  return list.map((a) => {
    const code = (a.acct_type || '').trim();
    const info = ACCT_TYPES[code] || { env: 'unknown', desc: `기타 (${code || '미지정'})` };
    return {
      acctNo: a.acct_no || '',
      acctType: code,
      env: info.env,
      desc: info.desc,
      usable: info.env === 'unknown' || info.env === env
    };
  });
}

/**
 * 국내주식 잔고 조회 (POST /krstock/inquiry/v1/balance)
 */
export async function fetchNhKrBalance(acctNo) {
  const data = await callNhPlug('/krstock/inquiry/v1/balance', {
    act_no: acctNo,
    bnc_bse_cd: '5',
    ltg_aot_dit_cd: '9',
    aet_bse: '2',
    qut_dit_cd: 'UNT',
    aly_qut_cd: '1' // 필수: 1=정규장, 2=전체장
  });

  const o0 = data?.Output_0 || {};
  const list = Array.isArray(data?.Output_1) ? data.Output_1 : [];

  const items = list
    .map((row) => {
      const rawCode = String(row.iem_cd || '').trim().replace(/^A/, '');
      const qty = Math.round(Number(row.itg_bnc_qty || row.rsdl_qty || 0));
      const purchasePrice = Number(row.phs_pr || 0) || undefined;
      const currentPrice = Number(row.now_pr || 0);
      const evalAmount = Number(row.eal_amt || 0);
      const returnRate = Number(row.pft_rt || 0);
      return {
        code: rawCode,
        name: String(row.iem_nm || rawCode).trim(),
        quantity: qty,
        purchasePrice,
        currentPrice,
        evalAmount,
        returnRate,
        includedInCalendar: true
      };
    })
    .filter((i) => i.code && i.quantity > 0);

  return {
    market: 'KR',
    summary: {
      deposit: Number(o0.dca || 0),
      d2Deposit: Number(o0.nxt2_dd_dca || 0),
      totalAsset: Number(o0.tot_aet_amt || 0),
      totalEval: Number(o0.tot_eal_amt || 0)
    },
    rspMsg: data?.rsp_msg || '',
    items
  };
}

/**
 * 해외주식(미국) 잔고 조회 (POST /gbstock/inquiry/v1/balance)
 */
export async function fetchNhUsBalance(acctNo) {
  const data = await callNhPlug('/gbstock/inquiry/v1/balance', {
    act_no: acctNo,
    qut_iqr_dit_cd: '9',
    fc_sec_trd_nat_cd: '200', // 200: 미국
    cur_cd: 'USD',
    xns_dit_cd: '1'
  });

  const o0 = data?.Output_0 || {};
  const list = Array.isArray(data?.Output_1) ? data.Output_1 : [];

  const rawItems = list
    .map((row) => {
      const ticker = String(row.iem_cd || '').trim().toUpperCase();
      const qty = Number(row.cns_bse_bnc_qty || 0);
      const purchasePrice = Number(row.fc_avg_phs_pr || row.fc_phs_uit_pr || 0) || undefined;
      const currentPrice = Number(row.fc_sec_end_pr || 0);
      const evalAmount = Number(row.fc_eal_amt || 0);
      const returnRate = Number(row.eal_pft_rt || row.eal_pft_rt1 || 0);
      return {
        ticker,
        name: String(row.iem_nm || ticker).trim(),
        quantity: qty,
        purchasePrice,
        currentPrice,
        evalAmount,
        returnRate,
        includedInCalendar: true
      };
    })
    .filter((i) => i.ticker && i.quantity > 0);

  // 앱 내부 네이버/야후 로이터 코드(예: SCHD.K, AAPL.O)로 매핑 시도
  const resolvedItems = await Promise.all(
    rawItems.map(async (item) => {
      let mappedCode = item.ticker;
      try {
        const searchRes = await searchStocks(item.ticker, 'US');
        const exact = searchRes.find(
          (s) => (s.ticker || s.code.split('.')[0]).toUpperCase() === item.ticker
        );
        if (exact?.code) {
          mappedCode = exact.code;
        }
      } catch {}
      return {
        code: mappedCode,
        name: item.name,
        quantity: item.quantity,
        purchasePrice: item.purchasePrice,
        currentPrice: item.currentPrice,
        evalAmount: item.evalAmount,
        returnRate: item.returnRate,
        includedInCalendar: true
      };
    })
  );

  return {
    market: 'US',
    summary: {
      deposit: Number(o0.fc_dca || 0),
      krwDeposit: Number(o0.krw_dca || 0),
      totalAsset: Number(o0.fc_aet_amt || 0),
      totalEval: Number(o0.fc_eal_amt || 0)
    },
    rspMsg: data?.rsp_msg || '',
    items: resolvedItems
  };
}
