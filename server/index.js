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
  saveDartApiKey,
  getDartStockDividendInfo,
  getPortfolioDartAlerts
} from './dart.js';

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
  const itemsDetail = [];
  const stockDataList = [];

  for (const item of items) {
    if (!item.code || !item.quantity) continue;
    const data = await getStockDividend(item.code);
    const stockName = data.name || item.code;
    const stockMarket = data.region === 'US' ? 'US' : market;
    const itemTaxMult = getTaxMultiplier(stockMarket, afterTax);

    const price = data.currentPrice || 0;
    const rawDps = data.latest?.dps || 0;
    const dps = rawDps * itemTaxMult;
    const yld = (data.latest?.yield || 0) * itemTaxMult;

    const itemInv = price * item.quantity;
    const itemDiv = dps * item.quantity;
    totalInvestment += itemInv;
    totalAnnualDividend += itemDiv;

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

      // 3) 국내 주식/ETF 분배 주기 적용
      const isMonthly = data.dividendCycle && data.dividendCycle.includes('월배당');
      const isQuarterly = data.dividendCycle && data.dividendCycle.includes('분기');
      const isSemiAnnual = data.dividendCycle && data.dividendCycle.includes('반기');

      if (isCurrentYear2026) {
        if (isMonthly) {
          const mDiv = yearStockDiv / 12;
          for (let m = 0; m < 11; m++) {
            monthlyDividends[m] += mDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + mDiv;
          }
        } else if (isQuarterly) {
          const qDiv = yearStockDiv / 4;
          [3, 4, 7, 10].forEach(m => {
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
        monthlyDividends[11] = 0;
        monthlyStockMap[11] = {};
      } else {
        if (isMonthly) {
          const mDiv = yearStockDiv / 12;
          for (let m = 0; m < 12; m++) {
            monthlyDividends[m] += mDiv;
            monthlyStockMap[m][stockName] = (monthlyStockMap[m][stockName] || 0) + mDiv;
          }
        } else if (isQuarterly) {
          const qDiv = yearStockDiv / 4;
          [3, 4, 7, 10].forEach(m => {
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

  return {
    market,
    currency: market === 'US' ? 'USD' : 'KRW',
    afterTax,
    totalInvestment: roundCurrency(totalInvestment, market),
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

// 전체 그룹 통합 종합 배당 현황 API (실시간 환율 적용 원화 환산 합산)
app.get('/api/portfolio/overview', async (req, res) => {
  const afterTax = req.query.afterTax === 'true';
  try {
    const fxInfo = await getUsdKrwRate();
    const exchangeRate = fxInfo.rate || 1350;
    const { groups } = loadPortfolioGroups();

    let totalInvestmentKrw = 0;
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
      const divKrw = Math.round(sim.totalAnnualDividend * mult);

      totalInvestmentKrw += invKrw;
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
        market: group.market,
        currency: sim.currency,
        itemCount: (group.items || []).length,
        totalInvestmentOriginal: sim.totalInvestment,
        totalAnnualDividendOriginal: sim.totalAnnualDividend,
        totalInvestmentKrw: invKrw,
        totalAnnualDividendKrw: divKrw,
        portfolioYield: sim.portfolioYield
      });

      // 연도별 월별 배당금을 원화 환산하여 그룹 이름으로 스택 누적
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
          combinedYearlyMap[yr][idx][group.name] =
            (combinedYearlyMap[yr][idx][group.name] || 0) + valKrw;
        });
      });
    }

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
      totalAnnualDividendKrw,
      overallYield,
      breakdown: {
        krInvestmentKrw,
        usInvestmentKrw,
        krDividendKrw,
        usDividendKrw
      },
      groups: groupSummaries,
      availableYears,
      currentYear: defaultYear,
      yearlyMonthlyDividends: combinedYearlyMap
    });
  } catch (err) {
    console.error('Overview error:', err);
    res.status(500).json({ error: '종합 배당 현황 계산 중 오류가 발생했습니다.' });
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
    maskedKey: key ? `${key.slice(0, 4)}...${key.slice(-4)}` : ''
  });
});

app.post('/api/dart/key', (req, res) => {
  const { apiKey } = req.body;
  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
    return res.status(400).json({ error: '유효한 OpenDART 인증키(40자리)를 입력하세요.' });
  }
  saveDartApiKey(apiKey);
  res.json({ status: 'ok', configured: true });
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

// SPA Fallback: API 외 요청은 index.html 반환
app.get('*', (req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Dividend App is running on http://localhost:${PORT}`);
});
