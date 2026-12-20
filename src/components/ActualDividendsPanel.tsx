import React, { useEffect, useState, useCallback } from 'react';
import {
  RefreshCw,
  Coins,
  Calendar,
  Clock,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Wallet,
  PieChart as PieChartIcon
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell
} from 'recharts';
import { formatMoney } from '../utils/format';

interface MonthlyDivItem {
  month: string;
  monthLabel: string;
  grossKrw: number;
  netKrw: number;
  taxKrw: number;
  usdGross: number;
  usdNet: number;
  usdTax: number;
  count: number;
}

interface StockDivSummary {
  code: string;
  name: string;
  currency: string;
  grossKrw: number;
  netKrw: number;
  taxKrw: number;
  grossForeign: number;
  netForeign: number;
  taxForeign: number;
  count: number;
  weight: number;
}

interface ActualDividendRow {
  id: string;
  date: string;
  month: string;
  code: string;
  isin: string;
  name: string;
  smryNm: string;
  currency: string;
  grossAmount: number;
  netAmount: number;
  taxAmount: number;
  grossKrw: number;
  netKrw: number;
  taxKrw: number;
  fxRate: number;
  brokerName: string;
  profileLabel: string;
}

interface ActualDividendsResponse {
  year: string;
  exchangeRate: number;
  updatedAt: string | null;
  availableYears: string[];
  summary: {
    totalGrossKrw: number;
    totalNetKrw: number;
    totalTaxKrw: number;
    totalKrwOnlyNet: number;
    totalUsdGross: number;
    totalUsdNet: number;
    totalUsdTax: number;
    effectiveTaxRate: number;
    payoutCount: number;
    activeMonths: number;
    monthlyAverageNetKrw: number;
    monthlyAverageNetUsd: number;
  };
  monthly: MonthlyDivItem[];
  byStock: StockDivSummary[];
  accounts: {
    accountKey: string;
    broker: string;
    brokerName: string;
    profileId: string;
    profileLabel: string;
    market: string;
    syncedFromDate: string | null;
    lastSyncedDate: string | null;
    lastSyncedAt: string | null;
    lastSyncMode: string | null;
    storedCount: number;
  }[];
  dividends: ActualDividendRow[];
  syncReport?: {
    totalAdded: number;
    totalUpdated: number;
    results: {
      profileLabel: string;
      ok: boolean;
      queryStart: string;
      queryEnd: string;
      addedCount?: number;
      error?: string;
    }[];
  };
}

interface ActualDividendsPanelProps {
  accountKey: string;
  accountTitle: string;
  brokerBadge: string;
  market: 'KR' | 'US';
  onSelectStock: (code: string) => void;
  refreshKey?: number;
}

