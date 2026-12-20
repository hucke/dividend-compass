import axios from 'axios';
import AdmZip from 'adm-zip';
import * as cheerio from 'cheerio';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const CORP_MAP_FILE = path.join(DATA_DIR, 'corp_codes.json');

// 인메모리 캐시
const dartCache = new Map();
let corpCodeMap = null;

function getCached(key) {
  const item = dartCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    dartCache.delete(key);
    return null;
  }
  return item.data;
}

function setCache(key, data, ttlSeconds = 3600) {
  dartCache.set(key, {
    data,
    expiresAt: Date.now() + ttlSeconds * 1000
  });
}

// 1. DART API 인증키 관리 (.env 우선, 없으면 server/data/config.json)
export function getDartApiKey() {
  if (process.env.DART_API_KEY && process.env.DART_API_KEY.trim()) {
    return process.env.DART_API_KEY.trim();
  }
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      if (cfg.dartApiKey && cfg.dartApiKey.trim()) {
        return cfg.dartApiKey.trim();
      }
    }
  } catch (e) {
    console.warn('Config read error:', e.message);
  }
  return '';
}

export function getDartApiKeySource() {
  if (process.env.DART_API_KEY && process.env.DART_API_KEY.trim()) {
    return 'env';
  }
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      if (cfg.dartApiKey && cfg.dartApiKey.trim()) {
        return 'config';
      }
    }
  } catch {}
  return 'none';
}

export function deleteDartApiKey() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      delete cfg.dartApiKey;
      cfg.updatedAt = new Date().toISOString();
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
    } catch (e) {
      console.warn('DART config delete error:', e.message);
    }
  }
  dartCache.clear();
  return true;
}

export async function testDartConnection() {
  const apiKey = getDartApiKey();
  if (!apiKey) {
    throw new Error('OpenDART API 키가 등록되어 있지 않습니다.');
  }
  const startedAt = Date.now();
  // 삼성전자(고유번호 00126380) 기업개황 가벼운 조회로 인증키 유효성 검증
  const url = `https://opendart.fss.or.kr/api/company.json?crtfc_key=${encodeURIComponent(apiKey)}&corp_code=00126380`;
  const res = await axios.get(url, { timeout: 10000 });
  const latencyMs = Date.now() - startedAt;
  const status = String(res.data?.status || '');
  if (status !== '000') {
    throw new Error(
      `OpenDART 인증 실패 (${status || 'ERR'}): ${res.data?.message || '키를 확인하세요.'}`
    );
  }
  return {
    ok: true,
    message: `OpenDART 연결 성공 (${res.data?.corp_name || '공시 조회 정상'})`,
    latencyMs,
    testedAt: new Date().toISOString()
  };
}

export function saveDartApiKey(apiKey) {
  const cleaned = (apiKey || '').trim();
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  let cfg = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch {}
  }
  cfg.dartApiKey = cleaned;
  cfg.updatedAt = new Date().toISOString();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');

  // 캐시 초기화 (새 키로 재조회 유도)
  dartCache.clear();
  return cleaned;
}

// 2. DART 고유번호(corp_code) 매핑 로드 (6자리 종목코드 -> 8자리 DART 고유번호)
async function ensureCorpCodeMap(apiKey) {
  if (corpCodeMap) return corpCodeMap;

  // 로컬 캐시 파일 확인 (7일 유효)
  try {
    if (fs.existsSync(CORP_MAP_FILE)) {
      const stat = fs.statSync(CORP_MAP_FILE);
      const ageDays = (Date.now() - stat.mtimeMs) / (1000 * 60 * 60 * 24);
      if (ageDays < 7) {
        corpCodeMap = JSON.parse(fs.readFileSync(CORP_MAP_FILE, 'utf-8'));
        return corpCodeMap;
      }
    }
  } catch (e) {
    console.warn('Corp map cache read error:', e.message);
  }

  // OpenDART corpCode.xml ZIP 다운로드 및 파싱
  try {
    const url = `https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key=${encodeURIComponent(apiKey)}`;
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });

    const zip = new AdmZip(Buffer.from(res.data));
    const entries = zip.getEntries();
    const xmlEntry = entries.find(e => e.entryName.toUpperCase().includes('CORPCODE'));
    if (!xmlEntry) throw new Error('CORPCODE.xml not found in zip');

    const xmlText = xmlEntry.getData().toString('utf-8');
    const $ = cheerio.load(xmlText, { xmlMode: true });

    const map = {};
    $('list').each((_, el) => {
      const stockCode = $(el).find('stock_code').text().trim();
      const corpCode = $(el).find('corp_code').text().trim();
      if (stockCode && stockCode.length === 6 && corpCode) {
        map[stockCode] = corpCode;
      }
    });

    if (Object.keys(map).length > 0) {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(CORP_MAP_FILE, JSON.stringify(map), 'utf-8');
      corpCodeMap = map;
      return corpCodeMap;
    }
  } catch (err) {
    console.error('Failed to download DART corpCode.xml:', err.message);
  }
  return null;
}

