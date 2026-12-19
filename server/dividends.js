import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { listKbSecProfiles, fetchKbDividendHistory } from './kbsec.js';
import {
  listKiwoomProfiles,
  fetchKiwoomUsDividends,
  fetchKiwoomKrDividends
} from './kiwoom.js';
import {
  listNhPlugProfiles,
  listNhAccounts,
  fetchNhDividends
} from './nhplug.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DIVIDENDS_FILE = path.join(DATA_DIR, 'dividends.json');

const INCREMENTAL_BUFFER_DAYS = 3;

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

function readDividendLedger() {
  try {
    if (fs.existsSync(DIVIDENDS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DIVIDENDS_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object' && parsed.accounts) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Dividend ledger read error:', e.message);
  }
  return { version: 1, updatedAt: null, accounts: {} };
}

function writeDividendLedger(ledger) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  ledger.version = 1;
  ledger.updatedAt = new Date().toISOString();
  fs.writeFileSync(DIVIDENDS_FILE, JSON.stringify(ledger, null, 2), 'utf-8');
}

function buildDividendDedupId(accountKey, d) {
  return `${accountKey}:${d.date}:${d.dealSq || ''}:${d.code}:${d.currency}:${Number(d.netAmount || 0).toFixed(2)}`;
}

/**
 * 레거시 kbsec:<profileId> 키와 kbsec:<profileId>:KR 키 간 호환 매칭
 */
function matchesAccountKey(storedKey, requestedKey) {
  if (!requestedKey) return true;
  if (storedKey === requestedKey) return true;
  if (requestedKey.startsWith('kbsec:') && storedKey === requestedKey.replace(/:(KR|US)$/, '')) {
    return true;
  }
  if (storedKey.startsWith('kbsec:') && requestedKey === storedKey.replace(/:(KR|US)$/, '')) {
    return true;
  }
  return false;
}

/**
 * 포트폴리오 그룹 + 등록된 OpenAPI 프로필에서 배당 동기화 대상 계좌 목록 구성
 */
async function buildDividendTargets(portfolioGroups = [], filterAccountKey) {
  const kiwoomProfiles = listKiwoomProfiles();
  const kbProfiles = listKbSecProfiles();
  const nhProfiles = listNhPlugProfiles();

  const defaultKiwoomId = kiwoomProfiles[0]?.id || 'default';
  const defaultKbId = kbProfiles[0]?.id || 'default';
  const defaultNhId = nhProfiles[0]?.id || 'default';

  const targetMap = new Map();

  for (const g of portfolioGroups) {
    if (!g) continue;
    const market = g.market === 'US' ? 'US' : 'KR';

    if (g.kiwoomLinked || g.kiwoomProfileId) {
      const pid = g.kiwoomProfileId || defaultKiwoomId;
      const prof = kiwoomProfiles.find((p) => p.id === pid);
      const key = `kiwoom:${pid}:${market}`;
      targetMap.set(key, {
        accountKey: key,
        broker: 'kiwoom',
        brokerName: '키움증권',
        profileId: pid,
        profileLabel: prof?.label || g.name || pid,
        market
      });
    }

    if (g.kbsecLinked || g.kbsecProfileId) {
      const pid = g.kbsecProfileId || defaultKbId;
      const prof = kbProfiles.find((p) => p.id === pid);
      const key = `kbsec:${pid}:${market}`;
      targetMap.set(key, {
        accountKey: key,
        broker: 'kbsec',
        brokerName: 'KB증권',
        profileId: pid,
        profileLabel: prof?.label || g.name || pid,
        market
      });
    }

    if (g.nhAcctNo) {
      const acctNo = String(g.nhAcctNo).trim();
      const pid = g.nhProfileId || defaultNhId;
      const key = `nhplug:${acctNo}:${market}`;
      targetMap.set(key, {
        accountKey: key,
        broker: 'nhplug',
        brokerName: '나무증권',
        profileId: pid,
        acctNo,
        profileLabel: g.name || `나무(${acctNo.slice(-4)})`,
        market
      });
    }
  }

  // 포트폴리오에 연결되지 않은 프로필 보강
  for (const p of kbProfiles) {
    if (!Array.from(targetMap.keys()).some((k) => k.startsWith(`kbsec:${p.id}:`))) {
      const key = `kbsec:${p.id}:KR`;
      targetMap.set(key, {
        accountKey: key,
        broker: 'kbsec',
        brokerName: 'KB증권',
        profileId: p.id,
        profileLabel: p.label || p.id,
        market: 'KR'
      });
    }
  }
  for (const p of kiwoomProfiles) {
    if (!Array.from(targetMap.keys()).some((k) => k.startsWith(`kiwoom:${p.id}:`))) {
      const key = `kiwoom:${p.id}:US`;
      targetMap.set(key, {
        accountKey: key,
        broker: 'kiwoom',
        brokerName: '키움증권',
        profileId: p.id,
        profileLabel: p.label || p.id,
        market: 'US'
      });
    }
  }
  if (nhProfiles.length > 0 && !Array.from(targetMap.keys()).some((k) => k.startsWith('nhplug:'))) {
    for (const p of nhProfiles) {
      try {
        const accts = await listNhAccounts(p.id);
        for (const a of accts.filter((x) => x.usable && x.acctNo)) {
          const key = `nhplug:${a.acctNo}:KR`;
          targetMap.set(key, {
            accountKey: key,
            broker: 'nhplug',
            brokerName: '나무증권',
            profileId: p.id,
            acctNo: a.acctNo,
            profileLabel: `${p.label || '나무'} (${a.acctNo.slice(-4)})`,
            market: 'KR'
          });
        }
      } catch {}
    }
  }

  const allTargets = Array.from(targetMap.values());
  if (filterAccountKey) {
    return allTargets.filter((t) => matchesAccountKey(t.accountKey, filterAccountKey));
  }
  return allTargets;
}

