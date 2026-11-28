import React from 'react';
import { Layers, Building2, Info, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { EtfHoldingItem, EtfInfo } from '../types';

interface EtfPortfolioCardProps {
  stockName: string;
  etfInfo?: EtfInfo | null;
  portfolio?: EtfHoldingItem[] | null;
}

const PORTFOLIO_COLORS = [
  '#10b981', // emerald-500
  '#6366f1', // indigo-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#06b6d4', // cyan-500
  '#ec4899', // pink-500
  '#3b82f6', // blue-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
  '#84cc16', // lime-500
  '#94a3b8', // slate-400 (기타)
];

export const EtfPortfolioCard: React.FC<EtfPortfolioCardProps> = ({
  stockName,
  etfInfo,
  portfolio
}) => {
  if (!etfInfo && (!portfolio || portfolio.length === 0)) {
    return null;
  }

  // 도넛 차트용 데이터 (상위 종목 + 기타 합산)
  const topSum = portfolio ? portfolio.reduce((acc, item) => acc + item.weight, 0) : 0;
  const etcWeight = Math.max(0, Number((100 - topSum).toFixed(1)));
  const pieData = portfolio
    ? [
        ...portfolio.map((item) => ({
          name: item.name,
          value: item.weight
        })),
        ...(etcWeight > 0.5 ? [{ name: '기타 종목 및 현금', value: etcWeight }] : [])
      ]
    : [];

  const renderReturnRate = (rate?: number | null) => {
    if (rate === undefined || rate === null) return '-';
    const isPositive = rate > 0;
    const isNegative = rate < 0;
    return (
      <span
        className={`font-bold ${
          isPositive ? 'text-red-500' : isNegative ? 'text-blue-500' : 'text-slate-600'
        }`}
      >
        {isPositive ? `+${rate.toFixed(2)}%` : `${rate.toFixed(2)}%`}
      </span>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm mb-6 space-y-6">
      {/* 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-purple-600" />
            <h2 className="text-lg font-bold text-slate-900">
              {stockName} ETF 포트폴리오 & 운용 정보
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            기초지수 추종 전략, 운용 보수 및 상위 편입 구성종목 비중
          </p>
        </div>
        {etfInfo?.issuerName && (
          <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 bg-purple-50 text-purple-700 font-semibold rounded-full border border-purple-200">
            <Building2 className="w-3.5 h-3.5" />
            {etfInfo.issuerName}
          </span>
        )}
      </div>

      {/* ETF 운용 핵심 지표 요약 */}
      {etfInfo && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 col-span-2 sm:col-span-1 lg:col-span-2">
            <div className="text-[11px] text-slate-400 font-medium mb-1">기초지수</div>
            <div className="text-xs font-bold text-slate-800 line-clamp-2" title={etfInfo.baseIndex || ''}>
              {etfInfo.baseIndex || '-'}
            </div>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="text-[11px] text-slate-400 font-medium mb-1">순자산총액</div>
            <div className="text-sm font-bold text-slate-800">{etfInfo.totalNav || '-'}</div>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="text-[11px] text-slate-400 font-medium mb-1">총 보수 (연)</div>
            <div className="text-sm font-bold text-slate-800">
              {etfInfo.totalFee !== null && etfInfo.totalFee !== undefined ? `${etfInfo.totalFee}%` : '-'}
            </div>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="text-[11px] text-slate-400 font-medium mb-1">3개월 수익률</div>
            <div className="text-sm">{renderReturnRate(etfInfo.returnRate3m)}</div>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="text-[11px] text-slate-400 font-medium mb-1">1년 수익률</div>
            <div className="text-sm">{renderReturnRate(etfInfo.returnRate1y)}</div>
          </div>
        </div>
      )}

      {/* 구성종목 포트폴리오 차트 & 테이블 */}
      {portfolio && portfolio.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-2">
          {/* 좌측: 도넛 차트 */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              상위 TOP {portfolio.length} 편입 비중 (합계 {topSum.toFixed(1)}%)
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {pieData.map((_, idx) => (
                      <Cell
                        key={`cell-${idx}`}
                        fill={
                          idx === pieData.length - 1 && etcWeight > 0.5
                            ? '#cbd5e1'
                            : PORTFOLIO_COLORS[idx % (PORTFOLIO_COLORS.length - 1)]
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: number) => [`${val.toFixed(2)}%`, '편입 비중']}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#fff',
                      fontSize: '12px'
                    }}
                    itemStyle={{ color: '#34d399', fontWeight: 'bold' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 우측: 구성종목 TOP 10 테이블 */}
          <div className="lg:col-span-7 overflow-x-auto rounded-xl border border-slate-100">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-100">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10">순위</th>
                  <th className="px-3 py-2.5">구성종목명</th>
                  <th className="px-3 py-2.5">섹터/유형</th>
                  <th className="px-3 py-2.5 text-right">편입 비중</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {portfolio.map((item, idx) => {
                  const color = PORTFOLIO_COLORS[idx % (PORTFOLIO_COLORS.length - 1)];
                  return (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: color }}
                          ></span>
                          <span className="font-semibold text-slate-900">{item.name}</span>
                          {item.ticker && (
                            <span className="font-mono text-[10px] text-slate-400">
                              {item.ticker}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {item.sector ? (
                          <span className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px]">
                            {item.sector}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min((item.weight / (portfolio[0]?.weight || 10)) * 100, 100)}%`,
                                backgroundColor: color
                              }}
                            ></div>
                          </div>
                          <span className="font-bold text-slate-800 w-12">
                            {item.weight.toFixed(2)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ETF 상품 개요 설명 */}
      {etfInfo?.description && (
        <div className="bg-slate-50/80 border border-slate-100 rounded-xl p-4 text-xs text-slate-600 leading-relaxed">
          <div className="flex items-center gap-1.5 font-bold text-slate-700 mb-1.5">
            <Info className="w-3.5 h-3.5 text-slate-500" />
            상품 투자 전략 및 개요
          </div>
          <p className="whitespace-pre-line line-clamp-4">{etfInfo.description}</p>
        </div>
      )}
    </div>
  );
};
