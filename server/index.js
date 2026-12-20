import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  searchStocks,
  getStockDividend,
  getHighDividendRanking,
  getUsdKrwRate,
  REAL_MONTHLY_DISTRIBUTIONS
} from './scraper.js';
import {
  getDartApiKey,
  getDartApiKeySource,
  saveDartApiKey,
  deleteDartApiKey,
  testDartConnection,
  getDartStockDividendInfo,
  getPortfolioDartAlerts
} from './dart.js';
import {
  getGeminiApiKey,
  getGeminiApiKeySource,
  saveGeminiApiKey,
  deleteGeminiApiKey,
  testGeminiConnection,
  chatWithPortfolioGemini
} from './gemini.js';
import {
  listNhPlugProfiles,
  getNhPlugCredentials,
  saveNhPlugCredentials,
  saveNhPlugProfile,
  deleteNhPlugCredentials,
  deleteNhPlugProfile,
  listNhAccounts,
  fetchNhKrBalance,
  fetchNhUsBalance,
  testNhPlugConnection
} from './nhplug.js';
import {
  listKiwoomProfiles,
  getKiwoomCredentials,
  saveKiwoomProfile,
  deleteKiwoomProfile,
  fetchKiwoomKrBalance,
  fetchKiwoomUsBalance,
  fetchKiwoomUsTrades,
  testKiwoomConnection
} from './kiwoom.js';
import {
  syncBrokerTrades,
  getMonthlyRealizedSummary,
  overrideTradeAdjustment
} from './trades.js';
import {
  syncActualDividends,
  getActualDividendsSummary,
  syncKbDividends,
  getKbActualDividendsSummary
} from './dividends.js';
import {
  listKbSecProfiles,
  getKbSecCredentials,
  saveKbSecProfile,
  deleteKbSecProfile,
  revokeKbSecToken,
  fetchKbKrBalance,
  fetchKbUsBalance,
  testKbSecConnection
} from './kbsec.js';
import {
  listSnapshots,
  saveSnapshot,
  maybeAutoSaveWeeklySnapshot,
  updateSnapshotLabel,
  deleteSnapshot
} from './snapshots.js';
import {
  listCustomBrokers,
  saveCustomBroker,
  deleteCustomBroker,
  testCustomBrokerConnection
} from './brokers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const PORTFOLIO_FILE = path.join(DATA_DIR, 'portfolio.json');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// 빌드된 정적 리소스 서빙 (운영/통합 모드)
const distPath = path.join(__dirname, '..', 'dist');
app.use(express.static(distPath));

const DEFAULT_KR_ITEMS = [
  { code: '005930', name: '삼성전자', quantity: 50, includedInCalendar: true },
  { code: '005380', name: '현대차', quantity: 15, includedInCalendar: true },
  { code: '033780', name: 'KT&G', quantity: 20, includedInCalendar: true },
  { code: '329200', name: 'TIGER 리츠부동산인프라', quantity: 100, includedInCalendar: true }
];

const DEFAULT_US_ITEMS = [
  { code: 'SCHD.K', name: 'Schwab US Dividend Equity ETF', quantity: 50, includedInCalendar: true },
  { code: 'O', name: '리얼티 인컴', quantity: 30, includedInCalendar: true },
  { code: 'AAPL.O', name: '애플', quantity: 10, includedInCalendar: true }
];

function getDefaultGroupsData() {
  return {
    activeGroupId: 'kr-default',
    groups: [
      {
        id: 'kr-default',
        name: '국내 배당 포트폴리오',
        market: 'KR',
        items: DEFAULT_KR_ITEMS
      },
      {
        id: 'us-default',
        name: '미국 배당 포트폴리오',
        market: 'US',
        items: DEFAULT_US_ITEMS
      }
    ]
  };
}

function loadPortfolioGroups() {
  try {
    if (fs.existsSync(PORTFOLIO_FILE)) {
      const raw = fs.readFileSync(PORTFOLIO_FILE, 'utf-8');
      const parsed = JSON.parse(raw);

      // 이미 그룹 구조인 경우
      if (parsed && Array.isArray(parsed.groups) && parsed.groups.length > 0) {
        return {
          activeGroupId: parsed.activeGroupId || parsed.groups[0].id,
          groups: parsed.groups
        };
      }

      // 구형 단일 items 배열 포맷인 경우 -> 자동 마이그레이션
      if (parsed && Array.isArray(parsed.items)) {
        const migrated = {
          activeGroupId: 'kr-default',
          groups: [
            {
              id: 'kr-default',
              name: '국내 배당 포트폴리오',
              market: 'KR',
              items: parsed.items
            },
            {
              id: 'us-default',
              name: '미국 배당 포트폴리오',
              market: 'US',
              items: DEFAULT_US_ITEMS
            }
          ]
        };
        savePortfolioGroups(migrated);
        return migrated;
      }
    }
  } catch (err) {
    console.warn('Portfolio groups read error:', err);
  }
  return getDefaultGroupsData();
}

function savePortfolioGroups(data) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(
    PORTFOLIO_FILE,
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      activeGroupId: data.activeGroupId,
      groups: data.groups
    }, null, 2),
    'utf-8'
  );
}

// 세후 배당금 적용 계수 (국내 15.4% 차감 -> 0.846, 미국 15.0% 차감 -> 0.85)
function getTaxMultiplier(market, afterTax) {
  if (!afterTax) return 1.0;
  return market === 'US' ? 0.85 : 0.846;
}

function roundCurrency(val, market) {
  if (market === 'US') {
    return Number(val.toFixed(2));
  }
  return Math.round(val);
}

// 공통 포트폴리오 시뮬레이션 계산 함수
async function simulateItems(items, market = 'KR', afterTax = false) {
  const taxMult = getTaxMultiplier(market, afterTax);
  let totalInvestment = 0;
  let totalAnnualDividend = 0;
  let totalCostBasis = 0;
  let totalEvalWithCost = 0;
  const itemsDetail = [];
  const stockDataList = [];

  for (const item of items) {
    const qty = Number(item.quantity);
    if (!item.code || item.quantity == null || Number.isNaN(qty) || qty < 0) continue;
    const data = await getStockDividend(item.code);
    const stockName = data.name || item.code;
    const stockMarket = data.region === 'US' ? 'US' : market;
    const itemTaxMult = getTaxMultiplier(stockMarket, afterTax);

    const price = data.currentPrice || 0;
    const rawDps = data.latest?.dps || 0;
    const dps = rawDps * itemTaxMult;
    const yld = (data.latest?.yield || 0) * itemTaxMult;

    const itemInv = price * qty;
    const itemDiv = dps * qty;
    totalInvestment += itemInv;
    totalAnnualDividend += itemDiv;

    const purchasePrice = Number(item.purchasePrice) > 0 ? Number(item.purchasePrice) : null;
    let profitLoss = null;
    let returnRate = null;
    if (purchasePrice !== null) {
      const cost = purchasePrice * qty;
      profitLoss = roundCurrency(itemInv - cost, stockMarket);
      returnRate = Number((((price - purchasePrice) / purchasePrice) * 100).toFixed(2));
      totalCostBasis += cost;
      totalEvalWithCost += itemInv;
    }

    stockDataList.push({
      item,
      data,
      stockName,
      stockMarket,
      itemTaxMult,
      price,
      dps,
      yld,
      itemInv,
      itemDiv
    });

    itemsDetail.push({
      code: item.code,
      name: stockName,
      quantity: item.quantity,
      includedInCalendar: item.includedInCalendar !== false,
      currentPrice: price,
      purchasePrice: purchasePrice !== null ? roundCurrency(purchasePrice, stockMarket) : null,
      profitLoss,
      returnRate,
      dps: roundCurrency(dps, stockMarket),
      yield: Number(yld.toFixed(2)),
      totalValue: roundCurrency(itemInv, stockMarket),
      annualDividend: roundCurrency(itemDiv, stockMarket),
      dividendCycle: data.dividendCycle,
      currency: stockMarket === 'US' ? 'USD' : 'KRW'
    });
  }

  // 가용 연도 라벨 수집
  const periodSet = new Set();
  stockDataList.forEach(s => {
    (s.data.history || []).forEach(h => {
      if (h.period) periodSet.add(h.period);
    });
  });

  if (periodSet.size === 0) {
    periodSet.add('2023.12.');
    periodSet.add('2024.12.');
    periodSet.add('2025.12.');
    periodSet.add('2026.12.');
    periodSet.add('2027.12.(E)');
  }

  const sortedPeriods = Array.from(periodSet).sort((a, b) => a.localeCompare(b));
  const yearlyMonthlyDividends = {};
  const availableYears = [];

  const formatYearLabel = (p) => {
    if (p.includes('2027') || (p.includes('(E)') && !p.includes('2026'))) {
      return '2027년 (예상)';
    }
    const year = p.replace(/\D/g, '').slice(0, 4);
    return `${year}년`;
  };

  sortedPeriods.forEach(period => {
    const yearLabel = formatYearLabel(period);
    if (!availableYears.includes(yearLabel)) {
      availableYears.push(yearLabel);
    }

    const monthlyDividends = Array(12).fill(0);
    const monthlyStockMap = Array.from({ length: 12 }, () => ({}));
    const isCurrentYear2026 = yearLabel === '2026년';

    stockDataList.forEach(s => {
      const { item, data, stockName, stockMarket, itemTaxMult } = s;

      if (item.includedInCalendar === false) {
        return;
      }

      // 1) 국내 실제 공시 월별 분배금 오버라이드 (352540 등)
      const realMonthlyMap = REAL_MONTHLY_DISTRIBUTIONS[item.code]?.[yearLabel];
      if (realMonthlyMap) {
        for (let m = 0; m < 12; m++) {
          const monthNum = m + 1;
          const monthDps = (realMonthlyMap[monthNum] || 0) * itemTaxMult;
          const monthAmount = monthDps * item.quantity;
          if (monthAmount > 0) {
            monthlyDividends[m] += monthAmount;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + monthAmount;
          }
        }
        return;
      }

      const historyItem = (data.history || []).find(h => h.period === period);
      let rawYearDps = historyItem?.dps;
      if (rawYearDps === undefined || rawYearDps === null) {
        rawYearDps = data.latest?.dps || 0;
      }

      const yearStockDiv = rawYearDps * itemTaxMult * item.quantity;

      // 2) 미국 주식/ETF: paymentMonths 패턴 활용
      if (stockMarket === 'US' && Array.isArray(data.paymentMonths) && data.paymentMonths.length > 0) {
        const payMonths = data.paymentMonths;
        const perPayAmount = yearStockDiv / payMonths.length;
        payMonths.forEach(pm => {
          const mIdx = pm - 1;
          // 2026년 12월은 실제 배당일이 2026.12.로 공시된 경우(예: O 리얼티인컴)만 지급 반영, 아니면 미도래(0)
          if (isCurrentYear2026 && pm === 12 && !data.dividendAt?.includes('2026.12.')) {
            return;
          }
          monthlyDividends[mIdx] += perPayAmount;
          monthlyStockMap[mIdx][stockName] = (monthlyStockMap[mIdx][stockName] || 0) + perPayAmount;
        });
        return;
      }

      // 2-1) 국내 주식/ETF 실제 지급 내역(detailedHistory: 분기/결산 공시 및 SEIBro 실지급) 우선 반영
      if (stockMarket === 'KR' && Array.isArray(data.detailedHistory) && data.detailedHistory.length > 0) {
        const yearPrefix = `${yearLabel.replace(/\D/g, '').slice(0, 4)}.`;
        const matchedReal = data.detailedHistory.filter((dh) => {
          if (!dh.paymentMonth || !dh.paymentMonth.startsWith(yearPrefix)) return false;
          if (!dh.dps || dh.dps <= 0) return false;
          if (dh.status === '미도래') return false;
          return true;
        });

        if (matchedReal.length > 0) {
          matchedReal.forEach((dh) => {
            const monthMatch = dh.paymentMonth.match(/^\d{4}\.(\d{2})/);
            if (!monthMatch) return;
            const mIdx = Number(monthMatch[1]) - 1;
            if (mIdx < 0 || mIdx > 11) return;
            const amount = dh.dps * itemTaxMult * item.quantity;
            monthlyDividends[mIdx] += amount;
            monthlyStockMap[mIdx][stockName] = (monthlyStockMap[mIdx][stockName] || 0) + amount;
          });
          return;
        }
      }

      // 3) 국내 주식/ETF 분배 주기 적용 (실지급 상세 내역이 없는 연도/종목 폴백)
      const isMonthly = data.dividendCycle && data.dividendCycle.includes('월배당');
      const isAnnualEtf = data.isEtf && data.dividendCycle && data.dividendCycle.includes('연배당');
      const isQuarterly = data.dividendCycle && data.dividendCycle.includes('분기');
      const isSemiAnnual = data.dividendCycle && data.dividendCycle.includes('반기');

      if (isCurrentYear2026) {
        if (isMonthly) {
          const mDiv = yearStockDiv / 12;
          for (let m = 0; m < 11; m++) {
            monthlyDividends[m] += mDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + mDiv;
          }
        } else if (isAnnualEtf) {
          monthlyDividends[11] += yearStockDiv;
          monthlyStockMap[11][stockName] = (monthlyStockMap[11][stockName] || 0) + yearStockDiv;
        } else if (isQuarterly) {
          const qMonths = Array.isArray(data.paymentMonths) && data.paymentMonths.length > 0
            ? data.paymentMonths.map((pm) => pm - 1)
            : [3, 4, 7, 10];
          const qDiv = yearStockDiv / qMonths.length;
          qMonths.forEach(m => {
            if (m < 0 || m > 11) return;
            monthlyDividends[m] += qDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + qDiv;
          });
        } else if (isSemiAnnual) {
          const sDiv = yearStockDiv / 2;
          [3, 7].forEach(m => {
            monthlyDividends[m] += sDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + sDiv;
          });
        } else {
          monthlyDividends[3] += yearStockDiv;
          monthlyStockMap[3][stockName] = (monthlyStockMap[3][stockName] || 0) + yearStockDiv;
        }
      } else {
        if (isMonthly) {
          const mDiv = yearStockDiv / 12;
          for (let m = 0; m < 12; m++) {
            monthlyDividends[m] += mDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + mDiv;
          }
        } else if (isAnnualEtf) {
          monthlyDividends[11] += yearStockDiv;
          monthlyStockMap[11][stockName] = (monthlyStockMap[11][stockName] || 0) + yearStockDiv;
        } else if (isQuarterly) {
          const qMonths = Array.isArray(data.paymentMonths) && data.paymentMonths.length > 0
            ? data.paymentMonths.map((pm) => pm - 1)
            : [3, 4, 7, 10];
          const qDiv = yearStockDiv / qMonths.length;
          qMonths.forEach(m => {
            if (m < 0 || m > 11) return;
            monthlyDividends[m] += qDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + qDiv;
          });
        } else if (isSemiAnnual) {
          const sDiv = yearStockDiv / 2;
          [3, 7].forEach(m => {
            monthlyDividends[m] += sDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + sDiv;
          });
        } else {
          monthlyDividends[3] += yearStockDiv;
          monthlyStockMap[3][stockName] = (monthlyStockMap[3][stockName] || 0) + yearStockDiv;
        }
      }
    });

    yearlyMonthlyDividends[yearLabel] = monthlyDividends.map((div, idx) => {
      const roundedStocks = {};
      Object.entries(monthlyStockMap[idx]).forEach(([k, v]) => {
        roundedStocks[k] = roundCurrency(v, market);
      });
      return {
        month: `${idx + 1}월`,
        dividend: roundCurrency(div, market),
        ...roundedStocks
      };
    });
  });

  const portfolioYield = totalInvestment > 0 ? (totalAnnualDividend / totalInvestment) * 100 : 0;
  const defaultYear = availableYears.includes('2026년')
    ? '2026년'
    : (availableYears[availableYears.length - 1] || '최근');

  const totalProfitLoss = totalCostBasis > 0 ? roundCurrency(totalEvalWithCost - totalCostBasis, market) : null;
  const totalReturnRate =
    totalCostBasis > 0
      ? Number((((totalEvalWithCost - totalCostBasis) / totalCostBasis) * 100).toFixed(2))
      : null;

  return {
    market,
    currency: market === 'US' ? 'USD' : 'KRW',
    afterTax,
    totalInvestment: roundCurrency(totalInvestment, market),
    totalCostBasis: totalCostBasis > 0 ? roundCurrency(totalCostBasis, market) : null,
    totalProfitLoss,
    totalReturnRate,
    totalAnnualDividend: roundCurrency(totalAnnualDividend, market),
    portfolioYield: Number(portfolioYield.toFixed(2)),
    availableYears,
    currentYear: defaultYear,
    yearlyMonthlyDividends,
    monthlyDividends: yearlyMonthlyDividends[defaultYear] || [],
    items: itemsDetail
  };
}

