import React, { useEffect, useMemo, useState } from 'react';
import {
  PieChart as PieChartIcon,
  Layers,
  Wallet,
  Building2,
  RefreshCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  BarChart3,
  Users,
  Camera,
  History,
  CheckCircle2,
  Globe,
  Briefcase,
  Calculator,
  TrendingUp,
} from 'lucide-react';
import {
  AccountType,
  InvestmentOverviewResult,
  InvestmentSnapshot,
  MarketType,
} from '../types';
import { InvestmentSnapshotCompare } from './InvestmentSnapshotCompare';
import { UsCapitalGainsTaxCalculator } from './UsCapitalGainsTaxCalculator';
import { RealizedGainsPanel } from './RealizedGainsPanel';
import { formatMoney } from '../utils/format';
import {
  getAccountTypeLabel,
  getAccountTypeBadgeClass,
  getFundOwnerKey,
  getFundOwnerLabel,
} from '../utils/accounts';
import {
  COUNTRY_META_MAP,
  InvestmentCountry,
  classifyInvestmentCountry,
  isEtfHolding,
  ETF_INDEX_META_MAP,
  EtfIndexCategory,
  classifyEtfIndex,
} from '../utils/classification';

interface InvestmentOverviewPageProps {
  onSelectStock: (code: string) => void;
}

type MarketFilter = 'ALL' | MarketType;
type SortKey =
  | 'name'
  | 'totalQuantity'
  | 'currentPrice'
  | 'totalValueKrw'
  | 'weight'
  | 'accountCount'
  | 'dividendYield';

const TOP_COLORS = [
  '#10b981',
  '#3b82f6',
  '#6366f1',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#14b8a6',
  '#f97316',
  '#64748b',
];

