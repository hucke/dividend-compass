import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  TrendingUp,
  TrendingDown,
  Minus,
  Trash2,
  Pencil,
  Check,
  X,
  Clock,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  InvestmentOverviewHolding,
  InvestmentOverviewResult,
  InvestmentSnapshot,
} from '../types';
import { formatMoney, formatCompactAxis } from '../utils/format';
import { getFundOwnerKey } from '../utils/accounts';

interface InvestmentSnapshotCompareProps {
  currentData: InvestmentOverviewResult;
  snapshots: InvestmentSnapshot[];
  effectiveOwnerKey: string;
  activeOwnerLabel: string;
  onSelectStock: (code: string) => void;
  onSaveSnapshot: (label: string) => Promise<void>;
  onRenameSnapshot: (id: string, label: string) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
  savingSnapshot: boolean;
}

interface ScopedSnapshotMetrics {
  totalInvestmentKrw: number;
  totalCashKrw: number;
  totalAssetKrw: number;
  totalAnnualDividendKrw: number;
  krWeight: number;
  usWeight: number;
  exchangeRate: number;
  holdingsMap: Map<string, InvestmentOverviewHolding>;
}

type DiffStatus = 'NEW' | 'SOLD' | 'BUY_MORE' | 'SELL_PART' | 'HOLD';

interface HoldingDiffRow {
  key: string;
  code: string;
  name: string;
  market: 'KR' | 'US';
  currency: 'KRW' | 'USD';
  status: DiffStatus;
  beforeQty: number;
  afterQty: number;
  qtyDiff: number;
  beforePrice: number;
  afterPrice: number;
  priceChangePct: number | null;
  beforeValKrw: number;
  afterValKrw: number;
  valDiffKrw: number;
  beforeWeight: number;
  afterWeight: number;
  weightDiff: number;
}

