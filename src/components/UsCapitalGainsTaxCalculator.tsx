import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  ShieldCheck,
  AlertTriangle,
  RotateCcw,
  Plus,
  Trash2,
  Sparkles,
  Info,
  Download,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { InvestmentOverviewHolding } from '../types';
import { formatMoney } from '../utils/format';

const ANNUAL_DEDUCTION_KRW = 2_500_000;

interface UsCapitalGainsTaxCalculatorProps {
  usHoldings: InvestmentOverviewHolding[];
  exchangeRate: number;
  effectiveOwnerKey: string;
  activeOwnerLabel: string;
  onSelectStock: (code: string) => void;
}

interface CustomTradeRow {
  id: string;
  name: string;
  buyPriceUsd: string;
  sellPriceUsd: string;
  qty: string;
}

interface KiwoomProfile {
  id: string;
  label: string;
  env: 'live' | 'mock';
  maskedKey: string;
}

interface KiwoomSellTrade {
  date: string;
  code: string;
  name: string;
  quantity: number;
  priceUsd: number;
  costBasisUsd: number;
  amountUsd: number;
  feeUsd: number;
  fxRate: number;
  realizedGainUsd: number;
  realizedGainKrw: number;
  calcSource: 'api' | 'trades_avg' | 'portfolio_avg' | 'unknown_cost' | 'estimated';
  profileId?: string;
  profileLabel?: string;
}

interface KiwoomAccountTradeSummary {
  profileId: string;
  profileLabel: string;
  env: 'live' | 'mock';
  maskedKey: string;
  buyCount: number;
  sellCount: number;
  estimatedRealizedGainKrw: number;
  estimatedRealizedGainUsd: number;
  error?: string;
}

interface KiwoomTradesResult {
  startDate: string;
  endDate: string;
  totalTradeCount: number;
  buyCount: number;
  sellCount: number;
  estimatedRealizedGainKrw: number;
  estimatedRealizedGainUsd: number;
  accountSummaries?: KiwoomAccountTradeSummary[];
  sellTrades: KiwoomSellTrade[];
  rspMsg?: string;
}

function getWeightedPurchasePrice(holding: InvestmentOverviewHolding): number {
  let weightedSum = 0;
  let qtyWithPrice = 0;
  for (const acc of holding.accounts || []) {
    if (acc.purchasePrice && acc.purchasePrice > 0 && acc.quantity > 0) {
      weightedSum += acc.purchasePrice * acc.quantity;
      qtyWithPrice += acc.quantity;
    }
  }
  return qtyWithPrice > 0 ? Number((weightedSum / qtyWithPrice).toFixed(2)) : 0;
}

