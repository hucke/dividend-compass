import axios from 'axios';
import * as cheerio from 'cheerio';

const SEIBRO_URL = 'https://seibro.or.kr/websquare/engine/proworks/callServletService.jsp';
const SEIBRO_REFERER =
  'https://seibro.or.kr/websquare/websquare.html?w2xPath=/IPORTAL/user/etf/BIP_CNTS06030V.xml&menuNo=179';

const seibroCache = new Map();

function getCached(key) {
  const item = seibroCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    seibroCache.delete(key);
    return null;
  }
  return item.data;
}

function setCached(key, data, ttlMs = 12 * 60 * 60 * 1000) {
  seibroCache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
}

/**
 * 국내 6자리 종목코드 -> 12자리 KR ISIN 코드 변환 (Luhn 체크디지트)
 */
export function toKrIsin(code6) {
  const clean = String(code6 || '').trim().toUpperCase();
  if (!clean || clean.length !== 6) return '';
  const base = `KR7${clean}00`;
  const digits = base
    .split('')
    .map((c) => (isNaN(Number(c)) ? c.charCodeAt(0) - 55 : c))
    .join('');

  let sum = 0;
  let dbl = true;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
}

function formatIso(yyyymmdd) {
  const digits = String(yyyymmdd || '').replace(/\D/g, '');
  if (digits.length !== 8) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

function formatDot(yyyymmdd) {
  const digits = String(yyyymmdd || '').replace(/\D/g, '');
  if (digits.length !== 8) return null;
  return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
}

/**
 * 한국예탁결제원 SEIBro에서 국내 ETF 실제 분배금 지급현황 조회
 */
export async function fetchSeibroEtfDistributions(code6) {
  const isin = toKrIsin(code6);
  if (!isin) return [];

  const cacheKey = `seibro_etf_${isin}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const now = new Date();
    const fromDt = new Date(now);
    fromDt.setFullYear(now.getFullYear() - 2);
    const fmt = (d) =>
      `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

    const xmlBody = [
      `<reqParam action="exerInfoDtramtPayStatPlist" task="ksd.safe.bip.cnts.etf.process.EtfExerInfoPTask">`,
      `<START_PAGE value="1"/><END_PAGE value="40"/>`,
      `<isin value="${isin}"/>`,
      `<fromRGT_STD_DT value="${fmt(fromDt)}"/><toRGT_STD_DT value="${fmt(now)}"/>`,
      `</reqParam>`
    ].join('');

    const res = await axios.post(SEIBRO_URL, xmlBody, {
      headers: {
        'Content-Type': 'application/xml; charset=UTF-8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: SEIBRO_REFERER
      },
      timeout: 7000
    });

    const doc = cheerio.load(res.data, { xmlMode: true });
    const rows = doc('result')
      .map((_, el) => {
        const recordRaw = doc(el).find('RGT_STD_DT').attr('value') || '';
        const payRaw = doc(el).find('TH1_PAY_TERM_BEGIN_DT').attr('value') || '';
        const dpsRaw = doc(el).find('ESTM_STDPRC').attr('value') || '0';
        const reason = doc(el).find('RGT_RSN_DTAIL_NM').attr('value') || '이익분배';
        const dps = Number(String(dpsRaw).replace(/,/g, ''));

        return {
          isin,
          name: doc(el).find('KOR_SECN_NM').attr('value') || '',
          recordDate: formatIso(recordRaw),
          payDate: formatIso(payRaw),
          recordDot: formatDot(recordRaw),
          payDot: formatDot(payRaw),
          dps: Number.isNaN(dps) ? 0 : dps,
          reason
        };
      })
      .get()
      .filter((r) => r.recordDate || r.payDate);

    setCached(cacheKey, rows);
    return rows;
  } catch (err) {
    console.warn(`SEIBro ETF fetch error (${code6}):`, err.message);
    return [];
  }
}

/**
 * SEIBro 분배금 이력 기반 배당주기 자동 판별
 */
export function inferCycleFromSeibro(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(now.getFullYear() - 1);
  const cutoffIso = `${oneYearAgo.getFullYear()}-${String(oneYearAgo.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(oneYearAgo.getDate()).padStart(2, '0')}`;

  const recent1Y = rows.filter((r) => (r.payDate || r.recordDate || '') > cutoffIso);
  const count = recent1Y.length > 0 ? recent1Y.length : rows.length;

  if (count >= 9) return '월배당 (연 12회 분배)';
  if (count >= 3 && count <= 6) return '분기배당 (연 4회 분배)';
  if (count === 2) return '반기배당 (연 2회 분배)';
  if (count === 1) return '연배당 (연 1회 분배)';
  return null;
}