function formatYmd(ymd?: string | null): string {
  if (!ymd) return '-';
  const clean = String(ymd).replace(/[^0-9]/g, '');
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}.${clean.slice(4, 6)}.${clean.slice(6, 8)}`;
  }
  return ymd;
}

function formatIsoTime(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export const ActualDividendsPanel: React.FC<ActualDividendsPanelProps> = ({
  accountKey,
  accountTitle,
  brokerBadge,
  market,
  onSelectStock,
  refreshKey = 0
}) => {
  const currentYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');

  const [data, setData] = useState<ActualDividendsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingMode, setSyncingMode] = useState<'incremental' | 'full' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isUsAccount = market === 'US';

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        accountKey,
        year: selectedYear
      });
      const res = await fetch(`/api/dividends/actual?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '실제 수령 배당금 조회 실패');
      setData(json);
    } catch (err: any) {
      setError(err.message || '실제 수령 배당금 조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [accountKey, selectedYear]);

  useEffect(() => {
    setSelectedMonth('ALL');
    setSyncNotice(null);
  }, [accountKey]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary, refreshKey]);

  const handleSync = async (mode: 'incremental' | 'full') => {
    setSyncingMode(mode);
    setError(null);
    setSyncNotice(null);
    try {
      const startYear = selectedYear === 'ALL' ? currentYear : selectedYear;
      const res = await fetch('/api/dividends/actual/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountKey,
          mode,
          ...(mode === 'full'
            ? { autoDiscoverYears: true }
            : { startDate: `${startYear}0101` }),
          year: selectedYear
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '배당 입금 내역 동기화 실패');
      setData(json);

      const rep = json.syncReport;
      if (rep) {
        const r0 = rep.results?.[0];
        const modeLabel = mode === 'incremental' ? '증분 동기화' : '전체 연도 재동기화';
        if (r0 && !r0.ok) {
          setError(r0.error || '배당 내역 조회 실패');
        } else {
          setSyncNotice(
            `${modeLabel} 완료 — 신규 ${rep.totalAdded}건 추가, 기존 ${rep.totalUpdated}건 갱신${
              r0 ? ` (${formatYmd(r0.queryStart)} ~ ${formatYmd(r0.queryEnd)})` : ''
            }`
          );
        }
      }
    } catch (err: any) {
      setError(err.message || '배당 입금 내역 동기화 중 오류가 발생했습니다.');
    } finally {
      setSyncingMode(null);
    }
  };

  const filteredDividends = (data?.dividends || []).filter(
    (d) => selectedMonth === 'ALL' || d.month === selectedMonth
  );
  const summary = data?.summary;
  const accountState = data?.accounts?.[0];

  return (
    <div className="space-y-6">
      {/* 1. 상단 컨트롤 & 동기화 바 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Coins className="w-5 h-5 text-amber-500" />
              <h2 className="text-lg font-bold text-slate-900">
                {accountTitle} · 실제 수령 배당금
              </h2>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold border border-amber-200">
                {brokerBadge}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              증권사 거래내역에서 실제 입금된 배당·분배금(세전 · 원천징수 세금 · 세후 실수령액)을 로컬 원장에 저장해 집계합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSync('incremental')}
              disabled={syncingMode !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm disabled:opacity-50 transition-colors"
              title="마지막 동기화 이후 추가된 신규 배당 입금 내역만 조회합니다"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingMode === 'incremental' ? 'animate-spin' : ''}`}
              />
              {syncingMode === 'incremental' ? '신규 배당 동기화 중...' : '신규 배당만 동기화 (증분)'}
            </button>
            <button
              type="button"
              onClick={() => handleSync('full')}
              disabled={syncingMode !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold disabled:opacity-50 transition-colors"
              title="최근 연도부터 과거 연도까지 배당 내역이 존재하는 모든 연도를 순차적으로 자동 조회합니다"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 ${syncingMode === 'full' ? 'animate-spin' : ''}`}
              />
              {syncingMode === 'full' ? '전체 연도 조회 중...' : '전체 연도 재동기화'}
            </button>
          </div>
        </div>

        {/* 연도 필터 & 동기화 상태 */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1 inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              연도:
            </span>
            {(data?.availableYears || [currentYear]).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setSelectedYear(yr);
                  setSelectedMonth('ALL');
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  selectedYear === yr
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {yr}년
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSelectedYear('ALL');
                setSelectedMonth('ALL');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                selectedYear === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              전체
            </button>
          </div>

          {accountState && (
            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                누적 <strong>{accountState.storedCount}건</strong> · 기준일{' '}
                {formatYmd(accountState.lastSyncedDate)}
              </span>
              {accountState.lastSyncedAt && (
                <span className="text-slate-400">
                  ({formatIsoTime(accountState.lastSyncedAt)})
                </span>
              )}
            </div>
          )}
        </div>

        {syncNotice && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{syncNotice}</span>
          </div>
        )}
        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* 2. 핵심 요약 카드 4종 */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-amber-50/70 rounded-2xl p-5 border border-amber-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-900 mb-1">
              <span>{selectedYear === 'ALL' ? '전체' : `${selectedYear}년`} 실제 수령 (세후)</span>
              <Wallet className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-extrabold text-amber-700">
              {isUsAccount
                ? `$${summary.totalUsdNet.toLocaleString()}`
                : formatMoney(summary.totalNetKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-amber-800/80 mt-1.5 space-y-0.5">
              {isUsAccount ? (
                <div>원화 환산 약 {formatMoney(summary.totalNetKrw, 'KRW')}</div>
              ) : (
                <>
                  <div>🇰🇷 원화 {formatMoney(summary.totalKrwOnlyNet, 'KRW')}</div>
                  {summary.totalUsdNet > 0 && (
                    <div>🇺🇸 외화 ${summary.totalUsdNet.toLocaleString()}</div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
              <span>세전 배당금 합계</span>
              <Coins className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {isUsAccount
                ? `$${summary.totalUsdGross.toLocaleString()}`
                : formatMoney(summary.totalGrossKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5">
              {isUsAccount
                ? `원화 환산 약 ${formatMoney(summary.totalGrossKrw, 'KRW')}`
                : '원천징수 차감 전 총 배당금'}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
              <span>원천징수 세금</span>
              <Receipt className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-extrabold text-rose-600">
              {isUsAccount
                ? `$${summary.totalUsdTax.toLocaleString()}`
                : formatMoney(summary.totalTaxKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5">
              실효 세율 <strong>{summary.effectiveTaxRate.toFixed(1)}%</strong>{' '}
              {isUsAccount ? '(미국 현지 원천징수)' : '(소득세+주민세)'}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
              <span>월평균 실수령액</span>
              <Calendar className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-indigo-700">
              {isUsAccount
                ? `$${summary.monthlyAverageNetUsd.toLocaleString()}`
                : formatMoney(summary.monthlyAverageNetKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5">
              총 <strong>{summary.payoutCount}회</strong> 입금 · {summary.activeMonths}개월 수령
            </div>
          </div>
        </div>
      )}

      {/* 3. 월별 실제 수령 배당금 차트 + 종목별 비중 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                월별 실제 수령 배당금 (세후{isUsAccount ? ' · USD' : ' · KRW'})
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                막대를 클릭하면 해당 월의 실제 입금 내역만 필터링됩니다.
              </p>
            </div>
            {selectedMonth !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedMonth('ALL')}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                전체 월 보기
              </button>
            )}
          </div>

          {loading && !data ? (
            <div className="py-16 text-center text-sm text-slate-400">
              저장된 배당 입금 내역을 불러오는 중...
            </div>
          ) : !data || data.accounts.length === 0 ? (
            <div className="py-12 text-center space-y-3 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <Coins className="w-8 h-8 text-amber-300 mx-auto" />
              <div className="text-sm font-bold text-slate-700">
                아직 동기화된 배당 입금 내역이 없습니다.
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                우측 상단의 <strong>전체 연도 재동기화</strong> 또는 <strong>신규 배당만 동기화</strong>를 누르면 증권사 거래내역에서 실제 입금된 배당금을 가져와 저장합니다.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.monthly}
                  margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(v) =>
                      isUsAccount
                        ? `$${v}`
                        : v >= 10000
                          ? `${Math.round(v / 10000).toLocaleString()}만`
                          : v.toLocaleString()
                    }
                  />
                  <Tooltip
                    formatter={(value: any) => [
                      isUsAccount
                        ? `$${Number(value).toLocaleString()}`
                        : formatMoney(Number(value), 'KRW'),
                      '세후 실수령'
                    ]}
                    labelFormatter={(label, payload) => {
                      const row = payload?.[0]?.payload as MonthlyDivItem | undefined;
                      if (!row) return String(label);
                      return isUsAccount
                        ? `${row.month} (${row.count}건 · 세전 $${row.usdGross.toLocaleString()} / 세금 $${row.usdTax.toLocaleString()})`
                        : `${row.month} (${row.count}건 · 세전 ${formatMoney(
                            row.grossKrw,
                            'KRW'
                          )} / 세금 ${formatMoney(row.taxKrw, 'KRW')})`;
                    }}
                  />
                  <Bar
                    dataKey={isUsAccount ? 'usdNet' : 'netKrw'}
                    radius={[6, 6, 0, 0]}
                    cursor="pointer"
                    onClick={(entry: any) => {
                      if (entry?.month) {
                        setSelectedMonth((prev) => (prev === entry.month ? 'ALL' : entry.month));
                      }
                    }}
                  >
                    {data.monthly.map((entry) => (
                      <Cell
                        key={entry.month}
                        fill={selectedMonth === entry.month ? '#d97706' : '#f59e0b'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {data && data.monthly.some((m) => m.count > 0) && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedMonth('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  selectedMonth === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                전체 ({data.dividends.length}건)
              </button>
              {data.monthly
                .filter((m) => m.count > 0)
                .map((m) => (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() =>
                      setSelectedMonth((prev) => (prev === m.month ? 'ALL' : m.month))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      selectedMonth === m.month
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {m.monthLabel} (
                    {isUsAccount
                      ? `$${m.usdNet.toLocaleString()}`
                      : formatMoney(m.netKrw, 'KRW')}
                    )
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* 종목별 실수령 배당금 요약 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              <PieChartIcon className="w-4 h-4 text-amber-500" />
              종목별 실수령 배당
            </h3>
            <span className="text-[11px] text-slate-400">세후 기준</span>
          </div>

          {!data || data.byStock.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              수령 내역이 없습니다.
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {data.byStock.map((s) => (
                <div key={`${s.code}:${s.currency}`} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectStock(s.code)}
                      className="font-bold text-slate-800 hover:text-amber-600 truncate text-left"
                    >
                      {s.name}
                      <span className="text-[10px] text-slate-400 font-normal ml-1">
                        ({s.count}회)
                      </span>
                    </button>
                    <div className="text-right shrink-0">
                      <span className="font-bold text-slate-900">
                        {s.currency !== 'KRW'
                          ? `$${s.netForeign.toLocaleString()}`
                          : formatMoney(s.netKrw, 'KRW')}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-1">
                        ({s.weight.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full"
                      style={{ width: `${Math.min(100, s.weight)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400">
                    {s.currency !== 'KRW' ? (
                      <>
                        <span>
                          세전 ${s.grossForeign.toLocaleString()} · 세금 ${s.taxForeign.toLocaleString()}
                        </span>
                        <span>≈ {formatMoney(s.netKrw, 'KRW')}</span>
                      </>
                    ) : (
                      <span>
                        세전 {formatMoney(s.grossKrw, 'KRW')} · 세금 {formatMoney(s.taxKrw, 'KRW')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. 실제 배당 입금 상세 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          실제 배당금 입금 상세 내역
          <span className="text-xs font-semibold text-slate-400 ml-2">
            ({filteredDividends.length}건)
          </span>
        </h3>

        {filteredDividends.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            선택한 기간에 해당하는 배당 입금 내역이 없습니다.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2.5 px-2 font-semibold">입금일</th>
                  <th className="py-2.5 px-2 font-semibold">종목</th>
                  <th className="py-2.5 px-2 font-semibold">적요</th>
                  <th className="py-2.5 px-2 font-semibold text-right">세전 배당금</th>
                  <th className="py-2.5 px-2 font-semibold text-right">원천징수 세금</th>
                  <th className="py-2.5 px-2 font-semibold text-right">세후 실수령액</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDividends.map((d) => {
                  const isForeign = d.currency !== 'KRW';
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap font-medium">
                        {formatYmd(d.date)}
                      </td>
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectStock(d.code)}
                          className="font-bold text-slate-800 hover:text-amber-600 text-left"
                        >
                          {d.name}
                          <span className="text-[10px] text-slate-400 font-normal ml-1">
                            ({d.code})
                          </span>
                        </button>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold text-[11px]">
                          <span>{isForeign ? '🇺🇸' : '🇰🇷'}</span>
                          <span>{d.smryNm}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right text-slate-600 whitespace-nowrap">
                        {isForeign
                          ? `$${d.grossAmount.toLocaleString()}`
                          : formatMoney(d.grossKrw, 'KRW')}
                      </td>
                      <td className="py-2.5 px-2 text-right text-rose-500 whitespace-nowrap">
                        {isForeign
                          ? d.taxAmount > 0
                            ? `-$${d.taxAmount.toLocaleString()}`
                            : '$0'
                          : d.taxKrw > 0
                            ? `-${formatMoney(d.taxKrw, 'KRW')}`
                            : '0원'}
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="font-extrabold text-emerald-700">
                          {isForeign
                            ? `$${d.netAmount.toLocaleString()}`
                            : formatMoney(d.netKrw, 'KRW')}
                        </div>
                        {isForeign && (
                          <div className="text-[10px] text-slate-400">
                            ≈ {formatMoney(d.netKrw, 'KRW')}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
