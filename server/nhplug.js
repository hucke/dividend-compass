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
  '/gbstock/inquiry/v1/balance',
  '/common/inquiry/v1/totalTransaction',
  '/common/inquiry/v1/dailyTradingPnl',
  '/common/inquiry/v1/tradingPnl',
  '/common/inquiry/v1/periodPnl',
  '/common/inquiry/v1/periodPnlDetail'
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

function writeConfig(cfg) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  cfg.updatedAt = new Date().toISOString();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

function maskKey(appKey) {
  const k = String(appKey || '').trim();
  if (!k) return '';
  if (k.length <= 8) return `${k.slice(0, 2)}****`;
  return `${k.slice(0, 4)}****${k.slice(-4)}`;
}

function loadRawNhProfiles() {
  const cfg = readConfig();
  const profiles = [];

  if (Array.isArray(cfg.nhplugProfiles)) {
    for (const p of cfg.nhplugProfiles) {
      if (p && p.id && p.appKey && p.appSecret) {
        profiles.push({
          id: String(p.id),
          label: String(p.label || '나무증권 키').trim(),
          appKey: String(p.appKey).trim(),
          appSecret: String(p.appSecret).trim(),
          env: p.env === 'mock' ? 'mock' : 'live',
          source: 'config',
          createdAt: p.createdAt || '',
          updatedAt: p.updatedAt || ''
        });
      }
    }
  }

  const legacyKey = (cfg.nhplugAppKey || '').trim();
  const legacySecret = (cfg.nhplugAppSecret || '').trim();
  if (legacyKey && legacySecret && !profiles.some((p) => p.appKey === legacyKey)) {
    profiles.unshift({
      id: 'nhplug-legacy',
      label: '나무증권 기본 키',
      appKey: legacyKey,
      appSecret: legacySecret,
      env: cfg.nhplugEnv === 'mock' ? 'mock' : 'live',
      source: 'config',
      createdAt: cfg.updatedAt || '',
      updatedAt: cfg.updatedAt || ''
    });
  }

  const envKey = (process.env.NHPLUG_APP_KEY || '').trim();
  const envSecret = (process.env.NHPLUG_APP_SECRET || '').trim();
  const envMode = (process.env.NHPLUG_ENV || '').trim().toLowerCase() === 'mock' ? 'mock' : 'live';
  if (envKey && envSecret && !profiles.some((p) => p.appKey === envKey)) {
    profiles.unshift({
      id: 'nhplug-env',
      label: '나무증권 환경변수(.env)',
      appKey: envKey,
      appSecret: envSecret,
      env: envMode,
      source: 'env',
      createdAt: '',
      updatedAt: ''
    });
  }

  return profiles;
}

export function listNhPlugProfiles() {
  return loadRawNhProfiles().map((p) => ({
    id: p.id,
    label: p.label,
    env: p.env,
    maskedKey: maskKey(p.appKey),
    source: p.source
  }));
}

export function getNhPlugCredentials(profileId) {
  const profiles = loadRawNhProfiles();
  if (profiles.length === 0) {
    return { id: '', label: '', appKey: '', appSecret: '', env: 'live', source: 'config' };
  }
  if (profileId) {
    const found = profiles.find((p) => p.id === String(profileId));
    if (found) return found;
  }
  return profiles[0];
}