// --- API 라우트 ---

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/api/exchange-rate', async (req, res) => {
  const fx = await getUsdKrwRate();
  res.json(fx);
});

app.get('/api/search', async (req, res) => {
  const query = req.query.q || '';
  const market = req.query.market || 'ALL';
  try {
    const results = await searchStocks(query.toString(), market.toString());
    res.json({ query, market, results });
  } catch (err) {
    res.status(500).json({ error: '검색 처리 중 오류가 발생했습니다.' });
  }
});

app.get('/api/stocks/:code/dividend', async (req, res) => {
  const { code } = req.params;
  try {
    const data = await getStockDividend(code);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: '배당 정보 조회 중 오류가 발생했습니다.' });
  }
});

app.get('/api/rankings/dividend-yield', async (req, res) => {
  const market = req.query.market || 'all';
  try {
    const rankings = await getHighDividendRanking(market.toString());
    res.json({ market, count: rankings.length, rankings });
  } catch (err) {
    res.status(500).json({ error: '고배당 랭킹 조회 중 오류가 발생했습니다.' });
  }
});

// 포트폴리오 그룹 조회
app.get('/api/portfolio/groups', (req, res) => {
  const data = loadPortfolioGroups();
  res.json(data);
});

// 포트폴리오 그룹 저장
app.post('/api/portfolio/groups', (req, res) => {
  const { activeGroupId, groups } = req.body;
  if (!Array.isArray(groups)) {
    return res.status(400).json({ error: '올바른 그룹 목록을 전달하세요.' });
  }
  try {
    const payload = {
      activeGroupId: activeGroupId || (groups[0]?.id ?? ''),
      groups
    };
    savePortfolioGroups(payload);
    res.json({ status: 'ok', count: groups.length });
  } catch (err) {
    console.error('Save groups error:', err);
    res.status(500).json({ error: '포트폴리오 그룹 저장 실패' });
  }
});

// 현재 선택된 활성 그룹 ID만 안전하게 변경 (타 탭/동기화 데이터 덮어쓰기 방지)
app.patch('/api/portfolio/active-group', (req, res) => {
  const { activeGroupId } = req.body || {};
  if (!activeGroupId) {
    return res.status(400).json({ error: 'activeGroupId가 필요합니다.' });
  }
  try {
    const current = loadPortfolioGroups();
    if (!current.groups.some((g) => g.id === activeGroupId)) {
      return res.status(404).json({ error: '해당 그룹을 찾을 수 없습니다.' });
    }
    savePortfolioGroups({ activeGroupId, groups: current.groups });
    res.json({ status: 'ok', activeGroupId });
  } catch (err) {
    console.error('Update activeGroupId error:', err);
    res.status(500).json({ error: '활성 그룹 변경 실패' });
  }
});

// 단일 그룹 시뮬레이션 API
app.post('/api/portfolio/simulate', async (req, res) => {
  const { items, market = 'KR', afterTax = false } = req.body;
  if (!items || !Array.isArray(items)) {
    return res.status(400).json({ error: '올바른 포트폴리오 데이터를 입력하세요.' });
  }
  try {
    const result = await simulateItems(items, market, Boolean(afterTax));
    res.json(result);
  } catch (err) {
    console.error('Simulate error:', err);
    res.status(500).json({ error: '시뮬레이션 계산 중 오류가 발생했습니다.' });
  }
});

function getOwnerLabel(ownerType, ownerLabel) {
  if (ownerLabel && ownerLabel.trim()) return ownerLabel.trim();
  switch (ownerType) {
    case 'GROUP':
      return '모임 자금';
    case 'CHILD':
      return '자녀 자금';
    case 'OTHER':
      return '직접 입력';
    default:
      return '나의 자금';
  }
}

function isDefaultTaxLimitIncluded(ownerType, accountType) {
  // 자녀 자금만 별도 명의이므로 제외, 나의 자금/모임 자금/기타는 내 명의이므로 ISA·연금·IRP만 제외하고 합산
  if (ownerType === 'CHILD') return false;
  if (accountType === 'ISA' || accountType === 'PENSION' || accountType === 'IRP') return false;
  return true;
}