async function fetchDividendsChunk({ broker, market, profileId, acctNo, chunkStart, chunkEnd, exchangeRate }) {
  if (broker === 'kbsec') {
    const res = await fetchKbDividendHistory(profileId, {
      startDate: chunkStart,
      endDate: chunkEnd,
      exchangeRate
    });
    return res.dividends || [];
  }
  if (broker === 'kiwoom' && market === 'US') {
    const res = await fetchKiwoomUsDividends(profileId, {
      startDate: chunkStart,
      endDate: chunkEnd,
      exchangeRate
    });
    return res.dividends || [];
  }
  if (broker === 'kiwoom' && market === 'KR') {
    const res = await fetchKiwoomKrDividends(profileId, {
      startDate: chunkStart,
      endDate: chunkEnd
    });
    return res.dividends || [];
  }
  if (broker === 'nhplug') {
    const res = await fetchNhDividends(acctNo, {
      startDate: chunkStart,
      endDate: chunkEnd,
      market,
      profileId,
      exchangeRate
    });
    return res.dividends || [];
  }
  return [];
}

/**
 * OpenAPI 연동 계좌(KB · 키움 · 나무)의 실제 수령 배당금 원장 동기화 (증분 / 전체 연도 자동 탐색)
 */
export async function syncActualDividends({
  accountKey: filterAccountKey,
  mode = 'incremental',
  autoDiscoverYears = false,
  startDate,
  exchangeRate = 1350,
  portfolioGroups = []
} = {}) {
  const ledger = readDividendLedger();
  const todayYmd = getTodayKstYmd();
  const currentYearNum = Number(todayYmd.slice(0, 4));
  const floorYear = currentYearNum - 6;

  const targets = await buildDividendTargets(portfolioGroups, filterAccountKey);
  if (targets.length === 0) {
    throw new Error('동기화할 OpenAPI 연동 계좌를 찾을 수 없습니다.');
  }

  const results = [];
  let totalAdded = 0;
  let totalUpdated = 0;
  let totalFetched = 0;

  for (let tIdx = 0; tIdx < targets.length; tIdx++) {
    if (tIdx > 0) await new Promise((r) => setTimeout(r, 500));
    const target = targets[tIdx];
    const { accountKey, broker, brokerName, profileId, acctNo, profileLabel, market } = target;

    // 기존 레거시 키(kbsec:<profileId>)가 있으면 새 키(kbsec:<profileId>:KR)로 이관
    const legacyKbKey = broker === 'kbsec' ? `kbsec:${profileId}` : null;
    let existing = ledger.accounts[accountKey];
    if (!existing && legacyKbKey && ledger.accounts[legacyKbKey]) {
      existing = { ...ledger.accounts[legacyKbKey], accountKey, market };
      delete ledger.accounts[legacyKbKey];
    }
    if (!existing) {
      existing = {
        accountKey,
        broker,
        brokerName,
        profileId,
        ...(acctNo ? { acctNo } : {}),
        profileLabel,
        market,
        syncedFromDate: null,
        lastSyncedDate: null,
        lastSyncedAt: null,
        lastSyncMode: null,
        dividends: []
      };
    }

    existing.broker = broker;
    existing.brokerName = brokerName;
    existing.market = market;
    existing.profileLabel = profileLabel || existing.profileLabel || profileId;

    let actualMode = 'full';
    let queryStart = startDate
      ? String(startDate).replace(/[^0-9]/g, '').slice(0, 8)
      : `${currentYearNum}0101`;
    const useBackwardDiscover = mode === 'full' && (autoDiscoverYears || !startDate);

    if (mode === 'incremental' && existing.lastSyncedDate) {
      const buffered = subtractDaysYmd(existing.lastSyncedDate, INCREMENTAL_BUFFER_DAYS);
      queryStart =
        existing.syncedFromDate && buffered < existing.syncedFromDate
          ? existing.syncedFromDate
          : buffered;
      actualMode = 'incremental';
    }

    try {
      const incoming = [];

      if (useBackwardDiscover) {
        let consecutiveEmpty = 0;
        let earliestYearWithData = null;

        for (let yr = currentYearNum; yr >= floorYear; yr--) {
          if (yr < currentYearNum) {
            await new Promise((r) => setTimeout(r, 400));
          }
          const chunkStart = `${yr}0101`;
          const chunkEnd = yr === currentYearNum ? todayYmd : `${yr}1231`;

          let rows = [];
          try {
            rows = await fetchDividendsChunk({
              broker,
              market,
              profileId,
              acctNo,
              chunkStart,
              chunkEnd,
              exchangeRate
            });
          } catch (chunkErr) {
            if (yr < currentYearNum) break;
            throw chunkErr;
          }

          if (rows.length > 0) {
            incoming.push(...rows.map((d) => ({ ...d, month: formatMonth(d.date) })));
            earliestYearWithData = yr;
            consecutiveEmpty = 0;
          } else {
            consecutiveEmpty += 1;
            if (consecutiveEmpty >= 2) break;
          }
        }
        queryStart = earliestYearWithData ? `${earliestYearWithData}0101` : `${currentYearNum}0101`;
      } else {
        const startYr = Number(queryStart.slice(0, 4));
        for (let yr = startYr; yr <= currentYearNum; yr++) {
          if (yr > startYr) {
            await new Promise((r) => setTimeout(r, 400));
          }
          const chunkStart = yr === startYr ? queryStart : `${yr}0101`;
          const chunkEnd = yr === currentYearNum ? todayYmd : `${yr}1231`;
          const rows = await fetchDividendsChunk({
            broker,
            market,
            profileId,
            acctNo,
            chunkStart,
            chunkEnd,
            exchangeRate
          });
          incoming.push(...rows.map((d) => ({ ...d, month: formatMonth(d.date) })));
        }
      }

      const divMap = new Map();
      for (const oldD of existing.dividends || []) {
        const id = buildDividendDedupId(accountKey, oldD);
        divMap.set(id, { ...oldD, id });
      }

      let addedCount = 0;
      let updatedCount = 0;
      for (const item of incoming) {
        const id = buildDividendDedupId(accountKey, item);
        if (divMap.has(id)) {
          divMap.set(id, { ...divMap.get(id), ...item, id });
          updatedCount += 1;
        } else {
          divMap.set(id, { ...item, id });
          addedCount += 1;
        }
      }

      existing.dividends = Array.from(divMap.values()).sort((a, b) =>
        `${b.date}${b.dealSq || ''}`.localeCompare(`${a.date}${a.dealSq || ''}`)
      );
      existing.syncedFromDate = existing.syncedFromDate
        ? existing.syncedFromDate < queryStart
          ? existing.syncedFromDate
          : queryStart
        : queryStart;
      existing.lastSyncedDate = todayYmd;
      existing.lastSyncedAt = new Date().toISOString();
      existing.lastSyncMode = actualMode;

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
        storedTotalCount: existing.dividends.length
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

  writeDividendLedger(ledger);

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
 * 저장된 실제 수령 배당금 원장에서 계좌·연도·월·종목별 집계 조회 (외부 API 호출 없음)
 */
export function getActualDividendsSummary({
  accountKey,
  profileId,
  year,
  exchangeRate = 1350
} = {}) {
  const ledger = readDividendLedger();
  const targetYear = String(year || getTodayKstYmd().slice(0, 4));
  const availableYearsSet = new Set([getTodayKstYmd().slice(0, 4)]);

  const accounts = [];
  const filteredRows = [];

  for (const acc of Object.values(ledger.accounts || {})) {
    if (accountKey && !matchesAccountKey(acc.accountKey, accountKey)) continue;
    if (!accountKey && profileId && acc.profileId !== profileId) continue;

    accounts.push({
      accountKey: acc.accountKey,
      broker: acc.broker || 'kbsec',
      brokerName: acc.brokerName || 'KB증권',
      profileId: acc.profileId,
      profileLabel: acc.profileLabel || acc.profileId,
      market: acc.market || 'KR',
      syncedFromDate: acc.syncedFromDate,
      lastSyncedDate: acc.lastSyncedDate,
      lastSyncedAt: acc.lastSyncedAt,
      lastSyncMode: acc.lastSyncMode,
      storedCount: (acc.dividends || []).length
    });

    for (const d of acc.dividends || []) {
      const yr = String(d.date || '').slice(0, 4);
      if (yr.length === 4) availableYearsSet.add(yr);
      if (targetYear !== 'ALL' && yr !== targetYear) continue;

      const isForeign = d.currency && d.currency !== 'KRW';
      const fx = isForeign ? Number(d.fxRate || exchangeRate || 1350) : 1;
      const netKrw = isForeign
        ? Math.round(Number(d.netAmount || 0) * fx)
        : Math.round(Number(d.netKrw ?? d.netAmount ?? 0));
      const taxKrw = isForeign
        ? Math.round(Number(d.taxAmount || 0) * fx)
        : Math.round(Number(d.taxKrw ?? d.taxAmount ?? 0));
      const grossKrw = isForeign
        ? Math.round(Number(d.grossAmount || 0) * fx) || netKrw + taxKrw
        : Math.round(Number(d.grossKrw ?? d.grossAmount ?? netKrw + taxKrw));

      filteredRows.push({
        id: d.id,
        date: d.date,
        month: d.month || formatMonth(d.date),
        code: d.code,
        isin: d.isin || '',
        name: d.name,
        smryNm: d.smryNm || '배당금 입금',
        currency: d.currency || 'KRW',
        grossAmount: Number(d.grossAmount || grossKrw),
        netAmount: Number(d.netAmount || netKrw),
        taxAmount: Number(d.taxAmount || taxKrw),
        grossKrw,
        netKrw,
        taxKrw,
        fxRate: fx,
        brokerName: acc.brokerName || 'KB증권',
        profileLabel: acc.profileLabel || acc.profileId
      });
    }
  }

  // 월별 집계 (1월~12월)
  const monthlyMap = new Map();
  const displayYear = targetYear === 'ALL' ? getTodayKstYmd().slice(0, 4) : targetYear;
  for (let m = 1; m <= 12; m++) {
    const key = `${displayYear}-${String(m).padStart(2, '0')}`;
    monthlyMap.set(key, {
      month: key,
      monthLabel: `${m}월`,
      grossKrw: 0,
      netKrw: 0,
      taxKrw: 0,
      usdGross: 0,
      usdNet: 0,
      usdTax: 0,
      count: 0
    });
  }

  const byStockMap = new Map();

  let totalGrossKrw = 0;
  let totalNetKrw = 0;
  let totalTaxKrw = 0;
  let totalKrwOnlyNet = 0;
  let totalUsdGross = 0;
  let totalUsdNet = 0;
  let totalUsdTax = 0;

  for (const r of filteredRows) {
    totalGrossKrw += r.grossKrw;
    totalNetKrw += r.netKrw;
    totalTaxKrw += r.taxKrw;
    if (r.currency === 'USD') {
      totalUsdGross = Number((totalUsdGross + r.grossAmount).toFixed(2));
      totalUsdNet = Number((totalUsdNet + r.netAmount).toFixed(2));
      totalUsdTax = Number((totalUsdTax + r.taxAmount).toFixed(2));
    } else {
      totalKrwOnlyNet += r.netKrw;
    }

    const mKey = r.month;
    if (!monthlyMap.has(mKey)) {
      monthlyMap.set(mKey, {
        month: mKey,
        monthLabel: mKey,
        grossKrw: 0,
        netKrw: 0,
        taxKrw: 0,
        usdGross: 0,
        usdNet: 0,
        usdTax: 0,
        count: 0
      });
    }
    const mb = monthlyMap.get(mKey);
    mb.grossKrw += r.grossKrw;
    mb.netKrw += r.netKrw;
    mb.taxKrw += r.taxKrw;
    mb.count += 1;
    if (r.currency === 'USD') {
      mb.usdGross = Number((mb.usdGross + r.grossAmount).toFixed(2));
      mb.usdNet = Number((mb.usdNet + r.netAmount).toFixed(2));
      mb.usdTax = Number((mb.usdTax + r.taxAmount).toFixed(2));
    }

    const stockKey = `${r.code}:${r.currency}`;
    if (!byStockMap.has(stockKey)) {
      byStockMap.set(stockKey, {
        code: r.code,
        name: r.name,
        currency: r.currency,
        grossKrw: 0,
        netKrw: 0,
        taxKrw: 0,
        grossForeign: 0,
        netForeign: 0,
        taxForeign: 0,
        count: 0
      });
    }
    const sb = byStockMap.get(stockKey);
    sb.grossKrw += r.grossKrw;
    sb.netKrw += r.netKrw;
    sb.taxKrw += r.taxKrw;
    sb.count += 1;
    if (r.currency !== 'KRW') {
      sb.grossForeign = Number((sb.grossForeign + r.grossAmount).toFixed(2));
      sb.netForeign = Number((sb.netForeign + r.netAmount).toFixed(2));
      sb.taxForeign = Number((sb.taxForeign + r.taxAmount).toFixed(2));
    }
  }

  const monthly = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));
  const byStock = Array.from(byStockMap.values())
    .sort((a, b) => b.netKrw - a.netKrw)
    .map((s) => ({
      ...s,
      weight: totalNetKrw > 0 ? Number(((s.netKrw / totalNetKrw) * 100).toFixed(1)) : 0
    }));

  const activeMonths = monthly.filter((m) => m.netKrw > 0).length;
  const effectiveTaxRate =
    totalGrossKrw > 0 ? Number(((totalTaxKrw / totalGrossKrw) * 100).toFixed(1)) : 0;

  return {
    year: targetYear,
    updatedAt: ledger.updatedAt,
    availableYears: Array.from(availableYearsSet).sort((a, b) => b.localeCompare(a)),
    summary: {
      totalGrossKrw: Math.round(totalGrossKrw),
      totalNetKrw: Math.round(totalNetKrw),
      totalTaxKrw: Math.round(totalTaxKrw),
      totalKrwOnlyNet: Math.round(totalKrwOnlyNet),
      totalUsdGross: Number(totalUsdGross.toFixed(2)),
      totalUsdNet: Number(totalUsdNet.toFixed(2)),
      totalUsdTax: Number(totalUsdTax.toFixed(2)),
      effectiveTaxRate,
      payoutCount: filteredRows.length,
      activeMonths,
      monthlyAverageNetKrw: activeMonths > 0 ? Math.round(totalNetKrw / activeMonths) : 0,
      monthlyAverageNetUsd: activeMonths > 0 ? Number((totalUsdNet / activeMonths).toFixed(2)) : 0
    },
    monthly,
    byStock,
    accounts,
    dividends: filteredRows.sort((a, b) => b.date.localeCompare(a.date))
  };
}

// 기존 KB 전용 래퍼 호환 유지
export async function syncKbDividends({ profileId, ...rest } = {}) {
  return syncActualDividends({
    accountKey: profileId ? `kbsec:${profileId}:KR` : undefined,
    ...rest
  });
}

export function getKbActualDividendsSummary({ profileId, ...rest } = {}) {
  return getActualDividendsSummary({
    accountKey: profileId ? `kbsec:${profileId}:KR` : undefined,
    ...rest
  });
}