export function saveNhPlugProfile({ id, label, appKey, appSecret, env = 'live' }) {
  const cfg = readConfig();
  let list = Array.isArray(cfg.nhplugProfiles) ? [...cfg.nhplugProfiles] : [];

  if (cfg.nhplugAppKey && cfg.nhplugAppSecret) {
    if (!list.some((p) => p.appKey === cfg.nhplugAppKey)) {
      list.unshift({
        id: 'nhplug-legacy',
        label: '나무증권 기본 키',
        appKey: cfg.nhplugAppKey.trim(),
        appSecret: cfg.nhplugAppSecret.trim(),
        env: cfg.nhplugEnv === 'mock' ? 'mock' : 'live',
        createdAt: cfg.updatedAt || new Date().toISOString(),
        updatedAt: cfg.updatedAt || new Date().toISOString()
      });
    }
    delete cfg.nhplugAppKey;
    delete cfg.nhplugAppSecret;
    delete cfg.nhplugEnv;
  }

  const cleanKey = (appKey || '').trim();
  const cleanSecret = (appSecret || '').trim();
  const cleanEnv = env === 'mock' ? 'mock' : 'live';
  const now = new Date().toISOString();

  let savedProfile;
  if (id && list.some((p) => p.id === id)) {
    list = list.map((p) => {
      if (p.id !== id) return p;
      const oldScope = getScopeHash(p.appKey, BASE_URLS[p.env] || BASE_URLS.live);
      clearNhTokenCache(oldScope);
      savedProfile = {
        ...p,
        label: (label || '').trim() || p.label || '나무증권 키',
        appKey: cleanKey || p.appKey,
        appSecret: cleanSecret || p.appSecret,
        env: cleanEnv,
        updatedAt: now
      };
      return savedProfile;
    });
  } else {
    if (!cleanKey || !cleanSecret) {
      throw new Error('App Key와 App Secret을 모두 입력하세요.');
    }
    const newId = `nhplug-${Date.now()}`;
    savedProfile = {
      id: newId,
      label: (label || '').trim() || `나무증권 키 ${list.length + 1}`,
      appKey: cleanKey,
      appSecret: cleanSecret,
      env: cleanEnv,
      createdAt: now,
      updatedAt: now
    };
    list.push(savedProfile);
  }

  cfg.nhplugProfiles = list;
  writeConfig(cfg);
  clearNhTokenCache(getScopeHash(savedProfile.appKey, BASE_URLS[savedProfile.env] || BASE_URLS.live));

  return {
    configured: list.length > 0,
    env: savedProfile.env,
    profile: {
      id: savedProfile.id,
      label: savedProfile.label,
      env: savedProfile.env,
      maskedKey: maskKey(savedProfile.appKey),
      source: 'config'
    },
    profiles: listNhPlugProfiles()
  };
}

export function deleteNhPlugProfile(profileId) {
  const cfg = readConfig();
  const list = Array.isArray(cfg.nhplugProfiles) ? [...cfg.nhplugProfiles] : [];

  if (!profileId) {
    delete cfg.nhplugAppKey;
    delete cfg.nhplugAppSecret;
    delete cfg.nhplugEnv;
    cfg.nhplugProfiles = [];
    writeConfig(cfg);
    clearNhTokenCache();
    return listNhPlugProfiles();
  }

  if (profileId === 'nhplug-legacy') {
    delete cfg.nhplugAppKey;
    delete cfg.nhplugAppSecret;
    delete cfg.nhplugEnv;
  }

  const target = list.find((p) => p.id === profileId);
  if (target) {
    clearNhTokenCache(getScopeHash(target.appKey, BASE_URLS[target.env] || BASE_URLS.live));
  }

  cfg.nhplugProfiles = list.filter((p) => p.id !== profileId);
  writeConfig(cfg);
  return listNhPlugProfiles();
}

export function saveNhPlugCredentials({ id, label, appKey, appSecret, env = 'live' }) {
  return saveNhPlugProfile({ id, label, appKey, appSecret, env });
}

export function deleteNhPlugCredentials(profileId) {
  return deleteNhPlugProfile(profileId);
}

function getScopeHash(appKey, baseUrl) {
  return crypto.createHash('sha256').update(`${appKey}|${baseUrl}`).digest('hex').slice(0, 12);
}

