import React from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { DividendHistoryItem, CurrencyType } from '../types';
import { formatMoney } from '../utils/format';

interface DividendChartProps {
  history: DividendHistoryItem[];
  stockName: string;
  currency?: CurrencyType;
}

export const DividendChart: React.FC<DividendChartProps> = ({
  history,
  stockName,
  currency = 'KRW'
}) => {
  if (!history || history.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-slate-400">
        배당 히스토리 데이터가 없습니다.
      </div>
    );
  }

  const chartData = history.map((item) => ({
    period: item.period,
    dps: item.dps || 0,
    yield: item.yield || 0
  }));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm mb-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {stockName} 연도별 배당금 및 배당수익률 추이
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            과거 실적 및 컨센서스 기준 1주당 배당금(DPS) 및 시가배당률 변화
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-emerald-500 rounded-sm"></span>
            <span className="text-slate-600">주당배당금 ({currency === 'USD' ? 'USD' : '원'})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-amber-500 rounded-full"></span>
            <span className="text-slate-600">시가배당률 (%)</span>
          </div>
        </div>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="period" stroke="#94a3b8" tick={{ fontSize: 12 }} />
            {/* 좌측 Y축: 주당배당금 */}
            <YAxis
              yAxisId="left"
              orientation="left"
              stroke="#10b981"
              tickFormatter={(v) => (currency === 'USD' ? `$${v}` : `${v.toLocaleString()}원`)}
              tick={{ fontSize: 11 }}
            />
            {/* 우측 Y축: 시가배당률 */}
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#f59e0b"
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 11 }}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  const dpsVal = payload.find(p => p.dataKey === 'dps')?.value;
                  const yldVal = payload.find(p => p.dataKey === 'yield')?.value;
                  return (
                    <div className="bg-slate-900 text-white p-3 rounded-lg shadow-xl text-xs space-y-1">
                      <div className="font-semibold text-slate-200 border-b border-slate-700 pb-1 mb-1">
                        {label}
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-emerald-400">주당배당금:</span>
                        <span className="font-bold">{dpsVal ? formatMoney(Number(dpsVal), currency) : '-'}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-amber-400">시가배당률:</span>
                        <span className="font-bold">{yldVal ? `${Number(yldVal).toFixed(2)}%` : '-'}</span>
                      </div>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Bar
              yAxisId="left"
              dataKey="dps"
              fill="#10b981"
              radius={[4, 4, 0, 0]}
              maxBarSize={45}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="yield"
              stroke="#f59e0b"
              strokeWidth={3}
              dot={{ r: 4, fill: '#f59e0b', strokeWidth: 2, stroke: '#fff' }}
              activeDot={{ r: 6 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