// 전체 그룹 통합 종합 배당 현황 API (실시간 환율 적용 원화 환산 합산)
app.get('/api/portfolio/overview', async (req, res) => {
  const afterTax = req.query.afterTax === 'true';
  try {
    const fxInfo = await getUsdKrwRate();
    const exchangeRate = fxInfo.rate || 1350;
    const { groups } = loadPortfolioGroups();

    let totalInvestmentKrw = 0;
    let totalCashKrw = 0;
    let totalAnnualDividendKrw = 0;
    let krInvestmentKrw = 0;
    let usInvestmentKrw = 0;
    let krDividendKrw = 0;
    let usDividendKrw = 0;

    const groupSummaries = [];
    const combinedYearlyMap = {}; // { '2026년': [ { month: '1월', dividend: 0, [groupName]: amount }, ... ] }
    const yearSet = new Set();

    for (const group of groups) {
      const sim = await simulateItems(group.items || [], group.market || 'KR', afterTax);
      const mult = group.market === 'US' ? exchangeRate : 1;

      const invKrw = Math.round(sim.totalInvestment * mult);
      const cashBalance = Number(group.cashBalance || 0);
      const cashKrw = Math.round(cashBalance * mult);
      const divKrw = Math.round(sim.totalAnnualDividend * mult);
      const preTaxDivKrw = afterTax
        ? Math.round(divKrw / getTaxMultiplier(group.market || 'KR', true))
        : divKrw;

      const ownerType = group.ownerType || 'SELF';
      const ownerLabel = getOwnerLabel(ownerType, group.ownerLabel);
      const accountType = group.accountType || 'GENERAL';
      const includeInTaxLimit =
        typeof group.includeInTaxLimit === 'boolean'
          ? group.includeInTaxLimit
          : isDefaultTaxLimitIncluded(ownerType, accountType);

      totalInvestmentKrw += invKrw;
      totalCashKrw += cashKrw;
      totalAnnualDividendKrw += divKrw;

      if (group.market === 'US') {
        usInvestmentKrw += invKrw;
        usDividendKrw += divKrw;
      } else {
        krInvestmentKrw += invKrw;
        krDividendKrw += divKrw;
      }

      groupSummaries.push({
        id: group.id,
        name: group.name,
        broker: group.broker || '미지정',
        accountType,
        ownerType,
        ownerLabel,
        includeInTaxLimit,
        market: group.market,
        currency: sim.currency,
        itemCount: (group.items || []).length,
        totalInvestmentOriginal: sim.totalInvestment,
        totalAnnualDividendOriginal: sim.totalAnnualDividend,
        totalInvestmentKrw: invKrw,
        cashBalance,
        cashKrw,
        totalAnnualDividendKrw: divKrw,
        preTaxAnnualDividendKrw: preTaxDivKrw,
        portfolioYield: sim.portfolioYield
      });

      // 연도별 월별 배당금을 원화 환산하여 그룹 ID(중복 방지)로 스택 누적
      (sim.availableYears || []).forEach(yr => {
        yearSet.add(yr);
        if (!combinedYearlyMap[yr]) {
          combinedYearlyMap[yr] = Array.from({ length: 12 }, (_, idx) => ({
            month: `${idx + 1}월`,
            dividend: 0
          }));
        }
        const months = sim.yearlyMonthlyDividends?.[yr] || [];
        months.forEach((mObj, idx) => {
          const valKrw = Math.round((mObj.dividend || 0) * mult);
          combinedYearlyMap[yr][idx].dividend += valKrw;
          combinedYearlyMap[yr][idx][group.id] =
            (combinedYearlyMap[yr][idx][group.id] || 0) + valKrw;
        });
      });
    }

    // 증권사별 요약 집계
    const brokerMap = new Map();
    for (const g of groupSummaries) {
      const bKey = g.broker || '미지정';
      if (!brokerMap.has(bKey)) {
        brokerMap.set(bKey, {
          broker: bKey,
          accountCount: 0,
          itemCount: 0,
          totalInvestmentKrw: 0,
          totalAnnualDividendKrw: 0,
          portfolioYield: 0
        });
      }
      const entry = brokerMap.get(bKey);
      entry.accountCount += 1;
      entry.itemCount += g.itemCount;
      entry.totalInvestmentKrw += g.totalInvestmentKrw;
      entry.totalAnnualDividendKrw += g.totalAnnualDividendKrw;
    }
    const brokerSummaries = Array.from(brokerMap.values()).map((b) => ({
      ...b,
      portfolioYield: b.totalInvestmentKrw > 0
        ? Number(((b.totalAnnualDividendKrw / b.totalInvestmentKrw) * 100).toFixed(2))
        : 0
    }));

    // 자금 용도별 요약 집계
    const ownerMap = new Map();
    for (const g of groupSummaries) {
      const oKey = g.ownerType === 'OTHER' ? `OTHER:${g.ownerLabel}` : g.ownerType;
      if (!ownerMap.has(oKey)) {
        ownerMap.set(oKey, {
          ownerKey: oKey,
          ownerType: g.ownerType,
          ownerLabel: g.ownerLabel,
          accountCount: 0,
          itemCount: 0,
          totalInvestmentKrw: 0,
          totalAnnualDividendKrw: 0,
          preTaxAnnualDividendKrw: 0,
          portfolioYield: 0
        });
      }
      const oEntry = ownerMap.get(oKey);
      oEntry.accountCount += 1;
      oEntry.itemCount += g.itemCount;
      oEntry.totalInvestmentKrw += g.totalInvestmentKrw;
      oEntry.totalAnnualDividendKrw += g.totalAnnualDividendKrw;
      oEntry.preTaxAnnualDividendKrw += g.preTaxAnnualDividendKrw;
    }
    const ownerSummaries = Array.from(ownerMap.values()).map((o) => ({
      ...o,
      portfolioYield:
        o.totalInvestmentKrw > 0
          ? Number(((o.totalAnnualDividendKrw / o.totalInvestmentKrw) * 100).toFixed(2))
          : 0
    }));

    // 내 명의 연 2,000만원 금융소득종합과세 모니터링 집계 (세전 기준, 모임자금 내 명의 포함, ISA/연금/IRP 및 자녀 제외)
    const LIMIT_KRW = 20000000;
    let taxableSelfDividendKrw = 0;
    let exemptSelfDividendKrw = 0;
    const includedGroupNames = [];

    for (const g of groupSummaries) {
      if (g.includeInTaxLimit) {
        taxableSelfDividendKrw += g.preTaxAnnualDividendKrw;
        includedGroupNames.push(
          g.broker && g.broker !== '미지정' ? `${g.broker} · ${g.name}` : g.name
        );
      } else if (g.ownerType !== 'CHILD') {
        exemptSelfDividendKrw += g.preTaxAnnualDividendKrw;
      }
    }

    const totalSelfDividendKrw = taxableSelfDividendKrw + exemptSelfDividendKrw;
    const taxLimitSummary = {
      limitKrw: LIMIT_KRW,
      taxableSelfDividendKrw,
      exemptSelfDividendKrw,
      totalSelfDividendKrw,
      remainingKrw: Math.max(0, LIMIT_KRW - taxableSelfDividendKrw),
      usagePercent: Number(((taxableSelfDividendKrw / LIMIT_KRW) * 100).toFixed(1)),
      isExceeded: taxableSelfDividendKrw > LIMIT_KRW,
      includedGroupNames
    };

    const availableYears = Array.from(yearSet).sort((a, b) => a.localeCompare(b));
    const defaultYear = availableYears.includes('2026년')
      ? '2026년'
      : (availableYears[availableYears.length - 1] || '2026년');
    const overallYield = totalInvestmentKrw > 0
      ? Number(((totalAnnualDividendKrw / totalInvestmentKrw) * 100).toFixed(2))
      : 0;

    res.json({
      afterTax,
      exchangeRate,
      exchangeUpdatedAt: fxInfo.updatedAt,
      totalInvestmentKrw,
      totalCashKrw,
      totalAnnualDividendKrw,
      overallYield,
      breakdown: {
        krInvestmentKrw,
        usInvestmentKrw,
        krDividendKrw,
        usDividendKrw
      },
      groups: groupSummaries,
      brokerSummaries,
      ownerSummaries,
      taxLimitSummary,
      availableYears,
      currentYear: defaultYear,
      yearlyMonthlyDividends: combinedYearlyMap
    });
  } catch (err) {
    console.error('Overview error:', err);
    res.status(500).json({ error: '종합 배당 현황 계산 중 오류가 발생했습니다.' });
  }
});

// 종합 투자 현황 계산 공용 함수 (종목별 통합 보유 수량, 비중, 증권사/계좌별/시장별/자금용도별 집계)
async function computeInvestmentOverview() {
  const fxInfo = await getUsdKrwRate();
  const exchangeRate = fxInfo.rate || 1350;
  const { groups } = loadPortfolioGroups();

    // 1) 고유 종목 코드 수집 후 병렬 조회
    const uniqueCodeSet = new Set();
    for (const g of groups) {
      for (const item of g.items || []) {
        if (item.code) uniqueCodeSet.add(item.code);
      }
    }

    const stockDataMap = new Map();
    await Promise.allSettled(
      Array.from(uniqueCodeSet).map(async (code) => {
        const data = await getStockDividend(code);
        stockDataMap.set(code, data);
      })
    );

    // 2) 종목별 / 증권사별 / 계좌유형별 / 시장별 합산
    const holdingsMap = new Map();
    const brokerMap = new Map();
    const accountTypeMap = new Map();
    const accountSummaries = [];
    let totalInvestmentKrw = 0;
    let totalCashKrw = 0;
    let krInvestmentKrw = 0;
    let usInvestmentKrw = 0;
    let totalHoldingRows = 0;

    for (const g of groups) {
      const groupBroker = g.broker || '미지정';
      const groupAccountType = g.accountType || 'GENERAL';
      const groupMarket = g.market || 'KR';
      const groupOwnerType = g.ownerType || 'SELF';
      const groupOwnerLabel = getOwnerLabel(groupOwnerType, g.ownerLabel);
      const groupOwnerKey = groupOwnerType === 'OTHER' ? `OTHER:${groupOwnerLabel}` : groupOwnerType;
      const groupCashKrw = Math.round(
        Number(g.cashBalance || 0) * (groupMarket === 'US' ? exchangeRate : 1)
      );
      let groupInvestmentKrw = 0;
      let groupItemCount = 0;

      totalCashKrw += groupCashKrw;

      if (!brokerMap.has(groupBroker)) {
        brokerMap.set(groupBroker, {
          broker: groupBroker,
          accountCount: 0,
          itemCount: 0,
          totalInvestmentKrw: 0
        });
      }
      const bEntry = brokerMap.get(groupBroker);
      bEntry.accountCount += 1;

      if (!accountTypeMap.has(groupAccountType)) {
        accountTypeMap.set(groupAccountType, {
          accountType: groupAccountType,
          accountCount: 0,
          totalInvestmentKrw: 0
        });
      }
      const atEntry = accountTypeMap.get(groupAccountType);
      atEntry.accountCount += 1;

      for (const item of g.items || []) {
        if (!item.code) continue;
        const qty = Number(item.quantity) || 0;
        if (qty < 0) continue;

        totalHoldingRows += 1;
        bEntry.itemCount += 1;

        const data = stockDataMap.get(item.code) || {};
        const stockMarket = data.region === 'US' ? 'US' : groupMarket;
        const currency = stockMarket === 'US' ? 'USD' : 'KRW';
        const price = Number(data.currentPrice) || 0;
        const rawDps = Number(data.latest?.dps) || 0;
        const mult = stockMarket === 'US' ? exchangeRate : 1;

        const valOriginal = price * qty;
        const valKrw = Math.round(valOriginal * mult);
        const divKrw = Math.round(rawDps * qty * mult);

        totalInvestmentKrw += valKrw;
        groupInvestmentKrw += valKrw;
        groupItemCount += 1;
        bEntry.totalInvestmentKrw += valKrw;
        atEntry.totalInvestmentKrw += valKrw;
        if (stockMarket === 'US') {
          usInvestmentKrw += valKrw;
        } else {
          krInvestmentKrw += valKrw;
        }

        const key = `${stockMarket}:${item.code}`;
        if (!holdingsMap.has(key)) {
          holdingsMap.set(key, {
            code: item.code,
            name: data.name || item.name || item.code,
            market: stockMarket,
            currency,
            isEtf: Boolean(data.isEtf),
            baseIndex: data.etfInfo?.baseIndex || null,
            currentPrice: price,
            dps: rawDps,
            dividendYield: Number((data.latest?.yield || 0).toFixed(2)),
            totalQuantity: 0,
            totalValueOriginal: 0,
            totalValueKrw: 0,
            annualDividendKrw: 0,
            weight: 0,
            accounts: []
          });
        }

        const h = holdingsMap.get(key);
        h.totalQuantity += qty;
        h.totalValueOriginal = roundCurrency(h.totalValueOriginal + valOriginal, stockMarket);
        h.totalValueKrw += valKrw;
        h.annualDividendKrw += divKrw;
        h.accounts.push({
          groupId: g.id,
          broker: groupBroker,
          accountName: g.name,
          accountType: groupAccountType,
          ownerType: groupOwnerType,
          ownerLabel: groupOwnerLabel,
          quantity: qty,
          purchasePrice:
            item.purchasePrice !== undefined && Number(item.purchasePrice) > 0
              ? Number(item.purchasePrice)
              : undefined,
          valueKrw: valKrw
        });
      }

      accountSummaries.push({
        groupId: g.id,
        name: g.name,
        broker: groupBroker,
        accountType: groupAccountType,
        ownerKey: groupOwnerKey,
        ownerType: groupOwnerType,
        ownerLabel: groupOwnerLabel,
        market: groupMarket,
        cashKrw: groupCashKrw,
        totalInvestmentKrw: groupInvestmentKrw,
        itemCount: groupItemCount
      });
    }

    const holdings = Array.from(holdingsMap.values())
      .map((h) => ({
        ...h,
        weight:
          totalInvestmentKrw > 0
            ? Number(((h.totalValueKrw / totalInvestmentKrw) * 100).toFixed(2))
            : 0
      }))
      .sort((a, b) => b.totalValueKrw - a.totalValueKrw);

    const krStockCount = holdings.filter((h) => h.market === 'KR').length;
    const usStockCount = holdings.filter((h) => h.market === 'US').length;
    const etfCount = holdings.filter((h) => h.isEtf).length;
    const stockCount = holdings.length - etfCount;

    const sumTop = (n) =>
      Number(
        holdings
          .slice(0, n)
          .reduce((acc, h) => acc + h.weight, 0)
          .toFixed(2)
      );

    const brokerWeights = Array.from(brokerMap.values())
      .map((b) => ({
        ...b,
        weight:
          totalInvestmentKrw > 0
            ? Number(((b.totalInvestmentKrw / totalInvestmentKrw) * 100).toFixed(2))
            : 0
      }))
      .sort((a, b) => b.totalInvestmentKrw - a.totalInvestmentKrw);

    const accountTypeWeights = Array.from(accountTypeMap.values())
      .map((at) => ({
        ...at,
        weight:
          totalInvestmentKrw > 0
            ? Number(((at.totalInvestmentKrw / totalInvestmentKrw) * 100).toFixed(2))
            : 0
      }))
      .sort((a, b) => b.totalInvestmentKrw - a.totalInvestmentKrw);

    return {
      exchangeRate,
      exchangeUpdatedAt: fxInfo.updatedAt,
      summary: {
        totalInvestmentKrw,
        totalCashKrw,
        krInvestmentKrw,
        usInvestmentKrw,
        krWeight:
          totalInvestmentKrw > 0
            ? Number(((krInvestmentKrw / totalInvestmentKrw) * 100).toFixed(1))
            : 0,
        usWeight:
          totalInvestmentKrw > 0
            ? Number(((usInvestmentKrw / totalInvestmentKrw) * 100).toFixed(1))
            : 0,
        totalAccountCount: groups.length,
        uniqueStockCount: holdings.length,
        totalHoldingRows,
        krStockCount,
        usStockCount,
        etfCount,
        stockCount,
        top1Weight: sumTop(1),
        top3Weight: sumTop(3),
        top5Weight: sumTop(5)
      },
      brokerWeights,
      accountTypeWeights,
      accountSummaries,
      holdings
    };
}

