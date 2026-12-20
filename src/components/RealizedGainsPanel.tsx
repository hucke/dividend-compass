import React, { useEffect, useState, useCallback } from 'react';
import {
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Database,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  RotateCcw,
  Coins,
  Receipt,
  Pencil,
  X
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell
} from 'recharts';
import { formatMoney } from '../utils/format';

interface MonthlyItem {
  month: string;
  monthLabel: string;
  realizedGainKrw: number;
  krGainKrw: number;
  usGainKrw: number;
  usGainUsd: number;
  sellAmountKrw: number;
  feeKrw: number;
  sellCount: number;
  winCount: number;
  lossCount: number;
}

interface AccountSyncState {
  accountKey: string;
  broker: string;
  brokerName: string;
  profileId: string;
  profileLabel: string;
  accountNames: string[];
  market: 'KR' | 'US';
  currency: 'KRW' | 'USD';
  ownerKey: string;
  ownerLabel: string;
  syncedFromDate: string | null;
  lastSyncedDate: string | null;
  lastSyncedAt: string | null;
  lastSyncMode: string | null;
  lastAddedCount: number;
  storedTradeCount: number;
}

interface RealizedTrade {
  id: string;
  accountKey?: string;
  date: string;
  month: string;
  brokerName: string;
  profileLabel: string;
  ownerLabel: string;
  market: 'KR' | 'US';
  currency: 'KRW' | 'USD';
  code: string;
  name: string;
  quantity: number;
  sellPrice: number;
  costBasis: number;
  sellAmountKrw: number;
  sellAmountUsd: number;
  feeKrw: number;
  feeUsd: number;
  fxRate?: number;
  realizedGainKrw: number;
  realizedGainUsd: number;
  calcSource: string;
  manualEdited?: boolean;
  manualNote?: string;
}

interface SyncAccountResult {
  accountKey: string;
  profileLabel: string;
  market: 'KR' | 'US';
  ok: boolean;
  mode: string;
  queryStart: string;
  queryEnd: string;
  fetchedCount?: number;
  addedCount?: number;
  updatedCount?: number;
  storedTotalCount?: number;
  error?: string;
}

interface RealizedSummaryResponse {
  year: string;
  exchangeRate: number;
  updatedAt: string | null;
  availableYears: string[];
  summary: {
    totalRealizedGainKrw: number;
    krRealizedGainKrw: number;
    usRealizedGainKrw: number;
    usRealizedGainUsd: number;
    totalSellAmountKrw: number;
    totalFeeKrw: number;
    totalSellCount: number;
    winCount: number;
    lossCount: number;
    winRate: number;
  };
  monthly: MonthlyItem[];
  accounts: AccountSyncState[];
  trades: RealizedTrade[];
  syncReport?: {
    syncedAt: string;
    mode: string;
    totalFetched: number;
    totalAdded: number;
    totalUpdated: number;
    results: SyncAccountResult[];
  };
}