function formatYyyymmdd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function formatDotDate(str) {
  if (!str) return null;
  const cleaned = str.replace(/\D/g, '');
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 4)}.${cleaned.slice(4, 6)}.${cleaned.slice(6, 8)}`;
  }
  return str;
}

// 3. 특정 종목의 DART 공식 배당 정보 및 최신 배당 결정 공시 조회
// DART 현금·현물배당결정 공시 원문(document.xml) 파싱 헬퍼
async function fetchDividendDecisionFromDocument(apiKey, rceptNo) {
  try {
    const res = await axios.get('https://opendart.fss.or.kr/api/document.xml', {
      params: { crtfc_key: apiKey, rcept_no: rceptNo },
      responseType: 'arraybuffer',
      timeout: 8000
    });
    const zip = new AdmZip(Buffer.from(res.data));
    const entries = zip.getEntries();
    if (!entries || entries.length === 0) return null;

    const rawXml = entries[0].getData().toString('utf-8');
    const plain = rawXml
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const divTypeMatch = plain.match(/1\.\s*배당구분\s+([^\s\d]+(?:배당)?)/);
    const divType = divTypeMatch ? divTypeMatch[1] : '현금배당';

    const dpsSectionMatch = plain.match(/3\.\s*1주당\s*배당금[\s\S]*?(?=4\.\s*시가배당률|$)/);
    const dpsSection = dpsSectionMatch ? dpsSectionMatch[0] : '';
    const commonDpsMatch = dpsSection.match(/보통주식\s+([\d,]+)/);
    const prefDpsMatch = dpsSection.match(/종류주식\s+([\d,]+)/);

    const yieldSectionMatch = plain.match(/4\.\s*시가배당률[\s\S]*?(?=5\.\s*배당금총액|$)/);
    const yieldSection = yieldSectionMatch ? yieldSectionMatch[0] : '';
    const commonYieldMatch = yieldSection.match(/보통주식\s+([\d.,]+)/);

    const recordMatch = plain.match(/6\.\s*배당기준일\s+(\d{4}[-.]\d{2}[-.]\d{2})/);
    const payMatch = plain.match(/7\.\s*배당금지급\s*예정일자\s+(\d{4}[-.]\d{2}[-.]\d{2})/);
    const boardMatch = plain.match(/10\.\s*이사회결의일(?:\(결정일\))?\s+(\d{4}[-.]\d{2}[-.]\d{2})/);

    const toNum = (m) => {
      if (!m) return null;
      const n = Number(String(m[1]).replace(/,/g, ''));
      return !isNaN(n) && n > 0 ? n : null;
    };

    const commonDps = toNum(commonDpsMatch);
    const preferredDps = toNum(prefDpsMatch);
    const commonYield = toNum(commonYieldMatch);
    const recordDate = recordMatch ? formatDotDate(recordMatch[1]) : null;
    const payDate = payMatch ? formatDotDate(payMatch[1]) : null;
    const boardDate = boardMatch ? formatDotDate(boardMatch[1]) : null;

    if (!recordDate && !payDate && !commonDps && !preferredDps) {
      return null;
    }

    return {
      rceptNo,
      dartUrl: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rceptNo}`,
      divType,
      recordDate,
      payDate,
      boardDate,
      commonDps,
      preferredDps,
      commonYield
    };
  } catch (err) {
    console.warn(`DART document parse error (${rceptNo}):`, err.message);
    return null;
  }
}