// 종합 투자 현황 API (주 1회 자동 스냅샷 저장 포함)
app.get('/api/portfolio/investment-overview', async (req, res) => {
  try {
    const overview = await computeInvestmentOverview();
    const autoResult = maybeAutoSaveWeeklySnapshot(overview);
    res.json({
      ...overview,
      autoSnapshotSaved: Boolean(autoResult?.created)
    });
  } catch (err) {
    console.error('Investment overview error:', err);
    res.status(500).json({ error: '종합 투자 현황 계산 중 오류가 발생했습니다.' });
  }
});

// 투자 현황 스냅샷 목록 조회
app.get('/api/portfolio/snapshots', (req, res) => {
  try {
    res.json({ snapshots: listSnapshots() });
  } catch (err) {
    console.error('List snapshots error:', err);
    res.status(500).json({ error: '스냅샷 목록 조회 중 오류가 발생했습니다.' });
  }
});

// 현재 투자 현황 수동 스냅샷 저장
app.post('/api/portfolio/snapshots', async (req, res) => {
  const { label = '', snapshotData } = req.body || {};
  try {
    const overview =
      snapshotData && snapshotData.summary && Array.isArray(snapshotData.holdings)
        ? snapshotData
        : await computeInvestmentOverview();
    const result = saveSnapshot(overview, { label, type: 'manual' });
    res.json({ status: 'ok', snapshot: result.snapshot, snapshots: result.snapshots });
  } catch (err) {
    console.error('Save snapshot error:', err);
    res.status(500).json({ error: err.message || '스냅샷 저장 중 오류가 발생했습니다.' });
  }
});

// 스냅샷 이름(메모) 수정
app.patch('/api/portfolio/snapshots/:id', (req, res) => {
  const { label = '' } = req.body || {};
  try {
    const result = updateSnapshotLabel(req.params.id, label);
    res.json({ status: 'ok', snapshot: result.snapshot, snapshots: result.snapshots });
  } catch (err) {
    res.status(400).json({ error: err.message || '스냅샷 이름 수정 실패' });
  }
});

// 스냅샷 삭제
app.delete('/api/portfolio/snapshots/:id', (req, res) => {
  try {
    const snapshots = deleteSnapshot(req.params.id);
    res.json({ status: 'ok', snapshots });
  } catch (err) {
    res.status(500).json({ error: err.message || '스냅샷 삭제 실패' });
  }
});

// 보유 종목 과거 연도별 배당 이력 통합 조회 API
app.post('/api/portfolio/history', async (req, res) => {
  const { items, market = 'KR', afterTax = false } = req.body;
  if (!items || !Array.isArray(items)) {
    return res.status(400).json({ error: '올바른 포트폴리오 데이터를 입력하세요.' });
  }

  try {
    const yearlyMap = {};
    const itemsHistory = [];

    for (const item of items) {
      if (!item.code || !item.quantity) continue;
      const data = await getStockDividend(item.code);
      const stockMarket = data.region === 'US' ? 'US' : market;
      const taxMult = getTaxMultiplier(stockMarket, afterTax);
      const history = data.history || [];

      const stockHistory = history.map(h => {
        const rawDps = h.dps || 0;
        const dps = roundCurrency(rawDps * taxMult, stockMarket);
        const totalReceived = roundCurrency(dps * item.quantity, stockMarket);
        const periodKey = h.period;

        if (!yearlyMap[periodKey]) {
          yearlyMap[periodKey] = {
            period: periodKey,
            totalDividend: 0,
            stockBreakdown: []
          };
        }
        yearlyMap[periodKey].totalDividend = roundCurrency(
          yearlyMap[periodKey].totalDividend + totalReceived,
          stockMarket
        );
        yearlyMap[periodKey].stockBreakdown.push({
          code: item.code,
          name: data.name,
          dps,
          quantity: item.quantity,
          received: totalReceived
        });

        return {
          period: h.period,
          dps,
          yield: h.yield ? Number((h.yield * taxMult).toFixed(2)) : null,
          payoutRatio: h.payoutRatio,
          myReceived: totalReceived
        };
      });

      itemsHistory.push({
        code: item.code,
        name: data.name,
        quantity: item.quantity,
        currentPrice: data.currentPrice,
        currency: stockMarket === 'US' ? 'USD' : 'KRW',
        history: stockHistory
      });
    }

    const yearlyTotals = Object.values(yearlyMap).sort((a, b) => a.period.localeCompare(b.period));

    res.json({
      currency: market === 'US' ? 'USD' : 'KRW',
      afterTax,
      yearlyTotals,
      itemsHistory
    });
  } catch (err) {
    res.status(500).json({ error: '배당 이력 조회 중 오류가 발생했습니다.' });
  }
});

// --- OpenDART 공식 공시 연동 API ---

app.get('/api/dart/status', (req, res) => {
  const key = getDartApiKey();
  res.json({
    configured: Boolean(key),
    source: getDartApiKeySource(),
    maskedKey: key ? `${key.slice(0, 4)}...${key.slice(-4)}` : ''
  });
});

app.post('/api/dart/key', (req, res) => {
  const { apiKey } = req.body;
  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
    return res.status(400).json({ error: '유효한 OpenDART 인증키(40자리)를 입력하세요.' });
  }
  saveDartApiKey(apiKey);
  res.json({ status: 'ok', configured: true, source: getDartApiKeySource() });
});

app.delete('/api/dart/key', (req, res) => {
  deleteDartApiKey();
  const key = getDartApiKey();
  res.json({
    status: 'ok',
    configured: Boolean(key),
    source: getDartApiKeySource(),
    maskedKey: key ? `${key.slice(0, 4)}...${key.slice(-4)}` : ''
  });
});

app.post('/api/dart/test', async (req, res) => {
  try {
    const result = await testDartConnection();
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || 'OpenDART 연결 테스트 실패' });
  }
});

app.get('/api/stocks/:code/dart', async (req, res) => {
  const { code } = req.params;
  if (!/^\d{6}$/.test(code)) {
    return res.json({ configured: Boolean(getDartApiKey()), supported: false });
  }
  try {
    const data = await getDartStockDividendInfo(code);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'DART 공시 조회 중 오류가 발생했습니다.' });
  }
});

app.post('/api/portfolio/dart-alerts', async (req, res) => {
  const { codes } = req.body;
  if (!Array.isArray(codes)) {
    return res.status(400).json({ error: '종목코드 배열이 필요합니다.' });
  }
  try {
    const result = await getPortfolioDartAlerts(codes);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'DART 공시 알림 조회 중 오류가 발생했습니다.' });
  }
});

// --- Gemini AI 포트폴리오 어시스턴트 API ---

app.get('/api/ai/status', (req, res) => {
  const key = getGeminiApiKey();
  res.json({
    configured: Boolean(key),
    source: getGeminiApiKeySource(),
    maskedKey: key ? `${key.slice(0, 6)}...${key.slice(-4)}` : ''
  });
});

app.post('/api/ai/key', (req, res) => {
  const { apiKey } = req.body;
  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
    return res.status(400).json({ error: '유효한 Gemini API 인증키를 입력하세요.' });
  }
  saveGeminiApiKey(apiKey);
  res.json({ status: 'ok', configured: true, source: getGeminiApiKeySource() });
});

app.delete('/api/ai/key', (req, res) => {
  deleteGeminiApiKey();
  const key = getGeminiApiKey();
  res.json({
    status: 'ok',
    configured: Boolean(key),
    source: getGeminiApiKeySource(),
    maskedKey: key ? `${key.slice(0, 6)}...${key.slice(-4)}` : ''
  });
});

app.post('/api/ai/test', async (req, res) => {
  try {
    const result = await testGeminiConnection();
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || 'Gemini API 연결 테스트 실패' });
  }
});

app.post('/api/ai/chat', async (req, res) => {
  const { message, history = [], portfolioContext } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ error: '질문 내용을 입력하세요.' });
  }
  try {
    let contextToUse = portfolioContext;
    if (!contextToUse) {
      const fx = await getUsdKrwRate();
      const { groups } = loadPortfolioGroups();
      contextToUse = { exchangeRate: fx.rate, groups };
    }
    const result = await chatWithPortfolioGemini({
      message: message.trim(),
      history,
      portfolioContext: contextToUse
    });
    res.json(result);
  } catch (err) {
    console.error('Gemini chat error:', err);
    res.status(500).json({ error: err.message || 'AI 응답 생성 중 오류가 발생했습니다.' });
  }
});

// --- DART + 보유종목 통합 배당 캘린더 API ---

function toIsoDate(dateStr) {
  if (!dateStr) return null;
  const digits = String(dateStr).replace(/\D/g, '');
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return null;
}

const MID_MONTH_ETF_CODES = new Set([
  '0052D0', // TIGER 코리아배당다우존스
  '0104P0'  // TIGER 코리아배당다우존스위클리커버드콜
]);

function getLastDayOfMonthStr(year, month1to12) {
  const lastDate = new Date(year, month1to12, 0).getDate();
  const mStr = String(month1to12).padStart(2, '0');
  const dStr = String(lastDate).padStart(2, '0');
  return `${year}-${mStr}-${dStr}`;
}