function readAllNhTokenCache() {
  try {
    if (!fs.existsSync(TOKEN_CACHE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(TOKEN_CACHE_FILE, 'utf-8'));
    if (parsed && typeof parsed.scope === 'string' && parsed.token) {
      return { [parsed.scope]: { token: parsed.token, exp: parsed.exp } };
    }
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function clearNhTokenCache(scope) {
  try {
    if (!scope) {
      if (fs.existsSync(TOKEN_CACHE_FILE)) {
        fs.unlinkSync(TOKEN_CACHE_FILE);
      }
      return;
    }
    const all = readAllNhTokenCache();
    if (all[scope]) {
      delete all[scope];
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(TOKEN_CACHE_FILE, JSON.stringify(all, null, 2), 'utf-8');
    }
  } catch {}
}

function readTokenCache(scope) {
  const all = readAllNhTokenCache();
  const entry = all[scope];
  if (entry && entry.token && entry.exp > Date.now() + 30_000) {
    return entry.token;
  }
  return null;
}

function writeTokenCache(scope, token, expiresInSec = 86400) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const all = readAllNhTokenCache();
    all[scope] = {
      token,
      exp: Date.now() + Number(expiresInSec || 86400) * 1000
    };
    fs.writeFileSync(TOKEN_CACHE_FILE, JSON.stringify(all, null, 2), 'utf-8');
  } catch {}
}

/**
 * NH PLUG OAuth2 토큰 발급 (프로필별 24시간 캐시 재사용)
 */
async function getNhToken(force = false, profileId) {
  const { appKey, appSecret, env } = getNhPlugCredentials(profileId);
  if (!appKey || !appSecret) {
    throw new Error('나무증권(NH PLUG) App Key와 App Secret을 먼저 설정해주세요.');
  }
  const baseUrl = BASE_URLS[env] || BASE_URLS.live;
  const scope = getScopeHash(appKey, baseUrl);

  if (!force) {
    const cached = readTokenCache(scope);
    if (cached) return { token: cached, baseUrl, env, scope };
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
  return { token, baseUrl, env, scope };
}

/**
 * NH PLUG 공용 REST 호출 (조회 전용 화이트리스트 가드 적용, 401 시 1회 토큰 재발급)
 */
async function callNhPlugRaw(apiPath, input0 = {}, profileId, extraHeaders = {}) {
  const normalizedPath = String(apiPath || '').trim();
  if (BLOCKED_TRADE_PATTERN.test(normalizedPath) || !ALLOWED_READ_ONLY_PATHS.has(normalizedPath)) {
    throw new Error(
      `보안 제한: 조회 전용(Read-Only) 모드이므로 거래 및 미허용 API(${normalizedPath})는 호출할 수 없습니다.`
    );
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const { token, baseUrl, scope } = await getNhToken(attempt === 1, profileId);
    try {
      const res = await axios.post(
        `${baseUrl}${apiPath}`,
        { Input_0: input0 },
        {
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json; charset=UTF-8',
            ...extraHeaders
          },
          timeout: 12000
        }
      );
      return { data: res.data, headers: res.headers || {} };
    } catch (err) {
      const status = err.response?.status;
      const bodyText = JSON.stringify(err.response?.data || {});
      if (attempt === 0 && (status === 401 || /유효하지\s*않은\s*token/i.test(bodyText))) {
        clearNhTokenCache(scope);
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

async function callNhPlug(apiPath, input0 = {}, profileId) {
  const { data } = await callNhPlugRaw(apiPath, input0, profileId);
  return data;
}

/**
 * 계좌 목록 조회 (POST /n2/acctinfo)
 */
export async function listNhAccounts(profileId) {
  const { env } = getNhPlugCredentials(profileId);
  const data = await callNhPlug('/n2/acctinfo', {}, profileId);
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

/**
 * 나무증권(NH PLUG) OpenAPI 연결 테스트 (토큰 강제 재발급 + 계좌 목록 조회)
 */
export async function testNhPlugConnection(profileId) {
  const startedAt = Date.now();
  const cred = getNhPlugCredentials(profileId);
  if (!cred.appKey || !cred.appSecret) {
    throw new Error('등록된 나무증권(NH PLUG) App Key / App Secret이 없습니다.');
  }
  const baseUrl = BASE_URLS[cred.env] || BASE_URLS.live;
  clearNhTokenCache(getScopeHash(cred.appKey, baseUrl));
  await getNhToken(true, cred.id);
  const accounts = await listNhAccounts(cred.id);
  return {
    ok: true,
    profileId: cred.id,
    label: cred.label,
    env: cred.env,
    latencyMs: Date.now() - startedAt,
    accountCount: accounts.length,
    usableCount: accounts.filter((a) => a.usable).length,
    accounts,
    message: `토큰 발급 및 계좌 조회 정상 (총 ${accounts.length}개 계좌)`,
    testedAt: new Date().toISOString()
  };
}

function parseNhNum(val) {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(String(val).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

function sleepNh(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 나무증권(NH PLUG) 연속조회(cts/cts_flag 헤더) 지원 페이지네이션 헬퍼
 */
async function callNhPlugPaged(apiPath, input0 = {}, profileId, maxPages = 25) {
  const rows = [];
  let cts = '';
  let ctsFlag = '';
  let lastRspMsg = '';

  for (let page = 0; page < maxPages; page++) {
    if (page > 0) await sleepNh(260);
    const extraHeaders = cts ? { cts, cts_flag: ctsFlag || 'Y' } : {};
    const { data, headers } = await callNhPlugRaw(apiPath, input0, profileId, extraHeaders);
    lastRspMsg = data?.rsp_msg || lastRspMsg;

    const list = Array.isArray(data?.Output_0) ? data.Output_0 : [];
    rows.push(...list);

    const nextCts = String(headers?.cts || headers?.CTS || '').trim();
    const nextFlag = String(headers?.cts_flag || headers?.['cts-flag'] || '').trim().toUpperCase();
    if (nextFlag === 'Y' && nextCts && nextCts !== cts && list.length > 0) {
      cts = nextCts;
      ctsFlag = nextFlag;
    } else {
      break;
    }
  }

  return { rows, rspMsg: lastRspMsg };
}

/**
 * 나무증권(NH PLUG) 기간별 실현손익 조회
 * 1) /common/inquiry/v1/periodPnl 로 매도가 발생한 주문일자(orr_dt) 목록 수집 (cts 연속조회)
 * 2) 각 매도 일자별 /common/inquiry/v1/periodPnlDetail 호출하여 종목별 확정 실현손익 수집
 */
export async function fetchNhRealizedTrades(
  acctNo,
  { startDate, endDate, market = 'KR', profileId, exchangeRate = 1350 } = {}
) {
  const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const defaultYear = nowKst.getUTCFullYear();
  const cleanStart =
    String(startDate || `${defaultYear}0101`).replace(/[^0-9]/g, '').slice(0, 8) ||
    `${defaultYear}0101`;
  const cleanEnd =
    String(
      endDate ||
        `${defaultYear}${pad(nowKst.getUTCMonth() + 1)}${pad(nowKst.getUTCDate())}`
    )
      .replace(/[^0-9]/g, '')
      .slice(0, 8);

  const isUs = market === 'US';
  const natCd = isUs ? '200' : '000';
  const curCd = isUs ? 'USD' : 'KRW';

  // 1) 기간손익(일자별) 조회
  const { rows: dailyRows, rspMsg } = await callNhPlugPaged(
    '/common/inquiry/v1/periodPnl',
    {
      act_no: acctNo,
      iem_cd: '',
      iqr_sta_dt: cleanStart,
      iqr_end_dt: cleanEnd,
      bnc_tp_cd: '0',
      dmt_ose_dit_cd: isUs ? '2' : '1',
      iqr_dit: '1',
      fc_sec_trd_nat_cd: natCd,
      cur_cd: isUs ? 'USD' : '000'
    },
    profileId,
    30
  );

  // 매도 수량이 존재하는 고유 주문일자 추출
  const sellDates = Array.from(
    new Set(
      dailyRows
        .filter((r) => parseNhNum(r.sll_dcp_cns_qty) > 0 && r.orr_dt)
        .map((r) => String(r.orr_dt).replace(/[^0-9]/g, '').slice(0, 8))
        .filter((d) => d.length === 8)
    )
  ).sort();

  const trades = [];

  // 2) 매도 발생 일자별 종목 상세 실현손익 조회
  for (let dIdx = 0; dIdx < sellDates.length; dIdx++) {
    await sleepNh(260);
    const orrDt = sellDates[dIdx];
    const { rows: detailRows } = await callNhPlugPaged(
      '/common/inquiry/v1/periodPnlDetail',
      {
        act_no: acctNo,
        bnc_tp_cd: '0',
        iqr_dit: '1',
        orr_dt: orrDt,
        fc_sec_trd_nat_cd: natCd,
        cur_cd: curCd
      },
      profileId,
      10
    );

    for (let idx = 0; idx < detailRows.length; idx++) {
      const row = detailRows[idx];
      const sideNm = String(row.sby_dit_cd_nm || '').trim();
      // 매도 건만 실현손익 원장에 반영
      if (sideNm && !/매도|SELL/i.test(sideNm)) continue;

      const rawCode = String(row.iem_cd || '').trim().replace(/^A/i, '').toUpperCase();
      const name = String(row.iem_nm || rawCode).trim();
      const qty = Math.abs(parseNhNum(row.dcp_cns_qty));
      if (!rawCode || qty <= 0) continue;

      const sellPrice = Math.abs(parseNhNum(row.sby_uit_pr));
      const sellAmount = Math.abs(parseNhNum(row.fc_sby_cns_amt)) || sellPrice * qty;
      const buyAmount = Math.abs(parseNhNum(row.fc_phs_amt));
      const costBasis = buyAmount > 0 && qty > 0 ? buyAmount / qty : 0;
      const fee = Math.abs(parseNhNum(row.fc_sby_fee)) + Math.abs(parseNhNum(row.fc_phs_fee));
      const tax = Math.abs(parseNhNum(row.fc_sby_trd_tax));
      const sdrXps = Math.abs(parseNhNum(row.sdr_xps));
      const totalExpense = sdrXps > 0 ? sdrXps : fee + tax;
      const realizedPl = parseNhNum(row.rzt_pls_amt);

      if (isUs) {
        const fx = Number(exchangeRate || 1350);
        const gainUsd = Number(realizedPl.toFixed(2));
        const gainKrw = Math.round(gainUsd * fx);

        trades.push({
          date: orrDt,
          time: '',
          dealNo: `${orrDt}-${idx + 1}`,
          code: rawCode,
          name,
          side: 'SELL',
          quantity: qty,
          price: Number(sellPrice.toFixed(4)),
          costBasis: Number(costBasis.toFixed(4)),
          amount: Number(sellAmount.toFixed(2)),
          fee: Number(totalExpense.toFixed(2)),
          fxRate: fx,
          directKrw: gainKrw,
          directUsd: gainUsd,
          currency: 'USD',
          calcSource: 'api'
        });
      } else {
        trades.push({
          date: orrDt,
          time: '',
          dealNo: `${orrDt}-${idx + 1}`,
          code: rawCode,
          name,
          side: 'SELL',
          quantity: qty,
          price: Math.round(sellPrice),
          costBasis: Math.round(costBasis),
          amount: Math.round(sellAmount),
          fee: Math.round(totalExpense),
          feeKrw: Math.round(fee),
          taxKrw: Math.round(tax),
          realizedGainKrw: Math.round(realizedPl),
          currency: 'KRW',
          calcSource: 'api'
        });
      }
    }
  }

  return {
    startDate: cleanStart,
    endDate: cleanEnd,
    rawRowCount: dailyRows.length,
    sellDayCount: sellDates.length,
    trades,
    rspMsg
  };
}

/**
 * 나무증권(NH PLUG) 종합거래내역(/common/inquiry/v1/totalTransaction)에서 실제 수령 배당/분배금 조회
 * - cts/cts_flag 연속조회 지원
 * - 국내(KRW) ETF분배금·현금배당 및 해외(USD) 배당금 모두 지원
 */
export async function fetchNhDividends(
  acctNo,
  { startDate, endDate, market = 'KR', profileId, exchangeRate = 1350 } = {}
) {
  const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const defaultYear = nowKst.getUTCFullYear();
  const cleanStart =
    String(startDate || `${defaultYear}0101`).replace(/[^0-9]/g, '').slice(0, 8) ||
    `${defaultYear}0101`;
  const cleanEnd =
    String(
      endDate ||
        `${defaultYear}${pad(nowKst.getUTCMonth() + 1)}${pad(nowKst.getUTCDate())}`
    )
      .replace(/[^0-9]/g, '')
      .slice(0, 8);

  const { rows: allRows, rspMsg } = await callNhPlugPaged(
    '/common/inquiry/v1/totalTransaction',
    {
      iqr_tp_cd: '2',        // 거래일자역순
      iqr_rge_cd: '1',       // AMB/CMA발행어음/MMW 미포함
      act_no: acctNo,
      iqr_sta_dt: cleanStart,
      iqr_end_dt: cleanEnd,
      iem_llf_cd: '00',      // 전체
      act_trd_dtl_cd: '00'   // 전체 (입출금/배당 포함)
    },
    profileId,
    40
  );

  const fxFallback = Number(exchangeRate || 1350);
  const dividends = [];

  for (let idx = 0; idx < allRows.length; idx++) {
    const row = allRows[idx];
    const smryNm = String(row.sps_cd_krl_anm || '').trim();
    // 배당금·분배금 입금만 필터 (취소/출금/이자 제외)
    if (!/배당|분배/.test(smryNm) || /취소|출금/.test(smryNm)) continue;

    const rowDate = String(row.trd_dt || row.ral_trd_dt || '').replace(/[^0-9]/g, '').slice(0, 8);
    if (rowDate.length !== 8) continue;

    const rawCode = String(row.iem_cd || '').trim().replace(/^A/i, '').toUpperCase();
    const name = String(row.iem_nm || rawCode || '배당금').trim();
    const curRaw = String(row.cur_cd || '').trim().toUpperCase();
    const isForeign = Boolean(curRaw && curRaw !== 'KRW');

    // 국내 계좌/해외 계좌 구분 필터 (계좌 마켓이 US이면 외화만, KR이면 모두 허용하되 원화 기본)
    if (market === 'US' && !isForeign) continue;

    const gross = Math.abs(parseNhNum(row.trd_amt || 0));
    const tax = Math.abs(parseNhNum(row.tax_sum || 0));
    const fee = Math.abs(parseNhNum(row.trd_orn_fee || 0));
    const totalDeduct = tax + fee;
    const net = Math.max(0, gross - totalDeduct);
    if (net <= 0 && gross <= 0) continue;

    if (isForeign) {
      const currency = curRaw || 'USD';
      dividends.push({
        date: rowDate,
        dealSq: `${rowDate}-${idx + 1}`,
        code: rawCode,
        name,
        smryNm,
        currency,
        grossAmount: Number(gross.toFixed(2)),
        netAmount: Number(net.toFixed(2)),
        taxAmount: Number(totalDeduct.toFixed(2)),
        grossKrw: Math.round(gross * fxFallback),
        netKrw: Math.round(net * fxFallback),
        taxKrw: Math.round(totalDeduct * fxFallback),
        fxRate: fxFallback
      });
    } else {
      const grossKrw = Math.round(gross);
      const taxKrw = Math.round(totalDeduct);
      const netKrw = Math.max(0, grossKrw - taxKrw);
      dividends.push({
        date: rowDate,
        dealSq: `${rowDate}-${idx + 1}`,
        code: rawCode,
        name,
        smryNm,
        currency: 'KRW',
        grossAmount: grossKrw,
        netAmount: netKrw,
        taxAmount: taxKrw,
        grossKrw,
        netKrw,
        taxKrw,
        fxRate: 1
      });
    }
  }

  return {
    startDate: cleanStart,
    endDate: cleanEnd,
    rawRowCount: allRows.length,
    dividends,
    rspMsg
  };
}