export async function getDartStockDividendInfo(stockCode) {
  const apiKey = getDartApiKey();
  if (!apiKey) {
    return { configured: false };
  }

  // 우선주 코드(예: 005935) 등은 본주(005930)와 별개 혹은 동일 corp_code 확인
  const cacheKey = `dart_stock_${stockCode}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const map = await ensureCorpCodeMap(apiKey);
    if (!map) {
      return { configured: true, error: 'DART 고유번호 매핑 실패 (인증키를 확인해주세요)' };
    }

    // 우선주(끝자리 5,7,9 등)가 매핑에 없으면 본주(끝자리 0)로 보조 매핑
    let corpCode = map[stockCode];
    if (!corpCode && stockCode.length === 6) {
      corpCode = map[`${stockCode.slice(0, 5)}0`];
    }

    if (!corpCode) {
      return { configured: true, supported: false, reason: 'DART 상장사 공시 대상이 아님 (ETF 등)' };
    }

    const now = new Date();
    const oneYearAgo = new Date(now);
    oneYearAgo.setFullYear(now.getFullYear() - 1);
    const bgnDe = formatYyyymmdd(oneYearAgo);
    const endDe = formatYyyymmdd(now);

    // 3-1) 거래소 공시(pblntf_ty=I) + 일반 공시 목록(list.json) + 배당에 관한 사항(alotMatter.json)
    const currentYear = now.getFullYear();
    const targetYears = [currentYear - 1, currentYear - 2]; // 최근 확정 사업보고서 연도

    const [exchangeListRes, listRes, matterRes] = await Promise.allSettled([
      axios.get('https://opendart.fss.or.kr/api/list.json', {
        params: { crtfc_key: apiKey, corp_code: corpCode, bgn_de: bgnDe, end_de: endDe, pblntf_ty: 'I', page_count: 100 },
        timeout: 6000
      }),
      axios.get('https://opendart.fss.or.kr/api/list.json', {
        params: { crtfc_key: apiKey, corp_code: corpCode, bgn_de: bgnDe, end_de: endDe, page_count: 40 },
        timeout: 6000
      }),
      axios.get('https://opendart.fss.or.kr/api/alotMatter.json', {
        params: { crtfc_key: apiKey, corp_code: corpCode, bsns_year: String(targetYears[0]), reprt_code: '11011' },
        timeout: 6000
      })
    ]);

    const exchangeItems =
      exchangeListRes.status === 'fulfilled' && exchangeListRes.value.data?.status === '000'
        ? exchangeListRes.value.data.list || []
        : [];
    const generalItems =
      listRes.status === 'fulfilled' && listRes.value.data?.status === '000'
        ? listRes.value.data.list || []
        : [];

    // A) 현금·현물배당 결정 공시 원문 파싱 (배당기준일, 배당금지급예정일, 보통주/우선주 1주당 배당금)
    const decisionRceptNos = [];
    const seenDecisionRcept = new Set();
    [...exchangeItems, ...generalItems].forEach((item) => {
      const rName = (item.report_nm || '').trim();
      if (/현금.*배당결정/.test(rName) && item.rcept_no && !seenDecisionRcept.has(item.rcept_no)) {
        seenDecisionRcept.add(item.rcept_no);
        decisionRceptNos.push(item.rcept_no);
      }
    });

    const parsedDecisions = await Promise.all(
      decisionRceptNos.slice(0, 6).map((rNo) => fetchDividendDecisionFromDocument(apiKey, rNo))
    );
    const decisions = parsedDecisions
      .filter(Boolean)
      .sort((a, b) => (b.recordDate || b.payDate || '').localeCompare(a.recordDate || a.payDate || ''));

    // B) 배당 관련 공시 목록 (중복 제거)
    const disclosures = [];
    const seenDisclosures = new Set();
    [...exchangeItems, ...generalItems].forEach((item) => {
      if (item.report_nm && /배당|분배/.test(item.report_nm) && !seenDisclosures.has(item.rcept_no)) {
        seenDisclosures.add(item.rcept_no);
        disclosures.push({
          rceptNo: item.rcept_no,
          reportName: item.report_nm.trim(),
          rceptDate: formatDotDate(item.rcept_dt),
          flrName: item.flr_nm,
          dartUrl: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${item.rcept_no}`
        });
      }
    });
    disclosures.sort((a, b) => (b.rceptDate || '').localeCompare(a.rceptDate || ''));

    // C) 사업보고서 공식 배당에 관한 사항 (alotMatter.json)
    let officialSummary = null;
    if (matterRes.status === 'fulfilled' && matterRes.value.data?.status === '000') {
      const mList = matterRes.value.data.list || [];
      const summary = {
        year: String(targetYears[0]),
        commonDps: null,
        preferredDps: null,
        payoutRatio: null,
        commonYield: null,
        totalDividendMillion: null
      };

      mList.forEach(row => {
        const se = row.se || '';
        const knd = row.stock_knd || '';
        const val = Number(String(row.thstrm || '').replace(/,/g, ''));
        if (isNaN(val)) return;

        if (se.includes('주당 현금배당금')) {
          if (knd.includes('우선')) summary.preferredDps = val;
          else summary.commonDps = val;
        } else if (se.includes('현금배당성향')) {
          summary.payoutRatio = val;
        } else if (se.includes('현금배당수익률') && !knd.includes('우선')) {
          summary.commonYield = val;
        } else if (se.includes('현금배당금총액')) {
          summary.totalDividendMillion = val;
        }
      });

      if (summary.commonDps !== null || summary.payoutRatio !== null) {
        officialSummary = summary;
      }
    }

    const result = {
      configured: true,
      supported: true,
      corpCode,
      decisions: decisions.slice(0, 6),
      disclosures: disclosures.slice(0, 8),
      officialSummary
    };

    setCache(cacheKey, result, 1800);
    return result;
  } catch (err) {
    console.error(`DART stock dividend error (${stockCode}):`, err.message);
    return { configured: true, error: err.message };
  }
}