export const UsCapitalGainsTaxCalculator: React.FC<UsCapitalGainsTaxCalculatorProps> = ({
  usHoldings,
  exchangeRate,
  effectiveOwnerKey,
  activeOwnerLabel,
  onSelectStock,
}) => {
  // 자금 용도별 기실현 손익(원화) localStorage 유지
  const storageKey = `dividend_us_realized_gain_${effectiveOwnerKey}`;
  const [priorGainInput, setPriorGainInput] = useState<string>('0');
  const [fxRateInput, setFxRateInput] = useState<string>(String(Math.round(exchangeRate || 1350)));
  const [feeRateInput, setFeeRateInput] = useState<string>('0.07');

  // 보유 종목별 매도 시뮬레이션 수량 및 매수가/매도가 오버라이드
  const [sellQtyMap, setSellQtyMap] = useState<Record<string, number>>({});
  const [buyPriceOverride, setBuyPriceOverride] = useState<Record<string, string>>({});
  const [sellPriceOverride, setSellPriceOverride] = useState<Record<string, string>>({});

  // 직접 추가한 가상 매매 내역
  const [customRows, setCustomRows] = useState<CustomTradeRow[]>([]);

  // 키움증권 REST API 미국주식 거래내역(ust21100) 연동 상태
  const currentYear = new Date().getFullYear();
  const [kiwoomProfiles, setKiwoomProfiles] = useState<KiwoomProfile[]>([]);
  const [selectedKiwoomProfileId, setSelectedKiwoomProfileId] = useState<string>('ALL');
  const [selectedTaxYear, setSelectedTaxYear] = useState<number>(currentYear);
  const [loadingKiwoomTrades, setLoadingKiwoomTrades] = useState<boolean>(false);
  const [kiwoomTradesResult, setKiwoomTradesResult] = useState<KiwoomTradesResult | null>(null);
  const [kiwoomError, setKiwoomError] = useState<string | null>(null);
  const [kiwoomNotice, setKiwoomNotice] = useState<string | null>(null);
  const [showSellTradesTable, setShowSellTradesTable] = useState<boolean>(true);

  useEffect(() => {
    const loadKiwoomProfiles = async () => {
      try {
        const res = await fetch('/api/kiwoom/status');
        if (!res.ok) return;
        const json = await res.json();
        const list: KiwoomProfile[] = Array.isArray(json.profiles) ? json.profiles : [];
        setKiwoomProfiles(list);
        if (list.length > 0) {
          setSelectedKiwoomProfileId((prev) =>
            prev === 'ALL' || (prev && list.some((p) => p.id === prev)) ? prev : 'ALL'
          );
        }
      } catch {}
    };
    loadKiwoomProfiles();
  }, []);

  const handleFetchKiwoomTrades = async () => {
    if (kiwoomProfiles.length === 0) return;
    setLoadingKiwoomTrades(true);
    setKiwoomError(null);
    setKiwoomNotice(null);
    try {
      const res = await fetch('/api/kiwoom/us-trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: selectedKiwoomProfileId || 'ALL',
          year: selectedTaxYear,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || '키움 미국주식 거래내역 조회 실패');
      }
      setKiwoomTradesResult(json);
      setShowSellTradesTable(true);
      const acctCount = (json.accountSummaries || []).length || 1;
      if (json.sellCount === 0) {
        setKiwoomNotice(
          `${selectedTaxYear}년 매도 체결 내역이 없습니다. (${acctCount}개 계좌 · 총 체결 ${json.totalTradeCount}건)`
        );
      } else {
        setKiwoomNotice(
          `${acctCount}개 계좌에서 ${selectedTaxYear}년 매도 ${json.sellCount}건을 불러왔습니다. 아래 버튼으로 기실현 손익에 반영하세요.`
        );
      }
    } catch (err: any) {
      setKiwoomError(err.message || '키움 거래내역 조회 중 오류가 발생했습니다.');
    } finally {
      setLoadingKiwoomTrades(false);
    }
  };

  const handleApplyKiwoomGain = (mode: 'replace' | 'add') => {
    if (!kiwoomTradesResult) return;
    const fetched = Number(kiwoomTradesResult.estimatedRealizedGainKrw || 0);
    const nextVal = mode === 'add' ? priorRealizedGainKrw + fetched : fetched;
    handlePriorGainChange(String(Math.round(nextVal)));
    setKiwoomNotice(
      mode === 'add'
        ? `기존 기실현 손익에 ${formatMoney(fetched, 'KRW')}을 합산하여 ${formatMoney(
            nextVal,
            'KRW'
          )}으로 반영했습니다.`
        : `올해 기실현 순손익을 ${formatMoney(nextVal, 'KRW')}으로 업데이트했습니다.`
    );
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setPriorGainInput(saved !== null ? saved : '0');
    } catch {
      setPriorGainInput('0');
    }
    setSellQtyMap({});
  }, [storageKey]);

  useEffect(() => {
    if (exchangeRate > 0) {
      setFxRateInput(String(Math.round(exchangeRate)));
    }
  }, [exchangeRate]);

  const handlePriorGainChange = (val: string) => {
    setPriorGainInput(val);
    try {
      localStorage.setItem(storageKey, val);
    } catch {}
  };

  const fxRate = Math.max(1, Number(fxRateInput) || exchangeRate || 1350);
  const feeRatePct = Math.max(0, Number(feeRateInput) || 0);
  const priorRealizedGainKrw = Number(String(priorGainInput).replace(/,/g, '')) || 0;

  // 보유 미국주식 시뮬레이션 계산
  const holdingRows = useMemo(() => {
    return usHoldings.map((h) => {
      const defaultBuy = getWeightedPurchasePrice(h);
      const buyPrice =
        buyPriceOverride[h.code] !== undefined
          ? Number(buyPriceOverride[h.code]) || 0
          : defaultBuy;
      const sellPrice =
        sellPriceOverride[h.code] !== undefined
          ? Number(sellPriceOverride[h.code]) || 0
          : Number(h.currentPrice || 0);

      const sellQty = Math.min(h.totalQuantity, Math.max(0, Number(sellQtyMap[h.code] || 0)));
      const feePerShareUsd = sellPrice * (feeRatePct / 100);
      const gainPerShareUsd = buyPrice > 0 ? sellPrice - buyPrice - feePerShareUsd : 0;
      const gainPerShareKrw = Math.round(gainPerShareUsd * fxRate);
      const fullGainKrw = buyPrice > 0 ? Math.round(gainPerShareUsd * h.totalQuantity * fxRate) : 0;
      const simulatedGainKrw = buyPrice > 0 ? Math.round(gainPerShareUsd * sellQty * fxRate) : 0;
      const returnPct = buyPrice > 0 ? ((sellPrice - buyPrice) / buyPrice) * 100 : null;

      return {
        holding: h,
        defaultBuy,
        buyPrice,
        sellPrice,
        sellQty,
        gainPerShareKrw,
        fullGainKrw,
        simulatedGainKrw,
        returnPct,
      };
    });
  }, [usHoldings, buyPriceOverride, sellPriceOverride, sellQtyMap, feeRatePct, fxRate]);

  const customRowsCalc = useMemo(() => {
    return customRows.map((row) => {
      const buy = Number(row.buyPriceUsd) || 0;
      const sell = Number(row.sellPriceUsd) || 0;
      const qty = Math.max(0, Number(row.qty) || 0);
      const feeUsd = sell * qty * (feeRatePct / 100);
      const gainKrw = buy > 0 && qty > 0 ? Math.round(((sell - buy) * qty - feeUsd) * fxRate) : 0;
      return { ...row, gainKrw };
    });
  }, [customRows, feeRatePct, fxRate]);

  const simulatedHoldingsGainKrw = holdingRows.reduce((s, r) => s + r.simulatedGainKrw, 0);
  const customTradesGainKrw = customRowsCalc.reduce((s, r) => s + r.gainKrw, 0);
  const totalSimulatedGainKrw = simulatedHoldingsGainKrw + customTradesGainKrw;
  const totalNetGainKrw = priorRealizedGainKrw + totalSimulatedGainKrw;

  const deductionUsedKrw =
    totalNetGainKrw > 0 ? Math.min(ANNUAL_DEDUCTION_KRW, totalNetGainKrw) : 0;
  const remainingAllowanceKrw = Math.max(0, ANNUAL_DEDUCTION_KRW - Math.max(0, totalNetGainKrw));
  const taxableBaseKrw = Math.max(0, totalNetGainKrw - ANNUAL_DEDUCTION_KRW);
  const nationalTaxKrw = Math.floor(taxableBaseKrw * 0.2);
  const localTaxKrw = Math.floor(taxableBaseKrw * 0.02);
  const totalTaxKrw = nationalTaxKrw + localTaxKrw;

  const allowanceUsagePct = Math.min(
    100,
    totalNetGainKrw > 0 ? Number(((totalNetGainKrw / ANNUAL_DEDUCTION_KRW) * 100).toFixed(1)) : 0
  );

  // 손익통산 절세 팁 계산: 현재 평가손실 중인 보유 종목 합계
  const unrealizedLossSumKrw = holdingRows
    .filter((r) => r.buyPrice > 0 && r.fullGainKrw < 0)
    .reduce((s, r) => s + r.fullGainKrw, 0);

  // 원클릭 프리셋
  const handleSelectAllSell = () => {
    const next: Record<string, number> = {};
    holdingRows.forEach((r) => {
      if (r.buyPrice > 0) next[r.holding.code] = r.holding.totalQuantity;
    });
    setSellQtyMap(next);
  };

  const handleSelectProfitOnly = () => {
    const next: Record<string, number> = {};
    holdingRows.forEach((r) => {
      if (r.buyPrice > 0 && r.gainPerShareKrw > 0) next[r.holding.code] = r.holding.totalQuantity;
    });
    setSellQtyMap(next);
  };

  const handleSelectLossOnly = () => {
    const next: Record<string, number> = {};
    holdingRows.forEach((r) => {
      if (r.buyPrice > 0 && r.gainPerShareKrw < 0) next[r.holding.code] = r.holding.totalQuantity;
    });
    setSellQtyMap(next);
  };

  const handleResetAll = () => {
    setSellQtyMap({});
  };

  // 해당 종목으로 250만원 비과세 한도 딱 맞춰 매도 수량 자동 계산
  const handleFitAllowance = (code: string) => {
    const target = holdingRows.find((r) => r.holding.code === code);
    if (!target || target.gainPerShareKrw <= 0) return;

    const otherGainKrw = totalNetGainKrw - target.simulatedGainKrw;
    const roomKrw = ANNUAL_DEDUCTION_KRW - otherGainKrw;
    if (roomKrw <= 0) {
      setSellQtyMap((prev) => ({ ...prev, [code]: 0 }));
      return;
    }
    const maxTaxFreeQty = Math.floor(roomKrw / target.gainPerShareKrw);
    const clampedQty = Math.min(target.holding.totalQuantity, Math.max(0, maxTaxFreeQty));
    setSellQtyMap((prev) => ({ ...prev, [code]: clampedQty }));
  };

  const handleAddCustomRow = () => {
    setCustomRows((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: `가상 매매 ${prev.length + 1}`,
        buyPriceUsd: '',
        sellPriceUsd: '',
        qty: '1',
      },
    ]);
  };

  return (
    <div className="space-y-6">
      {/* 1. 양도소득세 계산 결과 요약 카드 4종 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                totalTaxKrw > 0
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {totalTaxKrw > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900">
                  🇺🇸 미국 주식 양도소득세 시뮬레이터 ({activeOwnerLabel})
                </h2>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                    totalTaxKrw > 0
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {totalTaxKrw > 0 ? '양도세 과세 구간 (22%)' : '비과세 구간 (연 250만원 이내)'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                연간 해외주식 순양도차익에서 250만 원을 기본공제한 뒤 초과분의 22%(양도세 20% + 지방소득세 2%)를 계산합니다.
              </p>
            </div>
          </div>
        </div>

        {/* 4종 핵심 결과 카드 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="text-xs font-medium text-slate-500 mb-1">
              연간 합산 순양도차익
            </div>
            <div
              className={`text-xl font-extrabold ${
                totalNetGainKrw > 0
                  ? 'text-rose-600'
                  : totalNetGainKrw < 0
                  ? 'text-blue-600'
                  : 'text-slate-900'
              }`}
            >
              {totalNetGainKrw > 0 ? '+' : ''}
              {formatMoney(totalNetGainKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              기실현 {formatMoney(priorRealizedGainKrw, 'KRW')} + 시뮬{' '}
              {totalSimulatedGainKrw >= 0 ? '+' : ''}
              {formatMoney(totalSimulatedGainKrw, 'KRW')}
            </div>
          </div>

          <div className="bg-emerald-50/60 rounded-xl p-4 border border-emerald-200">
            <div className="text-xs font-semibold text-emerald-800 mb-1">
              연 250만 원 기본공제
            </div>
            <div className="text-xl font-extrabold text-emerald-700">
              여유 {formatMoney(remainingAllowanceKrw, 'KRW')}
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
              <div
                className={`h-full rounded-full transition-all ${
                  totalTaxKrw > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${allowanceUsagePct}%` }}
              />
            </div>
            <div className="text-[11px] text-emerald-700 mt-1">
              공제 사용: {formatMoney(deductionUsedKrw, 'KRW')} ({allowanceUsagePct}%)
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="text-xs font-medium text-slate-500 mb-1">과세표준 (공제 후)</div>
            <div className="text-xl font-extrabold text-slate-900">
              {formatMoney(taxableBaseKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              순양도차익 − 250만 원 (음수 시 0원)
            </div>
          </div>

          <div className="bg-gradient-to-br from-indigo-50 to-purple-50/60 rounded-xl p-4 border border-indigo-200">
            <div className="text-xs font-semibold text-indigo-800 mb-1">
              예상 양도소득세 (22%)
            </div>
            <div className="text-xl font-extrabold text-indigo-700">
              {formatMoney(totalTaxKrw, 'KRW')}
            </div>
            <div className="text-[11px] text-indigo-600 mt-1">
              국세 {formatMoney(nationalTaxKrw, 'KRW')} + 지방세{' '}
              {formatMoney(localTaxKrw, 'KRW')}
            </div>
          </div>
        </div>

        {/* 절세 팁 배너 */}
        {totalTaxKrw > 0 && unrealizedLossSumKrw < 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-800">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <strong>손익통산 절세 팁:</strong> 현재 보유 중인 손실 종목의 평가손실 합계는{' '}
              <strong>{formatMoney(unrealizedLossSumKrw, 'KRW')}</strong>입니다. 연말 내 손실 종목을
              함께 매도해 손익통산하면 최대{' '}
              <strong>
                {formatMoney(
                  Math.min(totalTaxKrw, Math.floor(Math.abs(unrealizedLossSumKrw) * 0.22)),
                  'KRW'
                )}
              </strong>
              의 양도세를 줄일 수 있습니다.
            </div>
          </div>
        )}

        {/* 기실현 손익 · 환율 · 수수료 입력 바 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              올해 기실현 순손익 (원화, 손실은 음수 입력)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="10000"
                value={priorGainInput}
                onChange={(e) => handlePriorGainChange(e.target.value)}
                placeholder="예: 1200000 또는 -500000"
                className="flex-1 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <span className="text-xs font-semibold text-slate-500 shrink-0">원</span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              적용 환율 (1 USD 기준)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="1"
                value={fxRateInput}
                onChange={(e) => setFxRateInput(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setFxRateInput(String(Math.round(exchangeRate || 1350)))}
                className="px-2.5 py-2 text-[11px] font-semibold border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 shrink-0"
                title="실시간 환율로 복원"
              >
                실시간
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              매도 수수료·제비용율 (필요경비 공제, %)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.01"
                min="0"
                max="5"
                value={feeRateInput}
                onChange={(e) => setFeeRateInput(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <span className="text-xs font-semibold text-slate-500 shrink-0">%</span>
            </div>
          </div>
        </div>
      </div>

      {/* 1-1. 키움증권 REST API 미국주식 거래내역(ust21100) 불러오기 */}
      <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>키움증권 미국주식 거래내역 자동 불러오기</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                ust21100 · 조회 전용
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              등록된 키움 계좌의 연간 미국주식 매매 내역을 불러와 기실현 손익을 시뮬레이터에 바로 반영합니다.
            </p>
          </div>

          {kiwoomProfiles.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedKiwoomProfileId}
                onChange={(e) => setSelectedKiwoomProfileId(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="ALL">연동된 모든 키움 계좌 ({kiwoomProfiles.length}개)</option>
                {kiwoomProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.env === 'mock' ? '모의' : '실전'} · {p.maskedKey})
                  </option>
                ))}
              </select>
              <select
                value={selectedTaxYear}
                onChange={(e) => setSelectedTaxYear(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                {[currentYear, currentYear - 1, currentYear - 2].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}년
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleFetchKiwoomTrades}
                disabled={loadingKiwoomTrades || !selectedKiwoomProfileId}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-sm disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {loadingKiwoomTrades ? '조회 중...' : '거래내역 불러오기'}
              </button>
            </div>
          ) : (
            <span className="text-xs text-slate-400">
              [나의 포트폴리오 &gt; 키움증권 계좌 불러오기]에서 API 키를 먼저 등록해주세요.
            </span>
          )}
        </div>

        {kiwoomError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{kiwoomError}</span>
          </div>
        )}
        {kiwoomNotice && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex items-start gap-2 text-xs text-indigo-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{kiwoomNotice}</span>
          </div>
        )}

        {kiwoomTradesResult && (
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-slate-800">
                  조회기간 {kiwoomTradesResult.startDate} ~ {kiwoomTradesResult.endDate}
                </span>
                <span className="text-slate-500">
                  매도 <strong>{kiwoomTradesResult.sellCount}건</strong> · 매수{' '}
                  {kiwoomTradesResult.buyCount}건
                </span>
                <span
                  className={`font-extrabold ${
                    kiwoomTradesResult.estimatedRealizedGainKrw > 0
                      ? 'text-rose-600'
                      : kiwoomTradesResult.estimatedRealizedGainKrw < 0
                      ? 'text-blue-600'
                      : 'text-slate-700'
                  }`}
                >
                  추정 기실현 손익:{' '}
                  {kiwoomTradesResult.estimatedRealizedGainKrw > 0 ? '+' : ''}
                  {formatMoney(kiwoomTradesResult.estimatedRealizedGainKrw, 'KRW')} (
                  {kiwoomTradesResult.estimatedRealizedGainUsd >= 0 ? '+' : ''}
                  {formatMoney(kiwoomTradesResult.estimatedRealizedGainUsd, 'USD', true)})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleApplyKiwoomGain('replace')}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg"
                >
                  기실현 손익 덮어쓰기
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyKiwoomGain('add')}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold rounded-lg"
                >
                  기존 손익에 합산
                </button>
                {kiwoomTradesResult.sellTrades.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSellTradesTable((prev) => !prev)}
                    className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg border border-slate-200 bg-white"
                    title="매도 체결 상세 접기/펼치기"
                  >
                    {showSellTradesTable ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 계좌별 합산 요약 배지 (2개 이상 계좌 일괄 조회 시 표시) */}
            {kiwoomTradesResult.accountSummaries &&
              kiwoomTradesResult.accountSummaries.length > 1 && (
                <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center gap-2 text-[11px]">
                  {kiwoomTradesResult.accountSummaries.map((acct) => (
                    <div
                      key={acct.profileId}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                        acct.error
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="font-bold">{acct.profileLabel}</span>
                      {acct.error ? (
                        <span>조회 실패</span>
                      ) : (
                        <>
                          <span className="text-slate-400">매도 {acct.sellCount}건</span>
                          <span
                            className={`font-bold ${
                              acct.estimatedRealizedGainKrw > 0
                                ? 'text-rose-600'
                                : acct.estimatedRealizedGainKrw < 0
                                ? 'text-blue-600'
                                : 'text-slate-500'
                            }`}
                          >
                            {acct.estimatedRealizedGainKrw > 0 ? '+' : ''}
                            {formatMoney(acct.estimatedRealizedGainKrw, 'KRW')}
                          </span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}

            {showSellTradesTable && kiwoomTradesResult.sellTrades.length > 0 && (
              <div className="max-h-56 overflow-y-auto overflow-x-auto border-t border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-2">매도일</th>
                      <th className="px-3 py-2">계좌</th>
                      <th className="px-3 py-2">종목</th>
                      <th className="px-3 py-2 text-right">수량</th>
                      <th className="px-3 py-2 text-right">매도가($)</th>
                      <th className="px-3 py-2 text-right">기준원가($)</th>
                      <th className="px-3 py-2 text-right">추정 실현손익</th>
                      <th className="px-4 py-2 text-center">산정기준</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {kiwoomTradesResult.sellTrades.map((t, idx) => (
                      <tr key={`${t.profileId || ''}-${t.date}-${t.code}-${idx}`} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2 font-mono text-[11px] text-slate-500">
                          {t.date}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                            {t.profileLabel || '키움'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {t.name}{' '}
                          <span className="font-mono text-[10px] text-slate-400">({t.code})</span>
                        </td>
                        <td className="px-3 py-2 text-right">{t.quantity.toLocaleString()}주</td>
                        <td className="px-3 py-2 text-right">${t.priceUsd.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-slate-500">
                          {t.costBasisUsd > 0 ? `$${t.costBasisUsd.toFixed(2)}` : '-'}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-bold ${
                            t.realizedGainKrw > 0
                              ? 'text-rose-600'
                              : t.realizedGainKrw < 0
                              ? 'text-blue-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {t.realizedGainKrw > 0 ? '+' : ''}
                          {formatMoney(t.realizedGainKrw, 'KRW')}
                        </td>
                        <td className="px-4 py-2 text-center">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold">
                            {t.calcSource === 'api'
                              ? 'API확정'
                              : t.calcSource === 'trades_avg'
                              ? '매수평균'
                              : t.calcSource === 'portfolio_avg'
                              ? '보유평단'
                              : '원가미상'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. 보유 중인 미국주식 매도 시뮬레이션 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-emerald-600" />
              보유 미국주식 매도 시뮬레이션 ({holdingRows.length}종목)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              매도 예정 수량을 입력하거나 &lsquo;250만 한도 맞춤&rsquo;을 눌러 비과세 매도 가능 수량을 바로 확인하세요.
            </p>
          </div>

          {holdingRows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <button
                type="button"
                onClick={handleSelectAllSell}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
              >
                전량 매도
              </button>
              <button
                type="button"
                onClick={handleSelectProfitOnly}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
              >
                수익 종목만
              </button>
              <button
                type="button"
                onClick={handleSelectLossOnly}
                className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700"
              >
                손실 종목만 (손익통산)
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500"
              >
                <RotateCcw className="w-3 h-3" />
                초기화
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
              <tr>
                <th className="px-5 py-3">종목</th>
                <th className="px-3 py-3 text-right">보유 수량</th>
                <th className="px-3 py-3 text-right">평균매수가 (USD)</th>
                <th className="px-3 py-3 text-right">매도가 (USD)</th>
                <th className="px-3 py-3 text-right">매도 예정 수량</th>
                <th className="px-3 py-3 text-right">예상 양도차익 (원화)</th>
                <th className="px-5 py-3 text-center">빠른 설정</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {holdingRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-slate-400">
                    {activeOwnerLabel}에 보유 중인 미국 주식이 없습니다. 아래 &lsquo;직접 매매
                    추가&rsquo;로 간편 양도세 계산을 이용해보세요.
                  </td>
                </tr>
              ) : (
                holdingRows.map((r) => {
                  const h = r.holding;
                  const buyValStr =
                    buyPriceOverride[h.code] !== undefined
                      ? buyPriceOverride[h.code]
                      : r.defaultBuy > 0
                      ? String(r.defaultBuy)
                      : '';
                  const sellValStr =
                    sellPriceOverride[h.code] !== undefined
                      ? sellPriceOverride[h.code]
                      : String(h.currentPrice || 0);

                  return (
                    <tr key={h.code} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() => onSelectStock(h.code)}
                          className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left block"
                        >
                          🇺🇸 {h.name}
                        </button>
                        <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                          <span>{h.code}</span>
                          {r.returnPct !== null && (
                            <span
                              className={`font-sans font-bold ${
                                r.returnPct > 0
                                  ? 'text-rose-600'
                                  : r.returnPct < 0
                                  ? 'text-blue-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              ({r.returnPct > 0 ? '+' : ''}
                              {r.returnPct.toFixed(1)}%)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">
                        {h.totalQuantity.toLocaleString()}주
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={buyValStr}
                          onChange={(e) =>
                            setBuyPriceOverride((prev) => ({
                              ...prev,
                              [h.code]: e.target.value,
                            }))
                          }
                          placeholder="매수가 입력"
                          className={`w-24 px-2 py-1 text-right text-xs rounded-md border ${
                            !r.buyPrice
                              ? 'border-amber-300 bg-amber-50/50'
                              : 'border-slate-200 bg-white'
                          }`}
                        />
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={sellValStr}
                          onChange={(e) =>
                            setSellPriceOverride((prev) => ({
                              ...prev,
                              [h.code]: e.target.value,
                            }))
                          }
                          className="w-24 px-2 py-1 text-right text-xs rounded-md border border-slate-200 bg-white"
                        />
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max={h.totalQuantity}
                          value={r.sellQty}
                          onChange={(e) =>
                            setSellQtyMap((prev) => ({
                              ...prev,
                              [h.code]: Math.min(
                                h.totalQuantity,
                                Math.max(0, Number(e.target.value) || 0)
                              ),
                            }))
                          }
                          disabled={!r.buyPrice}
                          className="w-20 px-2 py-1 text-right text-xs font-bold rounded-md border border-slate-300 bg-white disabled:opacity-40"
                        />
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {!r.buyPrice ? (
                          <span className="text-[11px] text-amber-600 font-medium">
                            매수가 미입력
                          </span>
                        ) : (
                          <div>
                            <div
                              className={`font-bold ${
                                r.simulatedGainKrw > 0
                                  ? 'text-rose-600'
                                  : r.simulatedGainKrw < 0
                                  ? 'text-blue-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              {r.simulatedGainKrw > 0 ? '+' : ''}
                              {formatMoney(r.simulatedGainKrw, 'KRW')}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              전량 시 {r.fullGainKrw > 0 ? '+' : ''}
                              {formatMoney(r.fullGainKrw, 'KRW')}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!r.buyPrice}
                            onClick={() =>
                              setSellQtyMap((prev) => ({
                                ...prev,
                                [h.code]: h.totalQuantity,
                              }))
                            }
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 disabled:opacity-40"
                          >
                            전량
                          </button>
                          {r.buyPrice > 0 && r.gainPerShareKrw > 0 && (
                            <button
                              type="button"
                              onClick={() => handleFitAllowance(h.code)}
                              className="px-2 py-1 text-[11px] font-bold rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                              title="남은 250만원 비과세 한도에 딱 맞는 최대 매도 수량 자동 입력"
                            >
                              한도 맞춤
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. 직접 매매 추가 (포트폴리오 외 종목 간편 계산) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              직접 매매 추가 시뮬레이션 (선택)
            </h3>
            <p className="text-[11px] text-slate-400">
              포트폴리오에 등록되지 않은 미국주식 매매 건을 추가해 함께 합산 계산할 수 있습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddCustomRow}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            매매 건 추가
          </button>
        </div>

        {customRowsCalc.length > 0 && (
          <div className="space-y-2 pt-1">
            {customRowsCalc.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              >
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) =>
                    setCustomRows((prev) =>
                      prev.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r))
                    )
                  }
                  placeholder="종목명"
                  className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={row.buyPriceUsd}
                  onChange={(e) =>
                    setCustomRows((prev) =>
                      prev.map((r) =>
                        r.id === row.id ? { ...r, buyPriceUsd: e.target.value } : r
                      )
                    )
                  }
                  placeholder="매수가 ($)"
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={row.sellPriceUsd}
                  onChange={(e) =>
                    setCustomRows((prev) =>
                      prev.map((r) =>
                        r.id === row.id ? { ...r, sellPriceUsd: e.target.value } : r
                      )
                    )
                  }
                  placeholder="매도가 ($)"
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={row.qty}
                  onChange={(e) =>
                    setCustomRows((prev) =>
                      prev.map((r) => (r.id === row.id ? { ...r, qty: e.target.value } : r))
                    )
                  }
                  placeholder="수량"
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
                <div
                  className={`ml-auto font-bold ${
                    row.gainKrw > 0
                      ? 'text-rose-600'
                      : row.gainKrw < 0
                      ? 'text-blue-600'
                      : 'text-slate-400'
                  }`}
                >
                  {row.gainKrw > 0 ? '+' : ''}
                  {formatMoney(row.gainKrw, 'KRW')}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCustomRows((prev) => prev.filter((r) => r.id !== row.id))
                  }
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                  title="삭제"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 안내 문구 */}
      <div className="flex items-start gap-2 text-[11px] text-slate-400 px-1">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <p>
          실제 해외주식 양도소득세는 매수·매도 결제일(T+1) 기준 서울외국환중개 기준환율, 증권사별
          취득가액 산정 방식(이동평균법/선입선출법), 실제 매매 수수료에 따라 차이가 발생할 수
          있습니다. 또한 연 250만 원 기본공제는 명의자(인당) 기준으로 적용됩니다.
        </p>
      </div>
    </div>
  );
};