export const InvestmentOverviewPage: React.FC<InvestmentOverviewPageProps> = ({
  onSelectStock,
}) => {
  const [data, setData] = useState<InvestmentOverviewResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [marketFilter, setMarketFilter] = useState<MarketFilter>('ALL');
  const [brokerFilter, setBrokerFilter] = useState<string>('ALL');
  const [selectedOwnerKey, setSelectedOwnerKey] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: 'asc' | 'desc';
  }>({ key: 'weight', direction: 'desc' });

  // 서브탭(현재 현황 / 변화 비교·추이 / 실현 수익·거래내역 / 미국 양도세 계산) 및 스냅샷 상태 (URL ?sub= 동기화)
  const [activeSubTab, setActiveSubTabState] = useState<'current' | 'compare' | 'realized' | 'usTax'>(() => {
    try {
      const sub = new URLSearchParams(window.location.search).get('sub');
      if (sub === 'compare' || sub === 'realized' || sub === 'usTax') return sub;
    } catch {}
    return 'current';
  });
  const setActiveSubTab = (next: 'current' | 'compare' | 'realized' | 'usTax') => {
    setActiveSubTabState(next);
    try {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', 'investment');
      if (next === 'current') params.delete('sub');
      else params.set('sub', next);
      const qs = params.toString();
      window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    } catch {}
  };
  const [snapshots, setSnapshots] = useState<InvestmentSnapshot[]>([]);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [snapshotLabelInput, setSnapshotLabelInput] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);

  const fetchSnapshots = async () => {
    try {
      const res = await fetch('/api/portfolio/snapshots');
      if (!res.ok) return;
      const json = await res.json();
      setSnapshots(Array.isArray(json.snapshots) ? json.snapshots : []);
    } catch {}
  };

  const fetchInvestmentOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/portfolio/investment-overview');
      if (!res.ok) {
        throw new Error('종합 투자 현황을 불러오지 못했습니다.');
      }
      const json: InvestmentOverviewResult = await res.json();
      setData(json);
      if (json.autoSnapshotSaved) {
        setSnapshotNotice('이번 주 투자 현황 스냅샷이 자동으로 저장되었습니다.');
        setTimeout(() => setSnapshotNotice(null), 4000);
      }
      const keys = Array.from(
        new Set(
          (json.accountSummaries || []).map((a) => a.ownerKey).length > 0
            ? (json.accountSummaries || []).map((a) => a.ownerKey)
            : (json.holdings || []).flatMap((h) =>
                h.accounts.map((acc) => getFundOwnerKey(acc.ownerType, acc.ownerLabel))
              )
        )
      );
      setSelectedOwnerKey((prev) => {
        if (prev && (prev === 'ALL' || keys.includes(prev))) return prev;
        if (keys.includes('SELF')) return 'SELF';
        return keys[0] || 'ALL';
      });
      await fetchSnapshots();
    } catch (err: any) {
      setError(err.message || '데이터 로딩 오류');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSnapshot = async (label: string) => {
    setSavingSnapshot(true);
    try {
      const res = await fetch('/api/portfolio/snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim(),
          snapshotData: data || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '스냅샷 저장 실패');
      setSnapshots(Array.isArray(json.snapshots) ? json.snapshots : []);
      setSnapshotLabelInput('');
      setShowSaveForm(false);
      setSnapshotNotice(`'${json.snapshot?.label || '현재 현황'}' 스냅샷이 저장되었습니다.`);
      setTimeout(() => setSnapshotNotice(null), 3500);
    } catch (err: any) {
      alert(err.message || '스냅샷 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleRenameSnapshot = async (id: string, label: string) => {
    const res = await fetch(`/api/portfolio/snapshots/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    });
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || '스냅샷 이름 수정 실패');
      return;
    }
    setSnapshots(Array.isArray(json.snapshots) ? json.snapshots : []);
  };

  const handleDeleteSnapshot = async (id: string) => {
    const res = await fetch(`/api/portfolio/snapshots/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || '스냅샷 삭제 실패');
      return;
    }
    setSnapshots(Array.isArray(json.snapshots) ? json.snapshots : []);
  };

  useEffect(() => {
    fetchInvestmentOverview();
  }, []);

  const handleSort = (key: SortKey) => {
    setSortConfig((prev) => {
      if (prev.key !== key) {
        return { key, direction: key === 'name' ? 'asc' : 'desc' };
      }
      return {
        key,
        direction: prev.direction === 'asc' ? 'desc' : 'asc',
      };
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-emerald-600" />
    ) : (
      <ArrowDown className="w-3 h-3 text-emerald-600" />
    );
  };

  const ownerTabs = useMemo(() => {
    if (!data) return [];
    const ownerOrder = (key: string) => {
      if (key === 'SELF') return 0;
      if (key === 'GROUP') return 1;
      if (key === 'CHILD') return 2;
      return 3;
    };
    const map = new Map<string, { ownerKey: string; ownerLabel: string; count: number }>();
    if (data.accountSummaries && data.accountSummaries.length > 0) {
      for (const acc of data.accountSummaries) {
        if (!map.has(acc.ownerKey)) {
          map.set(acc.ownerKey, {
            ownerKey: acc.ownerKey,
            ownerLabel: acc.ownerLabel,
            count: 0,
          });
        }
        map.get(acc.ownerKey)!.count += 1;
      }
    } else {
      const seenGroups = new Set<string>();
      for (const h of data.holdings) {
        for (const acc of h.accounts) {
          const oKey = getFundOwnerKey(acc.ownerType, acc.ownerLabel);
          const oLabel = getFundOwnerLabel(acc.ownerType, acc.ownerLabel);
          if (!map.has(oKey)) {
            map.set(oKey, { ownerKey: oKey, ownerLabel: oLabel, count: 0 });
          }
          if (!seenGroups.has(acc.groupId)) {
            seenGroups.add(acc.groupId);
            map.get(oKey)!.count += 1;
          }
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => ownerOrder(a.ownerKey) - ownerOrder(b.ownerKey) || a.ownerLabel.localeCompare(b.ownerLabel, 'ko')
    );
  }, [data]);

  const effectiveOwnerKey = useMemo(() => {
    if (selectedOwnerKey === 'ALL') return 'ALL';
    if (selectedOwnerKey && ownerTabs.some((t) => t.ownerKey === selectedOwnerKey)) {
      return selectedOwnerKey;
    }
    if (ownerTabs.some((t) => t.ownerKey === 'SELF')) return 'SELF';
    return ownerTabs[0]?.ownerKey || 'ALL';
  }, [selectedOwnerKey, ownerTabs]);

  const activeOwnerLabel = useMemo(() => {
    if (effectiveOwnerKey === 'ALL') return '전체 통합';
    return ownerTabs.find((t) => t.ownerKey === effectiveOwnerKey)?.ownerLabel || '나의 자금';
  }, [effectiveOwnerKey, ownerTabs]);

  // 선택된 자금 용도 기준으로 모든 투자 현황 지표/비중/보유종목 재계산
  const scopedView = useMemo(() => {
    if (!data) return null;
    if (effectiveOwnerKey === 'ALL') {
      return {
        summary: data.summary,
        brokerWeights: data.brokerWeights,
        accountTypeWeights: data.accountTypeWeights,
        holdings: data.holdings,
      };
    }

    const filteredHoldingsRaw = [];
    let totalInvestmentKrw = 0;
    let krInvestmentKrw = 0;
    let usInvestmentKrw = 0;
    let totalHoldingRows = 0;

    for (const h of data.holdings) {
      const matchedAccounts = h.accounts.filter(
        (acc) => getFundOwnerKey(acc.ownerType, acc.ownerLabel) === effectiveOwnerKey
      );
      if (matchedAccounts.length === 0) continue;

      const qty = matchedAccounts.reduce((s, a) => s + a.quantity, 0);
      const valKrw = matchedAccounts.reduce((s, a) => s + a.valueKrw, 0);
      const valOriginal =
        h.totalQuantity > 0
          ? Number(((h.totalValueOriginal * qty) / h.totalQuantity).toFixed(h.market === 'US' ? 2 : 0))
          : 0;
      const annualDivKrw =
        h.totalQuantity > 0 ? Math.round((h.annualDividendKrw * qty) / h.totalQuantity) : 0;

      totalInvestmentKrw += valKrw;
      totalHoldingRows += matchedAccounts.length;
      if (h.market === 'US') {
        usInvestmentKrw += valKrw;
      } else {
        krInvestmentKrw += valKrw;
      }

      filteredHoldingsRaw.push({
        ...h,
        totalQuantity: qty,
        totalValueOriginal: valOriginal,
        totalValueKrw: valKrw,
        annualDividendKrw: annualDivKrw,
        accounts: matchedAccounts,
      });
    }

    const holdings = filteredHoldingsRaw
      .map((h) => ({
        ...h,
        weight:
          totalInvestmentKrw > 0
            ? Number(((h.totalValueKrw / totalInvestmentKrw) * 100).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.totalValueKrw - a.totalValueKrw);

    const scopedAccounts = (data.accountSummaries || []).filter(
      (a) => a.ownerKey === effectiveOwnerKey
    );
    const totalCashKrw = scopedAccounts.reduce((s, a) => s + (a.cashKrw || 0), 0);
    const totalAccountCount =
      scopedAccounts.length > 0
        ? scopedAccounts.length
        : new Set(holdings.flatMap((h) => h.accounts.map((a) => a.groupId))).size;

    const brokerMap = new Map<
      string,
      { broker: string; accountCount: number; itemCount: number; totalInvestmentKrw: number }
    >();
    const accountTypeMap = new Map<
      AccountType,
      { accountType: AccountType; accountCount: number; totalInvestmentKrw: number }
    >();

    for (const acc of scopedAccounts) {
      if (!brokerMap.has(acc.broker)) {
        brokerMap.set(acc.broker, {
          broker: acc.broker,
          accountCount: 0,
          itemCount: 0,
          totalInvestmentKrw: 0,
        });
      }
      const b = brokerMap.get(acc.broker)!;
      b.accountCount += 1;
      b.itemCount += acc.itemCount;
      b.totalInvestmentKrw += acc.totalInvestmentKrw;

      if (!accountTypeMap.has(acc.accountType)) {
        accountTypeMap.set(acc.accountType, {
          accountType: acc.accountType,
          accountCount: 0,
          totalInvestmentKrw: 0,
        });
      }
      const at = accountTypeMap.get(acc.accountType)!;
      at.accountCount += 1;
      at.totalInvestmentKrw += acc.totalInvestmentKrw;
    }

    const brokerWeights = Array.from(brokerMap.values())
      .map((b) => ({
        ...b,
        weight:
          totalInvestmentKrw > 0
            ? Number(((b.totalInvestmentKrw / totalInvestmentKrw) * 100).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.totalInvestmentKrw - a.totalInvestmentKrw);

    const accountTypeWeights = Array.from(accountTypeMap.values())
      .map((at) => ({
        ...at,
        weight:
          totalInvestmentKrw > 0
            ? Number(((at.totalInvestmentKrw / totalInvestmentKrw) * 100).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.totalInvestmentKrw - a.totalInvestmentKrw);

    const krStockCount = holdings.filter((h) => h.market === 'KR').length;
    const usStockCount = holdings.filter((h) => h.market === 'US').length;
    const etfCount = holdings.filter((h) => h.isEtf).length;
    const stockCount = holdings.length - etfCount;
    const sumTop = (n: number) =>
      Number(
        holdings
          .slice(0, n)
          .reduce((acc, h) => acc + h.weight, 0)
          .toFixed(2)
      );

    return {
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
        totalAccountCount,
        uniqueStockCount: holdings.length,
        totalHoldingRows,
        krStockCount,
        usStockCount,
        etfCount,
        stockCount,
        top1Weight: sumTop(1),
        top3Weight: sumTop(3),
        top5Weight: sumTop(5),
      },
      brokerWeights,
      accountTypeWeights,
      holdings,
    };
  }, [data, effectiveOwnerKey]);

  const filteredAndSortedHoldings = useMemo(() => {
    if (!scopedView?.holdings) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = scopedView.holdings.filter((h) => {
      if (marketFilter !== 'ALL' && h.market !== marketFilter) return false;
      if (
        brokerFilter !== 'ALL' &&
        !h.accounts.some((acc) => acc.broker === brokerFilter)
      ) {
        return false;
      }
      if (q) {
        const matchName = h.name.toLowerCase().includes(q);
        const matchCode = h.code.toLowerCase().includes(q);
        if (!matchName && !matchCode) return false;
      }
      return true;
    });

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortConfig.key === 'name') {
        if (a.market === 'US' && b.market === 'US') {
          const tA = a.code.split('.')[0].toUpperCase();
          const tB = b.code.split('.')[0].toUpperCase();
          return tA.localeCompare(tB, 'en') * dir;
        }
        return a.name.localeCompare(b.name, 'ko') * dir;
      }
      if (sortConfig.key === 'accountCount') {
        return (a.accounts.length - b.accounts.length) * dir;
      }
      return ((a[sortConfig.key] as number) - (b[sortConfig.key] as number)) * dir;
    });
  }, [scopedView, marketFilter, brokerFilter, searchQuery, sortConfig]);

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
        <div className="text-slate-600 font-medium text-sm">
          전 계좌 보유 종목과 투자 비중을 집계하는 중입니다...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center text-red-700">
        <p className="font-semibold text-sm">{error}</p>
        <button
          onClick={fetchInvestmentOverview}
          className="mt-3 px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg"
        >
          다시 시도
        </button>
      </div>
    );
  }

  if (!data || !scopedView) return null;

  const {
    summary,
    brokerWeights,
    accountTypeWeights,
    holdings: scopedHoldings,
  } = scopedView;
  const top10 = scopedHoldings.slice(0, 10);
  const othersWeight = Math.max(
    0,
    Number((100 - top10.reduce((acc, h) => acc + h.weight, 0)).toFixed(2))
  );

  // 국가별(미국, 한국, 중국, 기타·글로벌) 투자 비율 집계 (국내 상장 해외 ETF 포함 실제 투자 국가 기준)
  const countryBuckets: Record<
    InvestmentCountry,
    { code: InvestmentCountry; totalValueKrw: number; count: number }
  > = {
    US: { code: 'US', totalValueKrw: 0, count: 0 },
    KR: { code: 'KR', totalValueKrw: 0, count: 0 },
    CN: { code: 'CN', totalValueKrw: 0, count: 0 },
    GLOBAL: { code: 'GLOBAL', totalValueKrw: 0, count: 0 },
  };

  // 투자 수단별(ETF vs 개별주식) 비율 집계 및 ETF 추종 지수별 집계
  let etfValueKrw = 0;
  let etfCountVal = 0;
  let etfKrCount = 0;
  let etfUsCount = 0;
  let stockValueKrw = 0;
  let stockCountVal = 0;
  let stockKrCount = 0;
  let stockUsCount = 0;

  const etfIndexBuckets = new Map<
    EtfIndexCategory,
    {
      code: EtfIndexCategory;
      totalValueKrw: number;
      items: { code: string; name: string; market: MarketType; totalValueKrw: number }[];
    }
  >();

  for (const h of scopedHoldings) {
    const val = Number(h.totalValueKrw || 0);
    const country = classifyInvestmentCountry(h);
    countryBuckets[country].totalValueKrw += val;
    countryBuckets[country].count += 1;

    if (isEtfHolding(h)) {
      etfValueKrw += val;
      etfCountVal += 1;
      if (h.market === 'US') etfUsCount += 1;
      else etfKrCount += 1;

      const idxCat = classifyEtfIndex(h);
      if (!etfIndexBuckets.has(idxCat)) {
        etfIndexBuckets.set(idxCat, {
          code: idxCat,
          totalValueKrw: 0,
          items: [],
        });
      }
      const bucket = etfIndexBuckets.get(idxCat)!;
      bucket.totalValueKrw += val;
      bucket.items.push({
        code: h.code,
        name: h.name,
        market: h.market,
        totalValueKrw: val,
      });
    } else {
      stockValueKrw += val;
      stockCountVal += 1;
      if (h.market === 'US') stockUsCount += 1;
      else stockKrCount += 1;
    }
  }

  const totalInvForRatio = summary.totalInvestmentKrw || 0;
  const etfIndexBreakdown = Array.from(etfIndexBuckets.values())
    .sort((a, b) => b.totalValueKrw - a.totalValueKrw)
    .map((b) => {
      const meta = ETF_INDEX_META_MAP[b.code];
      const weightInEtf =
        etfValueKrw > 0 ? Number(((b.totalValueKrw / etfValueKrw) * 100).toFixed(1)) : 0;
      const weightInTotal =
        totalInvForRatio > 0
          ? Number(((b.totalValueKrw / totalInvForRatio) * 100).toFixed(1))
          : 0;
      const sortedItems = [...b.items].sort((x, y) => y.totalValueKrw - x.totalValueKrw);
      return {
        ...meta,
        totalValueKrw: b.totalValueKrw,
        count: sortedItems.length,
        weightInEtf,
        weightInTotal,
        items: sortedItems,
      };
    });
  const countryOrder: InvestmentCountry[] = ['US', 'KR', 'CN', 'GLOBAL'];
  const countryBreakdown = countryOrder
    .filter((c) => c !== 'GLOBAL' || countryBuckets.GLOBAL.totalValueKrw > 0)
    .map((c) => {
      const b = countryBuckets[c];
      const meta = COUNTRY_META_MAP[c];
      const weight =
        totalInvForRatio > 0
          ? Number(((b.totalValueKrw / totalInvForRatio) * 100).toFixed(1))
          : 0;
      return {
        ...meta,
        totalValueKrw: b.totalValueKrw,
        count: b.count,
        weight,
      };
    });

  const etfWeight =
    totalInvForRatio > 0 ? Number(((etfValueKrw / totalInvForRatio) * 100).toFixed(1)) : 0;
  const stockWeight =
    totalInvForRatio > 0 ? Number(((stockValueKrw / totalInvForRatio) * 100).toFixed(1)) : 0;

  return (
    <div className="space-y-6">
      {/* 1. 상단 헤더 & 핵심 지표 카드 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <PieChartIcon className="w-6 h-6 text-emerald-600" />
              <h1 className="text-xl font-bold text-slate-900">종합 투자 현황</h1>
              <span className="text-xs px-2.5 py-0.5 bg-slate-100 text-slate-700 font-bold rounded-full border border-slate-200">
                실시간 환율 1 USD = {data.exchangeRate.toLocaleString()}원
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              모든 증권사 계좌의 보유 종목을 통합하여 종목 개수, 투자 비중, 집중도 및 자산 구성을 확인합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSaveForm((prev) => !prev)}
              disabled={savingSnapshot}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              현재 현황 저장
            </button>
            <button
              onClick={fetchInvestmentOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>
          </div>
        </div>

        {/* 스냅샷 저장 인라인 입력 폼 */}
        {showSaveForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveSnapshot(snapshotLabelInput);
            }}
            className="mb-4 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={snapshotLabelInput}
              onChange={(e) => setSnapshotLabelInput(e.target.value)}
              placeholder="스냅샷 메모 입력 (선택, 예: 12월 리밸런싱 후 / 급여 추매 전)"
              className="flex-1 min-w-[220px] px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              autoFocus
            />
            <button
              type="submit"
              disabled={savingSnapshot}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg disabled:opacity-50"
            >
              {savingSnapshot ? '저장 중...' : '스냅샷 저장'}
            </button>
            <button
              type="button"
              onClick={() => setShowSaveForm(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              취소
            </button>
          </form>
        )}

        {/* 스냅샷 저장 알림 */}
        {snapshotNotice && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{snapshotNotice}</span>
          </div>
        )}

        {/* 서브탭 바: 현재 투자 현황 / 변화 비교 · 추이 */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-4 border-t border-slate-100">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveSubTab('current')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'current'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <PieChartIcon className="w-3.5 h-3.5" />
              <span>현재 투자 현황</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('compare')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'compare'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>변화 비교 · 추이</span>
              {snapshots.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                  {snapshots.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('realized')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'realized'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>실현 수익 · 거래내역</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('usTax')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'usTax'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>🇺🇸 미국 양도세 계산</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            주 1회 자동 스냅샷 저장 · 수동 저장으로 언제든 시점 비교 가능
          </span>
        </div>

        {/* 자금 용도별 분리 탭 바 */}
        {ownerTabs.length > 0 && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 pt-4 ${
              activeSubTab === 'current' ? 'pb-5 mb-5 border-b' : ''
            } border-t border-slate-100`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 flex items-center gap-1 mr-1">
                <Users className="w-3.5 h-3.5" />
                자금 용도
              </span>
              {ownerTabs.map((tab) => {
                const isSelected = effectiveOwnerKey === tab.ownerKey;
                return (
                  <button
                    key={tab.ownerKey}
                    type="button"
                    onClick={() => {
                      setSelectedOwnerKey(tab.ownerKey);
                      setBrokerFilter('ALL');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                    }`}
                  >
                    <span>{tab.ownerLabel}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {tab.count}계좌
                    </span>
                  </button>
                );
              })}
              {ownerTabs.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOwnerKey('ALL');
                    setBrokerFilter('ALL');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                    effectiveOwnerKey === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
                  }`}
                >
                  <span>전체 통합</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      effectiveOwnerKey === 'ALL'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {data.summary.totalAccountCount}계좌
                  </span>
                </button>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              현재 <strong className="text-slate-700">{activeOwnerLabel}</strong> 기준으로 집계 중
            </span>
          </div>
        )}

        {activeSubTab === 'current' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 총 평가금액 */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
              <span>{activeOwnerLabel} 투자 평가금</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {formatMoney(summary.totalInvestmentKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {summary.totalAccountCount}개 계좌 통합 원화 환산
            </div>
            {(summary.totalCashKrw || 0) > 0 && (
              <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                보유 예수금: {formatMoney(summary.totalCashKrw || 0, 'KRW')}
              </div>
            )}
          </div>

          {/* 보유 종목 개수 */}
          <div className="bg-emerald-50/60 rounded-xl p-4 border border-emerald-200">
            <div className="flex items-center justify-between text-emerald-800 text-xs font-semibold mb-1">
              <span>보유 종목 개수</span>
              <Layers className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-emerald-700">
              {summary.uniqueStockCount}종목
            </div>
            <div className="text-[11px] text-emerald-700 mt-1 font-medium">
              🇰🇷 국내 {summary.krStockCount} · 🇺🇸 미국 {summary.usStockCount} (개별주{' '}
              {summary.stockCount} / ETF {summary.etfCount})
            </div>
          </div>

          {/* 국내 vs 미국 비중 */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
              <span>국내 · 미국 시장 비중</span>
              <BarChart3 className="w-4 h-4 text-blue-600" />
            </div>
            <div className="flex items-baseline justify-between text-sm font-bold text-slate-900 mt-1">
              <span className="text-emerald-700">🇰🇷 {summary.krWeight}%</span>
              <span className="text-blue-700">🇺🇸 {summary.usWeight}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden flex mt-2">
              <div
                className="bg-emerald-500 h-full transition-all"
                style={{ width: `${summary.krWeight}%` }}
              />
              <div
                className="bg-blue-500 h-full transition-all"
                style={{ width: `${summary.usWeight}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400 mt-1.5 flex justify-between">
              <span>{formatMoney(summary.krInvestmentKrw, 'KRW')}</span>
              <span>{formatMoney(summary.usInvestmentKrw, 'KRW')}</span>
            </div>
          </div>

          {/* 상위 종목 집중도 */}
          <div className="bg-indigo-50/60 rounded-xl p-4 border border-indigo-200">
            <div className="flex items-center justify-between text-indigo-800 text-xs font-semibold mb-1">
              <span>상위 종목 집중도</span>
              <PieChartIcon className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-indigo-700">
              TOP 3: {summary.top3Weight}%
            </div>
            <div className="text-[11px] text-indigo-700 mt-1 font-medium">
              1위 {summary.top1Weight}% · 상위 5종목 {summary.top5Weight}%
            </div>
          </div>
        </div>
        )}
      </div>

      {activeSubTab === 'compare' ? (
        <InvestmentSnapshotCompare
          currentData={data}
          snapshots={snapshots}
          effectiveOwnerKey={effectiveOwnerKey}
          activeOwnerLabel={activeOwnerLabel}
          onSelectStock={onSelectStock}
          onSaveSnapshot={handleSaveSnapshot}
          onRenameSnapshot={handleRenameSnapshot}
          onDeleteSnapshot={handleDeleteSnapshot}
          savingSnapshot={savingSnapshot}
        />
      ) : activeSubTab === 'realized' ? (
        <RealizedGainsPanel
          effectiveOwnerKey={effectiveOwnerKey}
          activeOwnerLabel={activeOwnerLabel}
          onSelectStock={onSelectStock}
        />
      ) : activeSubTab === 'usTax' ? (
        <UsCapitalGainsTaxCalculator
          usHoldings={scopedHoldings.filter((h) => h.market === 'US')}
          exchangeRate={data.exchangeRate}
          effectiveOwnerKey={effectiveOwnerKey}
          activeOwnerLabel={activeOwnerLabel}
          onSelectStock={onSelectStock}
        />
      ) : (
        <>
      {/* 1-1. 투자 대상별 비율 (국가별: 미국·한국·중국 / 투자 수단별: ETF·개별주식) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 국가별 투자 비중 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                국가별 투자 비율
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                국내 상장 해외 ETF(미국·중국 등)는 실제 투자 국가 기준으로 자동 분류됩니다.
              </p>
            </div>
            <span className="text-xs text-slate-400 shrink-0">평가금 기준</span>
          </div>

          {/* 통합 비율 바 */}
          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
            {countryBreakdown.map((c) =>
              c.weight > 0 ? (
                <div
                  key={c.code}
                  className={`${c.barClass} h-full transition-all`}
                  style={{ width: `${c.weight}%` }}
                  title={`${c.label} ${c.weight.toFixed(1)}%`}
                />
              ) : null
            )}
          </div>

          <div className="space-y-2.5">
            {countryBreakdown.map((c) => (
              <div key={c.code} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${c.badgeClass}`}
                    >
                      <span>{c.flag}</span>
                      <span>{c.label}</span>
                    </span>
                    <span className="text-[11px] text-slate-400">{c.count}종목</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">
                      {formatMoney(c.totalValueKrw, 'KRW')}
                    </span>
                    <span className="font-bold text-slate-900 w-12 text-right">
                      {c.weight.toFixed(1)}%
                    </span>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`${c.barClass} h-full rounded-full transition-all`}
                    style={{ width: `${Math.min(100, c.weight)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 투자 수단별 비중 (ETF vs 개별주식) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-indigo-600" />
                투자 수단별 비율 (ETF · 개별주식)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                패시브·배당 ETF와 개별 주식 간의 자산 배분 비율을 확인합니다.
              </p>
            </div>
            <span className="text-xs text-slate-400 shrink-0">평가금 기준</span>
          </div>

          {/* 통합 비율 바 */}
          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
            {etfWeight > 0 && (
              <div
                className="bg-indigo-500 h-full transition-all"
                style={{ width: `${etfWeight}%` }}
                title={`ETF ${etfWeight.toFixed(1)}%`}
              />
            )}
            {stockWeight > 0 && (
              <div
                className="bg-teal-500 h-full transition-all"
                style={{ width: `${stockWeight}%` }}
                title={`개별주식 ${stockWeight.toFixed(1)}%`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {/* ETF 카드 */}
            <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-800 bg-indigo-100/80 px-2 py-0.5 rounded-md">
                  ETF
                </span>
                <span className="text-lg font-extrabold text-indigo-700">
                  {etfWeight.toFixed(1)}%
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900">
                {formatMoney(etfValueKrw, 'KRW')}
              </div>
              <div className="text-[11px] text-slate-500">
                총 {etfCountVal}종목 (국내 {etfKrCount} · 미국 {etfUsCount})
              </div>
            </div>

            {/* 개별주식 카드 */}
            <div className="p-4 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-teal-800 bg-teal-100/80 px-2 py-0.5 rounded-md">
                  개별주식
                </span>
                <span className="text-lg font-extrabold text-teal-700">
                  {stockWeight.toFixed(1)}%
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900">
                {formatMoney(stockValueKrw, 'KRW')}
              </div>
              <div className="text-[11px] text-slate-500">
                총 {stockCountVal}종목 (국내 {stockKrCount} · 미국 {stockUsCount})
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1-2. ETF 추종 지수별 투자 비율 분석 */}
      {etfIndexBreakdown.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" />
                ETF 추종 지수별 투자 비율
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                국내·미국 상장 ETF 중 동일한 기초지수를 추종하는 종목(예: SPY·SPYM·TIGER/SOL 미국S&amp;P500)을 하나로 묶어 실질 비중을 분석합니다.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                ETF 총 {formatMoney(etfValueKrw, 'KRW')} ({etfWeight.toFixed(1)}%)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold">
                {etfIndexBreakdown.length}개 지수 · {etfCountVal}종목
              </span>
            </div>
          </div>

          {/* 통합 지수별 비율 바 */}
          <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden flex">
            {etfIndexBreakdown.map((idx) =>
              idx.weightInEtf > 0 ? (
                <div
                  key={idx.code}
                  className={`${idx.barClass} h-full transition-all`}
                  style={{ width: `${idx.weightInEtf}%` }}
                  title={`${idx.label}: ETF 내 ${idx.weightInEtf.toFixed(1)}% (전체 ${idx.weightInTotal.toFixed(1)}%)`}
                />
              ) : null
            )}
          </div>

          {/* 지수별 상세 리스트 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {etfIndexBreakdown.map((idx) => (
              <div
                key={idx.code}
                className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold ${idx.badgeClass}`}
                      >
                        {idx.label}
                      </span>
                      <span className="text-[11px] text-slate-400 font-medium">
                        {idx.count}종목
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">{idx.shortDesc}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-extrabold text-slate-900">
                      {idx.weightInEtf.toFixed(1)}%
                      <span className="text-[11px] font-semibold text-slate-400 ml-1">
                        (전체 {idx.weightInTotal.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-600">
                      {formatMoney(idx.totalValueKrw, 'KRW')}
                    </div>
                  </div>
                </div>

                {/* 개별 지수 바 */}
                <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                  <div
                    className={`${idx.barClass} h-full rounded-full transition-all`}
                    style={{ width: `${Math.min(100, idx.weightInEtf)}%` }}
                  />
                </div>

                {/* 포함된 ETF 종목 칩 */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {idx.items.map((item) => {
                    const itemShareInIdx =
                      idx.totalValueKrw > 0
                        ? ((item.totalValueKrw / idx.totalValueKrw) * 100).toFixed(0)
                        : '0';
                    return (
                      <button
                        key={`${item.market}:${item.code}`}
                        type="button"
                        onClick={() => onSelectStock(item.code)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-700 text-[11px] font-medium text-slate-700 transition-colors"
                        title={`${item.name} (${formatMoney(item.totalValueKrw, 'KRW')})`}
                      >
                        <span>{item.market === 'US' ? '🇺🇸' : '🇰🇷'}</span>
                        <span className="truncate max-w-[140px]">{item.name}</span>
                        <span className="text-[10px] text-slate-400 font-semibold">
                          {itemShareInIdx}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. 비중 분석 (종목 TOP 10 vs 증권사/계좌유형 비중) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 종목별 투자 비중 TOP 10 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">보유 종목 비중 TOP 10</h2>
            <span className="text-xs text-slate-400">전체 평가금 기준</span>
          </div>

          {top10.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              보유 중인 종목이 없습니다.
            </div>
          ) : (
            <div className="space-y-3">
              {top10.map((h, idx) => (
                <div key={`${h.market}:${h.code}`} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectStock(h.code)}
                      className="flex items-center gap-2 font-semibold text-slate-800 hover:text-emerald-700 hover:underline truncate max-w-[60%]"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: TOP_COLORS[idx % TOP_COLORS.length] }}
                      />
                      <span>{h.market === 'US' ? '🇺🇸' : '🇰🇷'}</span>
                      <span className="truncate">{h.name}</span>
                      <span className="text-[11px] text-slate-400 font-mono">({h.code})</span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-500">
                        {formatMoney(h.totalValueKrw, 'KRW')}
                      </span>
                      <span className="font-bold text-slate-900 w-12 text-right">
                        {h.weight.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, h.weight)}%`,
                        backgroundColor: TOP_COLORS[idx % TOP_COLORS.length],
                      }}
                    />
                  </div>
                </div>
              ))}
              {othersWeight > 0 && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>기타 {Math.max(0, scopedHoldings.length - 10)}개 종목 합계</span>
                  <span className="font-semibold">{othersWeight.toFixed(1)}%</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 증권사별 · 계좌 유형별 투자 비중 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-600" />
                증권사별 투자 비중
              </h2>
              <span className="text-xs text-slate-400">{brokerWeights.length}개 증권사</span>
            </div>
            <div className="space-y-2.5">
              {brokerWeights.map((b) => (
                <div key={b.broker} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {b.broker}{' '}
                      <span className="text-[11px] font-normal text-slate-400">
                        (계좌 {b.accountCount}개 · {b.itemCount}종목)
                      </span>
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatMoney(b.totalInvestmentKrw, 'KRW')} ({b.weight.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 rounded-full transition-all"
                      style={{ width: `${Math.min(100, b.weight)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900">계좌 유형별 투자 비중</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {accountTypeWeights.map((at) => (
                <div
                  key={at.accountType}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between"
                >
                  <div>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded border font-semibold ${getAccountTypeBadgeClass(
                        at.accountType
                      )}`}
                    >
                      {getAccountTypeLabel(at.accountType)}
                    </span>
                    <div className="text-[11px] text-slate-500 mt-1">
                      계좌 {at.accountCount}개
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-slate-900">
                      {at.weight.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatMoney(at.totalInvestmentKrw, 'KRW')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. 통합 보유 종목 전체 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              전체 보유 종목 통합 현황 ({filteredAndSortedHoldings.length}종목)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              여러 계좌에 분산 보유한 동일 종목은 수량과 평가금이 합산되어 표시됩니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 시장 필터 */}
            <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'ALL', label: '전체' },
                  { id: 'KR', label: '🇰🇷 국내' },
                  { id: 'US', label: '🇺🇸 미국' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMarketFilter(m.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    marketFilter === m.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* 증권사 필터 */}
            <select
              value={brokerFilter}
              onChange={(e) => setBrokerFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">전체 증권사</option>
              {brokerWeights.map((b) => (
                <option key={b.broker} value={b.broker}>
                  {b.broker}
                </option>
              ))}
            </select>

            {/* 검색 */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="종목명/티커 검색"
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 w-40"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
              <tr>
                <th className="px-6 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className={`group inline-flex items-center gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'name' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>종목명</span>
                    {renderSortIcon('name')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('totalQuantity')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'totalQuantity' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>총 보유 수량</span>
                    {renderSortIcon('totalQuantity')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('currentPrice')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'currentPrice' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>현재가</span>
                    {renderSortIcon('currentPrice')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('totalValueKrw')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'totalValueKrw' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>평가금 (원화)</span>
                    {renderSortIcon('totalValueKrw')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('weight')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'weight' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>투자 비중</span>
                    {renderSortIcon('weight')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('dividendYield')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'dividendYield' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>배당수익률</span>
                    {renderSortIcon('dividendYield')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('accountCount')}
                    className={`group inline-flex items-center gap-1 hover:text-slate-900 ${
                      sortConfig.key === 'accountCount' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>보유 계좌</span>
                    {renderSortIcon('accountCount')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredAndSortedHoldings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    조건에 해당하는 보유 종목이 없습니다.
                  </td>
                </tr>
              ) : (
                filteredAndSortedHoldings.map((h) => (
                  <tr key={`${h.market}:${h.code}`} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectStock(h.code)}
                        className="text-left group"
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{h.market === 'US' ? '🇺🇸' : '🇰🇷'}</span>
                          <span className="font-bold text-slate-900 group-hover:text-emerald-700 group-hover:underline">
                            {h.name}
                          </span>
                          {h.isEtf && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 border border-purple-200 font-semibold">
                              ETF
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-400">{h.code}</div>
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold whitespace-nowrap">
                      {h.totalQuantity.toLocaleString()}주
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap text-slate-600">
                      {formatMoney(h.currentPrice, h.currency, true)}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="font-bold text-slate-900">
                        {formatMoney(h.totalValueKrw, 'KRW')}
                      </div>
                      {h.currency === 'USD' && (
                        <div className="text-[11px] text-slate-400">
                          ({formatMoney(h.totalValueOriginal, 'USD', true)})
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-xs font-bold text-emerald-700">
                          {h.weight.toFixed(2)}%
                        </span>
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${Math.min(100, h.weight)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-indigo-700 whitespace-nowrap">
                      {h.dividendYield.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {h.accounts.map((acc) => (
                          <span
                            key={acc.groupId}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200"
                          >
                            {acc.broker !== '미지정' ? `${acc.broker} · ` : ''}
                            {acc.accountName} ({acc.quantity.toLocaleString()}주)
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