// 4. 포트폴리오 보유 종목 최근 배당 공시 알림 조회 (최근 90일)
export async function getPortfolioDartAlerts(stockCodes = []) {
  const apiKey = getDartApiKey();
  if (!apiKey) {
    return { configured: false, alerts: [] };
  }

  const krCodes = stockCodes.filter(c => /^\d{6}$/.test(c));
  if (krCodes.length === 0) {
    return { configured: true, alerts: [] };
  }

  const map = await ensureCorpCodeMap(apiKey);
  if (!map) {
    return { configured: true, alerts: [], error: '고유번호 매핑 실패' };
  }

  const now = new Date();
  const threeMonthsAgo = new Date(now);
  threeMonthsAgo.setDate(now.getDate() - 90);
  const bgnDe = formatYyyymmdd(threeMonthsAgo);
  const endDe = formatYyyymmdd(now);

  const alerts = [];

  await Promise.allSettled(
    krCodes.map(async (code) => {
      const corpCode = map[code] || map[`${code.slice(0, 5)}0`];
      if (!corpCode) return;

      const cacheKey = `dart_alert_${code}`;
      let list = getCached(cacheKey);
      if (!list) {
        try {
          const res = await axios.get('https://opendart.fss.or.kr/api/list.json', {
            params: { crtfc_key: apiKey, corp_code: corpCode, bgn_de: bgnDe, end_de: endDe, page_count: 20 },
            timeout: 5000
          });
          if (res.data?.status === '000') {
            list = (res.data.list || []).filter(item =>
              item.report_nm && /배당|분배/.test(item.report_nm)
            );
            setCache(cacheKey, list, 1800);
          } else {
            list = [];
          }
        } catch {
          list = [];
        }
      }

      list.forEach(item => {
        alerts.push({
          code,
          corpName: item.corp_name,
          reportName: item.report_nm,
          rceptDate: formatDotDate(item.rcept_dt),
          rceptNo: item.rcept_no,
          dartUrl: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${item.rcept_no}`
        });
      });
    })
  );

  // 최신 공시순 정렬
  alerts.sort((a, b) => (b.rceptDate || '').localeCompare(a.rceptDate || ''));
  return { configured: true, alerts: alerts.slice(0, 15) };
}