function getMidMonthDateStr(year, month1to12, targetDay = 15, shiftForwardOnWeekend = false) {
  const dt = new Date(year, month1to12 - 1, targetDay);
  const dow = dt.getDay();
  if (dow === 6) {
    dt.setDate(dt.getDate() + (shiftForwardOnWeekend ? 2 : -1));
  } else if (dow === 0) {
    dt.setDate(dt.getDate() + (shiftForwardOnWeekend ? 1 : -2));
  }
  const mStr = String(dt.getMonth() + 1).padStart(2, '0');
  const dStr = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mStr}-${dStr}`;
}

app.get('/api/portfolio/calendar', async (req, res) => {
  const afterTax = req.query.afterTax === 'true';
  const ownerKey = req.query.ownerKey ? String(req.query.ownerKey).trim() : 'ALL';
  try {
    const dartConfigured = Boolean(getDartApiKey());
    const { groups } = loadPortfolioGroups();
    const fx = await getUsdKrwRate();
    const exchangeRate = fx.rate || 1350;

    const resolveGroupOwnerKey = (g) => {
      const oType = g.ownerType || 'SELF';
      if (oType === 'OTHER') {
        const lbl = (g.ownerLabel || '').trim() || '기타';
        return `OTHER:${lbl}`;
      }
      return oType;
    };
    const scopedGroups =
      ownerKey && ownerKey !== 'ALL'
        ? groups.filter((g) => resolveGroupOwnerKey(g) === ownerKey)
        : groups;

    // 선택된 자금 용도 그룹에서 보유 종목 수집 (동일 종목 코드가 여러 그룹에 있으면 수량 합산 + 계좌 메타데이터 보존)
    const holdingMap = new Map();
    scopedGroups.forEach((g) => {
      const accountMeta = {
        broker: g.broker || '미지정',
        accountName: g.name,
        accountType: g.accountType || 'GENERAL',
        quantity: 0
      };
      (g.items || []).forEach((item) => {
        if (!item.code || !item.quantity) return;
        const key = `${g.market}:${item.code}`;
        if (holdingMap.has(key)) {
          const existing = holdingMap.get(key);
          existing.quantity += item.quantity;
          existing.accounts.push({ ...accountMeta, quantity: item.quantity });
        } else {
          holdingMap.set(key, {
            code: item.code,
            name: item.name || item.code,
            market: g.market || 'KR',
            quantity: item.quantity,
            accounts: [{ ...accountMeta, quantity: item.quantity }]
          });
        }
      });
    });

    const holdings = Array.from(holdingMap.values());
    const events = [];

    await Promise.allSettled(
      holdings.map(async (h) => {
        const taxMult = getTaxMultiplier(h.market, afterTax);
        const stockData = await getStockDividend(h.code);
        const stockName = stockData.name || h.name;
        const currency = h.market === 'US' ? 'USD' : 'KRW';

        if (h.market === 'US') {
          // 미국 주식/ETF: 공시된 배당락일(exDividendAt), 배당일(dividendAt) 및 주기별 분배금
          const payCount = stockData.paymentMonths?.length || 4;
          const rawPerDps = stockData.latest?.dps ? stockData.latest.dps / payCount : 0;
          const dps = roundCurrency(rawPerDps * taxMult, 'US');
          const totalAmount = roundCurrency(dps * h.quantity, 'US');

          const exIso = toIsoDate(stockData.exDividendAt);
          const payIso = toIsoDate(stockData.dividendAt);

          if (exIso) {
            events.push({
              id: `us-ex-${h.code}-${exIso}`,
              date: exIso,
              eventType: 'RECORD',
              code: h.code,
              name: stockName,
              market: 'US',
              currency,
              quantity: h.quantity,
              dps,
              totalAmount,
              divType: '배당락일',
              source: '미국 공시',
              dartUrl: null
            });
          }
          if (payIso) {
            events.push({
              id: `us-pay-${h.code}-${payIso}`,
              date: payIso,
              eventType: 'PAY',
              code: h.code,
              name: stockName,
              market: 'US',
              currency,
              quantity: h.quantity,
              dps,
              totalAmount,
              divType: stockData.dividendCycle?.includes('월배당') ? '월배당' : '분기배당',
              source: '미국 공시',
              dartUrl: null
            });
          }
          return;
        }

        // 국내 ETF: SEIBro 실제 분배금 지급이력 우선 사용, 미조회 시 기존 추정 폴백
        if (stockData.isEtf) {
          if (Array.isArray(stockData.seibroDistributions) && stockData.seibroDistributions.length > 0) {
            stockData.seibroDistributions.forEach((row, idx) => {
              const dps = Math.round((row.dps || 0) * taxMult);
              const totalAmount = Math.round(dps * h.quantity);
              if (row.recordDate) {
                events.push({
                  id: `seibro-rec-${h.code}-${row.recordDate}-${idx}`,
                  date: row.recordDate,
                  eventType: 'RECORD',
                  code: h.code,
                  name: stockName,
                  market: 'KR',
                  currency: 'KRW',
                  quantity: h.quantity,
                  dps,
                  totalAmount,
                  divType: `${row.reason || '분배금'} 기준일`,
                  source: 'SEIBro',
                  dartUrl: null
                });
              }
              if (row.payDate && dps > 0) {
                events.push({
                  id: `seibro-pay-${h.code}-${row.payDate}-${idx}`,
                  date: row.payDate,
                  eventType: 'PAY',
                  code: h.code,
                  name: stockName,
                  market: 'KR',
                  currency: 'KRW',
                  quantity: h.quantity,
                  dps,
                  totalAmount,
                  divType: `${row.reason || '분배금'} (ETF)`,
                  source: 'SEIBro',
                  dartUrl: null
                });
              }
            });
            return;
          }

          const real2026 = REAL_MONTHLY_DISTRIBUTIONS[h.code]?.['2026년'];
          const isMonthly = stockData.dividendCycle?.includes('월배당');
          const isAnnual = stockData.dividendCycle?.includes('연배당');
          const isMidMonth =
            MID_MONTH_ETF_CODES.has(h.code) || stockName.includes('코리아배당다우존스');
          if (real2026) {
            for (let m = 1; m <= 11; m++) {
              const rawDps = real2026[m] || 0;
              if (rawDps <= 0) continue;
              const dps = Math.round(rawDps * taxMult);
              events.push({
                id: `etf-${h.code}-2026-${m}`,
                date: isMidMonth ? getMidMonthDateStr(2026, m, 17, true) : getLastDayOfMonthStr(2026, m),
                eventType: 'PAY',
                code: h.code,
                name: stockName,
                market: 'KR',
                currency: 'KRW',
                quantity: h.quantity,
                dps,
                totalAmount: Math.round(dps * h.quantity),
                divType: '월배당 (ETF)',
                source: '공시 분배금',
                dartUrl: null
              });
            }
          } else if (isMonthly && stockData.latest?.dps) {
            const rawM = stockData.latest.dps / 12;
            const dps = Math.round(rawM * taxMult);
            const maxMonth = isMidMonth ? 12 : 11;
            for (let m = 1; m <= maxMonth; m++) {
              if (isMidMonth) {
                events.push({
                  id: `etf-${h.code}-2026-${m}-rec`,
                  date: getMidMonthDateStr(2026, m, 15, false),
                  eventType: 'RECORD',
                  code: h.code,
                  name: stockName,
                  market: 'KR',
                  currency: 'KRW',
                  quantity: h.quantity,
                  dps,
                  totalAmount: Math.round(dps * h.quantity),
                  divType: '월중 배당 기준일 (ETF)',
                  source: '예상 기준일',
                  dartUrl: null
                });
              }
              events.push({
                id: `etf-${h.code}-2026-${m}`,
                date: isMidMonth ? getMidMonthDateStr(2026, m, 17, true) : getLastDayOfMonthStr(2026, m),
                eventType: 'PAY',
                code: h.code,
                name: stockName,
                market: 'KR',
                currency: 'KRW',
                quantity: h.quantity,
                dps,
                totalAmount: Math.round(dps * h.quantity),
                divType: '월배당 (ETF)',
                source: '예상 분배금',
                dartUrl: null
              });
            }
          } else if (isAnnual && stockData.latest?.dps) {
            const dps = Math.round(stockData.latest.dps * taxMult);
            events.push({
              id: `etf-${h.code}-2026-annual-record`,
              date: '2026-11-30',
              eventType: 'RECORD',
              code: h.code,
              name: stockName,
              market: 'KR',
              currency: 'KRW',
              quantity: h.quantity,
              dps,
              totalAmount: Math.round(dps * h.quantity),
              divType: '연배당 (ETF)',
              source: '예상 기준일',
              dartUrl: null
            });
            events.push({
              id: `etf-${h.code}-2026-annual-pay`,
              date: '2026-12-08',
              eventType: 'PAY',
              code: h.code,
              name: stockName,
              market: 'KR',
              currency: 'KRW',
              quantity: h.quantity,
              dps,
              totalAmount: Math.round(dps * h.quantity),
              divType: '연배당 (ETF)',
              source: '예상 분배금',
              dartUrl: null
            });
          }
          return;
        }

        // 국내 개별 주식: OpenDART 배당 결정 공시 조회
        const dartInfo = await getDartStockDividendInfo(h.code);
        const isPref = /[579]$/.test(h.code) || stockName.endsWith('우') || stockName.includes('우B');

        if (dartInfo && dartInfo.configured && Array.isArray(dartInfo.decisions) && dartInfo.decisions.length > 0) {
          dartInfo.decisions.forEach((d) => {
            const rawDps = isPref ? (d.preferredDps ?? d.commonDps ?? 0) : (d.commonDps ?? 0);
            const dps = Math.round(rawDps * taxMult);
            const totalAmount = Math.round(dps * h.quantity);

            const recIso = toIsoDate(d.recordDate);
            const payIso = toIsoDate(d.payDate);

            if (recIso) {
              events.push({
                id: `dart-rec-${h.code}-${d.rceptNo}`,
                date: recIso,
                eventType: 'RECORD',
                code: h.code,
                name: stockName,
                market: 'KR',
                currency: 'KRW',
                quantity: h.quantity,
                dps,
                totalAmount,
                divType: `${d.divType} 기준일`,
                source: 'OpenDART',
                dartUrl: d.dartUrl
              });
            }

            if (payIso) {
              events.push({
                id: `dart-pay-${h.code}-${d.rceptNo}`,
                date: payIso,
                eventType: 'PAY',
                code: h.code,
                name: stockName,
                market: 'KR',
                currency: 'KRW',
                quantity: h.quantity,
                dps,
                totalAmount,
                divType: `${d.divType} 지급`,
                source: 'OpenDART',
                dartUrl: d.dartUrl
              });
            } else if (recIso && dps > 0) {
              // 공시에 지급예정일이 누락된 경우 배당기준일 기준 예상 지급일 보조 생성
              // - 12월 말 결산배당: 익년 4월 중순
              // - 선배당·후기준일 분기/중간배당(기준일 5/8/11월, 예: SK하이닉스): 기준일로부터 1개월 이내(+30일 → 6/9/12월 말)
              // - 기존 분기배당(기준일 3/6/9월) 및 2~3월 기준 결산배당: +45일
              const recDateObj = new Date(recIso);
              const recMonth = recDateObj.getMonth() + 1;
              const isFinalDiv = (d.divType || '').includes('결산');
              let estPayIso = '';
              if (recMonth === 12) {
                estPayIso = `${recDateObj.getFullYear() + 1}-04-15`;
              } else if (!isFinalDiv && (recMonth === 5 || recMonth === 8 || recMonth === 11)) {
                const estObj = new Date(recDateObj);
                estObj.setDate(estObj.getDate() + 30);
                estPayIso = estObj.toISOString().slice(0, 10);
              } else {
                const estObj = new Date(recDateObj);
                estObj.setDate(estObj.getDate() + 45);
                estPayIso = estObj.toISOString().slice(0, 10);
              }
              events.push({
                id: `dart-estpay-${h.code}-${d.rceptNo}`,
                date: estPayIso,
                eventType: 'PAY',
                code: h.code,
                name: stockName,
                market: 'KR',
                currency: 'KRW',
                quantity: h.quantity,
                dps,
                totalAmount,
                divType: `${d.divType} 지급(추정)`,
                source: 'OpenDART 기준 추정',
                dartUrl: d.dartUrl
              });
            }
          });
        } else if (stockData.detailedHistory && stockData.detailedHistory.length > 0) {
          // DART 공시가 없는 경우 네이버 분기/결산 이력 보조 사용
          stockData.detailedHistory.forEach((dh, idx) => {
            if (!dh.dps || dh.dps <= 0) return;
            const digits = (dh.paymentMonth || '').replace(/\D/g, '');
            if (digits.length >= 6) {
              const yr = digits.slice(0, 4);
              const mo = digits.slice(4, 6);
              const dd =
                digits.length >= 8
                  ? digits.slice(6, 8)
                  : h.code === '000660' && (mo === '06' || mo === '09' || mo === '12')
                    ? '30'
                    : '15';
              const dps = Math.round(dh.dps * taxMult);
              events.push({
                id: `kr-fallback-${h.code}-${idx}`,
                date: `${yr}-${mo}-${dd}`,
                eventType: 'PAY',
                code: h.code,
                name: stockName,
                market: 'KR',
                currency: 'KRW',
                quantity: h.quantity,
                dps,
                totalAmount: Math.round(dps * h.quantity),
                divType: dh.type,
                source: '배당 이력',
                dartUrl: null
              });
            }
          });
        }
      })
    );

    // 각 이벤트에 보유 증권사/계좌 정보 연결
    const metaByHolding = new Map();
    holdingMap.forEach((h) => {
      const uniqueBrokers = Array.from(new Set(h.accounts.map((a) => a.broker)));
      const brokerLabel =
        uniqueBrokers.length === 1
          ? uniqueBrokers[0]
          : `${uniqueBrokers[0]} 외 ${uniqueBrokers.length - 1}곳`;
      const accountLabel = h.accounts
        .map((a) => (a.broker && a.broker !== '미지정' ? `${a.broker} · ${a.accountName}` : a.accountName))
        .join(', ');
      metaByHolding.set(`${h.market}:${h.code}`, {
        broker: brokerLabel,
        accountName: accountLabel,
        accountType: h.accounts[0]?.accountType || 'GENERAL'
      });
    });

    const enrichedEvents = events.map((ev) => {
      const meta = metaByHolding.get(`${ev.market}:${ev.code}`);
      return meta ? { ...ev, ...meta } : ev;
    });

    // 날짜 오름차순 정렬
    enrichedEvents.sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      dartConfigured,
      afterTax,
      exchangeRate,
      exchangeUpdatedAt: fx.updatedAt,
      events: enrichedEvents
    });
  } catch (err) {
    console.error('Calendar API error:', err);
    res.status(500).json({ error: '배당 캘린더 조회 중 오류가 발생했습니다.' });
  }
});

// --- NH투자증권(나무증권) PLUG OpenAPI 연동 엔드포인트 ---

app.get('/api/nhplug/status', (req, res) => {
  const profiles = listNhPlugProfiles();
  const first = profiles[0];
  res.json({
    configured: profiles.length > 0,
    profiles,
    env: first?.env || 'live',
    source: first?.source || 'config',
    maskedKey: first?.maskedKey || ''
  });
});

app.post('/api/nhplug/profiles', (req, res) => {
  const { id, label, appKey, appSecret, env = 'live' } = req.body || {};
  if (!id && (!appKey || !appKey.trim() || !appSecret || !appSecret.trim())) {
    return res.status(400).json({ error: 'App Key와 App Secret을 모두 입력하세요.' });
  }
  try {
    const saved = saveNhPlugProfile({ id, label, appKey, appSecret, env });
    res.json({ status: 'ok', ...saved });
  } catch (err) {
    res.status(400).json({ error: err.message || '나무증권 API 키 저장 실패' });
  }
});

app.delete('/api/nhplug/profiles/:id', (req, res) => {
  try {
    const profiles = deleteNhPlugProfile(req.params.id);
    res.json({ status: 'ok', configured: profiles.length > 0, profiles });
  } catch (err) {
    res.status(500).json({ error: err.message || '나무증권 API 키 삭제 실패' });
  }
});

app.post('/api/nhplug/credentials', (req, res) => {
  const { id, label, appKey, appSecret, env = 'live' } = req.body || {};
  if (!id && (!appKey || !appKey.trim() || !appSecret || !appSecret.trim())) {
    return res.status(400).json({ error: 'App Key와 App Secret을 모두 입력하세요.' });
  }
  try {
    const saved = saveNhPlugCredentials({ id, label, appKey, appSecret, env });
    res.json({ status: 'ok', ...saved });
  } catch (err) {
    res.status(500).json({ error: err.message || '나무증권 API 키 저장 실패' });
  }
});

app.delete('/api/nhplug/credentials', (req, res) => {
  try {
    const profiles = deleteNhPlugCredentials();
    res.json({ status: 'ok', configured: profiles.length > 0, profiles });
  } catch (err) {
    res.status(500).json({ error: err.message || '나무증권 API 키 삭제 실패' });
  }
});

app.get('/api/nhplug/accounts', async (req, res) => {
  try {
    const accounts = await listNhAccounts(req.query.profileId);
    res.json({ accounts });
  } catch (err) {
    console.error('NHPLUG accounts error:', err.message);
    res.status(400).json({ error: err.message || '나무증권 계좌 목록 조회 실패' });
  }
});

app.post('/api/nhplug/test', async (req, res) => {
  const { profileId } = req.body || {};
  try {
    const result = await testNhPlugConnection(profileId);
    res.json(result);
  } catch (err) {
    console.error('NHPLUG test error:', err.message);
    res.status(400).json({ ok: false, error: err.message || '나무증권 연결 테스트 실패' });
  }
});

app.post('/api/nhplug/balance', async (req, res) => {
  const { acctNo, market = 'KR' } = req.body;
  if (!acctNo || !String(acctNo).trim()) {
    return res.status(400).json({ error: '조회할 계좌번호를 선택하세요.' });
  }
  try {
    const cleanAcct = String(acctNo).trim();
    const balance =
      market === 'US'
        ? await fetchNhUsBalance(cleanAcct)
        : await fetchNhKrBalance(cleanAcct);
    res.json(balance);
  } catch (err) {
    console.error('NHPLUG balance error:', err.message);
    res.status(400).json({ error: err.message || '나무증권 잔고 조회 실패' });
  }
});

app.post('/api/nhplug/sync', async (req, res) => {
  const {
    acctNo,
    market = 'KR',
    mode = 'new',
    targetGroupId,
    groupName,
    accountType = 'GENERAL',
    ownerType = 'SELF',
    ownerLabel = '',
    includeInTaxLimit
  } = req.body;

  if (!acctNo || !String(acctNo).trim()) {
    return res.status(400).json({ error: '동기화할 계좌번호를 선택하세요.' });
  }

  try {
    const cleanAcct = String(acctNo).trim();
    const balance =
      market === 'US'
        ? await fetchNhUsBalance(cleanAcct)
        : await fetchNhKrBalance(cleanAcct);

    const syncedItems = (balance.items || []).map((it) => ({
      code: it.code,
      name: it.name,
      quantity: it.quantity,
      purchasePrice: it.purchasePrice,
      includedInCalendar: true
    }));

    const currentData = loadPortfolioGroups();
    let updatedGroups = [...currentData.groups];
    let nextActiveId = currentData.activeGroupId;

    const cashBalance = Number(balance.summary?.deposit || 0);
    const cashSyncedAt = new Date().toISOString();

    if (mode === 'replace' && targetGroupId) {
      updatedGroups = updatedGroups.map((g) =>
        g.id === targetGroupId
          ? {
              ...g,
              broker: g.broker && g.broker !== '미지정' ? g.broker : '나무증권(NH)',
              nhAcctNo: cleanAcct,
              cashBalance,
              cashSyncedAt,
              items: syncedItems
            }
          : g
      );
      nextActiveId = targetGroupId;
    } else {
      const newId = `group-${Date.now()}`;
      const resolvedTaxLimit =
        typeof includeInTaxLimit === 'boolean'
          ? includeInTaxLimit
          : isDefaultTaxLimitIncluded(ownerType, accountType);
      const newGroup = {
        id: newId,
        name:
          (groupName || '').trim() ||
          `나무 ${cleanAcct.slice(0, 3)}-${cleanAcct.slice(-4)} (${market === 'US' ? '미국' : '국내'})`,
        broker: '나무증권(NH)',
        nhAcctNo: cleanAcct,
        accountType,
        ownerType,
        ownerLabel: ownerType === 'OTHER' ? ownerLabel : '',
        includeInTaxLimit: resolvedTaxLimit,
        cashBalance,
        cashSyncedAt,
        market: market === 'US' ? 'US' : 'KR',
        items: syncedItems
      };
      updatedGroups.push(newGroup);
      nextActiveId = newId;
    }

    savePortfolioGroups({ activeGroupId: nextActiveId, groups: updatedGroups });

    res.json({
      status: 'ok',
      activeGroupId: nextActiveId,
      groups: updatedGroups,
      syncedCount: syncedItems.length,
      summary: balance.summary,
      rspMsg: balance.rspMsg
    });
  } catch (err) {
    console.error('NHPLUG sync error:', err.message);
    res.status(400).json({ error: err.message || '나무증권 계좌 동기화 실패' });
  }
});

// --- 키움증권 REST API 연동 엔드포인트 (계좌별 멀티 App Key 지원) ---

app.get('/api/kiwoom/status', (req, res) => {
  const profiles = listKiwoomProfiles();
  const first = profiles[0];
  res.json({
    configured: profiles.length > 0,
    profiles,
    env: first?.env || 'live',
    source: first?.source || 'config',
    maskedKey: first?.maskedKey || ''
  });
});

app.post('/api/kiwoom/profiles', (req, res) => {
  const { id, label, appKey, appSecret, env = 'live' } = req.body || {};
  if (!id && (!appKey || !appKey.trim() || !appSecret || !appSecret.trim())) {
    return res.status(400).json({ error: 'App Key와 Secret Key를 모두 입력하세요.' });
  }
  try {
    const saved = saveKiwoomProfile({ id, label, appKey, appSecret, env });
    res.json({ status: 'ok', configured: saved.profiles.length > 0, ...saved });
  } catch (err) {
    res.status(400).json({ error: err.message || '키움증권 API 키 저장 실패' });
  }
});

app.delete('/api/kiwoom/profiles/:id', (req, res) => {
  try {
    const profiles = deleteKiwoomProfile(req.params.id);
    res.json({ status: 'ok', configured: profiles.length > 0, profiles });
  } catch (err) {
    res.status(500).json({ error: err.message || '키움증권 API 키 삭제 실패' });
  }
});

app.post('/api/kiwoom/test', async (req, res) => {
  const { profileId } = req.body || {};
  try {
    const result = await testKiwoomConnection(profileId);
    res.json(result);
  } catch (err) {
    console.error('KIWOOM test error:', err.message);
    res.status(400).json({ ok: false, error: err.message || '키움증권 연결 테스트 실패' });
  }
});

// 레거시 단일 키 엔드포인트 호환
app.post('/api/kiwoom/credentials', (req, res) => {
  const { id, label, appKey, appSecret, env = 'live' } = req.body || {};
  if (!id && (!appKey || !appKey.trim() || !appSecret || !appSecret.trim())) {
    return res.status(400).json({ error: 'App Key와 Secret Key를 모두 입력하세요.' });
  }
  try {
    const saved = saveKiwoomProfile({ id, label, appKey, appSecret, env });
    res.json({ status: 'ok', configured: saved.profiles.length > 0, ...saved });
  } catch (err) {
    res.status(400).json({ error: err.message || '키움증권 API 키 저장 실패' });
  }
});

app.delete('/api/kiwoom/credentials', (req, res) => {
  try {
    const profiles = deleteKiwoomProfile();
    res.json({ status: 'ok', configured: profiles.length > 0, profiles });
  } catch (err) {
    res.status(500).json({ error: err.message || '키움증권 API 키 삭제 실패' });
  }
});

app.post('/api/kiwoom/balance', async (req, res) => {
  const { profileId, market = 'KR' } = req.body || {};
  try {
    const balance =
      market === 'US'
        ? await fetchKiwoomUsBalance(profileId)
        : await fetchKiwoomKrBalance(profileId);
    res.json(balance);
  } catch (err) {
    console.error('KIWOOM balance error:', err.message);
    res.status(400).json({ error: err.message || '키움증권 잔고 조회 실패' });
  }
});

// 키움 미국주식 기간별 거래내역(ust21100) 및 기실현 손익 조회 (profileId='ALL' 또는 미지정 시 연동된 모든 키움 계좌 일괄 조회)
app.post('/api/kiwoom/us-trades', async (req, res) => {
  const { profileId = 'ALL', year, startDate, endDate } = req.body || {};
  try {
    const fxInfo = await getUsdKrwRate();
    const exchangeRate = fxInfo.rate || 1350;

    const allProfiles = listKiwoomProfiles();
    if (allProfiles.length === 0) {
      return res.status(400).json({ error: '등록된 키움증권 API 키가 없습니다.' });
    }

    const targetProfiles =
      !profileId || profileId === 'ALL'
        ? allProfiles
        : allProfiles.filter((p) => p.id === profileId);

    if (targetProfiles.length === 0) {
      return res.status(404).json({ error: '선택한 키움증권 계좌 프로필을 찾을 수 없습니다.' });
    }

    const { groups } = loadPortfolioGroups();
    const buildAvgCostMap = (pid) => {
      const map = {};
      // 1순위: 해당 프로필에 직접 연결된 미국 계좌의 평균매수가
      for (const g of groups) {
        if (g.market !== 'US') continue;
        if (g.kiwoomProfileId !== pid) continue;
        for (const item of g.items || []) {
          const ticker = String(item.code || '').split('.')[0].toUpperCase();
          const price = Number(item.purchasePrice || 0);
          if (ticker && price > 0 && !map[ticker]) {
            map[ticker] = price;
          }
        }
      }
      // 2순위: 타 미국 계좌 평균매수가 폴백
      for (const g of groups) {
        if (g.market !== 'US') continue;
        for (const item of g.items || []) {
          const ticker = String(item.code || '').split('.')[0].toUpperCase();
          const price = Number(item.purchasePrice || 0);
          if (ticker && price > 0 && !map[ticker]) {
            map[ticker] = price;
          }
        }
      }
      return map;
    };

    const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const targetYear = Number(year) || nowKst.getUTCFullYear();
    const resolvedStart = startDate || `${targetYear}0101`;
    const resolvedEnd =
      endDate ||
      (targetYear === nowKst.getUTCFullYear()
        ? `${targetYear}${pad(nowKst.getUTCMonth() + 1)}${pad(nowKst.getUTCDate())}`
        : `${targetYear}1231`);

    const accountSummaries = [];
    const mergedSellTrades = [];
    let totalTradeCount = 0;
    let buyCount = 0;
    let sellCount = 0;
    let estimatedRealizedGainKrw = 0;
    let estimatedRealizedGainUsd = 0;
    let successCount = 0;

    for (let i = 0; i < targetProfiles.length; i++) {
      const prof = targetProfiles[i];
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 300));
      }
      try {
        const result = await fetchKiwoomUsTrades(prof.id, {
          startDate: resolvedStart,
          endDate: resolvedEnd,
          exchangeRate,
          avgCostByCode: buildAvgCostMap(prof.id)
        });
        successCount += 1;
        totalTradeCount += result.totalTradeCount || 0;
        buyCount += result.buyCount || 0;
        sellCount += result.sellCount || 0;
        estimatedRealizedGainKrw += result.estimatedRealizedGainKrw || 0;
        estimatedRealizedGainUsd += result.estimatedRealizedGainUsd || 0;

        for (const t of result.sellTrades || []) {
          mergedSellTrades.push({
            ...t,
            profileId: prof.id,
            profileLabel: prof.label
          });
        }

        accountSummaries.push({
          profileId: prof.id,
          profileLabel: prof.label,
          env: prof.env,
          maskedKey: prof.maskedKey,
          buyCount: result.buyCount || 0,
          sellCount: result.sellCount || 0,
          estimatedRealizedGainKrw: result.estimatedRealizedGainKrw || 0,
          estimatedRealizedGainUsd: result.estimatedRealizedGainUsd || 0
        });
      } catch (err) {
        console.error(`KIWOOM us-trades error (${prof.label}):`, err.message);
        accountSummaries.push({
          profileId: prof.id,
          profileLabel: prof.label,
          env: prof.env,
          maskedKey: prof.maskedKey,
          buyCount: 0,
          sellCount: 0,
          estimatedRealizedGainKrw: 0,
          estimatedRealizedGainUsd: 0,
          error: err.message || '조회 실패'
        });
      }
    }

    if (successCount === 0) {
      const firstErr = accountSummaries[0]?.error || '키움증권 미국주식 거래내역 조회 실패';
      return res.status(400).json({ error: firstErr });
    }

    mergedSellTrades.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    res.json({
      startDate: resolvedStart,
      endDate: resolvedEnd,
      totalTradeCount,
      buyCount,
      sellCount,
      estimatedRealizedGainKrw: Math.round(estimatedRealizedGainKrw),
      estimatedRealizedGainUsd: Number(estimatedRealizedGainUsd.toFixed(2)),
      accountSummaries,
      sellTrades: mergedSellTrades
    });
  } catch (err) {
    console.error('KIWOOM us-trades error:', err.message);
    res.status(400).json({ error: err.message || '키움증권 미국주식 거래내역 조회 실패' });
  }
});

app.post('/api/kiwoom/sync', async (req, res) => {
  const {
    profileId,
    market = 'KR',
    mode = 'new',
    targetGroupId,
    groupName,
    accountType = 'GENERAL',
    ownerType = 'SELF',
    ownerLabel = '',
    includeInTaxLimit
  } = req.body || {};

  try {
    const cred = getKiwoomCredentials(profileId);
    const resolvedProfileId = cred.id || profileId || '';
    const isUs = market === 'US';
    const balance = isUs
      ? await fetchKiwoomUsBalance(resolvedProfileId)
      : await fetchKiwoomKrBalance(resolvedProfileId);

    const syncedItems = (balance.items || []).map((it) => ({
      code: it.code,
      name: it.name,
      quantity: it.quantity,
      purchasePrice: it.purchasePrice,
      includedInCalendar: true
    }));

    const currentData = loadPortfolioGroups();
    let updatedGroups = [...currentData.groups];
    let nextActiveId = currentData.activeGroupId;

    const cashBalance = Number(
      isUs
        ? balance.summary?.deposit ?? 0
        : balance.summary?.d2Deposit ?? balance.summary?.deposit ?? 0
    );
    const cashSyncedAt = new Date().toISOString();

    if (mode === 'replace' && targetGroupId) {
      updatedGroups = updatedGroups.map((g) =>
        g.id === targetGroupId
          ? {
              ...g,
              broker: g.broker && g.broker !== '미지정' ? g.broker : '키움증권',
              kiwoomLinked: true,
              kiwoomProfileId: resolvedProfileId || g.kiwoomProfileId,
              cashBalance,
              cashSyncedAt,
              items: syncedItems
            }
          : g
      );
      nextActiveId = targetGroupId;
    } else {
      const newId = `group-${Date.now()}`;
      const resolvedTaxLimit =
        typeof includeInTaxLimit === 'boolean'
          ? includeInTaxLimit
          : isDefaultTaxLimitIncluded(ownerType, accountType);
      const defaultName = cred.label
        ? `${cred.label} (${isUs ? '미국' : '국내'})`
        : `키움증권 (${isUs ? '미국' : '국내'})`;
      const newGroup = {
        id: newId,
        name: (groupName || '').trim() || defaultName,
        broker: '키움증권',
        kiwoomLinked: true,
        kiwoomProfileId: resolvedProfileId,
        accountType,
        ownerType,
        ownerLabel: ownerType === 'OTHER' ? ownerLabel : '',
        includeInTaxLimit: resolvedTaxLimit,
        cashBalance,
        cashSyncedAt,
        market: isUs ? 'US' : 'KR',
        items: syncedItems
      };
      updatedGroups.push(newGroup);
      nextActiveId = newId;
    }

    savePortfolioGroups({ activeGroupId: nextActiveId, groups: updatedGroups });

    res.json({
      status: 'ok',
      activeGroupId: nextActiveId,
      groups: updatedGroups,
      syncedCount: syncedItems.length,
      summary: balance.summary,
      rspMsg: balance.rspMsg
    });
  } catch (err) {
    console.error('KIWOOM sync error:', err.message);
    res.status(400).json({ error: err.message || '키움증권 계좌 동기화 실패' });
  }
});

// --- KB증권 Open API 연동 엔드포인트 (계좌별 멀티 App Key 지원, 조회 전용) ---

app.get('/api/kbsec/status', (req, res) => {
  const profiles = listKbSecProfiles();
  const first = profiles[0];
  res.json({
    configured: profiles.length > 0,
    profiles,
    baseUrl: first?.baseUrl || 'https://developer.kbsec.com:32484',
    source: first?.source || 'config',
    maskedKey: first?.maskedKey || ''
  });
});

app.post('/api/kbsec/profiles', (req, res) => {
  const { id, label, appKey, appSecret, baseUrl } = req.body || {};
  if (!id && (!appKey || !appKey.trim() || !appSecret || !appSecret.trim())) {
    return res.status(400).json({ error: 'App Key와 App Secret을 모두 입력하세요.' });
  }
  try {
    const saved = saveKbSecProfile({ id, label, appKey, appSecret, baseUrl });
    res.json({ status: 'ok', configured: saved.profiles.length > 0, ...saved });
  } catch (err) {
    res.status(400).json({ error: err.message || 'KB증권 API 키 저장 실패' });
  }
});

app.delete('/api/kbsec/profiles/:id', (req, res) => {
  try {
    const profiles = deleteKbSecProfile(req.params.id);
    res.json({ status: 'ok', configured: profiles.length > 0, profiles });
  } catch (err) {
    res.status(500).json({ error: err.message || 'KB증권 API 키 삭제 실패' });
  }
});

app.post('/api/kbsec/test', async (req, res) => {
  const { profileId } = req.body || {};
  try {
    const result = await testKbSecConnection(profileId);
    res.json(result);
  } catch (err) {
    console.error('KBSEC test error:', err.message);
    res.status(400).json({ ok: false, error: err.message || 'KB증권 연결 테스트 실패' });
  }
});

app.post('/api/kbsec/token/revoke', async (req, res) => {
  const { profileId } = req.body || {};
  try {
    const result = await revokeKbSecToken(profileId);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    res.status(400).json({ error: err.message || 'KB증권 토큰 폐기 실패' });
  }
});

app.post('/api/kbsec/balance', async (req, res) => {
  const { profileId, market = 'KR' } = req.body || {};
  try {
    const balance =
      market === 'US'
        ? await fetchKbUsBalance(profileId)
        : await fetchKbKrBalance(profileId);
    res.json(balance);
  } catch (err) {
    console.error('KBSEC balance error:', err.message);
    res.status(400).json({ error: err.message || 'KB증권 잔고 조회 실패' });
  }
});

app.post('/api/kbsec/sync', async (req, res) => {
  const {
    profileId,
    market = 'KR',
    mode = 'new',
    targetGroupId,
    groupName,
    accountType = 'GENERAL',
    ownerType = 'SELF',
    ownerLabel = '',
    includeInTaxLimit
  } = req.body || {};

  try {
    const cred = getKbSecCredentials(profileId);
    const resolvedProfileId = cred.id || profileId || '';
    const isUs = market === 'US';
    const balance = isUs
      ? await fetchKbUsBalance(resolvedProfileId)
      : await fetchKbKrBalance(resolvedProfileId);

    const syncedItems = (balance.items || []).map((it) => ({
      code: it.code,
      name: it.name,
      quantity: it.quantity,
      purchasePrice: it.purchasePrice,
      includedInCalendar: true
    }));

    const currentData = loadPortfolioGroups();
    let updatedGroups = [...currentData.groups];
    let nextActiveId = currentData.activeGroupId;

    const cashBalance = Number(
      isUs
        ? balance.summary?.deposit ?? 0
        : balance.summary?.d2Deposit ?? balance.summary?.deposit ?? 0
    );
    const cashSyncedAt = new Date().toISOString();

    if (mode === 'replace' && targetGroupId) {
      updatedGroups = updatedGroups.map((g) =>
        g.id === targetGroupId
          ? {
              ...g,
              broker: g.broker && g.broker !== '미지정' ? g.broker : 'KB증권',
              kbsecLinked: true,
              kbsecProfileId: resolvedProfileId || g.kbsecProfileId,
              cashBalance,
              cashSyncedAt,
              items: syncedItems
            }
          : g
      );
      nextActiveId = targetGroupId;
    } else {
      const newId = `group-${Date.now()}`;
      const resolvedTaxLimit =
        typeof includeInTaxLimit === 'boolean'
          ? includeInTaxLimit
          : isDefaultTaxLimitIncluded(ownerType, accountType);
      const defaultName = cred.label
        ? `${cred.label} (${isUs ? '미국' : '국내'})`
        : `KB증권 (${isUs ? '미국' : '국내'})`;
      const newGroup = {
        id: newId,
        name: (groupName || '').trim() || defaultName,
        broker: 'KB증권',
        kbsecLinked: true,
        kbsecProfileId: resolvedProfileId,
        accountType,
        ownerType,
        ownerLabel: ownerType === 'OTHER' ? ownerLabel : '',
        includeInTaxLimit: resolvedTaxLimit,
        cashBalance,
        cashSyncedAt,
        market: isUs ? 'US' : 'KR',
        items: syncedItems
      };
      updatedGroups.push(newGroup);
      nextActiveId = newId;
    }

    savePortfolioGroups({ activeGroupId: nextActiveId, groups: updatedGroups });

    res.json({
      status: 'ok',
      activeGroupId: nextActiveId,
      groups: updatedGroups,
      syncedCount: syncedItems.length,
      summary: balance.summary,
      rspMsg: balance.rspMsg
    });
  } catch (err) {
    console.error('KBSEC sync error:', err.message);
    res.status(400).json({ error: err.message || 'KB증권 계좌 동기화 실패' });
  }
});

// --- 신규·기타 증권사 OpenAPI 키 관리 엔드포인트 ---

app.get('/api/brokers/custom', (req, res) => {
  try {
    res.json({ brokers: listCustomBrokers() });
  } catch (err) {
    res.status(500).json({ error: err.message || '기타 증권사 API 목록 조회 실패' });
  }
});

app.post('/api/brokers/custom', (req, res) => {
  try {
    const saved = saveCustomBroker(req.body || {});
    res.json({ status: 'ok', ...saved });
  } catch (err) {
    res.status(400).json({ error: err.message || '증권사 API 키 저장 실패' });
  }
});

app.delete('/api/brokers/custom/:id', (req, res) => {
  try {
    const brokers = deleteCustomBroker(req.params.id);
    res.json({ status: 'ok', brokers });
  } catch (err) {
    res.status(500).json({ error: err.message || '증권사 API 키 삭제 실패' });
  }
});

app.post('/api/brokers/custom/:id/test', async (req, res) => {
  try {
    const result = await testCustomBrokerConnection(req.params.id);
    res.json(result);
  } catch (err) {
    console.error('Custom broker test error:', err.message);
    res.status(400).json({ ok: false, error: err.message || '증권사 연결 테스트 실패' });
  }
});

// --- OpenAPI 월별 거래내역 원장 & 증분 동기화 · 실현수익 엔드포인트 ---

app.get('/api/trades/monthly', async (req, res) => {
  try {
    const year = req.query.year ? String(req.query.year) : undefined;
    const market = req.query.market ? String(req.query.market).toUpperCase() : 'ALL';
    const ownerKey = req.query.ownerKey ? String(req.query.ownerKey) : 'ALL';
    const accountKey = req.query.accountKey ? String(req.query.accountKey) : undefined;
    const portfolio = loadPortfolioGroups();
    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const summary = getMonthlyRealizedSummary({
      year,
      market,
      ownerKey,
      accountKey,
      portfolioGroups: portfolio.groups || [],
      exchangeRate
    });
    res.json({ exchangeRate, ...summary });
  } catch (err) {
    console.error('Monthly realized summary error:', err.message);
    res.status(500).json({ error: err.message || '월별 실현수익 조회 실패' });
  }
});

app.post('/api/trades/sync', async (req, res) => {
  try {
    const mode = req.body?.mode === 'full' ? 'full' : 'incremental';
    const startDate = req.body?.startDate ? String(req.body.startDate) : undefined;
    const autoDiscoverYears = Boolean(req.body?.autoDiscoverYears);
    const year = req.body?.year ? String(req.body.year) : undefined;
    const market = req.body?.market ? String(req.body.market).toUpperCase() : 'ALL';
    const ownerKey = req.body?.ownerKey ? String(req.body.ownerKey) : 'ALL';
    const accountKey = req.body?.accountKey ? String(req.body.accountKey) : undefined;

    const portfolio = loadPortfolioGroups();
    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const syncReport = await syncBrokerTrades({
      mode,
      startDate,
      autoDiscoverYears,
      exchangeRate,
      portfolioGroups: portfolio.groups || [],
      accountKey
    });

    const summary = getMonthlyRealizedSummary({
      year,
      market,
      ownerKey,
      accountKey,
      portfolioGroups: portfolio.groups || [],
      exchangeRate
    });

    res.json({
      status: 'ok',
      exchangeRate,
      syncReport,
      ...summary
    });
  } catch (err) {
    console.error('Broker trades sync error:', err.message);
    res.status(400).json({ error: err.message || '거래내역 동기화 실패' });
  }
});

app.post('/api/trades/override', async (req, res) => {
  try {
    const {
      accountKey,
      filterAccountKey,
      tradeId,
      manualCostBasis,
      manualGainUsd,
      manualGainKrw,
      manualNote,
      applyToSameMonthStock,
      reset,
      year,
      market,
      ownerKey
    } = req.body || {};

    const result = overrideTradeAdjustment({
      accountKey,
      tradeId,
      manualCostBasis,
      manualGainUsd,
      manualGainKrw,
      manualNote,
      applyToSameMonthStock: Boolean(applyToSameMonthStock),
      reset: Boolean(reset)
    });

    const portfolio = loadPortfolioGroups();
    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const summary = getMonthlyRealizedSummary({
      year: year ? String(year) : undefined,
      market: market ? String(market).toUpperCase() : 'ALL',
      ownerKey: ownerKey ? String(ownerKey) : 'ALL',
      accountKey: filterAccountKey ? String(filterAccountKey) : undefined,
      portfolioGroups: portfolio.groups || [],
      exchangeRate
    });

    res.json({
      status: 'ok',
      overrideResult: result,
      exchangeRate,
      ...summary
    });
  } catch (err) {
    console.error('Trade override error:', err.message);
    res.status(400).json({ error: err.message || '매도 내역 보정 저장 실패' });
  }
});

// --- OpenAPI 전 증권사(KB · 키움 · 나무) 실제 수령 배당금 원장 & 증분 동기화 엔드포인트 ---

app.get('/api/dividends/actual', async (req, res) => {
  try {
    const accountKey = req.query.accountKey ? String(req.query.accountKey) : undefined;
    const year = req.query.year ? String(req.query.year) : undefined;
    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const summary = getActualDividendsSummary({
      accountKey,
      year,
      exchangeRate
    });
    res.json({ exchangeRate, ...summary });
  } catch (err) {
    console.error('Actual dividends error:', err.message);
    res.status(500).json({ error: err.message || '실제 수령 배당금 조회 실패' });
  }
});

app.post('/api/dividends/actual/sync', async (req, res) => {
  try {
    const accountKey = req.body?.accountKey ? String(req.body.accountKey) : undefined;
    const mode = req.body?.mode === 'full' ? 'full' : 'incremental';
    const autoDiscoverYears = Boolean(req.body?.autoDiscoverYears);
    const startDate = req.body?.startDate ? String(req.body.startDate) : undefined;
    const year = req.body?.year ? String(req.body.year) : undefined;

    const portfolio = loadPortfolioGroups();
    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const syncReport = await syncActualDividends({
      accountKey,
      mode,
      autoDiscoverYears,
      startDate,
      exchangeRate,
      portfolioGroups: portfolio.groups || []
    });

    const summary = getActualDividendsSummary({
      accountKey,
      year,
      exchangeRate
    });

    res.json({
      status: 'ok',
      exchangeRate,
      syncReport,
      ...summary
    });
  } catch (err) {
    console.error('Actual dividends sync error:', err.message);
    res.status(400).json({ error: err.message || '배당 입금 내역 동기화 실패' });
  }
});

// --- KB증권 OpenAPI 실제 수령 배당금 원장 & 증분 동기화 엔드포인트 (호환 유지) ---

app.get('/api/kbsec/dividends', async (req, res) => {
  try {
    const profileId = req.query.profileId ? String(req.query.profileId) : undefined;
    const year = req.query.year ? String(req.query.year) : undefined;
    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const summary = getKbActualDividendsSummary({
      profileId,
      year,
      exchangeRate
    });
    res.json({ exchangeRate, ...summary });
  } catch (err) {
    console.error('KBSEC actual dividends error:', err.message);
    res.status(500).json({ error: err.message || 'KB증권 실제 수령 배당금 조회 실패' });
  }
});

app.post('/api/kbsec/dividends/sync', async (req, res) => {
  try {
    const profileId = req.body?.profileId ? String(req.body.profileId) : undefined;
    const mode = req.body?.mode === 'full' ? 'full' : 'incremental';
    const autoDiscoverYears = Boolean(req.body?.autoDiscoverYears);
    const startDate = req.body?.startDate ? String(req.body.startDate) : undefined;
    const year = req.body?.year ? String(req.body.year) : undefined;

    const fxObj = await getUsdKrwRate().catch(() => ({ rate: 1350 }));
    const exchangeRate = typeof fxObj === 'object' ? Number(fxObj?.rate || 1350) : Number(fxObj || 1350);

    const syncReport = await syncKbDividends({
      profileId,
      mode,
      autoDiscoverYears,
      startDate,
      exchangeRate
    });

    const summary = getKbActualDividendsSummary({
      profileId,
      year,
      exchangeRate
    });

    res.json({
      status: 'ok',
      exchangeRate,
      syncReport,
      ...summary
    });
  } catch (err) {
    console.error('KBSEC dividends sync error:', err.message);
    res.status(400).json({ error: err.message || 'KB증권 배당금 내역 동기화 실패' });
  }
});

// SPA Fallback: API 외 요청은 index.html 반환
app.get('*', (req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Dividend App is running on http://localhost:${PORT}`);
});
