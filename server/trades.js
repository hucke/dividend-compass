import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  listKiwoomProfiles,
  fetchKiwoomUsTrades,
  fetchKiwoomKrRealizedTrades
} from './kiwoom.js';
import {
  listKbSecProfiles,
  fetchKbKrRealizedTrades,
  fetchKbUsRealizedTrades
} from './kbsec.js';
import {
  listNhPlugProfiles,
  listNhAccounts,
  fetchNhRealizedTrades
} from './nhplug.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const TRADES_FILE = path.join(DATA_DIR, 'trades.json');

// 증분 동기화 시 결제 지연(T+1) · 정산 수수료 보정 누락 방지를 위한 안전 버퍼(일)
const INCREMENTAL_BUFFER_DAYS = 3;

// 미국 주요 종목 액면분할 이력 (KST 결제일 기준 YYYYMMDD, ratio = 분할 후 수량 배수)
const US_STOCK_SPLITS = {
  NVDA: [
    { date: '20210721', ratio: 4 },
    { date: '20240610', ratio: 10 }
  ],
  AMZN: [{ date: '20220606', ratio: 20 }],
  GOOGL: [{ date: '20220718', ratio: 20 }],
  GOOG: [{ date: '20220718', ratio: 20 }],
  TSLA: [{ date: '20220825', ratio: 3 }],
  SCHD: [{ date: '20241010', ratio: 3 }],
  AVGO: [{ date: '20240715', ratio: 10 }],
  WMT: [{ date: '20240226', ratio: 3 }],
  CMG: [{ date: '20240626', ratio: 50 }]
};

