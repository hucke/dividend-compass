import React, { useState } from 'react';
import { DividendHistoryItem, DetailedDividendItem, CurrencyType } from '../types';
import { formatMoney } from '../utils/format';
import { CalendarDays, Layers } from 'lucide-react';

interface DividendHistoryTableProps {
  history: DividendHistoryItem[];
  detailedHistory?: DetailedDividendItem[];
  currency?: CurrencyType;
}

export const DividendHistoryTable: React.FC<DividendHistoryTableProps> = ({
  history,
  detailedHistory,
  currency = 'KRW'
}) => {
  const [viewMode, setViewMode] = useState<'detailed' | 'yearly'>(
    detailedHistory && detailedHistory.length > 0 ? 'detailed' : 'yearly'
  );

  if ((!history || history.length === 0) && (!detailedHistory || detailedHistory.length === 0)) {
    return null;
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-emerald-600" />
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              {viewMode === 'detailed' ? '상세 배당 지급 이력 (월별 / 분기별)' : '연도별 배당 지표 요약'}
            </h3>
            <p className="text-xs text-slate-400">
              {viewMode === 'detailed'
                ? '실제 분기·월별 배당 기준월 및 지급 금액 내역'
                : '결산 연도별 연간 합계 및 예상치'}
            </p>
          </div>
        </div>

        {/* 보기 전환 토글 */}
        {detailedHistory && detailedHistory.length > 0 && (
          <div className="inline-flex p-1 bg-slate-100 rounded-xl text-xs font-semibold gap-1">
            <button
              onClick={() => setViewMode('detailed')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                viewMode === 'detailed'
                  ? 'bg-white text-emerald-700 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              월별 / 분기별 이력
            </button>
            <button
              onClick={() => setViewMode('yearly')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                viewMode === 'yearly'
                  ? 'bg-white text-emerald-700 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              연도별 요약
            </button>
          </div>
        )}
      </div>

      {/* 1. 월별 / 분기별 상세 지급 이력 테이블 */}
      {viewMode === 'detailed' && detailedHistory && detailedHistory.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
              <tr>
                <th className="px-6 py-3">배당 기준월</th>
                <th className="px-6 py-3">지급(예정) 시기</th>
                <th className="px-6 py-3">배당 구분</th>
                <th className="px-6 py-3 text-right">1주당 배당금 (분배금)</th>
                <th className="px-6 py-3 text-center">지급 상태</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {detailedHistory.map((item, idx) => (
                <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-6 py-3.5 font-semibold text-slate-900">
                    {item.baseDate}
                  </td>
                  <td className="px-6 py-3.5 text-slate-600">
                    {item.paymentMonth}
                  </td>
                  <td className="px-6 py-3.5">
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-medium">
                      {item.type}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right font-bold">
                    {item.status === '미지급' ? (
                      <span className="text-slate-400">{currency === 'USD' ? '$0.00' : '0원'} (미지급)</span>
                    ) : item.dps !== null && item.dps !== undefined ? (
                      <span className="text-emerald-700">{formatMoney(item.dps, currency)}</span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-center">
                    {item.status === '지급완료' ? (
                      <span className="text-[11px] bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded-full border border-emerald-200">
                        지급완료
                      </span>
                    ) : item.status === '미지급' ? (
                      <span className="text-[11px] bg-slate-100 text-slate-500 font-medium px-2 py-0.5 rounded-full">
                        미지급
                      </span>
                    ) : (
                      <span className="text-[11px] bg-amber-50 text-amber-700 font-semibold px-2 py-0.5 rounded-full border border-amber-200">
                        {item.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* 2. 연도별 배당 지표 요약 테이블 */
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
              <tr>
                <th className="px-6 py-3">결산 연월</th>
                <th className="px-6 py-3 text-right">주당배당금 ({currency === 'USD' ? 'USD' : '원'})</th>
                <th className="px-6 py-3 text-right">시가배당률(%)</th>
                <th className="px-6 py-3 text-right">배당성향(%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {history.map((item, idx) => (
                <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-6 py-3.5 font-medium text-slate-900 flex items-center gap-2">
                    <span>{item.period}</span>
                    {item.period.includes('(E)') && (
                      <span className="text-[10px] bg-amber-50 text-amber-700 font-semibold px-1.5 py-0.5 rounded border border-amber-200">
                        예상치
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-right font-semibold text-emerald-700">
                    {formatMoney(item.dps, currency)}
                  </td>
                  <td className="px-6 py-3.5 text-right font-medium">
                    {item.yield !== null ? `${item.yield.toFixed(2)}%` : '-'}
                  </td>
                  <td className="px-6 py-3.5 text-right text-slate-600">
                    {item.payoutRatio !== null ? `${item.payoutRatio.toFixed(1)}%` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
