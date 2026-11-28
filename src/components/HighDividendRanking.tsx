import React, { useState, useEffect } from 'react';
import { Trophy, ArrowRight, Sparkles, Layers, Filter } from 'lucide-react';
import { HighDividendItem } from '../types';

interface HighDividendRankingProps {
  onSelectStock: (code: string) => void;
}

export const HighDividendRanking: React.FC<HighDividendRankingProps> = ({ onSelectStock }) => {
  const [market, setMarket] = useState<'all' | '0' | '1' | 'etf'>('all');
  const [etfFilter, setEtfFilter] = useState<'all' | 'exclude_covered' | 'only_covered'>('all');
  const [rankings, setRankings] = useState<HighDividendItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchRankings = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/rankings/dividend-yield?market=${market}`);
        const data = await res.json();
        setRankings(data.rankings || []);
      } catch (err) {
        console.error('고배당 랭킹 조회 실패:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchRankings();
  }, [market]);

  const isEtfTab = market === 'etf';

  // ETF 탭일 때 커버드콜 필터 적용
  const isCoveredCall = (name: string) =>
    /커버드콜|타겟위클리|타겟데일리|프리미엄/.test(name);

  const displayedRankings = isEtfTab
    ? rankings.filter((item) => {
        if (etfFilter === 'exclude_covered') return !isCoveredCall(item.name);
        if (etfFilter === 'only_covered') return isCoveredCall(item.name);
        return true;
      })
    : rankings;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      {/* 랭킹 헤더 & 탭 */}
      <div className="p-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {isEtfTab ? (
              <Layers className="w-5 h-5 text-purple-600" />
            ) : (
              <Trophy className="w-5 h-5 text-amber-500" />
            )}
            <h2 className="text-xl font-bold text-slate-900">
              {isEtfTab ? '국내 고배당 ETF TOP 랭킹' : '국내 고배당주 TOP 랭킹'}
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {isEtfTab
              ? '국내 상장 배당·리츠·커버드콜 ETF 중 최근 12개월(TTM) 분배율이 높은 상위 종목입니다.'
              : '현재 주가 대비 시가배당률이 가장 높은 국내 상장 주식들을 실시간으로 정렬합니다.'}
          </p>
        </div>

        {/* 시장 / ETF 선택 탭 */}
        <div className="inline-flex p-1 bg-slate-100 rounded-xl text-xs font-semibold gap-1">
          <button
            onClick={() => setMarket('all')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              market === 'all'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            전체 주식
          </button>
          <button
            onClick={() => setMarket('0')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              market === '0'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            KOSPI
          </button>
          <button
            onClick={() => setMarket('1')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              market === '1'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            KOSDAQ
          </button>
          <button
            onClick={() => setMarket('etf')}
            className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
              market === 'etf'
                ? 'bg-purple-600 text-white shadow-sm font-bold'
                : 'text-purple-700 hover:bg-purple-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            ETF
          </button>
        </div>
      </div>

      {/* ETF 전용 커버드콜 필터 바 */}
      {isEtfTab && (
        <div className="px-6 py-3 bg-purple-50/50 border-b border-purple-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-purple-900 font-semibold">
            <Filter className="w-3.5 h-3.5 text-purple-600" />
            <span>커버드콜 ETF 필터:</span>
            <div className="inline-flex bg-white p-0.5 rounded-lg border border-purple-200 gap-0.5">
              <button
                onClick={() => setEtfFilter('all')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  etfFilter === 'all'
                    ? 'bg-purple-600 text-white font-bold'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                전체 ETF
              </button>
              <button
                onClick={() => setEtfFilter('exclude_covered')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  etfFilter === 'exclude_covered'
                    ? 'bg-purple-600 text-white font-bold'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                커버드콜 제외 (배당·리츠)
              </button>
              <button
                onClick={() => setEtfFilter('only_covered')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  etfFilter === 'only_covered'
                    ? 'bg-purple-600 text-white font-bold'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                커버드콜만 보기
              </button>
            </div>
          </div>
          <span className="text-[11px] text-purple-600 font-medium">
            표시된 종목: {displayedRankings.length}개
          </span>
        </div>
      )}

      {/* 랭킹 테이블 */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
            <tr>
              <th className="px-6 py-3 text-center w-16">순위</th>
              <th className="px-6 py-3">종목명</th>
              <th className="px-6 py-3 text-center">{isEtfTab ? '분배 주기' : '시장'}</th>
              <th className="px-6 py-3 text-right">현재가</th>
              <th className="px-6 py-3 text-right">
                {isEtfTab ? '연간 분배금 (추정)' : '주당배당금'}
              </th>
              <th className="px-6 py-3 text-right">
                {isEtfTab ? 'TTM 분배율' : '시가배당률'}
              </th>
              <th className="px-6 py-3 text-right">
                {isEtfTab ? '시가총액' : '배당성향'}
              </th>
              <th className="px-6 py-3 text-center w-24">상세</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  {isEtfTab ? '국내 고배당 ETF 랭킹을 집계 중입니다...' : '고배당 랭킹 불러오는 중...'}
                </td>
              </tr>
            ) : displayedRankings.length > 0 ? (
              displayedRankings.map((stock, idx) => (
                <tr
                  key={stock.code}
                  onClick={() => onSelectStock(stock.code)}
                  className="hover:bg-emerald-50/50 cursor-pointer transition-colors group"
                >
                  <td className="px-6 py-4 text-center font-bold">
                    {idx === 0 && <span className="text-amber-500 font-extrabold text-base">🥇 1</span>}
                    {idx === 1 && <span className="text-slate-400 font-extrabold text-base">🥈 2</span>}
                    {idx === 2 && <span className="text-amber-700 font-extrabold text-base">🥉 3</span>}
                    {idx > 2 && <span className="text-slate-500">{idx + 1}</span>}
                  </td>
                  <td className="px-6 py-4">
                    <div className="font-semibold text-slate-900 group-hover:text-emerald-700 transition-colors">
                      {stock.name}
                    </div>
                    <div className="text-xs font-mono text-slate-400">
                      {stock.code}
                      {stock.issuerName ? ` · ${stock.issuerName}` : ''}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-center">
                    {isEtfTab ? (
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-medium ${
                          stock.dividendCycle?.includes('월배당')
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {stock.dividendCycle || 'ETF'}
                      </span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded">
                        {stock.market}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right font-medium text-slate-900">
                    {stock.currentPrice !== null ? `${stock.currentPrice.toLocaleString()}원` : '-'}
                  </td>
                  <td className="px-6 py-4 text-right font-medium text-slate-800">
                    {stock.dps !== null ? `${stock.dps.toLocaleString()}원` : '-'}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span
                      className={`inline-flex items-center gap-1 font-bold px-2 py-1 rounded-md ${
                        isEtfTab
                          ? 'text-purple-700 bg-purple-50'
                          : 'text-emerald-700 bg-emerald-50'
                      }`}
                    >
                      <Sparkles
                        className={`w-3 h-3 ${isEtfTab ? 'text-purple-600' : 'text-emerald-600'}`}
                      />
                      {stock.yield !== null ? `${stock.yield.toFixed(2)}%` : '-'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right text-slate-500">
                    {isEtfTab
                      ? stock.marketSum
                        ? `${stock.marketSum.toLocaleString()}억`
                        : '-'
                      : stock.payoutRatio !== null
                        ? `${stock.payoutRatio.toFixed(1)}%`
                        : '-'}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <button className="text-xs font-semibold text-emerald-600 group-hover:text-emerald-700 inline-flex items-center gap-0.5">
                      조회 <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  랭킹 데이터가 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
