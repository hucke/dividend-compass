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
const TOKEN_CACHE_FILE = path.join(DATA_DIR, 'kiwoom_token.json');

const BASE_URLS = {
  live: 'https://api.kiwoom.com',
  mock: 'https://mockapi.kiwoom.com'
};

// 🔒 조회 전용(Read-Only) 화이트리스트: 계좌 잔고 및 예수금 조회 API만 허용, 주문/거래/이체 원천 차단
const ALLOWED_READ_ONLY_PATHS = new Set([
  '/api/dostk/acnt', // 국내주식 계좌
  '/api/us/acnt'     // 미국주식 계좌
]);
const ALLOWED_READ_ONLY_API_IDS = new Set([
  'kt00001',  // 국내주식 예수금상세현황요청
  'kt00015',  // 국내주식 위탁종합거래내역요청
  'kt00018',  // 국내주식 계좌평가잔고내역요청
  'ka10073',  // 국내주식 일자별종목별실현손익요청_기간
  'ust21070', // 미국주식 원장잔고확인
  'ust21100', // 미국주식 거래내역
  'ust21160', // 미국주식 예수금 상세
  'ust21110'  // 해외주식 예수금
]);

const BLOCKED_TRADE_PATTERN =
  /\/(ordr|order|ord|buy|sell|cxl|cancel|modify|amend|trade|trd|transfer|withdraw|deposit|loan|credit)/i;

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) || {};
    }
  } catch (e) {
    console.warn('KIWOOM config read error:', e.message);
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

/**
 * 저장된 키움 계좌별 App Key 프로필 목록 로드 (레거시 단일 키 및 .env 키 호환)
 */
function loadRawProfiles() {
  const cfg = readConfig();
  const profiles = [];

  // 1. config.json의 멀티 프로필 목록
  if (Array.isArray(cfg.kiwoomProfiles)) {
    for (const p of cfg.kiwoomProfiles) {
      if (p && p.id && p.appKey && p.appSecret) {
        profiles.push({
          id: String(p.id),
          label: String(p.label || '키움 계좌').trim(),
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

  // 2. 레거시 단일 키(kiwoomAppKey)가 남아있다면 자동 포함
  const legacyKey = (cfg.kiwoomAppKey || '').trim();
  const legacySecret = (cfg.kiwoomAppSecret || '').trim();
  if (legacyKey && legacySecret && !profiles.some((p) => p.appKey === legacyKey)) {
    profiles.unshift({
      id: 'kiwoom-legacy',
      label: '키움 기본 계좌',
      appKey: legacyKey,
      appSecret: legacySecret,
      env: cfg.kiwoomEnv === 'mock' ? 'mock' : 'live',
      source: 'config',
      createdAt: cfg.updatedAt || '',
      updatedAt: cfg.updatedAt || ''
    });
  }

  // 3. .env 환경변수 키가 있다면 별도 프로필로 포함
  const envKey = (process.env.KIWOOM_APP_KEY || '').trim();
  const envSecret = (process.env.KIWOOM_APP_SECRET || '').trim();
  const envMode = (process.env.KIWOOM_ENV || '').trim().toLowerCase() === 'mock' ? 'mock' : 'live';
  if (envKey && envSecret && !profiles.some((p) => p.appKey === envKey)) {
    profiles.unshift({
      id: 'kiwoom-env',
      label: '키움 환경변수(.env)',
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

/**
 * 프론트엔드 노출용 프로필 목록 (Secret 제외, Key 마스킹)
 */
export function listKiwoomProfiles() {
  return loadRawProfiles().map((p) => ({
    id: p.id,
    label: p.label,
    env: p.env,
    maskedKey: maskKey(p.appKey),
    source: p.source
  }));
}

export function getKiwoomCredentials(profileId) {
  const profiles = loadRawProfiles();
  if (profiles.length === 0) {
    return { id: '', label: '', appKey: '', appSecret: '', env: 'live', source: 'config' };
  }
  if (profileId) {
    const found = profiles.find((p) => p.id === String(profileId));
    if (found) return found;
  }
  return profiles[0];
}

/**
 * 계좌별 키움 App Key 프로필 추가 또는 수정
 */
export function saveKiwoomProfile({ id, label, appKey, appSecret, env = 'live' }) {
  const cfg = readConfig();
  let list = Array.isArray(cfg.kiwoomProfiles) ? [...cfg.kiwoomProfiles] : [];

  // 레거시 단일 키가 있으면 kiwoomProfiles로 자연스럽게 마이그레이션
  if (cfg.kiwoomAppKey && cfg.kiwoomAppSecret) {
    if (!list.some((p) => p.appKey === cfg.kiwoomAppKey)) {
      list.unshift({
        id: 'kiwoom-legacy',
        label: '키움 기본 계좌',
        appKey: cfg.kiwoomAppKey.trim(),
        appSecret: cfg.kiwoomAppSecret.trim(),
        env: cfg.kiwoomEnv === 'mock' ? 'mock' : 'live',
        createdAt: cfg.updatedAt || new Date().toISOString(),
        updatedAt: cfg.updatedAt || new Date().toISOString()
      });
    }
    delete cfg.kiwoomAppKey;
    delete cfg.kiwoomAppSecret;
    delete cfg.kiwoomEnv;
  }

  const cleanKey = (appKey || '').trim();
  const cleanSecret = (appSecret || '').trim();
  const cleanEnv = env === 'mock' ? 'mock' : 'live';
  const now = new Date().toISOString();

  let savedProfile;

  if (id && list.some((p) => p.id === id)) {
    list = list.map((p) => {
      if (p.id !== id) return p;
      const nextKey = cleanKey || p.appKey;
      const nextSecret = cleanSecret || p.appSecret;
      const oldScope = getScopeHash(p.appKey, BASE_URLS[p.env] || BASE_URLS.live);
      clearKiwoomTokenCache(oldScope);
      savedProfile = {
        ...p,
        label: (label || '').trim() || p.label || '키움 계좌',
        appKey: nextKey,
        appSecret: nextSecret,
        env: cleanEnv,
        updatedAt: now
      };
      return savedProfile;
    });
  } else {
    if (!cleanKey || !cleanSecret) {
      throw new Error('App Key와 Secret Key를 모두 입력하세요.');
    }
    const newId = `kiwoom-${Date.now()}`;
    const defaultLabel = `키움 계좌 ${list.length + 1}`;
    savedProfile = {
      id: newId,
      label: (label || '').trim() || defaultLabel,
      appKey: cleanKey,
      appSecret: cleanSecret,
      env: cleanEnv,
      createdAt: now,
      updatedAt: now
    };
    list.push(savedProfile);
  }

  cfg.kiwoomProfiles = list;
  writeConfig(cfg);

  const newScope = getScopeHash(savedProfile.appKey, BASE_URLS[savedProfile.env] || BASE_URLS.live);
  clearKiwoomTokenCache(newScope);

  return {
    profile: {
      id: savedProfile.id,
      label: savedProfile.label,
      env: savedProfile.env,
      maskedKey: maskKey(savedProfile.appKey),
      source: 'config'
    },
    profiles: listKiwoomProfiles()
  };
}

/**
 * 특정 키움 프로필 삭제 (profileId 미지정 시 레거시 호환으로 전체 삭제)
 */
export function deleteKiwoomProfile(profileId) {
  const cfg = readConfig();
  let list = Array.isArray(cfg.kiwoomProfiles) ? [...cfg.kiwoomProfiles] : [];

  if (!profileId) {
    delete cfg.kiwoomAppKey;
    delete cfg.kiwoomAppSecret;
    delete cfg.kiwoomEnv;
    cfg.kiwoomProfiles = [];
    writeConfig(cfg);
    clearKiwoomTokenCache();
    return listKiwoomProfiles();
  }

  if (profileId === 'kiwoom-legacy') {
    delete cfg.kiwoomAppKey;
    delete cfg.kiwoomAppSecret;
    delete cfg.kiwoomEnv;
  }

  const target = list.find((p) => p.id === profileId);
  if (target) {
    const scope = getScopeHash(target.appKey, BASE_URLS[target.env] || BASE_URLS.live);
    clearKiwoomTokenCache(scope);
  }

  cfg.kiwoomProfiles = list.filter((p) => p.id !== profileId);
  writeConfig(cfg);
  return listKiwoomProfiles();
}

// 레거시 함수 별칭 유지
export function saveKiwoomCredentials({ id, label, appKey, appSecret, env = 'live' }) {
  return saveKiwoomProfile({ id, label, appKey, appSecret, env });
}

export function deleteKiwoomCredentials(profileId) {
  return deleteKiwoomProfile(profileId);
}

function getScopeHash(appKey, baseUrl) {
  return crypto.createHash('sha256').update(`${appKey}|${baseUrl}`).digest('hex').slice(0, 12);
}

function readAllTokenCache() {
  try {
    if (!fs.existsSync(TOKEN_CACHE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(TOKEN_CACHE_FILE, 'utf-8'));
    // 구버전 단일 토큰 파일 포맷 마이그레이션
    if (parsed && typeof parsed.scope === 'string' && parsed.token) {
      return { [parsed.scope]: { token: parsed.token, exp: parsed.exp } };
    }
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function clearKiwoomTokenCache(scope) {
  try {
    if (!scope) {
      if (fs.existsSync(TOKEN_CACHE_FILE)) {
        fs.unlinkSync(TOKEN_CACHE_FILE);
      }
      return;
    }
    const all = readAllTokenCache();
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
  const all = readAllTokenCache();
  const entry = all[scope];
  if (entry && entry.token && entry.exp > Date.now() + 60_000) {
    return entry.token;
  }
  return null;
}

/**
 * 키움 expires_dt (YYYYMMDDHHmmss, KST) -> Epoch ms 변환
 */
function parseExpiresDt(expiresDt) {
  const raw = String(expiresDt || '').trim();
  if (/^\d{14}$/.test(raw)) {
    const y = raw.slice(0, 4);
    const m = raw.slice(4, 6);
    const d = raw.slice(6, 8);
    const hh = raw.slice(8, 10);
    const mm = raw.slice(10, 12);
    const ss = raw.slice(12, 14);
    const parsed = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:${ss}+09:00`);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return Date.now() + 23 * 60 * 60 * 1000;
}

function writeTokenCache(scope, token, expiresDt) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const all = readAllTokenCache();
    all[scope] = {
      token,
      exp: parseExpiresDt(expiresDt)
    };
    fs.writeFileSync(TOKEN_CACHE_FILE, JSON.stringify(all, null, 2), 'utf-8');
  } catch {}
}

function parseKiwoomNum(val) {
  const s = String(val ?? '')
    .trim()
    .replace(/,/g, '');
  if (!s || s === '+' || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 키움 REST API OAuth2 토큰 발급 (계좌 프로필별 24시간 캐시 독립 관리)
 */
async function getKiwoomToken(profileId, force = false) {
  const { id, appKey, appSecret, env } = getKiwoomCredentials(profileId);
  if (!appKey || !appSecret) {
    throw new Error('키움증권 REST API App Key와 Secret Key를 먼저 등록해주세요.');
  }
  const baseUrl = BASE_URLS[env] || BASE_URLS.live;
  const scope = getScopeHash(appKey, baseUrl);

  if (!force) {
    const cached = readTokenCache(scope);
    if (cached) return { token: cached, baseUrl, env, scope, profileId: id };
  }

  try {
    const res = await axios.post(
      `${baseUrl}/oauth2/token`,
      {
        grant_type: 'client_credentials',
        appkey: appKey,
        secretkey: appSecret
      },
      {
        headers: {
          'Content-Type': 'application/json;charset=UTF-8'
        },
        timeout: 10000
      }
    );

    const data = res.data || {};
    const token = data.token || data.access_token;
    if (!token || (data.return_code !== undefined && Number(data.return_code) !== 0)) {
      const msg =
        data.return_msg ||
        data.error_description ||
        '토큰 발급 응답에 token이 없습니다. (App Key/Secret 및 등록 IP를 확인해주세요)';
      throw new Error(`키움증권 토큰 발급 실패: ${msg}`);
    }

    writeTokenCache(scope, token, data.expires_dt);
    return { token, baseUrl, env, scope, profileId: id };
  } catch (err) {
    if (err.message?.startsWith('키움증권 토큰 발급 실패')) {
      throw err;
    }
    const msg =
      err.response?.data?.return_msg ||
      err.response?.data?.error_description ||
      err.response?.data?.message ||
      err.message;
    throw new Error(`키움증권 토큰 발급 실패: ${msg}`);
  }
}

/**
 * 키움 REST API 공용 호출 (조회 전용 화이트리스트 가드 적용, 401/토큰 만료 시 해당 프로필만 1회 재발급)
 */
async function callKiwoom(
  profileId,
  apiPath,
  apiId,
  body = {},
  { contYn = 'N', nextKey = '' } = {}
) {
  const normalizedPath = String(apiPath || '').trim();
  const normalizedApiId = String(apiId || '').trim().toLowerCase();

  if (
    BLOCKED_TRADE_PATTERN.test(normalizedPath) ||
    !ALLOWED_READ_ONLY_PATHS.has(normalizedPath) ||
    !ALLOWED_READ_ONLY_API_IDS.has(normalizedApiId)
  ) {
    throw new Error(
      `보안 제한: 조회 전용(Read-Only) 모드이므로 거래 및 미허용 API(${normalizedPath} / ${normalizedApiId})는 호출할 수 없습니다.`
    );
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const { token, baseUrl, scope } = await getKiwoomToken(profileId, attempt === 1);
    try {
      const res = await axios.post(`${baseUrl}${normalizedPath}`, body, {
        headers: {
          'Content-Type': 'application/json;charset=UTF-8',
          authorization: `Bearer ${token}`,
          'api-id': normalizedApiId,
          'cont-yn': contYn || 'N',
          'next-key': nextKey || ''
        },
        timeout: 10000
      });

      const data = res.data || {};
      const returnCode = data.return_code !== undefined ? Number(data.return_code) : 0;
      const returnMsg = String(data.return_msg || '');

      if (returnCode !== 0) {
        if (attempt === 0 && /토큰|token|인증/i.test(returnMsg)) {
          clearKiwoomTokenCache(scope);
          continue;
        }
        throw new Error(`키움증권 API 응답 오류 (${normalizedApiId}): ${returnMsg || returnCode}`);
      }

      return { data, headers: res.headers || {} };
    } catch (err) {
      if (err.message?.startsWith('키움증권 API 응답 오류')) {
        throw err;
      }
      const status = err.response?.status;
      const bodyText = JSON.stringify(err.response?.data || {});
      if (attempt === 0 && (status === 401 || /토큰|token|unauthorized/i.test(bodyText))) {
        clearKiwoomTokenCache(scope);
        continue;
      }
      const msg =
        err.response?.data?.return_msg ||
        err.response?.data?.error_description ||
        err.response?.data?.error ||
        err.message;
      throw new Error(`키움증권 API 호출 실패 (${normalizedApiId}): ${msg}`);
    }
  }
}

/**
 * 국내주식 잔고 및 예수금 조회 (kt00018 계좌평가잔고내역요청 + kt00001 예수금상세현황요청)
 */
export async function fetchKiwoomKrBalance(profileId) {
  let contYn = 'N';
  let nextKey = '';
  let rootData = {};
  const allRows = [];

  for (let page = 0; page < 10; page++) {
    if (page > 0) {
      await sleep(250);
    }
    const { data, headers } = await callKiwoom(
      profileId,
      '/api/dostk/acnt',
      'kt00018',
      {
        qry_tp: '1',          // 1: 합산, 2: 개별
        dmst_stex_tp: 'KRX'   // 국내거래소구분
      },
      { contYn, nextKey }
    );

    if (page === 0) {
      rootData = data;
    }

    const pageRows = Array.isArray(data?.acnt_evlt_remn_indv_tot)
      ? data.acnt_evlt_remn_indv_tot
      : [];
    allRows.push(...pageRows);

    const resContYn = String(headers['cont-yn'] || headers['Cont-Yn'] || '').trim().toUpperCase();
    const resNextKey = String(headers['next-key'] || headers['Next-Key'] || '').trim();
    if (resContYn === 'Y' && resNextKey) {
      contYn = 'Y';
      nextKey = resNextKey;
    } else {
      break;
    }
  }

  // 종목 코드 기준 중복 제거 및 정규화
  const itemMap = new Map();
  for (const row of allRows) {
    const rawCode = String(row.stk_cd || '').trim().replace(/^[A-Za-z]/, '');
    const qty = Math.round(Math.abs(parseKiwoomNum(row.rmnd_qty)));
    if (!rawCode || qty <= 0) continue;

    const purchasePrice = Math.abs(parseKiwoomNum(row.pur_pric)) || undefined;
    const currentPrice = Math.abs(parseKiwoomNum(row.cur_prc));
    const evalAmount = Math.abs(parseKiwoomNum(row.evlt_amt));
    const returnRate = parseKiwoomNum(row.prft_rt);

    itemMap.set(rawCode, {
      code: rawCode,
      name: String(row.stk_nm || rawCode).trim(),
      quantity: qty,
      purchasePrice,
      currentPrice,
      evalAmount,
      returnRate,
      includedInCalendar: true
    });
  }

  const items = Array.from(itemMap.values());
  const totalEval = Math.abs(parseKiwoomNum(rootData?.tot_evlt_amt));
  const totalAsset = Math.abs(parseKiwoomNum(rootData?.prsm_dpst_aset_amt));

  // 예수금 상세 현황 추가 조회 (kt00001) - 실패 시 추정예탁자산 기반 폴백
  let deposit = Math.max(0, totalAsset - totalEval);
  let d2Deposit = deposit;
  try {
    await sleep(250);
    const { data: depositData } = await callKiwoom(profileId, '/api/dostk/acnt', 'kt00001', {
      qry_tp: '3' // 3: 추정조회
    });
    const entr = parseKiwoomNum(depositData?.entr);
    const d2Entra = parseKiwoomNum(depositData?.d2_entra);
    if (d2Entra !== 0 || entr !== 0) {
      deposit = entr;
      d2Deposit = d2Entra || entr;
    }
  } catch (err) {
    console.warn('KIWOOM kt00001 fallback:', err.message);
  }

  return {
    market: 'KR',
    summary: {
      deposit,
      d2Deposit,
      totalAsset: totalAsset || totalEval + deposit,
      totalEval
    },
    rspMsg: rootData?.return_msg || '',
    items
  };
}

/**
 * 미국주식 잔고 및 외화(USD) 예수금 조회 (ust21070 미국주식 원장잔고확인 + ust21160/ust21110 예수금)
 */
export async function fetchKiwoomUsBalance(profileId) {
  let contYn = 'N';
  let nextKey = '';
  let rootData = {};
  const allRows = [];

  for (let page = 0; page < 10; page++) {
    if (page > 0) {
      await sleep(250);
    }
    const { data, headers } = await callKiwoom(
      profileId,
      '/api/us/acnt',
      'ust21070',
      {},
      { contYn, nextKey }
    );

    if (page === 0) {
      rootData = data;
    }

    const pageRows = Array.isArray(data?.result_list)
      ? data.result_list
      : Object.values(data || {}).find((v) => Array.isArray(v)) || [];
    allRows.push(...pageRows);

    const resContYn = String(headers['cont-yn'] || headers['Cont-Yn'] || '').trim().toUpperCase();
    const resNextKey = String(headers['next-key'] || headers['Next-Key'] || '').trim();
    if (resContYn === 'Y' && resNextKey) {
      contYn = 'Y';
      nextKey = resNextKey;
    } else {
      break;
    }
  }

  // 종목 티커 기준 중복 제거 및 정규화
  const rawItemMap = new Map();
  for (const row of allRows) {
    const ticker = String(row.stk_cd || row.sym_cd || '').trim().toUpperCase();
    const qty = Math.abs(parseKiwoomNum(row.poss_qty ?? row.rmnd_qty ?? row.hldg_qty));
    if (!ticker || qty <= 0) continue;

    const purchasePrice =
      Math.abs(parseKiwoomNum(row.frgn_stk_book_uv ?? row.avg_pric ?? row.pur_pric)) || undefined;
    const currentPrice = Math.abs(parseKiwoomNum(row.now_pric ?? row.cur_prc));
    const evalAmount =
      Math.abs(parseKiwoomNum(row.evlt_amt)) || (currentPrice > 0 ? qty * currentPrice : 0);
    const returnRate = parseKiwoomNum(row.pl_rt ?? row.prft_rt);

    rawItemMap.set(ticker, {
      ticker,
      name: String(row.stk_nm || ticker).trim(),
      quantity: qty,
      purchasePrice,
      currentPrice,
      evalAmount,
      returnRate,
      includedInCalendar: true
    });
  }

  const rawItems = Array.from(rawItemMap.values());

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

  const totalEval =
    Math.abs(parseKiwoomNum(rootData?.tot_evlt_amt)) ||
    resolvedItems.reduce((sum, it) => sum + (Number(it.evalAmount) || 0), 0);

  // USD 외화예수금 조회 (ust21160 우선, 실패 시 ust21110 폴백)
  let deposit = 0;
  try {
    await sleep(250);
    const { data: depData } = await callKiwoom(profileId, '/api/us/acnt', 'ust21160', {});
    deposit = parseKiwoomNum(
      depData?.d0_usd_fx_entr ??
        depData?.d1_usd_fx_entr ??
        depData?.usd_fx_entr ??
        depData?.fx_entr
    );
  } catch (err) {
    console.warn('KIWOOM ust21160 fallback:', err.message);
    try {
      await sleep(250);
      const { data: depData2 } = await callKiwoom(profileId, '/api/us/acnt', 'ust21110', {});
      deposit = parseKiwoomNum(
        depData2?.d0_usd_fx_entr ??
          depData2?.usd_fx_entr ??
          depData2?.fx_entr ??
          depData2?.entr
      );
    } catch (err2) {
      console.warn('KIWOOM ust21110 fallback:', err2.message);
    }
  }

  return {
    market: 'US',
    summary: {
      deposit,
      totalAsset: totalEval + deposit,
      totalEval
    },
    rspMsg: rootData?.return_msg || '',
    items: resolvedItems
  };
}

/**
 * 미국주식 기간별 거래내역 조회 및 실현손익 집계 (ust21100 미국주식 거래내역)
 */
export async function fetchKiwoomUsTrades(
  profileId,
  { startDate, endDate, exchangeRate = 1350, avgCostByCode = {} } = {}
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

  let contYn = 'N';
  let nextKey = '';
  let rootData = {};
  const allRows = [];

  for (let page = 0; page < 20; page++) {
    if (page > 0) {
      await sleep(250);
    }
    let data;
    let headers;
    try {
      const resp = await callKiwoom(
        profileId,
        '/api/us/acnt',
        'ust21100',
        {
          tp: '3',               // 조회구분 (3: 매매 [매수+매도], 0: 전체, 4: 매수, 5: 매도)
          strt_dt: cleanStart,   // 시작일자 (YYYYMMDD)
          end_dt: cleanEnd,      // 종료일자 (YYYYMMDD)
          krw_repl_skip_yn: 'Y'  // 원화대용입출금제외여부 (Y: 제외)
        },
        { contYn, nextKey }
      );
      data = resp.data;
      headers = resp.headers;
    } catch (err) {
      // 증분 조회 구간에 거래가 없을 때 키움이 반환하는 '501724:관련자료가 없습니다'는 정상 0건 처리
      if (/501724|관련자료가\s*없습니다|조회된\s*(내역|자료)이\s*없습니다/.test(err.message || '')) {
        break;
      }
      throw err;
    }

    if (page === 0) {
      rootData = data;
    }

    const pageRows = Array.isArray(data?.result_list)
      ? data.result_list
      : Object.values(data || {}).find((v) => Array.isArray(v)) || [];
    allRows.push(...pageRows);

    const resContYn = String(headers['cont-yn'] || headers['Cont-Yn'] || '').trim().toUpperCase();
    const resNextKey = String(headers['next-key'] || headers['Next-Key'] || '').trim();
    if (resContYn === 'Y' && resNextKey) {
      contYn = 'Y';
      nextKey = resNextKey;
    } else {
      break;
    }
  }

  // 거래내역 정규화 (매수/매도 체결 건 추출 - ust21100 실응답 필드 기준)
  const parsedTrades = [];
  for (const row of allRows) {
    const rawType = String(
      row.rmrk_nm ??
        row.trde_tp_nm ??
        row.sll_buy_tp_nm ??
        row.io_tp_nm ??
        row.trde_nm ??
        row.trde_kind_nm ??
        row.tp_nm ??
        row.trde_tp ??
        ''
    ).trim();
    const isSell = /매도|SELL|SLL/i.test(rawType);
    const isBuy = /매수|BUY/i.test(rawType);
    if (!isSell && !isBuy) continue;

    const ticker = String(
      row.stk_cd ?? row.sym_cd ?? row.itm_no ?? row.frgn_stk_cd ?? ''
    )
      .trim()
      .toUpperCase();
    const name =
      String(row.stk_nm ?? row.itm_nm ?? row.frgn_stk_nm ?? ticker).trim() || ticker;
    const qty = Math.abs(
      parseKiwoomNum(
        row.deal_qty ??
          row.cntr_qty ??
          row.trde_qty ??
          row.frgn_trde_qty ??
          row.ccld_qty ??
          row.qty
      )
    );
    if (!ticker || qty <= 0) continue;

    const priceUsd = Math.abs(
      parseKiwoomNum(
        row.uv_exrt ??
          row.cntr_prc ??
          row.trde_uv ??
          row.frgn_trde_uv ??
          row.ccld_uv ??
          row.prc ??
          row.uv
      )
    );
    const amountUsd =
      Math.abs(
        parseKiwoomNum(
          row.fc_deal_amt ??
            row.cntr_amt ??
            row.trde_amt ??
            row.frgn_trde_amt ??
            row.sttl_amt ??
            row.amt
        )
      ) || priceUsd * qty;
    const feeUsd =
      Math.abs(parseKiwoomNum(row.fc_cmsn ?? row.comm ?? row.cmsn ?? row.frgn_cmsn ?? row.tot_fee ?? row.fee)) +
      Math.abs(parseKiwoomNum(row.fc_deal_tax ?? 0)) +
      Math.abs(parseKiwoomNum(row.frgn_pay_txam ?? 0));
    const rowDate = String(
      row.deal_dt ??
        row.trde_dt ??
        row.ord_dt ??
        row.ccld_dt ??
        row.sttl_dt ??
        row.proc_dt ??
        row.dt ??
        ''
    ).trim();
    const rowTime = String(row.proc_time ?? '').trim();
    const rowDealNo = String(row.deal_no ?? '').trim();
    const rowFx =
      Math.abs(parseKiwoomNum(row.exrt ?? row.fx_rt ?? row.std_exrt ?? row.aply_exrt)) ||
      Number(exchangeRate || 1350);

    // API 응답에 실현손익 필드가 직접 포함된 경우 우선 활용
    const hasDirectKrw =
      row.rlzt_pl_krw !== undefined ||
      row.krw_rlzt_pl !== undefined ||
      row.rlzt_pl !== undefined;
    const directKrw = hasDirectKrw
      ? parseKiwoomNum(row.rlzt_pl_krw ?? row.krw_rlzt_pl ?? row.rlzt_pl)
      : null;
    const hasDirectUsd = row.frgn_rlzt_pl !== undefined || row.usd_rlzt_pl !== undefined;
    const directUsd = hasDirectUsd
      ? parseKiwoomNum(row.frgn_rlzt_pl ?? row.usd_rlzt_pl)
      : null;

    parsedTrades.push({
      date: rowDate,
      time: rowTime,
      dealNo: rowDealNo,
      code: ticker,
      name,
      side: isSell ? 'SELL' : 'BUY',
      rawType,
      quantity: qty,
      priceUsd: Number(priceUsd.toFixed(4)),
      amountUsd: Number(amountUsd.toFixed(2)),
      feeUsd: Number(feeUsd.toFixed(2)),
      fxRate: rowFx,
      directKrw,
      directUsd
    });
  }

  // 날짜 오름차순 정렬 (같은 정산일 내에서는 BUY를 SELL보다 먼저 처리하여 당일 매매 평단 왜곡 방지)
  parsedTrades.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.side !== b.side) return a.side === 'BUY' ? -1 : 1;
    return `${a.time}${a.dealNo}`.localeCompare(`${b.time}${b.dealNo}`);
  });

  const buyAvgMap = new Map(); // ticker -> { qty, totalCostUsd }
  const sellTrades = [];
  let buyCount = 0;
  let totalRealizedGainKrw = 0;
  let totalRealizedGainUsd = 0;

  for (const t of parsedTrades) {
    if (t.side === 'BUY') {
      buyCount += 1;
      const cur = buyAvgMap.get(t.code) || { qty: 0, totalCostUsd: 0 };
      cur.qty += t.quantity;
      cur.totalCostUsd += t.amountUsd + t.feeUsd;
      buyAvgMap.set(t.code, cur);
      continue;
    }

    // SELL 건 실현손익 계산
    const tracked = buyAvgMap.get(t.code);
    const trackedAvg = tracked && tracked.qty > 0 ? tracked.totalCostUsd / tracked.qty : 0;
    const portfolioAvg = Number(avgCostByCode[t.code] || 0);
    const costBasisUsd = trackedAvg > 0 ? trackedAvg : portfolioAvg;

    let realizedGainKrw = 0;
    let realizedGainUsd = 0;
    let calcSource = 'estimated';

    if (t.directKrw !== null && t.directKrw !== 0) {
      realizedGainKrw = Math.round(t.directKrw);
      realizedGainUsd = Number((t.directKrw / t.fxRate).toFixed(2));
      calcSource = 'api';
    } else if (t.directUsd !== null && t.directUsd !== 0) {
      realizedGainUsd = Number(t.directUsd.toFixed(2));
      realizedGainKrw = Math.round(t.directUsd * t.fxRate);
      calcSource = 'api';
    } else if (costBasisUsd > 0) {
      realizedGainUsd = Number(
        ((t.priceUsd - costBasisUsd) * t.quantity - t.feeUsd).toFixed(2)
      );
      realizedGainKrw = Math.round(realizedGainUsd * t.fxRate);
      calcSource = trackedAvg > 0 ? 'trades_avg' : 'portfolio_avg';
    } else {
      calcSource = 'unknown_cost';
    }

    if (tracked && tracked.qty > 0) {
      const deductQty = Math.min(tracked.qty, t.quantity);
      const avg = tracked.totalCostUsd / tracked.qty;
      tracked.qty -= deductQty;
      tracked.totalCostUsd = Math.max(0, tracked.totalCostUsd - avg * deductQty);
    }

    totalRealizedGainKrw += realizedGainKrw;
    totalRealizedGainUsd += realizedGainUsd;

    sellTrades.push({
      date: t.date,
      code: t.code,
      name: t.name,
      quantity: t.quantity,
      priceUsd: t.priceUsd,
      costBasisUsd: Number(costBasisUsd.toFixed(4)),
      amountUsd: t.amountUsd,
      feeUsd: t.feeUsd,
      fxRate: t.fxRate,
      realizedGainUsd,
      realizedGainKrw,
      calcSource
    });
  }

  return {
    startDate: cleanStart,
    endDate: cleanEnd,
    rawRowCount: allRows.length,
    totalTradeCount: parsedTrades.length,
    buyCount,
    sellCount: sellTrades.length,
    estimatedRealizedGainKrw: Math.round(totalRealizedGainKrw),
    estimatedRealizedGainUsd: Number(totalRealizedGainUsd.toFixed(2)),
    sellTrades: sellTrades.reverse(), // 최신 매도 건이 위로 오도록
    rawTrades: parsedTrades,          // 원장 증분 저장용 (매수+매도 전체)
    rspMsg: rootData?.return_msg || ''
  };
}

/**
 * 국내주식 기간별 종목별 실현손익 조회 (ka10073 일자별종목별실현손익요청_기간)
 */
export async function fetchKiwoomKrRealizedTrades(
  profileId,
  { startDate, endDate } = {}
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

  let contYn = 'N';
  let nextKey = '';
  let rootData = {};
  const allRows = [];

  for (let page = 0; page < 20; page++) {
    if (page > 0) {
      await sleep(250);
    }
    let data;
    let headers;
    try {
      const resp = await callKiwoom(
        profileId,
        '/api/dostk/acnt',
        'ka10073',
        {
          stk_cd: '',
          strt_dt: cleanStart,
          end_dt: cleanEnd
        },
        { contYn, nextKey }
      );
      data = resp.data;
      headers = resp.headers;
    } catch (err) {
      if (/501724|관련자료가\s*없습니다|조회된\s*(내역|자료)이\s*없습니다/.test(err.message || '')) {
        break;
      }
      throw err;
    }

    if (page === 0) {
      rootData = data;
    }

    const pageRows = Array.isArray(data?.dt_stk_div_rlzt_pl)
      ? data.dt_stk_div_rlzt_pl
      : Array.isArray(data?.dt_stk_rlzt_pl)
        ? data.dt_stk_rlzt_pl
        : Object.values(data || {}).find((v) => Array.isArray(v)) || [];
    allRows.push(...pageRows);

    const resContYn = String(headers['cont-yn'] || headers['Cont-Yn'] || '').trim().toUpperCase();
    const resNextKey = String(headers['next-key'] || headers['Next-Key'] || '').trim();
    if (resContYn === 'Y' && resNextKey) {
      contYn = 'Y';
      nextKey = resNextKey;
    } else {
      break;
    }
  }

  const trades = [];
  for (let idx = 0; idx < allRows.length; idx++) {
    const row = allRows[idx];
    const rowDate = String(row.dt ?? row.trde_dt ?? row.ord_dt ?? '').replace(/[^0-9]/g, '').slice(0, 8);
    const rawCode = String(row.stk_cd ?? '').trim().replace(/^A/i, '');
    const name = String(row.stk_nm ?? rawCode).trim();
    const qty = Math.abs(parseKiwoomNum(row.cntr_qty ?? row.qty ?? row.sel_qty));
    if (!rowDate || !rawCode || qty <= 0) continue;

    const buyPrice = Math.abs(parseKiwoomNum(row.buy_uv ?? row.pur_pric ?? row.buy_pric));
    const sellPrice = Math.abs(parseKiwoomNum(row.cntr_pric ?? row.sel_pric ?? row.trde_uv));
    const amountKrw = Math.round(sellPrice * qty);
    const feeKrw = Math.abs(Math.round(parseKiwoomNum(row.tdy_trde_cmsn ?? row.cmsn ?? 0)));
    const taxKrw = Math.abs(Math.round(parseKiwoomNum(row.tdy_trde_tax ?? row.tax ?? 0)));
    const realizedGainKrw = Math.round(
      parseKiwoomNum(row.tdy_sel_pl ?? row.rlzt_pl ?? row.pl_amt ?? (sellPrice - buyPrice) * qty - feeKrw - taxKrw)
    );

    trades.push({
      date: rowDate,
      time: '',
      dealNo: String(row.deal_no ?? row.seq ?? idx + 1),
      code: rawCode,
      name,
      side: 'SELL',
      quantity: qty,
      price: sellPrice,
      costBasis: buyPrice,
      amount: amountKrw,
      fee: feeKrw + taxKrw,
      feeKrw,
      taxKrw,
      realizedGainKrw,
      currency: 'KRW',
      calcSource: 'api'
    });
  }

  return {
    startDate: cleanStart,
    endDate: cleanEnd,
    rawRowCount: allRows.length,
    trades,
    rspMsg: rootData?.return_msg || ''
  };
}

/**
 * 키움 미국주식 실제 수령 배당금 입금 내역 조회 (ust21100, tp='0' 전체)
 */
export async function fetchKiwoomUsDividends(
  profileId,
  { startDate, endDate, exchangeRate = 1350 } = {}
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

  let contYn = 'N';
  let nextKey = '';
  let rootData = {};
  const allRows = [];

  for (let page = 0; page < 30; page++) {
    if (page > 0) await sleep(250);
    let data;
    let headers;
    try {
      const resp = await callKiwoom(
        profileId,
        '/api/us/acnt',
        'ust21100',
        {
          tp: '0',               // 0: 전체 (입출금/배당/매매 포함)
          strt_dt: cleanStart,
          end_dt: cleanEnd,
          krw_repl_skip_yn: 'Y'
        },
        { contYn, nextKey }
      );
      data = resp.data;
      headers = resp.headers;
    } catch (err) {
      if (/501724|관련자료가\s*없습니다|조회된\s*(내역|자료)이\s*없습니다/.test(err.message || '')) {
        break;
      }
      throw err;
    }

    if (page === 0) rootData = data;

    const pageRows = Array.isArray(data?.result_list)
      ? data.result_list
      : Object.values(data || {}).find((v) => Array.isArray(v)) || [];
    allRows.push(...pageRows);

    const resContYn = String(headers['cont-yn'] || headers['Cont-Yn'] || '').trim().toUpperCase();
    const resNextKey = String(headers['next-key'] || headers['Next-Key'] || '').trim();
    if (resContYn === 'Y' && resNextKey) {
      contYn = 'Y';
      nextKey = resNextKey;
    } else {
      break;
    }
  }

  const fxFallback = Number(exchangeRate || 1350);
  const dividends = [];

  for (let idx = 0; idx < allRows.length; idx++) {
    const row = allRows[idx];
    const rmrkNm = String(row.rmrk_nm || '').trim();
    const kindNm = String(row.deal_kind_nm || '').trim();
    // 배당금/분배금 입금 필터 (취소·출금 제외)
    if (!/배당|분배/.test(rmrkNm) || /취소|출금/.test(rmrkNm)) continue;

    const rowDate = String(row.deal_dt || '').replace(/[^0-9]/g, '').slice(0, 8);
    if (rowDate.length !== 8) continue;

    const dealSq = String(row.deal_no || idx + 1).trim();
    const code = String(row.stk_cd || '').trim().toUpperCase();
    const name = String(row.stk_nm || code || '미국 배당금').trim();
    const currency = String(row.crnc_code || 'USD').trim().toUpperCase() || 'USD';

    const grossUsd = Math.abs(parseKiwoomNum(row.fc_deal_amt || 0));
    const taxUsd =
      Math.abs(parseKiwoomNum(row.frgn_pay_txam || 0)) +
      Math.abs(parseKiwoomNum(row.fc_deal_tax || 0));
    const netUsdRaw = Math.abs(parseKiwoomNum(row.fc_exct_amt || 0));
    const netUsd = netUsdRaw > 0 ? netUsdRaw : Math.max(0, grossUsd - taxUsd);
    const resolvedGrossUsd = grossUsd > 0 ? grossUsd : netUsd + taxUsd;
    if (netUsd <= 0 && resolvedGrossUsd <= 0) continue;

    const fx = Math.abs(parseKiwoomNum(row.exrt || row.fx_rt || 0)) || fxFallback;

    dividends.push({
      date: rowDate,
      dealSq: `${dealSq}:${row.proc_time || ''}`,
      code,
      name,
      smryNm: rmrkNm || `${kindNm} 배당`,
      currency,
      grossAmount: Number(resolvedGrossUsd.toFixed(2)),
      netAmount: Number(netUsd.toFixed(2)),
      taxAmount: Number(taxUsd.toFixed(2)),
      grossKrw: Math.round(resolvedGrossUsd * fx),
      netKrw: Math.round(netUsd * fx),
      taxKrw: Math.round(taxUsd * fx),
      fxRate: fx
    });
  }

  return {
    startDate: cleanStart,
    endDate: cleanEnd,
    rawRowCount: allRows.length,
    dividends,
    rspMsg: rootData?.return_msg || ''
  };
}

/**
 * 키움 국내주식 실제 수령 배당금 입금 내역 조회 (kt00015 위탁종합거래내역)
 */
export async function fetchKiwoomKrDividends(profileId, { startDate, endDate } = {}) {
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

  let contYn = 'N';
  let nextKey = '';
  let rootData = {};
  const allRows = [];

  for (let page = 0; page < 30; page++) {
    if (page > 0) await sleep(250);
    let data;
    let headers;
    try {
      const resp = await callKiwoom(
        profileId,
        '/api/dostk/acnt',
        'kt00015',
        {
          strt_dt: cleanStart,
          end_dt: cleanEnd,
          tp: '0',
          stk_cd: '',
          crnc_cd: '',
          gds_tp: '0',
          frgn_stex_code: '',
          dmst_stex_tp: '%'
        },
        { contYn, nextKey }
      );
      data = resp.data;
      headers = resp.headers;
    } catch (err) {
      if (/501724|관련자료가\s*없습니다|조회된\s*(내역|자료)이\s*없습니다/.test(err.message || '')) {
        break;
      }
      throw err;
    }

    if (page === 0) rootData = data;
    const pageRows = Array.isArray(data?.trst_ovrl_trde_prps_array)
      ? data.trst_ovrl_trde_prps_array
      : Object.values(data || {}).find((v) => Array.isArray(v)) || [];
    allRows.push(...pageRows);

    const resContYn = String(headers['cont-yn'] || headers['Cont-Yn'] || '').trim().toUpperCase();
    const resNextKey = String(headers['next-key'] || headers['Next-Key'] || '').trim();
    if (resContYn === 'Y' && resNextKey) {
      contYn = 'Y';
      nextKey = resNextKey;
    } else {
      break;
    }
  }

  const dividends = [];
  for (let idx = 0; idx < allRows.length; idx++) {
    const row = allRows[idx];
    const rmrkNm = String(row.rmrk_nm || row.io_tp_nm || row.trde_kind_nm || '').trim();
    if (!/배당|분배/.test(rmrkNm) || /취소|출금/.test(rmrkNm)) continue;

    const rowDate = String(row.trde_dt || row.deal_dt || '').replace(/[^0-9]/g, '').slice(0, 8);
    if (rowDate.length !== 8) continue;

    const rawCode = String(row.stk_cd || '').trim().replace(/^A/i, '').toUpperCase();
    const name = String(row.stk_nm || rawCode || '배당금').trim();
    const grossKrw = Math.abs(Math.round(parseKiwoomNum(row.trde_amt || row.deal_amt || 0)));
    const taxKrw =
      Math.abs(Math.round(parseKiwoomNum(row.incm_tax || 0))) +
      Math.abs(Math.round(parseKiwoomNum(row.resi_tax || 0))) +
      Math.abs(Math.round(parseKiwoomNum(row.tax_sum_cmsn || 0)));
    const netRaw = Math.abs(Math.round(parseKiwoomNum(row.exct_amt || row.sttl_amt || 0)));
    const netKrw = netRaw > 0 ? netRaw : Math.max(0, grossKrw - taxKrw);
    const resolvedGross = grossKrw > 0 ? grossKrw : netKrw + taxKrw;
    if (netKrw <= 0 && resolvedGross <= 0) continue;

    dividends.push({
      date: rowDate,
      dealSq: String(row.trde_no || row.deal_no || idx + 1),
      code: rawCode,
      name,
      smryNm: rmrkNm,
      currency: 'KRW',
      grossAmount: resolvedGross,
      netAmount: netKrw,
      taxAmount: taxKrw,
      grossKrw: resolvedGross,
      netKrw,
      taxKrw,
      fxRate: 1
    });
  }

  return {
    startDate: cleanStart,
    endDate: cleanEnd,
    rawRowCount: allRows.length,
    dividends,
    rspMsg: rootData?.return_msg || ''
  };
}

/**
 * 키움 REST API 연결 테스트 (토큰 강제 재발급 + 계좌 잔고 호출 검증)
 */
export async function testKiwoomConnection(profileId) {
  const startedAt = Date.now();
  const cred = getKiwoomCredentials(profileId);
  if (!cred.appKey || !cred.appSecret) {
    throw new Error('등록된 키움증권 App Key / Secret Key가 없습니다.');
  }

  // 1. OAuth2 토큰 발급 테스트 (force=true로 실제 키/IP 유효성 검증)
  const tokenInfo = await getKiwoomToken(cred.id, true);

  // 2. 국내/미국 잔고 조회 간단 검증 (하나 이상 정상 응답이면 연결 OK)
  let krCount = null;
  let usCount = null;
  let detailMsg = 'OAuth 토큰 발급 정상';

  try {
    const { data: krData } = await callKiwoom(cred.id, '/api/dostk/acnt', 'kt00018', {
      qry_tp: '1',
      dmst_stex_tp: 'KRX'
    });
    krCount = Array.isArray(krData?.acnt_evlt_remn_indv_tot)
      ? krData.acnt_evlt_remn_indv_tot.length
      : 0;
  } catch {}

  try {
    const { data: usData } = await callKiwoom(cred.id, '/api/us/acnt', 'ust21070', {});
    const usRows = Array.isArray(usData?.result_list)
      ? usData.result_list
      : Object.values(usData || {}).find((v) => Array.isArray(v)) || [];
    usCount = usRows.length;
  } catch {}

  const parts = [];
  if (krCount !== null) parts.push(`국내 ${krCount}종목`);
  if (usCount !== null) parts.push(`미국 ${usCount}종목`);
  if (parts.length > 0) {
    detailMsg = `토큰 발급 및 계좌 조회 정상 (${parts.join(' · ')})`;
  }

  return {
    ok: true,
    profileId: cred.id,
    label: cred.label,
    env: tokenInfo.env,
    latencyMs: Date.now() - startedAt,
    krCount,
    usCount,
    message: detailMsg,
    testedAt: new Date().toISOString()
  };
}
