import React, { useState, useEffect } from 'react';
import {
  Globe,
  Coins,
  TrendingUp,
  Percent,
  Calendar,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  Users
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import { PortfolioOverviewResult } from '../types';
import { formatMoney, formatCompactAxis } from '../utils/format';
import {
  getAccountTypeLabel,
  getAccountTypeBadgeClass,
  getFundOwnerLabel,
  getFundOwnerKey,
  getFundOwnerBadgeClass,
  normalizeBrokerName
} from '../utils/accounts';

const GROUP_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#f59e0b', // amber
  '#ec4899', // pink
  '#06b6d4', // cyan
];

interface PortfolioOverviewPageProps {
  afterTax: boolean;
  setAfterTax: (val: boolean) => void;
  onSelectGroup: (groupId: string) => void;
}

export const PortfolioOverviewPage: React.FC<PortfolioOverviewPageProps> = ({
  afterTax,
  setAfterTax,
  onSelectGroup
}) => {
  const [data, setData] = useState<PortfolioOverviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [selectedOwnerKey, setSelectedOwnerKey] = useState<string>('');
  const [includedGroupIds, setIncludedGroupIds] = useState<string[] | null>(null);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/portfolio/overview?afterTax=${afterTax}`);
      const json = await res.json();
      setData(json);
      if (json.groups) {
        const allIds: string[] = json.groups.map((g: any) => g.id);
        setIncludedGroupIds((prev) => {
          if (prev === null) return allIds;
          const validPrev = prev.filter((id) => allIds.includes(id));
          return validPrev.length > 0 ? validPrev : allIds;
        });
        const ownerKeys: string[] = Array.from(
          new Set(json.groups.map((g: any) => getFundOwnerKey(g.ownerType, g.ownerLabel)))
        );
        setSelectedOwnerKey((prev) => {
          if (prev && (prev === 'ALL' || ownerKeys.includes(prev))) return prev;
          if (ownerKeys.includes('SELF')) return 'SELF';
          return ownerKeys[0] || 'ALL';
        });
      }
      if (json.availableYears && json.availableYears.length > 0) {
        setSelectedYear((prev) => {
          if (prev && json.availableYears.includes(prev)) return prev;
          return json.currentYear || json.availableYears[json.availableYears.length - 1];
        });
      }
    } catch (e) {
      console.error('종합 배당 현황 조회 실패:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [afterTax]);

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
        <div className="text-slate-600 font-medium text-sm">
          국내·미국 포트폴리오 및 실시간 환율을 반영하여 종합 현황을 계산 중입니다...
        </div>
      </div>
    );
  }

  if (!data) return null;

  // 자금 용도 탭 목록 (나의 자금 -> 모임 자금 -> 자녀 자금 -> 기타 순)
  const ownerOrder = (key: string) => {
    if (key === 'SELF') return 0;
    if (key === 'GROUP') return 1;
    if (key === 'CHILD') return 2;
    return 3;
  };
  const ownerTabMap = new Map<
    string,
    { ownerKey: string; ownerType: any; ownerLabel: string; count: number }
  >();
  for (const g of data.groups) {
    const oKey = getFundOwnerKey(g.ownerType, g.ownerLabel);
    const oLabel = getFundOwnerLabel(g.ownerType, g.ownerLabel);
    if (!ownerTabMap.has(oKey)) {
      ownerTabMap.set(oKey, {
        ownerKey: oKey,
        ownerType: g.ownerType || 'SELF',
        ownerLabel: oLabel,
        count: 0,
      });
    }
    ownerTabMap.get(oKey)!.count += 1;
  }
  const ownerTabs = Array.from(ownerTabMap.values()).sort(
    (a, b) => ownerOrder(a.ownerKey) - ownerOrder(b.ownerKey) || a.ownerLabel.localeCompare(b.ownerLabel, 'ko')
  );

  const effectiveOwnerKey =
    selectedOwnerKey && (selectedOwnerKey === 'ALL' || ownerTabMap.has(selectedOwnerKey))
      ? selectedOwnerKey
      : ownerTabs.some((t) => t.ownerKey === 'SELF')
      ? 'SELF'
      : ownerTabs[0]?.ownerKey || 'ALL';

  const activeOwnerLabel =
    effectiveOwnerKey === 'ALL'
      ? '전체 통합'
      : ownerTabMap.get(effectiveOwnerKey)?.ownerLabel || '나의 자금';

  const scopedGroups =
    effectiveOwnerKey === 'ALL'
      ? data.groups
      : data.groups.filter((g) => getFundOwnerKey(g.ownerType, g.ownerLabel) === effectiveOwnerKey);

  const scopedInvestmentKrw = scopedGroups.reduce((s, g) => s + (g.totalInvestmentKrw || 0), 0);
  const scopedCashKrw = scopedGroups.reduce((s, g) => s + (g.cashKrw || 0), 0);
  const scopedAnnualDividendKrw = scopedGroups.reduce(
    (s, g) => s + (g.totalAnnualDividendKrw || 0),
    0
  );
  const scopedOverallYield =
    scopedInvestmentKrw > 0
      ? Number(((scopedAnnualDividendKrw / scopedInvestmentKrw) * 100).toFixed(2))
      : 0;
  const scopedKrInvKrw = scopedGroups
    .filter((g) => g.market !== 'US')
    .reduce((s, g) => s + (g.totalInvestmentKrw || 0), 0);
  const scopedKrDivKrw = scopedGroups
    .filter((g) => g.market !== 'US')
    .reduce((s, g) => s + (g.totalAnnualDividendKrw || 0), 0);
  const scopedUsDivKrw = scopedGroups
    .filter((g) => g.market === 'US')
    .reduce((s, g) => s + (g.totalAnnualDividendKrw || 0), 0);

  const krInvRatio =
    scopedInvestmentKrw > 0 ? (scopedKrInvKrw / scopedInvestmentKrw) * 100 : 0;
  const usInvRatio = scopedInvestmentKrw > 0 ? 100 - krInvRatio : 0;

  // 선택된 자금 용도 기준 증권사별 요약
  const scopedBrokerMap = new Map<
    string,
    {
      broker: string;
      accountCount: number;
      itemCount: number;
      totalInvestmentKrw: number;
      totalAnnualDividendKrw: number;
      portfolioYield: number;
    }
  >();
  for (const g of scopedGroups) {
    const bKey = g.broker || '미지정';
    if (!scopedBrokerMap.has(bKey)) {
      scopedBrokerMap.set(bKey, {
        broker: bKey,
        accountCount: 0,
        itemCount: 0,
        totalInvestmentKrw: 0,
        totalAnnualDividendKrw: 0,
        portfolioYield: 0,
      });
    }
    const entry = scopedBrokerMap.get(bKey)!;
    entry.accountCount += 1;
    entry.itemCount += g.itemCount;
    entry.totalInvestmentKrw += g.totalInvestmentKrw;
    entry.totalAnnualDividendKrw += g.totalAnnualDividendKrw;
  }
  const scopedBrokerSummaries = Array.from(scopedBrokerMap.values()).map((b) => ({
    ...b,
    portfolioYield:
      b.totalInvestmentKrw > 0
        ? Number(((b.totalAnnualDividendKrw / b.totalInvestmentKrw) * 100).toFixed(2))
        : 0,
  }));

  const scopedGroupIdSet = new Set(scopedGroups.map((g) => g.id));
  const activeGroupIdSet = new Set(
    (includedGroupIds !== null ? includedGroupIds : scopedGroups.map((g) => g.id)).filter((id) =>
      scopedGroupIdSet.has(id)
    )
  );

  const rawChartData =
    data.yearlyMonthlyDividends && selectedYear && data.yearlyMonthlyDividends[selectedYear]
      ? data.yearlyMonthlyDividends[selectedYear]
      : [];

  const chartData = rawChartData.map((row) => {
    let filteredSum = 0;
    for (const g of scopedGroups) {
      if (activeGroupIdSet.has(g.id)) {
        filteredSum += Number(row[g.id]) || 0;
      }
    }
    return {
      ...row,
      dividend: filteredSum
    };
  });

  const selectedYearTotal = chartData.reduce((acc, cur) => acc + (cur.dividend || 0), 0);

  const handleSelectOwnerTab = (oKey: string) => {
    setSelectedOwnerKey(oKey);
    const nextGroups =
      oKey === 'ALL'
        ? data.groups
        : data.groups.filter((g) => getFundOwnerKey(g.ownerType, g.ownerLabel) === oKey);
    setIncludedGroupIds(nextGroups.map((g) => g.id));
  };

  const handleToggleCalendarGroup = (groupId: string) => {
    setIncludedGroupIds((prev) => {
      const base = (prev !== null ? prev : scopedGroups.map((g) => g.id)).filter((id) =>
        scopedGroupIdSet.has(id)
      );
      return base.includes(groupId)
        ? base.filter((id) => id !== groupId)
        : [...base, groupId];
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. 상단 통합 대시보드 헤더 & 환율 배너 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <Globe className="w-6 h-6 text-indigo-600" />
              <h1 className="text-xl font-bold text-slate-900">
                종합 현황
              </h1>
              <span className="text-xs px-2.5 py-0.5 bg-indigo-50 text-indigo-700 font-bold rounded-full border border-indigo-200">
                실시간 환율 1 USD = {data.exchangeRate.toLocaleString()}원
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              모든 국내(₩)·미국($) 포트폴리오 그룹을 현재 환율 기준 원화(KRW)로 합산하여 통합 현금흐름을 보여줍니다.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* 세전/세후 토글 */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button
                onClick={() => setAfterTax(false)}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  !afterTax
                    ? 'bg-white text-slate-900 shadow-sm font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                세전 기준
              </button>
              <button
                onClick={() => setAfterTax(true)}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  afterTax
                    ? 'bg-amber-500 text-white shadow-sm font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                세후 실수령액 (국내 -15.4% / 미국 -15%)
              </button>
            </div>

            <button
              onClick={fetchOverview}
              disabled={loading}
              className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors"
              title="최신 환율 및 시세 새로고침"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* 자금 용도별 분리 탭 바 */}
        {ownerTabs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 pb-5 border-t border-slate-100">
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
                    onClick={() => handleSelectOwnerTab(tab.ownerKey)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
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
                  onClick={() => handleSelectOwnerTab('ALL')}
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
                    {data.groups.length}계좌
                  </span>
                </button>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              현재 <strong className="text-slate-700">{activeOwnerLabel}</strong> 기준으로 집계 중
            </span>
          </div>
        )}

        {/* 통합 요약 카드 3종 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-6">
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
              <span>{activeOwnerLabel} 투자 평가금</span>
              <Coins className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {formatMoney(scopedInvestmentKrw, 'KRW')}
            </div>
            {scopedCashKrw > 0 && (
              <div className="text-[11px] font-semibold text-slate-600 mt-1">
                보유 예수금 (원화 환산): {formatMoney(scopedCashKrw, 'KRW')}
              </div>
            )}
            <div className="mt-2 space-y-1">
              <div className="flex justify-between text-[11px] font-medium text-slate-500">
                <span>🇰🇷 국내 {krInvRatio.toFixed(1)}%</span>
                <span>🇺🇸 미국 {usInvRatio.toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 bg-blue-500 rounded-full overflow-hidden flex">
                <div
                  className="bg-emerald-500 h-full transition-all"
                  style={{ width: `${krInvRatio}%` }}
                ></div>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-indigo-50 to-purple-50/60 rounded-xl p-4 border border-indigo-200">
            <div className="flex items-center justify-between text-indigo-800 text-xs font-semibold mb-1">
              <span>
                연간 예상 배당금 ({afterTax ? '세후 실수령' : '세전'})
              </span>
              <TrendingUp className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-indigo-700">
              {formatMoney(scopedAnnualDividendKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-indigo-600 mt-1 font-medium">
              월평균 약 {formatMoney(scopedAnnualDividendKrw / 12, 'KRW')} · 🇰🇷{' '}
              {formatMoney(scopedKrDivKrw, 'KRW')} / 🇺🇸{' '}
              {formatMoney(scopedUsDivKrw, 'KRW')}
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
              <span>{activeOwnerLabel} 배당수익률 ({afterTax ? '세후' : '세전'})</span>
              <Percent className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {scopedOverallYield.toFixed(2)}%
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              {scopedGroups.length}개 계좌 가중 평균 배당률
            </div>
          </div>
        </div>
      </div>

      {/* 1-1. 내 명의 금융소득종합과세(연 2,000만원) 모니터링 + 자금 용도별 요약 */}
      {data.taxLimitSummary && effectiveOwnerKey !== 'CHILD' && (() => {
        const tls = data.taxLimitSummary;
        const pct = Math.min(100, tls.usagePercent);
        const isWarn = !tls.isExceeded && tls.usagePercent >= 80;
        return (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    tls.isExceeded
                      ? 'bg-red-50 text-red-600'
                      : isWarn
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  {tls.isExceeded || isWarn ? (
                    <ShieldAlert className="w-5 h-5" />
                  ) : (
                    <ShieldCheck className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900">
                      내 명의 배당금 연 2,000만 원 모니터링 (금융소득종합과세 기준)
                    </h2>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                        tls.isExceeded
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : isWarn
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {tls.isExceeded
                        ? '2,000만원 초과 (종합과세 대상)'
                        : isWarn
                        ? '한도 주의 (80% 이상)'
                        : '안전 (한도 이내)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    내 명의 과세 계좌(나의 자금 + 모임 자금 일반·해외 계좌, 세전 기준) 합산이며, ISA·연금저축·IRP 및 자녀 자금은 제외됩니다.
                  </p>
                </div>
              </div>

              <div className="text-right">
                <div className="text-xl font-extrabold text-slate-900">
                  {formatMoney(tls.taxableSelfDividendKrw, 'KRW')}{' '}
                  <span className="text-sm font-semibold text-slate-400">
                    / {formatMoney(tls.limitKrw, 'KRW')}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {tls.isExceeded ? (
                    <span className="text-red-600 font-bold">
                      기준 초과 +{formatMoney(tls.taxableSelfDividendKrw - tls.limitKrw, 'KRW')} ({tls.usagePercent}%)
                    </span>
                  ) : (
                    <span>
                      여유 한도 <strong className="text-emerald-700">{formatMoney(tls.remainingKrw, 'KRW')}</strong> ({tls.usagePercent}% 사용)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 게이지 바 */}
            <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  tls.isExceeded
                    ? 'bg-red-500'
                    : isWarn
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                <span className="text-slate-500">종합과세 합산 대상 (세전)</span>
                <div className="text-sm font-bold text-slate-900 mt-0.5">
                  {formatMoney(tls.taxableSelfDividendKrw, 'KRW')}
                </div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                <span className="text-slate-500">내 명의 절세계좌 제외분 (ISA·연금·IRP)</span>
                <div className="text-sm font-bold text-violet-700 mt-0.5">
                  {formatMoney(tls.exemptSelfDividendKrw, 'KRW')}
                </div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                <span className="text-slate-500">내 명의 전체 배당금 (세전 합계)</span>
                <div className="text-sm font-bold text-indigo-700 mt-0.5">
                  {formatMoney(tls.totalSelfDividendKrw, 'KRW')}
                </div>
              </div>
            </div>

            {/* 자금 용도별 요약 */}
            {data.ownerSummaries && data.ownerSummaries.length > 0 && (
              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    자금 용도별 자산 · 배당 현황
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {data.ownerSummaries.map((o) => {
                    const isSelected = effectiveOwnerKey === o.ownerKey;
                    return (
                    <button
                      key={o.ownerKey}
                      type="button"
                      onClick={() => handleSelectOwnerTab(o.ownerKey)}
                      className={`text-left rounded-xl border p-3.5 space-y-1.5 transition-all ${
                        isSelected
                          ? 'border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-200'
                          : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded border font-bold ${getFundOwnerBadgeClass(
                            o.ownerType
                          )}`}
                        >
                          {o.ownerLabel}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {o.accountCount}계좌 · {o.itemCount}종목
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between text-xs pt-1">
                        <span className="text-slate-500">평가금</span>
                        <span className="font-bold text-slate-900">
                          {formatMoney(o.totalInvestmentKrw, 'KRW')}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-slate-500">연 배당 ({afterTax ? '세후' : '세전'})</span>
                        <span className="font-bold text-indigo-700">
                          {formatMoney(o.totalAnnualDividendKrw, 'KRW')}
                        </span>
                      </div>
                    </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 2. 포트폴리오 그룹별 요약 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-base">
            {activeOwnerLabel} 계좌별 포트폴리오 요약 ({scopedGroups.length}개)
          </h2>
          <span className="text-xs text-slate-400">그룹 클릭 시 상세 편집 화면으로 이동</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
              <tr>
                <th className="px-6 py-3">포트폴리오 그룹</th>
                <th className="px-4 py-3 text-center">시장/통화</th>
                <th className="px-4 py-3 text-center">종목 수</th>
                <th className="px-4 py-3 text-right">평가금 (현지통화)</th>
                <th className="px-4 py-3 text-right">평가금 (원화 환산)</th>
                <th className="px-4 py-3 text-right">
                  연간 배당금 ({afterTax ? '세후' : '세전'})
                </th>
                <th className="px-4 py-3 text-right">배당수익률</th>
                <th className="px-4 py-3 text-center w-20">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {[...scopedGroups]
                .map((g, origIdx) => ({ ...g, origIdx }))
                .sort((a, b) => {
                  const brokerA = normalizeBrokerName(a.broker);
                  const brokerB = normalizeBrokerName(b.broker);
                  if (brokerA !== brokerB) {
                    if (brokerA === '미지정') return 1;
                    if (brokerB === '미지정') return -1;
                    return brokerA.localeCompare(brokerB, 'ko');
                  }
                  return a.name.localeCompare(b.name, 'ko');
                })
                .map((g) => {
                const color = GROUP_COLORS[g.origIdx % GROUP_COLORS.length];
                return (
                  <tr
                    key={g.id}
                    onClick={() => onSelectGroup(g.id)}
                    className="hover:bg-slate-50/70 cursor-pointer transition-colors group"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className="w-3 h-3 rounded-full flex-shrink-0"
                          style={{ backgroundColor: color }}
                        ></span>
                        {normalizeBrokerName(g.broker) !== '미지정' && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                            {g.broker}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 group-hover:text-indigo-700">
                          {g.name}
                        </span>
                        {g.accountType && (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${getAccountTypeBadgeClass(
                              g.accountType
                            )}`}
                          >
                            {getAccountTypeLabel(g.accountType)}
                          </span>
                        )}
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${getFundOwnerBadgeClass(
                            g.ownerType
                          )}`}
                        >
                          {getFundOwnerLabel(g.ownerType, g.ownerLabel)}
                        </span>
                        {g.includeInTaxLimit && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            2천만 합산
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-semibold ${
                          g.market === 'US'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {g.market === 'US' ? '🇺🇸 USD' : '🇰🇷 KRW'}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-center font-medium">{g.itemCount}개</td>
                    <td className="px-4 py-4 text-right font-medium">
                      {formatMoney(g.totalInvestmentOriginal, g.currency)}
                    </td>
                    <td className="px-4 py-4 text-right font-bold text-slate-900">
                      {formatMoney(g.totalInvestmentKrw, 'KRW')}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <div className="font-bold text-indigo-700">
                        {formatMoney(g.totalAnnualDividendKrw, 'KRW')}
                      </div>
                      {g.currency === 'USD' && (
                        <div className="text-[11px] text-slate-400">
                          ({formatMoney(g.totalAnnualDividendOriginal, 'USD')})
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right font-semibold">
                      {g.portfolioYield.toFixed(2)}%
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span className="text-xs text-indigo-600 font-semibold inline-flex items-center gap-0.5">
                        이동 <ArrowRight className="w-3 h-3" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2-1. 증권사별 합산 요약 */}
      {scopedBrokerSummaries.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900">
              증권사별 자산 · 배당 요약 ({activeOwnerLabel})
            </h3>
            <span className="text-xs text-slate-500">원화 환산 합산 기준</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {scopedBrokerSummaries.map((b) => (
              <div
                key={b.broker}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 text-sm">{b.broker}</span>
                  <span className="text-[11px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                    계좌 {b.accountCount}개 · {b.itemCount}종목
                  </span>
                </div>
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-xs text-slate-500">연 예상 배당금</span>
                  <span className="text-base font-bold text-indigo-700">
                    {formatMoney(b.totalAnnualDividendKrw, 'KRW')}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs text-slate-600">
                  <span>총 투자금</span>
                  <span className="font-semibold">
                    {formatMoney(b.totalInvestmentKrw, 'KRW')} ({b.portfolioYield.toFixed(2)}%)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. 통합 월별 배당 캘린더 (원화 환산 스택 바) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-slate-900 text-base">
              통합 월별 배당 캘린더 (원화 환산 합산 · {afterTax ? '세후' : '세전'})
            </h3>
          </div>

          {data.availableYears && data.availableYears.length > 0 && (
            <div className="inline-flex p-1 bg-slate-100 rounded-xl text-xs font-semibold gap-1">
              {data.availableYears.map((yr) => (
                <button
                  key={yr}
                  onClick={() => setSelectedYear(yr)}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    selectedYear === yr
                      ? 'bg-indigo-600 text-white shadow-sm font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between bg-indigo-50/70 border border-indigo-100 rounded-xl px-4 py-2.5 mb-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-indigo-900">
              {selectedYear} 전체 합산 배당금:
            </span>
            <span className="font-extrabold text-indigo-700 text-sm">
              {formatMoney(selectedYearTotal, 'KRW')}
            </span>
            <span className="text-indigo-500 text-[11px]">
              (월평균 약 {formatMoney(selectedYearTotal / 12, 'KRW')})
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            적용 환율: 1 USD = {data.exchangeRate.toLocaleString()}원
          </span>
        </div>

        {/* 통합 월별 배당 캘린더 포함 계좌 선택 바 */}
        <div className="mb-4 bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600 text-xs font-semibold">
              캘린더 포함 계좌 선택 ({activeGroupIdSet.size} / {scopedGroups.length}개)
            </span>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setIncludedGroupIds(scopedGroups.map((g) => g.id))}
                className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-indigo-700 hover:border-indigo-300 transition-colors"
              >
                전체 선택
              </button>
              <button
                type="button"
                onClick={() => setIncludedGroupIds([])}
                className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-slate-900 transition-colors"
              >
                전체 해제
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            {scopedGroups.map((g, idx) => {
              const isChecked = activeGroupIdSet.has(g.id);
              const color = GROUP_COLORS[idx % GROUP_COLORS.length];
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleToggleCalendarGroup(g.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all ${
                    isChecked
                      ? 'bg-white border-indigo-300 text-slate-800 shadow-xs'
                      : 'bg-slate-100/80 border-slate-200 text-slate-400 opacity-70 hover:opacity-100'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    readOnly
                    className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 pointer-events-none"
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: isChecked ? color : '#cbd5e1' }}
                  ></span>
                  <span className="font-semibold">
                    {g.market === 'US' ? '🇺🇸' : '🇰🇷'}{' '}
                    {normalizeBrokerName(g.broker) !== '미지정' ? `${g.broker} · ` : ''}
                    {g.name}
                  </span>
                  {g.accountType && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded border ${
                        isChecked
                          ? getAccountTypeBadgeClass(g.accountType)
                          : 'bg-slate-100 text-slate-400 border-slate-200'
                      }`}
                    >
                      {getAccountTypeLabel(g.accountType)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="month" stroke="#94a3b8" tick={{ fontSize: 12 }} />
              <YAxis
                stroke="#94a3b8"
                tickFormatter={(v) => formatCompactAxis(v, 'KRW')}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    const totalDiv = payload.reduce((acc, p) => acc + (Number(p.value) || 0), 0);
                    return (
                      <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-2xl text-xs space-y-2 min-w-[220px] border border-slate-800">
                        <div className="flex items-center justify-between border-b border-slate-700/80 pb-1.5">
                          <span className="font-bold text-slate-100 text-sm">
                            {selectedYear} {label} 합계
                          </span>
                          <span className="font-extrabold text-emerald-400 text-sm">
                            {formatMoney(totalDiv, 'KRW')}
                          </span>
                        </div>
                        <div className="space-y-1.5 pt-0.5">
                          {payload
                            .filter((p) => Number(p.value) > 0)
                            .map((p, pIdx) => {
                              const val = Number(p.value);
                              const ratio = totalDiv > 0 ? ((val / totalDiv) * 100).toFixed(1) : '0';
                              return (
                                <div key={pIdx} className="flex items-center justify-between gap-3 text-slate-300">
                                  <div className="flex items-center gap-1.5 truncate max-w-[130px]">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                      style={{ backgroundColor: p.color }}
                                    ></span>
                                    <span className="truncate">{p.name}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 font-mono">
                                    <span className="text-white font-semibold">
                                      {formatMoney(val, 'KRW')}
                                    </span>
                                    <span className="text-slate-400 text-[10px]">({ratio}%)</span>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              {scopedGroups.map((g, idx) => {
                if (!activeGroupIdSet.has(g.id)) return null;
                const displayName =
                  normalizeBrokerName(g.broker) !== '미지정' ? `${g.broker} · ${g.name}` : g.name;
                return (
                  <Bar
                    key={g.id}
                    dataKey={g.id}
                    name={displayName}
                    stackId="overview"
                    fill={GROUP_COLORS[idx % GROUP_COLORS.length]}
                    maxBarSize={38}
                  />
                );
              })}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
