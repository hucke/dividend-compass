import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { searchStocks } from './scraper.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const TOKEN_CACHE_FILE = path.join(DATA_DIR, 'kbsec_token.json');

const DEFAULT_BASE_URL = (
  process.env.KBSEC_BASE_URL || 'https://developer.kbsec.com:32484'
).replace(/\/+$/, '');

// 🔒 조회 전용(Read-Only) 화이트리스트: 계좌 잔고/예수금/손익 조회 API만 허용, 주문/거래/이체 원천 차단
const ALLOWED_READ_ONLY_PATHS = new Set([
  '/api/v1/ssqm2952', // 국내주식 잔고현황 조회(체결기준)
  '/api/v1/ssqm2932', // 국내주식 잔고현황 조회(결제기준)
  '/api/v1/ssqm1801', // 국내주식 보유주식 조회
  '/api/v1/ssqm0004', // 국내주식 예수금내역
  '/api/v1/spqm2226', // 해외주식 계좌잔고평가조회
  '/api/v1/skqm3350', // 해외주식 주문가능금액현황조회 (외화 예수금)
  '/api/v1/spqm3390', // 해외주식 계좌증거금조회
  '/api/v1/spqm2207'  // 해외주식 매매손익 기간별
]);

const BLOCKED_TRADE_PATTERN =
  /\/(ssam|skam|spao|siam|order|ordr|ord|buy|sell|cxl|cancel|modify|amend|trade|trd|transfer|withdraw|deposit|loan|credit)/i;

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) || {};
    }
  } catch (e) {
    console.warn('KBSEC config read error:', e.message);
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
 * 로컬 NIC의 IPv4 주소와 MAC 주소(XX-XX-XX-XX-XX-XX) 감지
 * KB증권 Open API dataHeader.ipAddr / dataHeader.macAddr 규격 대응
 */
function detectNetworkInfo() {
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      if (!Array.isArray(entries)) continue;
      for (const net of entries) {
        if (
          net &&
          !net.internal &&
          (net.family === 'IPv4' || net.family === 4) &&
          net.address
        ) {
          const rawMac = String(net.mac || '').trim();
          const macAddr =
            rawMac && rawMac !== '00:00:00:00:00:00'
              ? rawMac.replace(/:/g, '-').toUpperCase()
              : '';
          return {
            ipAddr: net.address,
            macAddr
          };
        }
      }
    }
  } catch {}
  return { ipAddr: '', macAddr: '' };
}

function getScopeHash(appKey, baseUrl) {
  return crypto.createHash('sha256').update(`${appKey}|${baseUrl}`).digest('hex').slice(0, 12);
}

/**
 * 저장된 KB증권 계좌별 App Key 프로필 목록 로드 (.env 환경변수 포함)
 */