interface RealizedGainsPanelProps {
  effectiveOwnerKey: string;
  activeOwnerLabel: string;
  onSelectStock: (code: string) => void;
  accountKey?: string;
  accountTitle?: string;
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
    const d = new Date(iso);
    return d.toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export const RealizedGainsPanel: React.FC<RealizedGainsPanelProps> = ({
  effectiveOwnerKey,
  activeOwnerLabel,
  onSelectStock,
  accountKey,
  accountTitle,
  refreshKey = 0
}) => {
  const currentYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [marketFilter, setMarketFilter] = useState<'ALL' | 'KR' | 'US'>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');

  const [data, setData] = useState<RealizedSummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingMode, setSyncingMode] = useState<'incremental' | 'full' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // 수동 보정 모달 상태
  const [editingTrade, setEditingTrade] = useState<RealizedTrade | null>(null);
  const [overrideMode, setOverrideMode] = useState<'cost' | 'gain'>('cost');
  const [costInput, setCostInput] = useState<string>('');
  const [gainInput, setGainInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [applySameMonthStock, setApplySameMonthStock] = useState<boolean>(false);
  const [savingOverride, setSavingOverride] = useState<boolean>(false);

  const openEditModal = (t: RealizedTrade) => {
    setEditingTrade(t);
    setOverrideMode('cost');
    setCostInput(t.costBasis > 0 ? String(t.costBasis) : '');
    setGainInput(
      t.currency === 'USD' ? String(t.realizedGainUsd) : String(t.realizedGainKrw)
    );
    setNoteInput(t.manualNote || '');
    setApplySameMonthStock(false);
  };

  const handleSaveOverride = async (reset = false) => {
    if (!editingTrade) return;
    setSavingOverride(true);
    setError(null);
    setSyncNotice(null);
    try {
      const payload: Record<string, any> = {
        accountKey: editingTrade.accountKey,
        ...(accountKey ? { filterAccountKey: accountKey } : {}),
        tradeId: editingTrade.id,
        applyToSameMonthStock: overrideMode === 'cost' ? applySameMonthStock : false,
        reset,
        manualNote: noteInput,
        year: selectedYear,
        market: accountKey ? 'ALL' : marketFilter,
        ownerKey: accountKey ? 'ALL' : effectiveOwnerKey || 'ALL'
      };
      if (!reset) {
        if (overrideMode === 'cost') {
          const parsed = Number(costInput);
          if (!Number.isFinite(parsed) || parsed <= 0) {
            throw new Error('유효한 매입평단가(0보다 큰 숫자)를 입력해 주세요.');
          }
          payload.manualCostBasis = parsed;
        } else {
          const parsed = Number(gainInput);
          if (!Number.isFinite(parsed)) {
            throw new Error('유효한 확정 실현손익 숫자를 입력해 주세요.');
          }
          if (editingTrade.currency === 'USD') {
            payload.manualGainUsd = parsed;
          } else {
            payload.manualGainKrw = parsed;
          }
        }
      }

      const res = await fetch('/api/trades/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '보정 저장 실패');
      setData(json);
      const cnt = json.overrideResult?.updatedCount || 1;
      setSyncNotice(
        reset
          ? `${editingTrade.name} (${editingTrade.month}) 보정을 초기화했습니다. (${cnt}건)`
          : `${editingTrade.name} (${editingTrade.month}) 수동 보정을 저장했습니다. (${cnt}건, 이후 동기화 시에도 유지됨)`
      );
      setEditingTrade(null);
    } catch (err: any) {
      setError(err.message || '보정 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingOverride(false);
    }
  };

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        year: selectedYear,
        market: accountKey ? 'ALL' : marketFilter,
        ownerKey: accountKey ? 'ALL' : effectiveOwnerKey || 'ALL'
      });
      if (accountKey) {
        params.set('accountKey', accountKey);
      }
      const res = await fetch(`/api/trades/monthly?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '월별 실현수익 조회 실패');
      setData(json);
    } catch (err: any) {
      setError(err.message || '월별 실현수익 조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [selectedYear, marketFilter, effectiveOwnerKey, accountKey]);

  useEffect(() => {
    setSelectedMonth('ALL');
    setSyncNotice(null);
    setEditingTrade(null);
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
      const res = await fetch('/api/trades/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ...(mode === 'full'
            ? { autoDiscoverYears: true }
            : { startDate: `${startYear}0101` }),
          year: selectedYear,
          market: accountKey ? 'ALL' : marketFilter,
          ownerKey: accountKey ? 'ALL' : effectiveOwnerKey || 'ALL',
          ...(accountKey ? { accountKey } : {})
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '거래내역 동기화 실패');
      setData(json);

      const rep = json.syncReport;
      if (rep) {
        const okResults = (rep.results || []).filter((r: SyncAccountResult) => r.ok);
        const failResults = (rep.results || []).filter((r: SyncAccountResult) => !r.ok);
        const modeLabel = mode === 'incremental' ? '증분 동기화' : '전체 재동기화';
        const rangeSummary = okResults
          .map(
            (r: SyncAccountResult) =>
              `${r.profileLabel}(${r.market}): ${formatYmd(r.queryStart)}~${formatYmd(r.queryEnd)} (+${r.addedCount || 0}건)`
          )
          .join(' · ');
        const failNote =
          failResults.length > 0
            ? ` | 실패 ${failResults.length}건 (${failResults
                .map((f: SyncAccountResult) => `${f.profileLabel}(${f.market}): ${f.error}`)
                .join(', ')})`
            : '';
        setSyncNotice(
          `${modeLabel} 완료 — 신규 ${rep.totalAdded}건 추가, 기존 ${rep.totalUpdated}건 갱신${
            rangeSummary ? ` [${rangeSummary}]` : ''
          }${failNote}`
        );
      }
    } catch (err: any) {
      setError(err.message || '거래내역 동기화 중 오류가 발생했습니다.');
    } finally {
      setSyncingMode(null);
    }
  };

  const canSync = Boolean(accountKey);
  const filteredTrades = (data?.trades || []).filter(
    (t) => selectedMonth === 'ALL' || t.month === selectedMonth
  );

  const summary = data?.summary;
  const totalGain = summary?.totalRealizedGainKrw || 0;
  const isTotalPositive = totalGain >= 0;

  return (
    <div className="space-y-6">
      {/* 1. 상단 컨트롤 & 증분 동기화 바 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Database className="w-5 h-5 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">
                {accountTitle ? `${accountTitle} · 거래내역 & 실현 수익` : '월별 거래내역 · 실현 수익'}
              </h2>
              {!accountTitle && activeOwnerLabel && activeOwnerLabel !== '전체' && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                  {activeOwnerLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {canSync
                ? 'Open API 연동 계좌의 거래내역을 로컬 원장에 저장합니다. 증분 동기화 시 이전 동기화일 기준 3일 안전 버퍼 이후의 신규 체결만 가져와 중복 없이 병합합니다.'
                : "저장된 거래내역 원장을 기준으로 월별 실현수익을 통합 집계합니다. OpenAPI 거래내역 동기화는 [계좌 관리] 각 계좌의 '거래내역 · 실현손익' 탭에서 진행할 수 있습니다."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canSync ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSync('incremental')}
                  disabled={syncingMode !== null}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 transition-colors"
                  title="마지막 동기화 시점 이후 추가된 신규 거래내역만 조회하여 저장합니다"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingMode === 'incremental' ? 'animate-spin' : ''}`}
                  />
                  {syncingMode === 'incremental' ? '신규 내역 동기화 중...' : '신규 내역만 동기화 (증분)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSync('full')}
                  disabled={syncingMode !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold disabled:opacity-50 transition-colors"
                  title="최근 연도부터 과거 연도까지 거래내역이 존재하는 모든 연도를 순차적으로 자동 조회합니다"
                >
                  <RotateCcw
                    className={`w-3.5 h-3.5 ${syncingMode === 'full' ? 'animate-spin' : ''}`}
                  />
                  {syncingMode === 'full' ? '전체 재동기화 중...' : '전체 재동기화'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={fetchSummary}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold disabled:opacity-50 transition-colors"
                title="저장된 거래내역 원장을 다시 불러옵니다"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                새로고침
              </button>
            )}
          </div>
        </div>

        {/* 연도 · 시장 필터 */}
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

            {!accountKey && (
              <>
                <span className="text-slate-300 mx-1">|</span>
                <span className="text-[11px] font-semibold text-slate-500 mr-0.5">시장:</span>
                {(['ALL', 'KR', 'US'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMarketFilter(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      marketFilter === m
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {m === 'ALL' ? '전체' : m === 'KR' ? '🇰🇷 국내' : '🇺🇸 미국'}
                  </button>
                ))}
              </>
            )}
          </div>

          {data?.updatedAt && (
            <div className="text-[11px] text-slate-400 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              원장 최종 저장: {formatIsoTime(data.updatedAt)}
            </div>
          )}
        </div>

        {/* 동기화 결과 / 오류 알림 */}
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

        {/* 계좌별 증분 동기화 상태 뱃지 */}
        {data && data.accounts.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {data.accounts.map((acc) => (
              <div
                key={acc.accountKey}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px]"
              >
                <span className="font-bold text-slate-800">
                  {acc.market === 'US' ? '🇺🇸' : '🇰🇷'} {acc.brokerName} · {acc.profileLabel}
                </span>
                <span className="text-slate-400">|</span>
                <span className="text-slate-600">
                  누적 <strong>{acc.storedTradeCount}건</strong>
                </span>
                <span className="text-slate-400">|</span>
                <span className="text-slate-500">
                  기준일 {formatYmd(acc.lastSyncedDate)}
                </span>
                {acc.lastSyncMode && (
                  <span
                    className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                      acc.lastSyncMode === 'incremental'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {acc.lastSyncMode === 'incremental' ? '증분' : '전체'}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. 핵심 실현수익 요약 카드 4종 */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div
            className={`rounded-2xl p-5 border shadow-sm ${
              isTotalPositive
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-rose-50/70 border-rose-200'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-1">
              <span>{selectedYear === 'ALL' ? '전체' : `${selectedYear}년`} 총 실현수익</span>
              {isTotalPositive ? (
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              ) : (
                <TrendingDown className="w-4 h-4 text-rose-600" />
              )}
            </div>
            <div
              className={`text-2xl font-extrabold ${
                isTotalPositive ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {totalGain > 0 ? '+' : ''}
              {formatMoney(totalGain, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-600 mt-1.5 space-y-0.5">
              <div>
                🇰🇷 국내 {summary.krRealizedGainKrw >= 0 ? '+' : ''}
                {formatMoney(summary.krRealizedGainKrw, 'KRW')}
              </div>
              <div>
                🇺🇸 미국 {summary.usRealizedGainKrw >= 0 ? '+' : ''}
                {formatMoney(summary.usRealizedGainKrw, 'KRW')} ({summary.usRealizedGainUsd >= 0 ? '+' : ''}
                ${summary.usRealizedGainUsd.toLocaleString()})
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
              <span>총 매도 금액</span>
              <Coins className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {formatMoney(summary.totalSellAmountKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5">
              매도 체결 총 <strong>{summary.totalSellCount}건</strong>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
              <span>매도 승률</span>
              <CheckCircle2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-indigo-700">
              {summary.winRate.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5">
              익절 <strong className="text-emerald-600">{summary.winCount}건</strong> · 손절{' '}
              <strong className="text-rose-600">{summary.lossCount}건</strong>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
              <span>누적 수수료 · 제세금</span>
              <Receipt className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {formatMoney(summary.totalFeeKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1.5">
              실현수익 계산에 반영됨
            </div>
          </div>
        </div>
      )}

      {/* 3. 월별 실현수익 차트 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">월별 실현수익 추이</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              막대를 클릭하거나 아래 월 버튼을 누르면 해당 월의 매도 상세 내역만 필터링됩니다.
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
            저장된 거래 원장을 불러오는 중...
          </div>
        ) : !data || data.accounts.length === 0 ? (
          <div className="py-12 text-center space-y-3 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <Database className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              아직 저장된 거래내역 원장이 없습니다.
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {canSync ? (
                <>
                  우측 상단의 <strong>신규 내역만 동기화 (증분)</strong> 버튼을 누르면 연결된 키움 · KB · 나무증권 OpenAPI 계좌의 거래내역을 가져와 저장하고, 다음부터는 추가된 내역만 증분 조회합니다.
                </>
              ) : (
                <>
                  <strong>[계좌 관리]</strong>에서 각 OpenAPI 연동 계좌(키움 · KB · 나무증권)의{' '}
                  <strong>거래내역 · 실현손익</strong> 탭을 열어 먼저 동기화하면 이곳에서 통합 실현수익을 확인할 수 있습니다.
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.monthly}
                margin={{ top: 12, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickFormatter={(v) =>
                    Math.abs(v) >= 10000
                      ? `${Math.round(v / 10000).toLocaleString()}만`
                      : v.toLocaleString()
                  }
                />
                <ReferenceLine y={0} stroke="#94a3b8" />
                <Tooltip
                  formatter={(value: any) => [
                    `${Number(value) > 0 ? '+' : ''}${formatMoney(Number(value), 'KRW')}`,
                    '실현수익'
                  ]}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload as MonthlyItem | undefined;
                    if (!row) return String(label);
                    return `${row.month} (매도 ${row.sellCount}건 · 국내 ${formatMoney(
                      row.krGainKrw,
                      'KRW'
                    )} / 미국 ${formatMoney(row.usGainKrw, 'KRW')})`;
                  }}
                />
                <Bar
                  dataKey="realizedGainKrw"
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
                      fill={
                        entry.realizedGainKrw >= 0
                          ? selectedMonth === entry.month
                            ? '#047857'
                            : '#10b981'
                          : selectedMonth === entry.month
                            ? '#be123c'
                            : '#f43f5e'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* 월별 요약 필터 버튼 */}
        {data && data.monthly.some((m) => m.sellCount > 0) && (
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
              전체 ({data.trades.length}건)
            </button>
            {data.monthly
              .filter((m) => m.sellCount > 0)
              .map((m) => (
                <button
                  key={m.month}
                  type="button"
                  onClick={() =>
                    setSelectedMonth((prev) => (prev === m.month ? 'ALL' : m.month))
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                    selectedMonth === m.month
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {m.monthLabel} ({m.sellCount}건 ·{' '}
                  {m.realizedGainKrw >= 0 ? '+' : ''}
                  {Math.round(m.realizedGainKrw / 10000).toLocaleString()}만)
                </button>
              ))}
          </div>
        )}
      </div>

      {/* 4. 상세 매도 · 실현손익 내역 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">
            매도 실현손익 상세 내역
            <span className="text-xs font-semibold text-slate-400 ml-2">
              ({filteredTrades.length}건)
            </span>
          </h3>
        </div>

        {filteredTrades.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            선택한 조건에 해당하는 매도 체결 내역이 없습니다.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2.5 px-2 font-semibold">매도일</th>
                  <th className="py-2.5 px-2 font-semibold">계좌</th>
                  <th className="py-2.5 px-2 font-semibold">종목</th>
                  <th className="py-2.5 px-2 font-semibold text-right">수량</th>
                  <th className="py-2.5 px-2 font-semibold text-right">매입단가</th>
                  <th className="py-2.5 px-2 font-semibold text-right">매도가</th>
                  <th className="py-2.5 px-2 font-semibold text-right">매도금액</th>
                  <th className="py-2.5 px-2 font-semibold text-right">실현손익</th>
                  <th className="py-2.5 px-2 font-semibold text-center">보정</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrades.map((t) => {
                  const pos = t.realizedGainKrw >= 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap font-medium">
                        {formatYmd(t.date)}
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          <span>{t.market === 'US' ? '🇺🇸' : '🇰🇷'}</span>
                          <span>{t.profileLabel}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectStock(t.code)}
                          className="font-bold text-slate-800 hover:text-indigo-600 text-left"
                        >
                          {t.name}
                          <span className="text-[10px] text-slate-400 font-normal ml-1">
                            ({t.code})
                          </span>
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-right font-semibold text-slate-700">
                        {t.quantity.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-2 text-right text-slate-500">
                        {t.costBasis > 0
                          ? t.currency === 'USD'
                            ? `$${t.costBasis.toLocaleString()}`
                            : `${Math.round(t.costBasis).toLocaleString()}원`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-2 text-right text-slate-700 font-medium">
                        {t.currency === 'USD'
                          ? `$${t.sellPrice.toLocaleString()}`
                          : `${Math.round(t.sellPrice).toLocaleString()}원`}
                      </td>
                      <td className="py-2.5 px-2 text-right text-slate-700">
                        <div>{formatMoney(t.sellAmountKrw, 'KRW')}</div>
                        {t.currency === 'USD' && (
                          <div className="text-[10px] text-slate-400">
                            ${t.sellAmountUsd.toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div
                          className={`font-extrabold ${
                            pos ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {pos ? '+' : ''}
                          {formatMoney(t.realizedGainKrw, 'KRW')}
                        </div>
                        {t.currency === 'USD' && (
                          <div className="text-[10px] text-slate-400">
                            {t.realizedGainUsd >= 0 ? '+' : ''}${t.realizedGainUsd.toLocaleString()}
                          </div>
                        )}
                        {t.manualEdited && (
                          <span
                            className="inline-block mt-0.5 text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold"
                            title={t.manualNote || '증권사 앱 기준 수동 보정됨'}
                          >
                            수동보정
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                            t.manualEdited
                              ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700'
                          }`}
                          title="매입평단가 또는 증권사 확정 실현손익 수동 보정"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>보정</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. 매입평단가 / 증권사 확정 실현손익 수동 보정 모달 */}
      {editingTrade && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  실현손익 수동 보정
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatYmd(editingTrade.date)} · {editingTrade.profileLabel} ·{' '}
                  <strong>
                    {editingTrade.name} ({editingTrade.code})
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTrade(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap justify-between gap-2">
              <span>
                매도수량: <strong>{editingTrade.quantity.toLocaleString()}주</strong>
              </span>
              <span>
                매도가:{' '}
                <strong>
                  {editingTrade.currency === 'USD'
                    ? `$${editingTrade.sellPrice.toLocaleString()}`
                    : `${Math.round(editingTrade.sellPrice).toLocaleString()}원`}
                </strong>
              </span>
              <span>
                수수료:{' '}
                <strong>
                  {editingTrade.currency === 'USD'
                    ? `$${editingTrade.feeUsd.toLocaleString()}`
                    : `${editingTrade.feeKrw.toLocaleString()}원`}
                </strong>
              </span>
            </div>

            {/* 보정 방식 선택 */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setOverrideMode('cost')}
                className={`py-1.5 rounded-lg transition-all ${
                  overrideMode === 'cost'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                매입평단가 보정
              </button>
              <button
                type="button"
                onClick={() => setOverrideMode('gain')}
                className={`py-1.5 rounded-lg transition-all ${
                  overrideMode === 'gain'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                확정 실현손익 직접 입력
              </button>
            </div>

            {overrideMode === 'cost' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    증권사 기준 매입평단가 ({editingTrade.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={costInput}
                    onChange={(e) => setCostInput(e.target.value)}
                    placeholder={
                      editingTrade.currency === 'USD' ? '예: 158.72' : '예: 75000'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    autoFocus
                  />
                  {Number(costInput) > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      예상 실현손익(이 건):{' '}
                      <strong>
                        {editingTrade.currency === 'USD'
                          ? `${
                              (editingTrade.sellPrice - Number(costInput)) * editingTrade.quantity -
                                editingTrade.feeUsd >=
                              0
                                ? '+'
                                : ''
                            }$${(
                              (editingTrade.sellPrice - Number(costInput)) * editingTrade.quantity -
                              editingTrade.feeUsd
                            ).toFixed(2)}`
                          : `${
                              (editingTrade.sellPrice - Number(costInput)) * editingTrade.quantity -
                                editingTrade.feeKrw >=
                              0
                                ? '+'
                                : ''
                            }${Math.round(
                              (editingTrade.sellPrice - Number(costInput)) * editingTrade.quantity -
                                editingTrade.feeKrw
                            ).toLocaleString()}원`}
                      </strong>
                    </p>
                  )}
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                  <input
                    type="checkbox"
                    checked={applySameMonthStock}
                    onChange={(e) => setApplySameMonthStock(e.target.checked)}
                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    <strong>
                      {editingTrade.month} · {editingTrade.code}
                    </strong>{' '}
                    매도 건 전체에 이 매입평단가를 일괄 적용
                  </span>
                </label>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  증권사 앱 확정 실현손익 ({editingTrade.currency})
                </label>
                <input
                  type="number"
                  step="any"
                  value={gainInput}
                  onChange={(e) => setGainInput(e.target.value)}
                  placeholder={
                    editingTrade.currency === 'USD' ? '예: -49.56 또는 38.95' : '예: -50000'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  autoFocus
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  손실인 경우 음수(-)로 입력하세요. 입력한 값이 해당 건의 확정 실현손익으로 영구 저장됩니다.
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                보정 메모 (선택)
              </label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="예: 영웅문S# 10월 실현손익 기준"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {editingTrade.manualEdited ? (
                <button
                  type="button"
                  onClick={() => handleSaveOverride(true)}
                  disabled={savingOverride}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                >
                  보정 초기화
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTrade(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveOverride(false)}
                  disabled={savingOverride}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                >
                  {savingOverride ? '저장 중...' : '보정 저장'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