function getTodayKstYmd() {
  const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = nowKst.getUTCFullYear();
  const m = String(nowKst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowKst.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function subtractDaysYmd(ymd, days) {
  const clean = String(ymd || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (clean.length !== 8) return getTodayKstYmd();
  const y = Number(clean.slice(0, 4));
  const m = Number(clean.slice(4, 6)) - 1;
  const d = Number(clean.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  const ry = dt.getUTCFullYear();
  const rm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ry}${rm}${rd}`;
}

function formatMonth(ymd) {
  const clean = String(ymd || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (clean.length < 6) return '';
  return `${clean.slice(0, 4)}-${clean.slice(4, 6)}`;
}

/**
 * 증권사 API의 1년 조회 제한(키움 501058 등)을 피하기 위해 [startYmd, endYmd]를 연도별(<=1년) 구간으로 분할
 */
function splitDateRangeByYear(startYmd, endYmd) {
  const s = String(startYmd || '').replace(/[^0-9]/g, '').slice(0, 8);
  const e = String(endYmd || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (s.length !== 8 || e.length !== 8 || s > e) {
    return [{ start: s || e, end: e || s }];
  }
  const startYr = Number(s.slice(0, 4));
  const endYr = Number(e.slice(0, 4));
  const chunks = [];
  for (let yr = startYr; yr <= endYr; yr++) {
    const chunkStart = yr === startYr ? s : `${yr}0101`;
    const chunkEnd = yr === endYr ? e : `${yr}1231`;
    chunks.push({ start: chunkStart, end: chunkEnd });
  }
  return chunks;
}

function readLedger() {
  try {
    if (fs.existsSync(TRADES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TRADES_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object' && parsed.accounts) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Trades ledger read error:', e.message);
  }
  return { version: 1, updatedAt: null, accounts: {} };
}

function writeLedger(ledger) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  ledger.version = 1;
  ledger.updatedAt = new Date().toISOString();
  fs.writeFileSync(TRADES_FILE, JSON.stringify(ledger, null, 2), 'utf-8');
}

function buildTradeDedupId(accountKey, t) {
  const datePart = String(t.date || '').replace(/[^0-9]/g, '').slice(0, 8);
  const dealOrTime = String(t.dealNo || t.time || '').trim();
  const codePart = String(t.code || '').toUpperCase().trim();
  const sidePart = String(t.side || '').toUpperCase().trim();
  const qtyPart = Number(t.quantity || 0);
  const pricePart = Number(t.price || 0).toFixed(4);
  return `${accountKey}:${datePart}:${dealOrTime}:${codePart}:${sidePart}:${qtyPart}:${pricePart}`;
}

function toNumericFxRate(val, fallback = 1350) {
  if (val && typeof val === 'object') {
    const n = Number(val.rate ?? val.exchangeRate ?? val.value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function resolveGroupOwnerLabel(g) {
  if (!g) return '나의 자금';
  const custom = String(g.ownerLabel || '').trim();
  if (custom) return custom;
  if (g.ownerType === 'GROUP') return '모임 자금';
  if (g.ownerType === 'CHILD') return '자녀 자금';
  if (g.ownerType === 'OTHER') return '직접 입력';
  return '나의 자금';
}

function resolveGroupOwnerKey(g) {
  const type = g?.ownerType || 'SELF';
  if (type === 'OTHER') {
    return `OTHER:${resolveGroupOwnerLabel(g)}`;
  }
  return type;
}

/**
 * 포트폴리오 그룹 목록에서 키움 · KB · 나무증권 계좌별 메타정보(연동 마켓, 자금용도, 보유종목 평단가) 추출
 */
function buildBrokerContextFromGroups(portfolioGroups = []) {
  const accountMeta = new Map(); // accountKey -> { accountNames, ownerKey, ownerLabel, avgCostByCode, profileId, acctNo }
  const kiwoomMarkets = new Map(); // profileId -> Set('KR'|'US')
  const kbMarkets = new Map();     // profileId -> Set('KR'|'US')
  const nhTargets = new Map();     // `${acctNo}:${market}` -> { acctNo, market, profileId, label }

  const kiwoomProfiles = listKiwoomProfiles();
  const kbProfiles = listKbSecProfiles();
  const nhProfiles = listNhPlugProfiles();

  const defaultKiwoomId = kiwoomProfiles[0]?.id || 'default';
  const defaultKbId = kbProfiles[0]?.id || 'default';
  const defaultNhId = nhProfiles[0]?.id || 'default';

  const registerMeta = (accountKey, g) => {
    if (!accountMeta.has(accountKey)) {
      accountMeta.set(accountKey, {
        accountNames: [],
        ownerKey: resolveGroupOwnerKey(g),
        ownerLabel: resolveGroupOwnerLabel(g),
        avgCostByCode: {}
      });
    }
    const meta = accountMeta.get(accountKey);
    if (g.name && !meta.accountNames.includes(g.name)) {
      meta.accountNames.push(g.name);
    }
    for (const item of g.items || []) {
      const code = String(item.code || '').split('.')[0].toUpperCase();
      if (code && Number(item.purchasePrice) > 0) {
        meta.avgCostByCode[code] = Number(item.purchasePrice);
      }
    }
  };

  for (const g of portfolioGroups) {
    if (!g) continue;
    const market = g.market === 'US' ? 'US' : 'KR';

    if (g.kiwoomLinked || g.kiwoomProfileId) {
      const pid = g.kiwoomProfileId || defaultKiwoomId;
      if (!kiwoomMarkets.has(pid)) kiwoomMarkets.set(pid, new Set());
      kiwoomMarkets.get(pid).add(market);
      registerMeta(`kiwoom:${pid}:${market}`, g);
    }

    if (g.kbsecLinked || g.kbsecProfileId) {
      const pid = g.kbsecProfileId || defaultKbId;
      if (!kbMarkets.has(pid)) kbMarkets.set(pid, new Set());
      kbMarkets.get(pid).add(market);
      registerMeta(`kbsec:${pid}:${market}`, g);
    }

    if (g.nhAcctNo) {
      const acctNo = String(g.nhAcctNo).trim();
      const pid = g.nhProfileId || defaultNhId;
      const key = `nhplug:${acctNo}:${market}`;
      nhTargets.set(key, {
        acctNo,
        market,
        profileId: pid,
        label: g.name || `나무(${acctNo.slice(-4)})`
      });
      registerMeta(key, g);
    }
  }

  return { accountMeta, kiwoomMarkets, kbMarkets, nhTargets };
}

/**
 * OpenAPI 연동 계좌(키움 · KB · 나무증권)의 거래내역을 증분(또는 전체) 동기화하여 로컬 원장에 저장
 */
export async function syncBrokerTrades({
  mode = 'incremental',
  startDate,
  autoDiscoverYears = false,
  minYear,
  exchangeRate = 1350,
  portfolioGroups = [],
  accountKey: filterAccountKey
} = {}) {
  const ledger = readLedger();
  const todayYmd = getTodayKstYmd();
  const defaultYear = todayYmd.slice(0, 4);
  const fallbackStart =
    String(startDate || `${defaultYear}0101`).replace(/[^0-9]/g, '').slice(0, 8) ||
    `${defaultYear}0101`;
  const numericFx = toNumericFxRate(exchangeRate, 1350);

  const kiwoomProfiles = listKiwoomProfiles();
  const kbProfiles = listKbSecProfiles();
  const nhProfiles = listNhPlugProfiles();

  if (kiwoomProfiles.length === 0 && kbProfiles.length === 0 && nhProfiles.length === 0) {
    throw new Error(
      '연동된 증권사 OpenAPI 계좌가 없습니다. 먼저 Open API 관리에서 키움·KB·나무증권 키를 등록해 주세요.'
    );
  }

  const { accountMeta, kiwoomMarkets, kbMarkets, nhTargets } =
    buildBrokerContextFromGroups(portfolioGroups);

  // 통합 동기화 대상 목록 구성
  const targets = [];

  // 1) 키움증권
  for (const p of kiwoomProfiles) {
    const linked = kiwoomMarkets.get(p.id);
    if (linked && linked.size > 0) {
      for (const m of linked) {
        targets.push({
          accountKey: `kiwoom:${p.id}:${m}`,
          broker: 'kiwoom',
          brokerName: '키움증권',
          profileId: p.id,
          profileLabel: p.label || p.id,
          market: m
        });
      }
    } else {
      targets.push({
        accountKey: `kiwoom:${p.id}:US`,
        broker: 'kiwoom',
        brokerName: '키움증권',
        profileId: p.id,
        profileLabel: p.label || p.id,
        market: 'US'
      });
      targets.push({
        accountKey: `kiwoom:${p.id}:KR`,
        broker: 'kiwoom',
        brokerName: '키움증권',
        profileId: p.id,
        profileLabel: p.label || p.id,
        market: 'KR'
      });
    }
  }

  // 2) KB증권
  for (const p of kbProfiles) {
    const linked = kbMarkets.get(p.id);
    const marketsToSync = linked && linked.size > 0 ? Array.from(linked) : ['KR'];
    for (const m of marketsToSync) {
      targets.push({
        accountKey: `kbsec:${p.id}:${m}`,
        broker: 'kbsec',
        brokerName: 'KB증권',
        profileId: p.id,
        profileLabel: p.label || p.id,
        market: m
      });
    }
  }

  // 3) 나무증권 (NH PLUG)
  const addedNhKeys = new Set();
  for (const [accountKey, info] of nhTargets.entries()) {
    addedNhKeys.add(accountKey);
    targets.push({
      accountKey,
      broker: 'nhplug',
      brokerName: '나무증권',
      profileId: info.profileId,
      acctNo: info.acctNo,
      profileLabel: info.label,
      market: info.market
    });
  }
  // 포트폴리오에 아직 연결되지 않은 나무 프로필이 있으면 계좌 목록에서 자동 탐색
  if (nhProfiles.length > 0 && addedNhKeys.size === 0) {
    for (const p of nhProfiles) {
      try {
        const accts = await listNhAccounts(p.id);
        for (const a of accts.filter((x) => x.usable && x.acctNo)) {
          const key = `nhplug:${a.acctNo}:KR`;
          if (!addedNhKeys.has(key)) {
            addedNhKeys.add(key);
            targets.push({
              accountKey: key,
              broker: 'nhplug',
              brokerName: '나무증권',
              profileId: p.id,
              acctNo: a.acctNo,
              profileLabel: `${p.label || '나무'} (${a.acctNo.slice(-4)})`,
              market: 'KR'
            });
          }
        }
      } catch {}
    }
  }

  const results = [];
  let totalAdded = 0;
  let totalUpdated = 0;
  let totalFetched = 0;

  const fetchChunkForAccount = async ({ broker, market, profileId, acctNo, chunkStart, chunkEnd, meta }) => {
    if (broker === 'kiwoom' && market === 'US') {
      const res = await fetchKiwoomUsTrades(profileId, {
        startDate: chunkStart,
        endDate: chunkEnd,
        exchangeRate: numericFx,
        avgCostByCode: meta?.avgCostByCode || {}
      });
      return (res.rawTrades || []).map((t) => ({
        date: t.date,
        month: formatMonth(t.date),
        time: t.time || '',
        dealNo: t.dealNo || '',
        code: t.code,
        name: t.name,
        side: t.side,
        quantity: t.quantity,
        price: t.priceUsd,
        amount: t.amountUsd,
        fee: t.feeUsd,
        fxRate: toNumericFxRate(t.fxRate, numericFx),
        currency: 'USD',
        directKrw: t.directKrw,
        directUsd: t.directUsd
      }));
    }
    if (broker === 'kiwoom' && market === 'KR') {
      const res = await fetchKiwoomKrRealizedTrades(profileId, {
        startDate: chunkStart,
        endDate: chunkEnd
      });
      return (res.trades || []).map((t) => ({
        ...t,
        month: formatMonth(t.date)
      }));
    }
    if (broker === 'kbsec' && market === 'KR') {
      const res = await fetchKbKrRealizedTrades(profileId, {
        startDate: chunkStart,
        endDate: chunkEnd
      });
      return (res.trades || []).map((t) => ({
        ...t,
        month: formatMonth(t.date)
      }));
    }
    if (broker === 'kbsec' && market === 'US') {
      const res = await fetchKbUsRealizedTrades(profileId, {
        startDate: chunkStart,
        endDate: chunkEnd,
        exchangeRate: numericFx
      });
      return (res.trades || []).map((t) => ({
        ...t,
        month: formatMonth(t.date),
        fxRate: toNumericFxRate(t.fxRate, numericFx)
      }));
    }
    if (broker === 'nhplug') {
      const res = await fetchNhRealizedTrades(acctNo, {
        startDate: chunkStart,
        endDate: chunkEnd,
        market,
        profileId,
        exchangeRate: numericFx
      });
      return (res.trades || []).map((t) => ({
        ...t,
        month: formatMonth(t.date),
        ...(market === 'US' ? { fxRate: toNumericFxRate(t.fxRate, numericFx) } : {})
      }));
    }
    return [];
  };

  const currentYearNum = Number(defaultYear);
  const floorYear = Number(minYear || currentYearNum - 8);

  const activeTargets = filterAccountKey
    ? targets.filter((t) => t.accountKey === filterAccountKey)
    : targets;

  for (let tIdx = 0; tIdx < activeTargets.length; tIdx++) {
    if (tIdx > 0) {
      await new Promise((r) => setTimeout(r, 650));
    }
    const target = activeTargets[tIdx];
    const { accountKey, broker, brokerName, profileId, profileLabel, market, acctNo } = target;
    const existing = ledger.accounts[accountKey] || {
      accountKey,
      broker,
      brokerName,
      profileId,
      ...(acctNo ? { acctNo } : {}),
      profileLabel,
      market,
      currency: market === 'US' ? 'USD' : 'KRW',
      syncedFromDate: null,
      lastSyncedDate: null,
      lastSyncedAt: null,
      lastSyncMode: null,
      lastAddedCount: 0,
      trades: []
    };

    const meta = accountMeta.get(accountKey);
    if (meta) {
      existing.accountNames = meta.accountNames;
      existing.ownerKey = meta.ownerKey;
      existing.ownerLabel = meta.ownerLabel;
    }
    existing.broker = broker;
    existing.brokerName = brokerName;
    existing.profileLabel = profileLabel || existing.profileLabel || profileId;

    // 동기화 구간 및 모드 결정
    // - incremental + 이전 동기화일 존재: (마지막 동기화일 - 3일) ~ 오늘
    // - full + autoDiscoverYears(또는 startDate 미지정): 최근 연도부터 과거 연도로 순차 탐색 (2년 연속 0건이면 중단)
    let queryStart = fallbackStart;
    let actualMode = 'full';
    const useBackwardDiscover =
      mode === 'full' && (autoDiscoverYears || !startDate);

    if (mode === 'incremental' && existing.lastSyncedDate) {
      const buffered = subtractDaysYmd(existing.lastSyncedDate, INCREMENTAL_BUFFER_DAYS);
      queryStart =
        existing.syncedFromDate && buffered < existing.syncedFromDate
          ? existing.syncedFromDate
          : buffered;
      actualMode = 'incremental';
    } else if (mode === 'full' && startDate && !autoDiscoverYears) {
      queryStart = fallbackStart;
    }

    try {
      const incoming = [];
      const discoveredYears = [];

      if (useBackwardDiscover) {
        let consecutiveEmpty = 0;
        let earliestYearWithData = null;

        for (let yr = currentYearNum; yr >= floorYear; yr--) {
          if (yr < currentYearNum) {
            await new Promise((r) => setTimeout(r, 450));
          }
          const chunkStart = `${yr}0101`;
          const chunkEnd = yr === currentYearNum ? todayYmd : `${yr}1231`;

          let chunkRows = [];
          try {
            chunkRows = await fetchChunkForAccount({
              broker,
              market,
              profileId,
              acctNo,
              chunkStart,
              chunkEnd,
              meta
            });
          } catch (chunkErr) {
            // 이미 최근 연도 데이터를 확보한 뒤 과거 연도에서 API 조회기간 초과 오류가 나면 탐색 종료
            if (yr < currentYearNum) {
              break;
            }
            throw chunkErr;
          }

          if (chunkRows.length > 0) {
            incoming.push(...chunkRows);
            discoveredYears.push(String(yr));
            earliestYearWithData = yr;
            consecutiveEmpty = 0;
          } else {
            consecutiveEmpty += 1;
            // 최근 연도부터 내려가며 2년 연속 거래내역이 없으면 더 과거 연도 탐색 중단
            if (consecutiveEmpty >= 2) {
              break;
            }
          }
        }
        queryStart = earliestYearWithData ? `${earliestYearWithData}0101` : `${currentYearNum}0101`;
      } else {
        const dateChunks = splitDateRangeByYear(queryStart, todayYmd);
        for (let cIdx = 0; cIdx < dateChunks.length; cIdx++) {
          if (cIdx > 0) {
            await new Promise((r) => setTimeout(r, 500));
          }
          const { start: chunkStart, end: chunkEnd } = dateChunks[cIdx];
          const chunkRows = await fetchChunkForAccount({
            broker,
            market,
            profileId,
            acctNo,
            chunkStart,
            chunkEnd,
            meta
          });
          incoming.push(...chunkRows);
        }
      }

      // 고유 키 기반 Upsert (기존 데이터 보존 + 신규만 추가, 동일 키는 정산값 갱신)
      const tradeMap = new Map();
      for (const oldT of existing.trades || []) {
        const id = oldT.id || buildTradeDedupId(accountKey, oldT);
        tradeMap.set(id, { ...oldT, id });
      }

      let addedCount = 0;
      let updatedCount = 0;
      for (const item of incoming) {
        const id = buildTradeDedupId(accountKey, item);
        if (tradeMap.has(id)) {
          const prev = tradeMap.get(id);
          // 사용자가 수동 보정한 매입단가/확정손익은 증분·전체 동기화 시에도 덮어쓰지 않고 보존
          const preservedManual = {
            ...(prev.manualCostBasis !== undefined ? { manualCostBasis: prev.manualCostBasis } : {}),
            ...(prev.manualGainUsd !== undefined ? { manualGainUsd: prev.manualGainUsd } : {}),
            ...(prev.manualGainKrw !== undefined ? { manualGainKrw: prev.manualGainKrw } : {}),
            ...(prev.manualNote !== undefined ? { manualNote: prev.manualNote } : {}),
            ...(prev.manualUpdatedAt !== undefined ? { manualUpdatedAt: prev.manualUpdatedAt } : {})
          };
          tradeMap.set(id, { ...prev, ...item, ...preservedManual, id });
          updatedCount += 1;
        } else {
          tradeMap.set(id, { ...item, id });
          addedCount += 1;
        }
      }

      existing.trades = Array.from(tradeMap.values()).sort((a, b) =>
        `${a.date}${a.time || ''}${a.dealNo || ''}`.localeCompare(
          `${b.date}${b.time || ''}${b.dealNo || ''}`
        )
      );
      existing.syncedFromDate = existing.syncedFromDate
        ? existing.syncedFromDate < queryStart
          ? existing.syncedFromDate
          : queryStart
        : queryStart;
      existing.lastSyncedDate = todayYmd;
      existing.lastSyncedAt = new Date().toISOString();
      existing.lastSyncMode = actualMode;
      existing.lastAddedCount = addedCount;

      ledger.accounts[accountKey] = existing;

      totalAdded += addedCount;
      totalUpdated += updatedCount;
      totalFetched += incoming.length;

      results.push({
        accountKey,
        broker,
        brokerName,
        profileId,
        profileLabel: existing.profileLabel,
        market,
        ok: true,
        mode: actualMode,
        queryStart,
        queryEnd: todayYmd,
        fetchedCount: incoming.length,
        addedCount,
        updatedCount,
        storedTotalCount: existing.trades.length
      });
    } catch (err) {
      results.push({
        accountKey,
        broker,
        brokerName,
        profileId,
        profileLabel: existing.profileLabel,
        market,
        ok: false,
        mode: actualMode,
        queryStart,
        queryEnd: todayYmd,
        error: err.message
      });
    }
  }

  writeLedger(ledger);

  return {
    syncedAt: ledger.updatedAt,
    mode,
    totalFetched,
    totalAdded,
    totalUpdated,
    results
  };
}

/**
 * 저장된 로컬 거래 원장을 바탕으로 월별 실현수익 및 상세 매도 내역 집계 (외부 API 호출 없음)
 */
export function getMonthlyRealizedSummary({
  year,
  market = 'ALL',
  ownerKey = 'ALL',
  accountKey,
  portfolioGroups = [],
  exchangeRate = 1350
} = {}) {
  const ledger = readLedger();
  const targetYear = String(year || getTodayKstYmd().slice(0, 4));
  const { accountMeta } = buildBrokerContextFromGroups(portfolioGroups);

  const availableYearsSet = new Set([getTodayKstYmd().slice(0, 4)]);
  const accountStates = [];
  const allRealizedSells = [];

  for (const acc of Object.values(ledger.accounts || {})) {
    if (accountKey && acc.accountKey !== accountKey) continue;

    const meta = accountMeta.get(acc.accountKey);
    const resolvedOwnerKey =
      meta?.ownerKey ||
      (acc.ownerKey && !acc.ownerKey.startsWith('SELF:') ? acc.ownerKey : 'SELF');
    const resolvedOwnerLabel = meta?.ownerLabel || acc.ownerLabel || '나의 자금';
    const avgCostByCode = meta?.avgCostByCode || {};

    accountStates.push({
      accountKey: acc.accountKey,
      broker: acc.broker,
      brokerName: acc.brokerName || '키움증권',
      profileId: acc.profileId,
      profileLabel: acc.profileLabel || acc.profileId,
      accountNames: meta?.accountNames || acc.accountNames || [],
      market: acc.market,
      currency: acc.currency || (acc.market === 'US' ? 'USD' : 'KRW'),
      ownerKey: resolvedOwnerKey,
      ownerLabel: resolvedOwnerLabel,
      syncedFromDate: acc.syncedFromDate,
      lastSyncedDate: acc.lastSyncedDate,
      lastSyncedAt: acc.lastSyncedAt,
      lastSyncMode: acc.lastSyncMode,
      lastAddedCount: acc.lastAddedCount || 0,
      storedTradeCount: (acc.trades || []).length
    });

    if (market !== 'ALL' && acc.market !== market) continue;
    if (ownerKey !== 'ALL' && resolvedOwnerKey !== ownerKey) continue;

    // 전체 저장 원장을 시간순으로 재생하여 이동평균 매입단가 추적
    // (같은 정산일 내에서는 BUY를 SELL보다 먼저 처리하여 키움 일괄 정산 순서로 인한 당일 매매 평단 왜곡 방지)
    const sorted = [...(acc.trades || [])].sort((a, b) => {
      if (a.date !== b.date) return String(a.date || '').localeCompare(String(b.date || ''));
      if (a.side !== b.side) return a.side === 'BUY' ? -1 : 1;
      return `${a.time || ''}${a.dealNo || ''}`.localeCompare(`${b.time || ''}${b.dealNo || ''}`);
    });

    const buyAvgMap = new Map(); // code -> { qty, totalCost }
    const appliedSplits = new Map(); // code -> Set(splitDate)

    const applyPendingSplits = (code, tradeDate) => {
      const splits = US_STOCK_SPLITS[code];
      if (!splits || !tradeDate) return;
      const cur = buyAvgMap.get(code);
      if (!cur || cur.qty <= 0) return;
      if (!appliedSplits.has(code)) appliedSplits.set(code, new Set());
      const done = appliedSplits.get(code);
      for (const sp of splits) {
        if (!done.has(sp.date) && tradeDate >= sp.date) {
          cur.qty = Number((cur.qty * sp.ratio).toFixed(6));
          // totalCost는 불변이므로 1주당 평단가가 자동으로 1/ratio로 조정됨
          done.add(sp.date);
        }
      }
    };

    for (const t of sorted) {
      const y = String(t.date || '').slice(0, 4);
      if (y.length === 4) availableYearsSet.add(y);

      if (acc.market === 'US') {
        applyPendingSplits(t.code, t.date);
      }

      if (acc.market === 'KR') {
        if (t.side !== 'SELL') continue;
        if (targetYear !== 'ALL' && y !== targetYear) continue;

        const sellAmtKrw = Math.round(
          Number(t.amount || Number(t.price || 0) * Number(t.quantity || 0))
        );
        const feeKrw = Math.round(Number(t.fee || 0));
        const hasManualGain =
          t.manualGainKrw !== undefined && t.manualGainKrw !== null && Number.isFinite(Number(t.manualGainKrw));
        const hasManualCost =
          t.manualCostBasis !== undefined && t.manualCostBasis !== null && Number(t.manualCostBasis) > 0;

        const effectiveCost = hasManualCost ? Number(t.manualCostBasis) : Number(t.costBasis || 0);
        const gainKrw = hasManualGain
          ? Math.round(Number(t.manualGainKrw))
          : hasManualCost
            ? Math.round((Number(t.price || 0) - effectiveCost) * Number(t.quantity || 0) - feeKrw)
            : Math.round(Number(t.realizedGainKrw || 0));
        const isManual = hasManualGain || hasManualCost;

        allRealizedSells.push({
          id: t.id,
          accountKey: acc.accountKey,
          date: t.date,
          month: t.month || formatMonth(t.date),
          brokerName: acc.brokerName || '키움증권',
          profileLabel: acc.profileLabel || acc.profileId,
          ownerLabel: resolvedOwnerLabel,
          market: 'KR',
          currency: 'KRW',
          code: t.code,
          name: t.name,
          quantity: t.quantity,
          sellPrice: t.price,
          costBasis: effectiveCost,
          sellAmountKrw: sellAmtKrw,
          sellAmountUsd: 0,
          feeKrw,
          feeUsd: 0,
          realizedGainKrw: gainKrw,
          realizedGainUsd: 0,
          calcSource: isManual ? 'manual' : t.calcSource || 'api',
          manualEdited: isManual,
          manualNote: t.manualNote || ''
        });
        continue;
      }

      // US 거래 원장: BUY 누적 -> SELL 시 수동 보정 > API 확정손익 > 이동평균 단가 순으로 실현손익 계산
      if (t.side === 'BUY') {
        const cur = buyAvgMap.get(t.code) || { qty: 0, totalCost: 0 };
        cur.qty += Number(t.quantity || 0);
        cur.totalCost += Number(t.amount || 0) + Number(t.fee || 0);
        buyAvgMap.set(t.code, cur);
        continue;
      }

      const tracked = buyAvgMap.get(t.code);
      const trackedAvg = tracked && tracked.qty > 0 ? tracked.totalCost / tracked.qty : 0;
      const portfolioAvg = Number(avgCostByCode[t.code] || 0);
      const hasManualCost =
        t.manualCostBasis !== undefined && t.manualCostBasis !== null && Number(t.manualCostBasis) > 0;
      const hasManualGainUsd =
        t.manualGainUsd !== undefined && t.manualGainUsd !== null && Number.isFinite(Number(t.manualGainUsd));
      const hasManualGainKrw =
        t.manualGainKrw !== undefined && t.manualGainKrw !== null && Number.isFinite(Number(t.manualGainKrw));

      const costBasisUsd = hasManualCost
        ? Number(t.manualCostBasis)
        : Number(t.costBasis || 0) || (trackedAvg > 0 ? trackedAvg : portfolioAvg);
      const fx = toNumericFxRate(t.fxRate, toNumericFxRate(exchangeRate, 1350));
      const qty = Number(t.quantity || 0);
      const priceUsd = Number(t.price || 0);
      const amountUsd = Number(t.amount || priceUsd * qty);
      const feeUsd = Number(t.fee || 0);

      let realizedGainUsd = 0;
      let realizedGainKrw = 0;
      let calcSource = 'estimated';
      const isManual = hasManualCost || hasManualGainUsd || hasManualGainKrw;

      if (hasManualGainUsd) {
        realizedGainUsd = Number(Number(t.manualGainUsd).toFixed(2));
        realizedGainKrw = Math.round(realizedGainUsd * fx);
        calcSource = 'manual';
      } else if (hasManualGainKrw) {
        realizedGainKrw = Math.round(Number(t.manualGainKrw));
        realizedGainUsd = Number((realizedGainKrw / fx).toFixed(2));
        calcSource = 'manual';
      } else if (hasManualCost) {
        realizedGainUsd = Number(((priceUsd - costBasisUsd) * qty - feeUsd).toFixed(2));
        realizedGainKrw = Math.round(realizedGainUsd * fx);
        calcSource = 'manual';
      } else if (t.directKrw !== null && t.directKrw !== undefined && t.directKrw !== 0) {
        realizedGainKrw = Math.round(t.directKrw);
        realizedGainUsd = Number((t.directKrw / fx).toFixed(2));
        calcSource = 'api';
      } else if (t.directUsd !== null && t.directUsd !== undefined && t.directUsd !== 0) {
        realizedGainUsd = Number(t.directUsd.toFixed(2));
        realizedGainKrw = Math.round(t.directUsd * fx);
        calcSource = 'api';
      } else if (costBasisUsd > 0) {
        realizedGainUsd = Number(((priceUsd - costBasisUsd) * qty - feeUsd).toFixed(2));
        realizedGainKrw = Math.round(realizedGainUsd * fx);
        calcSource = trackedAvg > 0 ? 'trades_avg' : 'portfolio_avg';
      } else {
        calcSource = 'unknown_cost';
      }

      if (tracked && tracked.qty > 0) {
        const deductQty = Math.min(tracked.qty, qty);
        const avg = tracked.totalCost / tracked.qty;
        tracked.qty -= deductQty;
        tracked.totalCost = Math.max(0, tracked.totalCost - avg * deductQty);
      }

      if (targetYear !== 'ALL' && y !== targetYear) continue;

      allRealizedSells.push({
        id: t.id,
        accountKey: acc.accountKey,
        date: t.date,
        month: t.month || formatMonth(t.date),
        brokerName: acc.brokerName || '키움증권',
        profileLabel: acc.profileLabel || acc.profileId,
        ownerLabel: resolvedOwnerLabel,
        market: 'US',
        currency: 'USD',
        code: t.code,
        name: t.name,
        quantity: qty,
        sellPrice: priceUsd,
        costBasis: Number(costBasisUsd.toFixed(4)),
        sellAmountKrw: Math.round(amountUsd * fx),
        sellAmountUsd: Number(amountUsd.toFixed(2)),
        feeKrw: Math.round(feeUsd * fx),
        feeUsd: Number(feeUsd.toFixed(2)),
        fxRate: fx,
        realizedGainKrw,
        realizedGainUsd,
        calcSource,
        manualEdited: isManual,
        manualNote: t.manualNote || ''
      });
    }
  }

  // 월별 집계 (1월 ~ 12월)
  const monthlyMap = new Map();
  const displayYear = targetYear === 'ALL' ? getTodayKstYmd().slice(0, 4) : targetYear;
  for (let m = 1; m <= 12; m++) {
    const key = `${displayYear}-${String(m).padStart(2, '0')}`;
    monthlyMap.set(key, {
      month: key,
      monthLabel: `${m}월`,
      realizedGainKrw: 0,
      krGainKrw: 0,
      usGainKrw: 0,
      usGainUsd: 0,
      sellAmountKrw: 0,
      feeKrw: 0,
      sellCount: 0,
      winCount: 0,
      lossCount: 0
    });
  }

  let totalRealizedGainKrw = 0;
  let krRealizedGainKrw = 0;
  let usRealizedGainKrw = 0;
  let usRealizedGainUsd = 0;
  let totalSellAmountKrw = 0;
  let totalFeeKrw = 0;
  let winCount = 0;
  let lossCount = 0;

  for (const s of allRealizedSells) {
    totalRealizedGainKrw += s.realizedGainKrw;
    totalSellAmountKrw += s.sellAmountKrw;
    totalFeeKrw += s.feeKrw;
    if (s.market === 'KR') {
      krRealizedGainKrw += s.realizedGainKrw;
    } else {
      usRealizedGainKrw += s.realizedGainKrw;
      usRealizedGainUsd += s.realizedGainUsd;
    }
    if (s.realizedGainKrw > 0) winCount += 1;
    else if (s.realizedGainKrw < 0) lossCount += 1;

    const mKey = s.month;
    if (!monthlyMap.has(mKey)) {
      monthlyMap.set(mKey, {
        month: mKey,
        monthLabel: mKey,
        realizedGainKrw: 0,
        krGainKrw: 0,
        usGainKrw: 0,
        usGainUsd: 0,
        sellAmountKrw: 0,
        feeKrw: 0,
        sellCount: 0,
        winCount: 0,
        lossCount: 0
      });
    }
    const mb = monthlyMap.get(mKey);
    mb.realizedGainKrw += s.realizedGainKrw;
    mb.sellAmountKrw += s.sellAmountKrw;
    mb.feeKrw += s.feeKrw;
    mb.sellCount += 1;
    if (s.market === 'KR') mb.krGainKrw += s.realizedGainKrw;
    else {
      mb.usGainKrw += s.realizedGainKrw;
      mb.usGainUsd = Number((mb.usGainUsd + s.realizedGainUsd).toFixed(2));
    }
    if (s.realizedGainKrw > 0) mb.winCount += 1;
    else if (s.realizedGainKrw < 0) mb.lossCount += 1;
  }

  const monthly = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));
  const tradesSorted = [...allRealizedSells].sort((a, b) => b.date.localeCompare(a.date));
  const totalSellCount = allRealizedSells.length;
  const winRate =
    winCount + lossCount > 0 ? Number(((winCount / (winCount + lossCount)) * 100).toFixed(1)) : 0;

  return {
    year: targetYear,
    updatedAt: ledger.updatedAt,
    availableYears: Array.from(availableYearsSet).sort((a, b) => b.localeCompare(a)),
    summary: {
      totalRealizedGainKrw: Math.round(totalRealizedGainKrw),
      krRealizedGainKrw: Math.round(krRealizedGainKrw),
      usRealizedGainKrw: Math.round(usRealizedGainKrw),
      usRealizedGainUsd: Number(usRealizedGainUsd.toFixed(2)),
      totalSellAmountKrw: Math.round(totalSellAmountKrw),
      totalFeeKrw: Math.round(totalFeeKrw),
      totalSellCount,
      winCount,
      lossCount,
      winRate
    },
    monthly,
    accounts: accountStates,
    trades: tradesSorted
  };
}

/**
 * 개별 매도 건 (또는 같은 계좌·같은 월·같은 종목 전체)의 매입평단가 또는 증권사 확정 실현손익 수동 보정 / 초기화
 */
export function overrideTradeAdjustment({
  accountKey,
  tradeId,
  manualCostBasis,
  manualGainUsd,
  manualGainKrw,
  manualNote = '',
  applyToSameMonthStock = false,
  reset = false
} = {}) {
  const ledger = readLedger();
  if (!tradeId) {
    throw new Error('보정할 거래 ID(tradeId)가 필요합니다.');
  }

  let targetAcc = accountKey ? ledger.accounts[accountKey] : null;
  let targetTrade = null;

  if (targetAcc) {
    targetTrade = (targetAcc.trades || []).find((t) => t.id === tradeId);
  }
  if (!targetTrade) {
    for (const acc of Object.values(ledger.accounts || {})) {
      const found = (acc.trades || []).find((t) => t.id === tradeId);
      if (found) {
        targetAcc = acc;
        targetTrade = found;
        break;
      }
    }
  }

  if (!targetAcc || !targetTrade) {
    throw new Error('해당 거래 내역을 로컬 원장에서 찾을 수 없습니다.');
  }

  const targetMonth = targetTrade.month || formatMonth(targetTrade.date);
  const targetCode = targetTrade.code;

  const matches = applyToSameMonthStock
    ? (targetAcc.trades || []).filter(
        (t) =>
          t.side === 'SELL' &&
          t.code === targetCode &&
          (t.month || formatMonth(t.date)) === targetMonth
      )
    : [targetTrade];

  const nowIso = new Date().toISOString();

  for (const t of matches) {
    if (reset) {
      delete t.manualCostBasis;
      delete t.manualGainUsd;
      delete t.manualGainKrw;
      delete t.manualNote;
      delete t.manualUpdatedAt;
      continue;
    }

    const parsedCost =
      manualCostBasis !== undefined && manualCostBasis !== null && manualCostBasis !== ''
        ? Number(manualCostBasis)
        : null;
    const parsedGainUsd =
      !applyToSameMonthStock &&
      manualGainUsd !== undefined &&
      manualGainUsd !== null &&
      manualGainUsd !== ''
        ? Number(manualGainUsd)
        : null;
    const parsedGainKrw =
      !applyToSameMonthStock &&
      manualGainKrw !== undefined &&
      manualGainKrw !== null &&
      manualGainKrw !== ''
        ? Number(manualGainKrw)
        : null;

    if (parsedCost !== null && Number.isFinite(parsedCost) && parsedCost > 0) {
      t.manualCostBasis = Number(parsedCost.toFixed(4));
    } else {
      delete t.manualCostBasis;
    }

    if (parsedGainUsd !== null && Number.isFinite(parsedGainUsd)) {
      t.manualGainUsd = Number(parsedGainUsd.toFixed(2));
    } else {
      delete t.manualGainUsd;
    }

    if (parsedGainKrw !== null && Number.isFinite(parsedGainKrw)) {
      t.manualGainKrw = Math.round(parsedGainKrw);
    } else {
      delete t.manualGainKrw;
    }

    if (String(manualNote || '').trim()) {
      t.manualNote = String(manualNote).trim();
    } else {
      delete t.manualNote;
    }
    t.manualUpdatedAt = nowIso;
  }

  writeLedger(ledger);
  return {
    updatedCount: matches.length,
    accountKey: targetAcc.accountKey,
    month: targetMonth,
    code: targetCode
  };
}