function loadRawProfiles() {
  const cfg = readConfig();
  const profiles = [];

  if (Array.isArray(cfg.kbsecProfiles)) {
    for (const p of cfg.kbsecProfiles) {
      if (p && p.id && p.appKey && p.appSecret) {
        profiles.push({
          id: String(p.id),
          label: String(p.label || 'KB증권 계좌').trim(),
          appKey: String(p.appKey).trim(),
          appSecret: String(p.appSecret).trim(),
          baseUrl: String(p.baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, ''),
          source: 'config',
          createdAt: p.createdAt || '',
          updatedAt: p.updatedAt || ''
        });
      }
    }
  }

  const envKey = (process.env.KBSEC_APP_KEY || '').trim();
  const envSecret = (process.env.KBSEC_APP_SECRET || '').trim();
  if (envKey && envSecret && !profiles.some((p) => p.appKey === envKey)) {
    profiles.unshift({
      id: 'kbsec-env',
      label: 'KB증권 환경변수(.env)',
      appKey: envKey,
      appSecret: envSecret,
      baseUrl: DEFAULT_BASE_URL,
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
export function listKbSecProfiles() {
  return loadRawProfiles().map((p) => ({
    id: p.id,
    label: p.label,
    baseUrl: p.baseUrl,
    maskedKey: maskKey(p.appKey),
    source: p.source
  }));
}

export function getKbSecCredentials(profileId) {
  const profiles = loadRawProfiles();
  if (profiles.length === 0) {
    return {
      id: '',
      label: '',
      appKey: '',
      appSecret: '',
      baseUrl: DEFAULT_BASE_URL,
      source: 'config'
    };
  }
  if (profileId) {
    const found = profiles.find((p) => p.id === String(profileId));
    if (found) return found;
  }
  return profiles[0];
}

/**
 * KB증권 계좌별 App Key 프로필 추가 또는 수정
 */
export function saveKbSecProfile({ id, label, appKey, appSecret, baseUrl }) {
  const cfg = readConfig();
  let list = Array.isArray(cfg.kbsecProfiles) ? [...cfg.kbsecProfiles] : [];

  const cleanKey = (appKey || '').trim();
  const cleanSecret = (appSecret || '').trim();
  const cleanBaseUrl = (baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '') || DEFAULT_BASE_URL;
  const now = new Date().toISOString();

  let savedProfile;

  if (id && list.some((p) => p.id === id)) {
    list = list.map((p) => {
      if (p.id !== id) return p;
      const nextKey = cleanKey || p.appKey;
      const nextSecret = cleanSecret || p.appSecret;
      const oldScope = getScopeHash(p.appKey, p.baseUrl || DEFAULT_BASE_URL);
      clearKbSecTokenCache(oldScope);
      savedProfile = {
        ...p,
        label: (label || '').trim() || p.label || 'KB증권 계좌',
        appKey: nextKey,
        appSecret: nextSecret,
        baseUrl: cleanBaseUrl,
        updatedAt: now
      };
      return savedProfile;
    });
  } else {
    if (!cleanKey || !cleanSecret) {
      throw new Error('App Key와 App Secret을 모두 입력하세요.');
    }
    const newId = `kbsec-${Date.now()}`;
    const defaultLabel = `KB증권 계좌 ${list.length + 1}`;
    savedProfile = {
      id: newId,
      label: (label || '').trim() || defaultLabel,
      appKey: cleanKey,
      appSecret: cleanSecret,
      baseUrl: cleanBaseUrl,
      createdAt: now,
      updatedAt: now
    };
    list.push(savedProfile);
  }

  cfg.kbsecProfiles = list;
  writeConfig(cfg);

  const newScope = getScopeHash(savedProfile.appKey, savedProfile.baseUrl);
  clearKbSecTokenCache(newScope);

  return {
    profile: {
      id: savedProfile.id,
      label: savedProfile.label,
      baseUrl: savedProfile.baseUrl,
      maskedKey: maskKey(savedProfile.appKey),
      source: 'config'
    },
    profiles: listKbSecProfiles()
  };
}

/**
 * 특정 KB증권 프로필 삭제
 */
export function deleteKbSecProfile(profileId) {
  const cfg = readConfig();
  const list = Array.isArray(cfg.kbsecProfiles) ? [...cfg.kbsecProfiles] : [];

  if (!profileId) {
    cfg.kbsecProfiles = [];
    writeConfig(cfg);
    clearKbSecTokenCache();
    return listKbSecProfiles();
  }

  const target = list.find((p) => p.id === profileId);
  if (target) {
    const scope = getScopeHash(target.appKey, target.baseUrl || DEFAULT_BASE_URL);
    clearKbSecTokenCache(scope);
  }

  cfg.kbsecProfiles = list.filter((p) => p.id !== profileId);
  writeConfig(cfg);
  return listKbSecProfiles();
}

function readAllTokenCache() {
  try {
    if (!fs.existsSync(TOKEN_CACHE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(TOKEN_CACHE_FILE, 'utf-8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function clearKbSecTokenCache(scope) {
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

function readTokenCache(scope, currentIp) {
  const all = readAllTokenCache();
  const entry = all[scope];
  // 만료 5분 전 여유 + 로컬 IP 변경 시 자동 무효화
  if (
    entry &&
    entry.token &&
    entry.exp > Date.now() + 300_000 &&
    (!currentIp || !entry.ipAddr || entry.ipAddr === currentIp)
  ) {
    return entry.token;
  }
  return null;
}

function writeTokenCache(scope, token, expiresInSec = 86400, ipAddr = '') {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const all = readAllTokenCache();
    const ttlSec = Number(expiresInSec) || 86400;
    all[scope] = {
      token,
      ipAddr,
      exp: Date.now() + ttlSec * 1000
    };
    fs.writeFileSync(TOKEN_CACHE_FILE, JSON.stringify(all, null, 2), 'utf-8');
  } catch {}
}

function parseKbNum(val) {
  const s = String(val ?? '')
    .trim()
    .replace(/,/g, '');
  if (!s || s === '+' || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function pickFirstValue(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
      return obj[k];
    }
  }
  return undefined;
}

function pickFirstNum(obj, keys) {
  const v = pickFirstValue(obj, keys);
  if (v === undefined) return 0;
  return parseKbNum(v);
}

function extractRecords(dataBody) {
  if (!dataBody || typeof dataBody !== 'object') return [];
  const preferredKeys = [
    'Record',
    'record',
    'records',
    'list',
    'LIST',
    'grid',
    'GRID',
    'output',
    'output1',
    'Output_1',
    'items',
    'data'
  ];
  for (const key of preferredKeys) {
    if (Array.isArray(dataBody[key])) {
      return dataBody[key];
    }
  }
  // 객체 내부에서 첫 번째 배열 필드 자동 탐색
  for (const val of Object.values(dataBody)) {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
      return val;
    }
  }
  return [];
}

function normalizeKrCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  // ISIN 형태 (예: KR7005930003) -> 6자리 단축코드 추출
  const isinMatch = s.match(/^KR\d([0-9A-Z]{6})\d{3}$/);
  if (isinMatch) return isinMatch[1];
  // 앞자리 A/Q/J 등 접두사가 붙은 국내 7자리 코드(예: A005930)만 접두사 제거 (TLT 등 영문 티커 손상 방지)
  const prefixedKr = s.match(/^[A-Z](\d{5}[0-9A-Z])$/);
  if (prefixedKr) return prefixedKr[1];
  return s;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorMessage(payload, fallback = '') {
  if (!payload || typeof payload !== 'object') return fallback;
  const header = payload.dataHeader || {};
  const body = payload.dataBody || {};
  const candidates = [
    body.o_msg,
    body.msg,
    body.message,
    body.error_description,
    body.rsp_msg,
    header.processMessage,
    header.resultMessage,
    header.message,
    header.msg,
    payload.o_msg,
    payload.msg,
    payload.message,
    payload.error_description,
    payload.error
  ];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (s) return s;
  }
  return fallback;
}

/**
 * KB증권 Open API OAuth2 토큰 발급 (POST /oauth2/token)
 */
async function getKbSecToken(profileId, force = false) {
  const { id, appKey, appSecret, baseUrl } = getKbSecCredentials(profileId);
  if (!appKey || !appSecret) {
    throw new Error('KB증권 Open API App Key와 App Secret을 먼저 등록해주세요.');
  }
  const netInfo = detectNetworkInfo();
  const scope = getScopeHash(appKey, baseUrl);

  if (!force) {
    const cached = readTokenCache(scope, netInfo.ipAddr);
    if (cached) {
      return { token: cached, appKey, baseUrl, scope, profileId: id, netInfo };
    }
  }

  try {
    const res = await axios.post(
      `${baseUrl}/oauth2/token`,
      {
        dataHeader: {
          ipAddr: netInfo.ipAddr,
          macAddr: netInfo.macAddr
        },
        dataBody: {
          grantType: 'client_credentials',
          appKey,
          appSecret
        }
      },
      {
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );

    const root = res.data || {};
    const body = root.dataBody || root;
    const token = body.access_token || body.accessToken;
    if (!token) {
      const msg = extractErrorMessage(
        root,
        '토큰 발급 응답에 access_token이 없습니다. (App Key/Secret을 확인해주세요)'
      );
      throw new Error(`KB증권 토큰 발급 실패: ${msg}`);
    }

    const expiresIn = Number(body.expires_in || body.expiresIn || 86400);
    writeTokenCache(scope, token, expiresIn, netInfo.ipAddr);
    return { token, appKey, baseUrl, scope, profileId: id, netInfo };
  } catch (err) {
    if (err.message?.startsWith('KB증권 토큰 발급 실패')) {
      throw err;
    }
    const msg = extractErrorMessage(err.response?.data, err.message);
    throw new Error(`KB증권 토큰 발급 실패: ${msg}`);
  }
}

/**
 * KB증권 Open API OAuth2 토큰 폐기 (POST /oauth2/revoke)
 */
export async function revokeKbSecToken(profileId) {
  const { appKey, appSecret, baseUrl } = getKbSecCredentials(profileId);
  if (!appKey || !appSecret) {
    return { revoked: false, message: '등록된 KB증권 API 키가 없습니다.' };
  }
  const scope = getScopeHash(appKey, baseUrl);
  const all = readAllTokenCache();
  const cachedToken = all[scope]?.token;
  clearKbSecTokenCache(scope);

  if (!cachedToken) {
    return { revoked: false, message: '캐시된 토큰이 없어 로컬 캐시만 초기화했습니다.' };
  }

  const netInfo = detectNetworkInfo();
  try {
    const res = await axios.post(
      `${baseUrl}/oauth2/revoke`,
      {
        dataHeader: {
          ipAddr: netInfo.ipAddr,
          macAddr: netInfo.macAddr
        },
        dataBody: {
          token: cachedToken,
          appKey,
          appSecret
        }
      },
      {
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );
    const body = res.data?.dataBody || res.data || {};
    const revoked = String(body.tokenRevoke || '').toUpperCase() === 'Y';
    return {
      revoked,
      message: revoked ? 'KB증권 접근 토큰이 정상적으로 폐기되었습니다.' : '로컬 토큰 캐시를 초기화했습니다.'
    };
  } catch (err) {
    return {
      revoked: false,
      message: `원격 폐기 요청 중 오류가 발생했으나 로컬 토큰 캐시는 초기화되었습니다. (${err.message})`
    };
  }
}

/**
 * KB증권 Open API 공용 REST 호출 (조회 전용 화이트리스트 가드, 401 시 1회 토큰 재발급)
 */
async function callKbSec(profileId, apiPath, dataBody = {}) {
  const normalizedPath = String(apiPath || '').trim().toLowerCase();

  if (
    BLOCKED_TRADE_PATTERN.test(normalizedPath) ||
    !ALLOWED_READ_ONLY_PATHS.has(normalizedPath)
  ) {
    throw new Error(
      `보안 제한: 조회 전용(Read-Only) 모드이므로 거래 및 미허용 API(${normalizedPath})는 호출할 수 없습니다.`
    );
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const { token, appKey, baseUrl, scope, netInfo } = await getKbSecToken(
      profileId,
      attempt === 1
    );
    try {
      const res = await axios.post(
        `${baseUrl}${normalizedPath}`,
        {
          dataHeader: {
            ipAddr: netInfo.ipAddr,
            macAddr: netInfo.macAddr
          },
          dataBody
        },
        {
          headers: {
            'Content-Type': 'application/json',
            appKey,
            Authorization: `bearer ${token}`
          },
          timeout: 12000
        }
      );

      const root = res.data || {};
      const header = root.dataHeader || {};
      const body = root.dataBody || root;

      // HTTP 200 응답 내부의 에러 상태 확인
      const resultCode = String(header.resultCode || header.processCode || '').trim();
      const errMsg = extractErrorMessage(root, '');
      const looksLikeAuthErr =
        /토큰|token|인증|만료|unauthorized|invalid.*token/i.test(errMsg);

      if (attempt === 0 && looksLikeAuthErr) {
        clearKbSecTokenCache(scope);
        continue;
      }

      if (
        resultCode &&
        resultCode !== '0' &&
        resultCode !== '00' &&
        resultCode !== '0000' &&
        resultCode !== '200' &&
        !/^ok|success$/i.test(resultCode)
      ) {
        throw new Error(`KB증권 API 응답 오류 (${normalizedPath}): ${errMsg || resultCode}`);
      }

      return { dataHeader: header, dataBody: body, raw: root };
    } catch (err) {
      if (err.message?.startsWith('KB증권 API 응답 오류')) {
        throw err;
      }
      const status = err.response?.status;
      const bodyText = JSON.stringify(err.response?.data || {});
      if (
        attempt === 0 &&
        (status === 401 || /토큰|token|unauthorized|만료/i.test(bodyText))
      ) {
        clearKbSecTokenCache(scope);
        continue;
      }
      const msg = extractErrorMessage(err.response?.data, err.message);
      throw new Error(`KB증권 API 호출 실패 (${normalizedPath}): ${msg}`);
    }
  }
}

/**
 * 국내주식 잔고 및 예수금 조회
 * - SSQM2952 (잔고현황 조회 체결기준) 메인 조회
 * - 보유종목 코드 보완 필요 시 SSQM1801 (보유주식 조회) 보조 조회
 * - 예수금 상세 조회를 위해 SSQM0004 (예수금내역) 보조 조회
 */
export async function fetchKbKrBalance(profileId) {
  const { dataBody: balBody } = await callKbSec(profileId, '/api/v1/ssqm2952', {
    excg_mktpr_ccd: 'A' // A: 통합시세
  });

  let rows = extractRecords(balBody);

  // SSQM2952에 레코드가 없거나 종목코드가 없는 경우 SSQM1801로 보완 시도
  const hasCodeInRows = rows.some((r) =>
    Boolean(pickFirstValue(r, ['is_cd', 'stnd_is_cd', 'is_no', 'stk_cd', 'pdno']))
  );

  if (rows.length === 0 || !hasCodeInRows) {
    try {
      await sleep(200);
      const all1801Rows = [];
      let nxtKey = '';
      for (let page = 0; page < 10; page++) {
        if (page > 0) await sleep(200);
        const { dataBody: holdBody } = await callKbSec(profileId, '/api/v1/ssqm1801', {
          inq_clsf: '0',
          is_no: '',
          mkt_tm_ccd: '1',
          nxt_key: nxtKey
        });
        const pageRows = extractRecords(holdBody);
        all1801Rows.push(...pageRows);
        const nextVal = String(holdBody?.nxt_key || '').trim();
        if (nextVal && pageRows.length > 0 && nextVal !== nxtKey) {
          nxtKey = nextVal;
        } else {
          break;
        }
      }

      if (rows.length === 0 && all1801Rows.length > 0) {
        rows = all1801Rows;
      } else if (rows.length > 0 && all1801Rows.length > 0) {
        // 종목명 기준으로 SSQM1801의 종목코드를 SSQM2952 레코드에 병합
        const codeByName = new Map();
        for (const r of all1801Rows) {
          const nm = String(pickFirstValue(r, ['is_nm', 'stk_nm', 'prdt_name']) || '').trim();
          const cd = normalizeKrCode(
            pickFirstValue(r, ['is_cd', 'stnd_is_cd', 'is_no', 'stk_cd', 'pdno'])
          );
          if (nm && cd) codeByName.set(nm, cd);
        }
        rows = rows.map((r) => {
          const existingCd = pickFirstValue(r, ['is_cd', 'stnd_is_cd', 'is_no', 'stk_cd', 'pdno']);
          if (existingCd) return r;
          const nm = String(pickFirstValue(r, ['is_nm', 'stk_nm', 'prdt_name']) || '').trim();
          const matchedCd = codeByName.get(nm);
          return matchedCd ? { ...r, is_cd: matchedCd } : r;
        });
      }
    } catch (err) {
      console.warn('KBSEC SSQM1801 fallback warning:', err.message);
    }
  }

  // 종목 코드 기준 정규화 및 중복 제거
  const itemMap = new Map();
  for (const row of rows) {
    const rawName = String(
      pickFirstValue(row, ['is_nm', 'stk_nm', 'prdt_name', 'hngl_is_nm']) || ''
    ).trim();
    let code = normalizeKrCode(
      pickFirstValue(row, ['is_cd', 'stnd_is_cd', 'is_no', 'shrt_is_cd', 'stk_cd', 'pdno'])
    );
    const qty = Math.round(
      Math.abs(
        pickFirstNum(row, ['hld_q', 'bal_q', 'cblc_qty', 'rmnd_qty', 'poss_qty', 'ord_psbl_q'])
      )
    );
    if (qty <= 0) continue;

    // 종목코드가 응답에 아예 없는 경우 종목명으로 검색 매핑 시도
    if (!code && rawName) {
      try {
        const searchRes = await searchStocks(rawName, 'KR');
        const exact = searchRes.find((s) => s.name === rawName) || searchRes[0];
        if (exact?.code) code = exact.code;
      } catch {}
    }
    if (!code) continue;

    const purchasePrice =
      Math.abs(
        pickFirstNum(row, ['byng_avr_prc', 'avr_byng_prc', 'byng_prc', 'pchs_avg_pric', 'pur_pric'])
      ) || undefined;
    const currentPrice = Math.abs(
      pickFirstNum(row, ['now_prc', 'cur_prc', 'stck_prpr', 'clsg_prc', 'evl_prc'])
    );
    const evalAmount =
      Math.abs(pickFirstNum(row, ['val_amt', 'evl_amt', 'evlu_amt', 'scrts_val_amt'])) ||
      (currentPrice > 0 ? Math.round(currentPrice * qty) : 0);
    const returnRate = pickFirstNum(row, ['val_yld', 'prft_rt', 'evlu_pfls_rt', 'yld']);

    itemMap.set(code, {
      code,
      name: rawName || code,
      quantity: qty,
      purchasePrice,
      currentPrice,
      evalAmount,
      returnRate,
      includedInCalendar: true
    });
  }

  const items = Array.from(itemMap.values());
  const totalEval =
    Math.abs(
      pickFirstNum(balBody, [
        'scrts_nt_val_amt',
        'tot_val_amt',
        'tot_evl_amt',
        'scrts_val_amt',
        'stk_val_amt'
      ])
    ) || items.reduce((sum, it) => sum + (Number(it.evalAmount) || 0), 0);
  const totalAsset = Math.abs(
    pickFirstNum(balBody, ['nt_asts_val_amt', 'tot_asts_amt', 'tot_asts_val_amt', 'prsm_asts_amt'])
  );

  let deposit = Math.max(
    0,
    pickFirstNum(balBody, ['dnca_tot_amt', 'dps_amt', 'entr', 'd2_dps_amt', 'cash_bal_amt']) ||
      (totalAsset > totalEval ? totalAsset - totalEval : 0)
  );
  let d2Deposit = pickFirstNum(balBody, ['d2_dps_amt', 'nxdy_excc_amt', 'd2_entr']) || deposit;

  // 예수금 상세 조회 (SSQM0004) 보조 호출
  try {
    await sleep(200);
    const { dataBody: depBody } = await callKbSec(profileId, '/api/v1/ssqm0004', {
      is_no: ''
    });
    const d0 = pickFirstNum(depBody, ['dnca_tot_amt', 'dps_amt', 'd0_dps_amt', 'entr', 'cash_amt']);
    const d2 = pickFirstNum(depBody, [
      'd2_dps_amt',
      'prvs_rcdl_excc_amt',
      'd2_entr',
      'nxdy2_dps_amt',
      'dnca_d2_amt'
    ]);
    if (d0 !== 0 || d2 !== 0) {
      deposit = d0 || d2;
      d2Deposit = d2 || d0;
    }
  } catch (err) {
    console.warn('KBSEC SSQM0004 fallback warning:', err.message);
  }

  return {
    market: 'KR',
    summary: {
      deposit,
      d2Deposit,
      totalAsset: totalAsset || totalEval + d2Deposit,
      totalEval
    },
    rspMsg: String(balBody?.o_msg || balBody?.msg || ''),
    items
  };
}

/**
 * 해외주식(미국) 잔고 및 외화(USD) 예수금 조회
 * - SPQM2226 (해외주식계좌잔고평가조회)
 * - SKQM3350 (주문가능금액현황조회 - 외화 예수금 보조)
 */
export async function fetchKbUsBalance(profileId) {
  let cnF = '';
  let nxtKey = '';
  let rootBody = {};
  const allRows = [];

  for (let page = 0; page < 10; page++) {
    if (page > 0) await sleep(200);
    const { dataBody } = await callKbSec(profileId, '/api/v1/spqm2226', {
      std_crncy_f: '1', // 1: 외화기준
      exch_r_aplc_f: '1', // 1: 환전시매도환율
      fee_clsf: '0', // 0: 포함
      cn_f: cnF,
      nxt_key: nxtKey,
      mktpr_aplc_clsf: ''
    });

    if (page === 0) {
      rootBody = dataBody || {};
    }

    const pageRows = extractRecords(dataBody);
    allRows.push(...pageRows);

    const nextCn = String(dataBody?.cn_f || '').trim().toUpperCase();
    const nextKeyVal = String(dataBody?.nxt_key || '').trim();
    if ((nextCn === 'Y' || nextCn === '1') && nextKeyVal && nextKeyVal !== nxtKey) {
      cnF = nextCn;
      nxtKey = nextKeyVal;
    } else {
      break;
    }
  }

  const rawItemMap = new Map();
  for (const row of allRows) {
    // 통화가 지정된 경우 USD 종목 위주로 필터 (통화 정보 없으면 포함)
    const currencyCode = String(
      pickFirstValue(row, ['crncy_cd', 'tr_crcy_cd', 'cur_cd', 'crcy_cd']) || ''
    )
      .trim()
      .toUpperCase();
    if (currencyCode && currencyCode !== 'USD') continue;

    const ticker = String(
      pickFirstValue(row, [
        'sym_cd',
        'ovrs_pdno',
        'is_cd',
        'shrt_is_cd',
        'stnd_is_cd',
        'stk_cd',
        'ticker'
      ]) || ''
    )
      .trim()
      .toUpperCase();
    const qty = Math.abs(
      pickFirstNum(row, [
        'hld_q',
        'bal_q',
        'ovrs_cblc_qty',
        'cblc_qty',
        'poss_qty',
        'rmnd_qty',
        'cns_bse_bnc_qty'
      ])
    );
    if (!ticker || qty <= 0) continue;

    const purchasePrice =
      Math.abs(
        pickFirstNum(row, [
          'frcr_byng_avr_prc',
          'byng_avr_prc',
          'pchs_avg_pric',
          'avr_byng_prc',
          'frgn_byng_avr_prc',
          'avg_prc'
        ])
      ) || undefined;
    const currentPrice = Math.abs(
      pickFirstNum(row, [
        'frcr_now_prc',
        'now_prc',
        'now_pric2',
        'cur_prc',
        'frgn_now_prc',
        'clsg_prc'
      ])
    );
    const evalAmount =
      Math.abs(
        pickFirstNum(row, [
          'frcr_val_amt',
          'ovrs_stck_evlu_amt',
          'val_amt',
          'evl_amt',
          'frgn_val_amt'
        ])
      ) || (currentPrice > 0 ? Number((currentPrice * qty).toFixed(2)) : 0);
    const returnRate = pickFirstNum(row, [
      'val_yld',
      'frcr_val_yld',
      'evlu_pfls_rt',
      'prft_rt',
      'yld'
    ]);

    rawItemMap.set(ticker, {
      ticker,
      name: String(
        pickFirstValue(row, ['is_nm', 'ovrs_item_name', 'hngl_is_nm', 'eng_is_nm', 'stk_nm']) ||
          ticker
      ).trim(),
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
    Math.abs(
      pickFirstNum(rootBody, [
        'tot_frcr_val_amt',
        'frcr_tot_val_amt',
        'tot_val_amt',
        'frgn_tot_val_amt'
      ])
    ) || resolvedItems.reduce((sum, it) => sum + (Number(it.evalAmount) || 0), 0);

  let deposit = pickFirstNum(rootBody, [
    'frcr_dps_amt',
    'usd_dps_amt',
    'frcr_dncl_amt',
    'dps_amt'
  ]);

  // 외화(USD) 주문가능 예수금 보조 조회 (SKQM3350)
  if (!deposit) {
    try {
      await sleep(200);
      const { dataBody: cashBody } = await callKbSec(profileId, '/api/v1/skqm3350', {});
      const cashRows = extractRecords(cashBody);
      const usdRow = cashRows.find((r) => {
        const cur = String(
          pickFirstValue(r, ['crncy_cd', 'cur_cd', 'crcy_cd', 'tr_crcy_cd']) || ''
        )
          .trim()
          .toUpperCase();
        return cur === 'USD';
      });
      if (usdRow) {
        deposit = pickFirstNum(usdRow, [
          'frcr_dps_amt',
          'ord_psbl_amt',
          'frcr_ord_psbl_amt',
          'dps_amt',
          'dnca_amt'
        ]);
      } else {
        deposit = pickFirstNum(cashBody, [
          'usd_dps_amt',
          'frcr_dps_amt',
          'usd_ord_psbl_amt',
          'ord_psbl_amt'
        ]);
      }
    } catch (err) {
      console.warn('KBSEC SKQM3350 fallback warning:', err.message);
    }
  }

  return {
    market: 'US',
    summary: {
      deposit,
      totalAsset: Number((totalEval + deposit).toFixed(2)),
      totalEval: Number(totalEval.toFixed(2))
    },
    rspMsg: String(rootBody?.o_msg || rootBody?.msg || ''),
    items: resolvedItems
  };
}

/**
 * KB증권 Open API 연결 테스트 (토큰 강제 재발급 + 국내/해외 잔고 조회 검증)
 */
export async function testKbSecConnection(profileId) {
  const startedAt = Date.now();
  const cred = getKbSecCredentials(profileId);
  if (!cred.appKey || !cred.appSecret) {
    throw new Error('등록된 KB증권 App Key / App Secret이 없습니다.');
  }

  await getKbSecToken(cred.id, true);

  let krCount = null;
  let usCount = null;
  let detailMsg = 'KB증권 OAuth 토큰 발급 정상';

  try {
    const { dataBody: krBody } = await callKbSec(cred.id, '/api/v1/ssqm2952', {
      excg_mktpr_ccd: 'A'
    });
    krCount = extractRecords(krBody).length;
  } catch {}

  try {
    const { dataBody: usBody } = await callKbSec(cred.id, '/api/v1/spqm2226', {
      rgn_ccd: 'US',
      excg_cd: ''
    });
    usCount = extractRecords(usBody).length;
  } catch {}

  const parts = [];
  if (krCount !== null) parts.push(`국내 ${krCount}종목`);
  if (usCount !== null) parts.push(`해외 ${usCount}종목`);
  if (parts.length > 0) {
    detailMsg = `토큰 발급 및 계좌 조회 정상 (${parts.join(' · ')})`;
  }

  return {
    ok: true,
    profileId: cred.id,
    label: cred.label,
    baseUrl: cred.baseUrl,
    latencyMs: Date.now() - startedAt,
    krCount,
    usCount,
    message: detailMsg,
    testedAt: new Date().toISOString()
  };
}
