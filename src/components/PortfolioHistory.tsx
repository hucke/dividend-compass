import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { History, Coins } from 'lucide-react';
import { PortfolioHistoryResult } from '../types';
import { formatMoney, formatCompactAxis } from '../utils/format';

interface PortfolioHistoryProps {
  data: PortfolioHistoryResult | null;
  loading: boolean;
}

export const PortfolioHistory: React.FC<PortfolioHistoryProps> = ({ data, loading }) => {
  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
        <div className="text-slate-600 font-medium text-sm">보유 종목 배당 이력을 분석 중입니다...</div>
      </div>
    );
  }

  if (!data || data.yearlyTotals.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
        등록된 보유 종목의 배당 이력 데이터가 없습니다.
      </div>
    );
  }

  const { yearlyTotals, itemsHistory } = data;
  const currency = data.currency || 'KRW';

  return (
    <div className="space-y-6">
      {/* 1. 연도별 보유 포트폴리오 총 배당금 추이 차트 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-emerald-600" />
              <h3 className="text-lg font-bold text-slate-900">
                내 보유 수량 기준 연도별 총 배당 수령액 추이
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              현재 보유 수량을 기준으로 각 연도별 실제로 수령했거나 예상되는 총 배당금입니다.
            </p>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={yearlyTotals} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="period" stroke="#94a3b8" tick={{ fontSize: 12 }} />
              <YAxis
                stroke="#94a3b8"
                tickFormatter={(v) => formatCompactAxis(v, currency)}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                formatter={(val: number) => [formatMoney(val, currency), '총 배당 수령액']}
                labelStyle={{ fontWeight: 'bold' }}
              />
              <Bar dataKey="totalDividend" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. 각 종목별 연도별 배당 이력 상세 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-slate-900 text-base">종목별 과거 배당 이력 & 수령액 내역</h3>
          </div>
          <span className="text-xs text-slate-400">보유 수량 비례 배당금</span>
        </div>

        <div className="divide-y divide-slate-100">
          {itemsHistory.map((stock) => (
            <div key={stock.code} className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <h4 className="text-base font-bold text-slate-900">{stock.name}</h4>
                  <span className="text-xs font-mono text-slate-400 px-2 py-0.5 bg-slate-100 rounded">
                    {stock.code}
                  </span>
                  <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full font-medium border border-emerald-200">
                    보유 수량: {stock.quantity.toLocaleString()}주
                  </span>
                </div>
                {stock.currentPrice && (
                  <div className="text-xs text-slate-500">
                    현재가: {formatMoney(stock.currentPrice, stock.currency || currency)}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-medium">
                    <tr>
                      <th className="px-4 py-2.5">결산 기준</th>
                      <th className="px-4 py-2.5 text-right">주당 배당금(DPS)</th>
                      <th className="px-4 py-2.5 text-right">시가배당률</th>
                      <th className="px-4 py-2.5 text-right">배당성향</th>
                      <th className="px-4 py-2.5 text-right font-bold text-emerald-800">내 수령 배당금</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {stock.history.map((h, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 font-medium text-slate-800">
                          {h.period}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium">
                          {formatMoney(h.dps, stock.currency || currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600">
                          {h.yield !== null ? `${h.yield.toFixed(2)}%` : '-'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600">
                          {h.payoutRatio !== null ? `${h.payoutRatio.toFixed(1)}%` : '-'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-emerald-600">
                          {formatMoney(h.myReceived, stock.currency || currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