function scopeDatasetByOwner(
  dataset: InvestmentOverviewResult,
  ownerKey: string
): ScopedSnapshotMetrics {
  const holdingsMap = new Map<string, InvestmentOverviewHolding>();

  if (ownerKey === 'ALL') {
    let totalAnnualDividendKrw = 0;
    for (const h of dataset.holdings || []) {
      totalAnnualDividendKrw += Number(h.annualDividendKrw || 0);
      holdingsMap.set(`${h.market}:${h.code}`, h);
    }
    const totalInv = Number(dataset.summary?.totalInvestmentKrw || 0);
    const totalCash = Number(dataset.summary?.totalCashKrw || 0);
    return {
      totalInvestmentKrw: totalInv,
      totalCashKrw: totalCash,
      totalAssetKrw: totalInv + totalCash,
      totalAnnualDividendKrw,
      krWeight: Number(dataset.summary?.krWeight || 0),
      usWeight: Number(dataset.summary?.usWeight || 0),
      exchangeRate: Number(dataset.exchangeRate || 1350),
      holdingsMap,
    };
  }

  let totalInvestmentKrw = 0;
  let krInvestmentKrw = 0;
  let usInvestmentKrw = 0;
  let totalAnnualDividendKrw = 0;
  const rawList: InvestmentOverviewHolding[] = [];

  for (const h of dataset.holdings || []) {
    const matched = (h.accounts || []).filter(
      (acc) => getFundOwnerKey(acc.ownerType, acc.ownerLabel) === ownerKey
    );
    if (matched.length === 0) continue;

    const qty = matched.reduce((s, a) => s + a.quantity, 0);
    const valKrw = matched.reduce((s, a) => s + a.valueKrw, 0);
    const valOriginal =
      h.totalQuantity > 0
        ? Number(((h.totalValueOriginal * qty) / h.totalQuantity).toFixed(h.market === 'US' ? 2 : 0))
        : 0;
    const annualDivKrw =
      h.totalQuantity > 0 ? Math.round((h.annualDividendKrw * qty) / h.totalQuantity) : 0;

    totalInvestmentKrw += valKrw;
    totalAnnualDividendKrw += annualDivKrw;
    if (h.market === 'US') {
      usInvestmentKrw += valKrw;
    } else {
      krInvestmentKrw += valKrw;
    }

    rawList.push({
      ...h,
      totalQuantity: qty,
      totalValueOriginal: valOriginal,
      totalValueKrw: valKrw,
      annualDividendKrw: annualDivKrw,
      accounts: matched,
    });
  }

  for (const h of rawList) {
    const weighted: InvestmentOverviewHolding = {
      ...h,
      weight:
        totalInvestmentKrw > 0
          ? Number(((h.totalValueKrw / totalInvestmentKrw) * 100).toFixed(2))
          : 0,
    };
    holdingsMap.set(`${h.market}:${h.code}`, weighted);
  }

  const totalCashKrw = (dataset.accountSummaries || [])
    .filter((a) => a.ownerKey === ownerKey)
    .reduce((s, a) => s + Number(a.cashKrw || 0), 0);

  return {
    totalInvestmentKrw,
    totalCashKrw,
    totalAssetKrw: totalInvestmentKrw + totalCashKrw,
    totalAnnualDividendKrw,
    krWeight:
      totalInvestmentKrw > 0
        ? Number(((krInvestmentKrw / totalInvestmentKrw) * 100).toFixed(1))
        : 0,
    usWeight:
      totalInvestmentKrw > 0
        ? Number(((usInvestmentKrw / totalInvestmentKrw) * 100).toFixed(1))
        : 0,
    exchangeRate: Number(dataset.exchangeRate || 1350),
    holdingsMap,
  };
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear().toString().slice(-2)}.${m}.${day}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function getStatusBadge(status: DiffStatus) {
  switch (status) {
    case 'NEW':
      return {
        label: '신규 편입',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'SOLD':
      return {
        label: '전량 매도',
        cls: 'bg-slate-100 text-slate-600 border-slate-300',
      };
    case 'BUY_MORE':
      return {
        label: '추매 (수량↑)',
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'SELL_PART':
      return {
        label: '일부 매도',
        cls: 'bg-blue-50 text-blue-700 border-blue-200',
      };
    default:
      return {
        label: '수량 유지',
        cls: 'bg-slate-50 text-slate-500 border-slate-200',
      };
  }
}

export const InvestmentSnapshotCompare: React.FC<InvestmentSnapshotCompareProps> = ({
  currentData,
  snapshots,
  effectiveOwnerKey,
  activeOwnerLabel,
  onSelectStock,
  onSaveSnapshot,
  onRenameSnapshot,
  onDeleteSnapshot,
  savingSnapshot,
}) => {
  const [baseSnapshotId, setBaseSnapshotId] = useState<string>('');
  const [targetId, setTargetId] = useState<string>('CURRENT');
  const [chartMetric, setChartMetric] = useState<'asset' | 'dividend'>('asset');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CHANGED' | DiffStatus>('ALL');
  const [showManageList, setShowManageList] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');

  useEffect(() => {
    if (snapshots.length === 0) {
      setBaseSnapshotId('');
      return;
    }
    setBaseSnapshotId((prev) => {
      if (prev && snapshots.some((s) => s.id === prev)) return prev;
      return snapshots[0].id;
    });
    setTargetId((prev) => {
      if (prev === 'CURRENT') return 'CURRENT';
      if (snapshots.some((s) => s.id === prev)) return prev;
      return 'CURRENT';
    });
  }, [snapshots]);

  // 시계열 추이 차트 데이터 (과거 스냅샷 오름차순 + 현재 실시간)
  const trendData = useMemo(() => {
    const ordered = [...snapshots].reverse();
    const points = ordered.map((snap) => {
      const m = scopeDatasetByOwner(snap, effectiveOwnerKey);
      return {
        key: snap.id,
        dateLabel: formatShortDate(snap.savedAt),
        fullLabel: snap.label,
        savedAt: formatDateTime(snap.savedAt),
        investmentKrw: m.totalInvestmentKrw,
        totalAssetKrw: m.totalAssetKrw,
        cashKrw: m.totalCashKrw,
        annualDividendKrw: m.totalAnnualDividendKrw,
        exchangeRate: m.exchangeRate,
      };
    });

    const cur = scopeDatasetByOwner(currentData, effectiveOwnerKey);
    points.push({
      key: 'CURRENT',
      dateLabel: '현재',
      fullLabel: '현재 실시간 현황',
      savedAt: '실시간',
      investmentKrw: cur.totalInvestmentKrw,
      totalAssetKrw: cur.totalAssetKrw,
      cashKrw: cur.totalCashKrw,
      annualDividendKrw: cur.totalAnnualDividendKrw,
      exchangeRate: cur.exchangeRate,
    });
    return points;
  }, [snapshots, currentData, effectiveOwnerKey]);

  const baseSnapshot = snapshots.find((s) => s.id === baseSnapshotId) || null;
  const targetDataset: InvestmentOverviewResult =
    targetId === 'CURRENT'
      ? currentData
      : snapshots.find((s) => s.id === targetId) || currentData;

  const comparison = useMemo(() => {
    if (!baseSnapshot) return null;
    const before = scopeDatasetByOwner(baseSnapshot, effectiveOwnerKey);
    const after = scopeDatasetByOwner(targetDataset, effectiveOwnerKey);

    const invDiff = after.totalInvestmentKrw - before.totalInvestmentKrw;
    const invDiffPct =
      before.totalInvestmentKrw > 0 ? (invDiff / before.totalInvestmentKrw) * 100 : null;

    const assetDiff = after.totalAssetKrw - before.totalAssetKrw;
    const assetDiffPct =
      before.totalAssetKrw > 0 ? (assetDiff / before.totalAssetKrw) * 100 : null;
    const cashDiff = after.totalCashKrw - before.totalCashKrw;

    const divDiff = after.totalAnnualDividendKrw - before.totalAnnualDividendKrw;
    const divDiffPct =
      before.totalAnnualDividendKrw > 0 ? (divDiff / before.totalAnnualDividendKrw) * 100 : null;

    const krWeightDiff = Number((after.krWeight - before.krWeight).toFixed(1));
    const fxDiff = Number((after.exchangeRate - before.exchangeRate).toFixed(1));

    const allKeys = new Set<string>([
      ...Array.from(before.holdingsMap.keys()),
      ...Array.from(after.holdingsMap.keys()),
    ]);

    const rows: HoldingDiffRow[] = [];
    for (const key of allKeys) {
      const b = before.holdingsMap.get(key);
      const a = after.holdingsMap.get(key);
      const ref = a || b!;

      const beforeQty = b?.totalQuantity || 0;
      const afterQty = a?.totalQuantity || 0;
      const qtyDiff = Number((afterQty - beforeQty).toFixed(4));

      const beforePrice = b?.currentPrice || 0;
      const afterPrice = a?.currentPrice || 0;
      const priceChangePct =
        beforePrice > 0 && afterPrice > 0
          ? Number((((afterPrice - beforePrice) / beforePrice) * 100).toFixed(2))
          : null;

      const beforeValKrw = b?.totalValueKrw || 0;
      const afterValKrw = a?.totalValueKrw || 0;
      const valDiffKrw = afterValKrw - beforeValKrw;

      const beforeWeight = b?.weight || 0;
      const afterWeight = a?.weight || 0;
      const weightDiff = Number((afterWeight - beforeWeight).toFixed(2));

      let status: DiffStatus = 'HOLD';
      if (beforeQty === 0 && afterQty > 0) status = 'NEW';
      else if (beforeQty > 0 && afterQty === 0) status = 'SOLD';
      else if (qtyDiff > 0) status = 'BUY_MORE';
      else if (qtyDiff < 0) status = 'SELL_PART';

      rows.push({
        key,
        code: ref.code,
        name: ref.name,
        market: ref.market,
        currency: ref.currency,
        status,
        beforeQty,
        afterQty,
        qtyDiff,
        beforePrice,
        afterPrice,
        priceChangePct,
        beforeValKrw,
        afterValKrw,
        valDiffKrw,
        beforeWeight,
        afterWeight,
        weightDiff,
      });
    }

    rows.sort((a, b) => Math.abs(b.valDiffKrw) - Math.abs(a.valDiffKrw));

    return {
      before,
      after,
      invDiff,
      invDiffPct,
      assetDiff,
      assetDiffPct,
      cashDiff,
      divDiff,
      divDiffPct,
      krWeightDiff,
      fxDiff,
      rows,
    };
  }, [baseSnapshot, targetDataset, effectiveOwnerKey]);

  const filteredRows = useMemo(() => {
    if (!comparison) return [];
    if (statusFilter === 'ALL') return comparison.rows;
    if (statusFilter === 'CHANGED') {
      return comparison.rows.filter((r) => r.status !== 'HOLD');
    }
    return comparison.rows.filter((r) => r.status === statusFilter);
  }, [comparison, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts = { NEW: 0, SOLD: 0, BUY_MORE: 0, SELL_PART: 0, HOLD: 0 };
    if (!comparison) return counts;
    for (const r of comparison.rows) {
      counts[r.status] += 1;
    }
    return counts;
  }, [comparison]);

  const renderDeltaBadge = (diff: number, pct?: number | null) => {
    if (diff === 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-500">
          <Minus className="w-3 h-3" /> 변동 없음
        </span>
      );
    }
    const isUp = diff > 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-bold ${
          isUp ? 'text-rose-600' : 'text-blue-600'
        }`}
      >
        {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
        <span>
          {isUp ? '+' : ''}
          {formatMoney(diff, 'KRW')}
        </span>
        {pct !== undefined && pct !== null && (
          <span className="text-[11px] font-semibold">
            ({isUp ? '+' : ''}
            {pct.toFixed(2)}%)
          </span>
        )}
      </span>
    );
  };

  if (snapshots.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
          <Camera className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            저장된 투자 현황 스냅샷이 아직 없습니다
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            현재 투자 현황을 저장해 두면 나중에 수량 변화(추매/매도), 신규 편입·전량 매도, 평가금 및 배당금 추이를 한눈에 비교할 수 있습니다. (주 1회 자동 저장도 함께 동작합니다)
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSaveSnapshot('')}
          disabled={savingSnapshot}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm disabled:opacity-50"
        >
          <Camera className="w-4 h-4" />
          {savingSnapshot ? '저장 중...' : '지금 첫 스냅샷 저장하기'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. 시점 비교 컨트롤 & 스냅샷 관리 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Clock className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              시점별 투자 변화 비교 ({activeOwnerLabel})
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
              <Sparkles className="w-3 h-3" />주 1회 자동 저장 활성
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowManageList((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100"
          >
            <span>저장된 스냅샷 관리 ({snapshots.length}건)</span>
            {showManageList ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* 기준 시점 vs 비교 시점 선택 */}
        <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              기준 시점 (과거 스냅샷)
            </label>
            <select
              value={baseSnapshotId}
              onChange={(e) => setBaseSnapshotId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.type === 'auto' ? '자동' : '수동'}] {s.label} ({formatDateTime(s.savedAt)})
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4 text-slate-400 hidden sm:block">
            <ArrowRight className="w-4 h-4" />
          </div>

          <div className="flex-1 min-w-[220px]">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              비교 시점 (현재 또는 다른 스냅샷)
            </label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="CURRENT">현재 실시간 현황</option>
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.type === 'auto' ? '자동' : '수동'}] {s.label} ({formatDateTime(s.savedAt)})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 스냅샷 목록 관리 (이름 수정 / 삭제) */}
        {showManageList && (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {snapshots.map((s) => {
              const isEditing = editingId === s.id;
              return (
                <div
                  key={s.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${
                        s.type === 'auto'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      {s.type === 'auto' ? '주간자동' : '수동저장'}
                    </span>
                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <input
                          type="text"
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          className="flex-1 px-2 py-1 text-xs border border-emerald-400 rounded-md bg-white focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!editingLabel.trim()) return;
                            await onRenameSnapshot(s.id, editingLabel.trim());
                            setEditingId(null);
                          }}
                          className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                          title="저장"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                          title="취소"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="font-semibold text-slate-800 truncate">{s.label}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 shrink-0">
                    <span>{formatDateTime(s.savedAt)}</span>
                    <span>환율 {s.exchangeRate.toLocaleString()}원</span>
                    {!isEditing && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(s.id);
                            setEditingLabel(s.label);
                          }}
                          className="p-1 text-slate-400 hover:text-slate-700 rounded"
                          title="메모 수정"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`'${s.label}' 스냅샷을 삭제하시겠습니까?`)) {
                              onDeleteSnapshot(s.id);
                            }
                          }}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          title="스냅샷 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. 핵심 변화 요약 카드 4종 */}
      {comparison && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
            <div className="text-xs font-medium text-slate-500">투자 평가금 변화</div>
            <div className="text-lg font-extrabold text-slate-900">
              {formatMoney(comparison.after.totalInvestmentKrw, 'KRW')}
            </div>
            <div>{renderDeltaBadge(comparison.invDiff, comparison.invDiffPct)}</div>
            <div className="text-[11px] text-slate-400">
              이전: {formatMoney(comparison.before.totalInvestmentKrw, 'KRW')}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
            <div className="text-xs font-medium text-slate-500">총 자산 (평가금 + 예수금)</div>
            <div className="text-lg font-extrabold text-slate-900">
              {formatMoney(comparison.after.totalAssetKrw, 'KRW')}
            </div>
            <div>{renderDeltaBadge(comparison.assetDiff, comparison.assetDiffPct)}</div>
            <div className="text-[11px] text-slate-400">
              예수금 변화: {comparison.cashDiff >= 0 ? '+' : ''}
              {formatMoney(comparison.cashDiff, 'KRW')}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
            <div className="text-xs font-medium text-slate-500">연간 예상 배당금 (세전)</div>
            <div className="text-lg font-extrabold text-indigo-700">
              {formatMoney(comparison.after.totalAnnualDividendKrw, 'KRW')}
            </div>
            <div>{renderDeltaBadge(comparison.divDiff, comparison.divDiffPct)}</div>
            <div className="text-[11px] text-slate-400">
              이전: {formatMoney(comparison.before.totalAnnualDividendKrw, 'KRW')}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1.5">
            <div className="text-xs font-medium text-slate-500">시장 비중 · 환율 변화</div>
            <div className="text-sm font-bold text-slate-900 pt-0.5">
              🇰🇷 {comparison.before.krWeight}% → {comparison.after.krWeight}%{' '}
              <span
                className={`text-xs ${
                  comparison.krWeightDiff > 0
                    ? 'text-emerald-600'
                    : comparison.krWeightDiff < 0
                    ? 'text-blue-600'
                    : 'text-slate-400'
                }`}
              >
                ({comparison.krWeightDiff >= 0 ? '+' : ''}
                {comparison.krWeightDiff}%p)
              </span>
            </div>
            <div className="text-xs font-semibold text-slate-700">
              환율 {comparison.before.exchangeRate.toLocaleString()}원 →{' '}
              {comparison.after.exchangeRate.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-400">
              환율 변동: {comparison.fxDiff >= 0 ? '+' : ''}
              {comparison.fxDiff.toLocaleString()}원
            </div>
          </div>
        </div>
      )}

      {/* 3. 자산 / 배당 시계열 추이 차트 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {activeOwnerLabel} 시계열 추이 ({trendData.length}개 시점)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              저장된 스냅샷과 현재 실시간 현황의 자산·배당 흐름을 보여줍니다.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setChartMetric('asset')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                chartMetric === 'asset'
                  ? 'bg-white text-slate-900 shadow-sm font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              총 자산 (평가금+예수금)
            </button>
            <button
              type="button"
              onClick={() => setChartMetric('dividend')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                chartMetric === 'dividend'
                  ? 'bg-white text-indigo-700 shadow-sm font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              연간 예상 배당금
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData} margin={{ top: 10, right: 16, left: 10, bottom: 0 }}>
              <defs>
                <linearGradient id="snapAssetGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="snapDivGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="dateLabel" stroke="#94a3b8" tick={{ fontSize: 11 }} />
              <YAxis
                stroke="#94a3b8"
                tickFormatter={(v) => formatCompactAxis(v, 'KRW')}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0].payload;
                  return (
                    <div className="bg-slate-900 text-white p-3 rounded-xl shadow-xl text-xs space-y-1 border border-slate-800">
                      <div className="font-bold text-slate-100">{pt.fullLabel}</div>
                      <div className="text-[11px] text-slate-400">
                        {pt.savedAt} · 환율 {pt.exchangeRate.toLocaleString()}원
                      </div>
                      <div className="pt-1 border-t border-slate-700/80 space-y-0.5">
                        <div>투자 평가금: {formatMoney(pt.investmentKrw, 'KRW')}</div>
                        {pt.cashKrw > 0 && (
                          <div>보유 예수금: {formatMoney(pt.cashKrw, 'KRW')}</div>
                        )}
                        <div className="font-bold text-emerald-400">
                          총 자산: {formatMoney(pt.totalAssetKrw, 'KRW')}
                        </div>
                        <div className="font-bold text-indigo-300">
                          연 예상 배당: {formatMoney(pt.annualDividendKrw, 'KRW')}
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              {chartMetric === 'asset' ? (
                <Area
                  type="monotone"
                  dataKey="totalAssetKrw"
                  name="총 자산"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#snapAssetGrad)"
                  dot={{ r: 4, fill: '#10b981' }}
                />
              ) : (
                <Area
                  type="monotone"
                  dataKey="annualDividendKrw"
                  name="연간 예상 배당금"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  fill="url(#snapDivGrad)"
                  dot={{ r: 4, fill: '#6366f1' }}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 4. 종목별 변화 비교 테이블 */}
      {comparison && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                종목별 변화 내역 ({filteredRows.length}종목)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                평가금 변동 폭이 큰 순서로 정렬되며, 신규 편입·전량 매도·추매·일부 매도를 자동 구분합니다.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              {(
                [
                  { id: 'ALL', label: `전체 (${comparison.rows.length})` },
                  {
                    id: 'CHANGED',
                    label: `수량 변동 (${comparison.rows.length - statusCounts.HOLD})`,
                  },
                  { id: 'NEW', label: `신규 (${statusCounts.NEW})` },
                  { id: 'BUY_MORE', label: `추매 (${statusCounts.BUY_MORE})` },
                  { id: 'SELL_PART', label: `일부매도 (${statusCounts.SELL_PART})` },
                  { id: 'SOLD', label: `전량매도 (${statusCounts.SOLD})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg border transition-colors ${
                    statusFilter === f.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
                <tr>
                  <th className="px-6 py-3">종목 / 상태</th>
                  <th className="px-4 py-3 text-right">수량 변화</th>
                  <th className="px-4 py-3 text-right">주가 변동</th>
                  <th className="px-4 py-3 text-right">평가금 변화 (원화)</th>
                  <th className="px-6 py-3 text-right">비중 변화</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-400">
                      선택한 조건에 해당하는 종목 변화가 없습니다.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const badge = getStatusBadge(row.status);
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded border font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => onSelectStock(row.code)}
                              className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left"
                            >
                              {row.market === 'US' ? '🇺🇸 ' : '🇰🇷 '}
                              {row.name}
                            </button>
                            <span className="font-mono text-[11px] text-slate-400">
                              {row.code}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {row.beforeQty.toLocaleString()} → {row.afterQty.toLocaleString()}주
                          </div>
                          {row.qtyDiff !== 0 && (
                            <div
                              className={`text-[11px] font-bold ${
                                row.qtyDiff > 0 ? 'text-rose-600' : 'text-blue-600'
                              }`}
                            >
                              {row.qtyDiff > 0 ? '+' : ''}
                              {row.qtyDiff.toLocaleString()}주
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {row.priceChangePct !== null ? (
                            <span
                              className={`font-bold ${
                                row.priceChangePct > 0
                                  ? 'text-rose-600'
                                  : row.priceChangePct < 0
                                  ? 'text-blue-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {row.priceChangePct > 0 ? '+' : ''}
                              {row.priceChangePct.toFixed(2)}%
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div
                            className={`font-bold ${
                              row.valDiffKrw > 0
                                ? 'text-rose-600'
                                : row.valDiffKrw < 0
                                ? 'text-blue-600'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.valDiffKrw > 0 ? '+' : ''}
                            {formatMoney(row.valDiffKrw, 'KRW')}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            현재 {formatMoney(row.afterValKrw, 'KRW')}
                          </div>
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {row.beforeWeight.toFixed(1)}% → {row.afterWeight.toFixed(1)}%
                          </div>
                          {row.weightDiff !== 0 && (
                            <div
                              className={`text-[11px] font-bold ${
                                row.weightDiff > 0 ? 'text-emerald-600' : 'text-slate-500'
                              }`}
                            >
                              {row.weightDiff > 0 ? '+' : ''}
                              {row.weightDiff.toFixed(2)}%p
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
