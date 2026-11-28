import React from 'react';
import { Percent, Coins, PieChart, Calendar, ArrowUpRight, ExternalLink } from 'lucide-react';
import { StockDividendData } from '../types';
import { formatMoney } from '../utils/format';

interface DividendOverviewCardProps {
  data: StockDividendData;
}

export const DividendOverviewCard: React.FC<DividendOverviewCardProps> = ({ data }) => {
  const {
    name,
    code,
    ticker,
    region,
    currency = 'KRW',
    currentPrice,
    per,
    pbr,
    dividendCycle,
    paymentMonths,
    dividendAt,
    exDividendAt,
    latest
  } = data;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm mb-6">
      {/* 종목 기본 헤더 */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-100 pb-5 mb-6 gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-900">{name}</h1>
            <span className="text-sm font-mono px-2.5 py-0.5 bg-slate-100 text-slate-600 rounded-md">
              {code}
            </span>
            {region === 'US' && (
              <span className="text-xs px-2.5 py-0.5 bg-blue-50 text-blue-700 font-semibold rounded-md border border-blue-200">
                🇺🇸 미국 (USD)
              </span>
            )}
            <span className="text-xs px-2.5 py-0.5 bg-emerald-50 text-emerald-700 font-semibold rounded-md border border-emerald-200">
              {dividendCycle}
            </span>
            {region !== 'US' ? (
              <a
                href={`https://finance.naver.com/item/main.naver?code=${code}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 bg-green-50 text-green-700 hover:bg-green-100 font-semibold rounded-md border border-green-200 transition-colors"
                title="네이버 파이낸스(증권)에서 상세 시세 및 차트 보기"
              >
                <span>네이버 증권</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <a
                href={`https://finance.yahoo.com/quote/${encodeURIComponent(ticker || code.split('.')[0])}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 bg-purple-50 text-purple-700 hover:bg-purple-100 font-semibold rounded-md border border-purple-200 transition-colors"
                title="Yahoo Finance에서 상세 시세 및 배당 내역 보기"
              >
                <span>Yahoo Finance</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {region === 'US'
              ? `미국 증권 공시 데이터 기준${exDividendAt ? ` · 최근 배당락일: ${exDividendAt}` : ''}${dividendAt ? ` · 지급일: ${dividendAt}` : ''}`
              : '국내 상장사 공시 및 네이버 금융 최신 데이터 기준'}
          </p>
        </div>

        <div className="text-right">
          <div className="text-xs text-slate-400">현재가</div>
          <div className="text-2xl font-extrabold text-slate-900">
            {formatMoney(currentPrice, currency)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {per !== null
              ? `PER ${per.toFixed(1)}배 · PBR ${pbr !== null ? pbr.toFixed(2) : '-'}배`
              : data.isEtf
                ? '상장지수펀드 (ETF)'
                : '-'}
          </div>
        </div>
      </div>

      {/* 4대 배당 핵심 지표 카드 그리드 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 시가배당률 */}
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50/50 rounded-xl p-4 border border-emerald-100">
          <div className="flex items-center justify-between text-emerald-800 text-xs font-semibold mb-2">
            <span>시가배당률 / 분배율 (예상)</span>
            <Percent className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700">
            {latest?.yield !== null && latest?.yield !== undefined ? `${latest.yield.toFixed(2)}%` : '-'}
          </div>
          <div className="text-xs text-emerald-600/80 mt-1 flex items-center gap-0.5">
            <ArrowUpRight className="w-3 h-3" /> 현재가 대비 연간 예상 수익률
          </div>
        </div>

        {/* 1주당 배당금 (DPS) */}
        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
          <div className="flex items-center justify-between text-slate-600 text-xs font-semibold mb-2">
            <span>1주당 배당금 (분배금)</span>
            <Coins className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-800">
            {formatMoney(latest?.dps, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            연간 환산 주당 현금분배금
          </div>
        </div>

        {/* 배당성향 */}
        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
          <div className="flex items-center justify-between text-slate-600 text-xs font-semibold mb-2">
            <span>배당성향 (Payout Ratio)</span>
            <PieChart className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-800">
            {latest?.payoutRatio !== null && latest?.payoutRatio !== undefined ? `${latest.payoutRatio.toFixed(1)}%` : '-'}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            당기순이익 중 배당금 지급 비율
          </div>
        </div>

        {/* 배당락 및 지급 주기 */}
        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
          <div className="flex items-center justify-between text-slate-600 text-xs font-semibold mb-2">
            <span>배당 주기 및 예상 지급월</span>
            <Calendar className="w-4 h-4 text-purple-500" />
          </div>
          {(() => {
            if (dividendCycle.includes('월배당')) {
              return (
                <>
                  <div className="text-base font-bold text-slate-800 mt-1">
                    매월 지급 (연 12회)
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {code === '352540'
                      ? '매월 말 분배락 (2026년 4월 미지급)'
                      : '월지급식 ETF 분배 일정 기준'}
                  </div>
                </>
              );
            }
            if (region === 'US' && paymentMonths && paymentMonths.length > 0 && !dividendCycle.includes('월배당')) {
              return (
                <>
                  <div className="text-base font-bold text-slate-800 mt-1">
                    {paymentMonths.map(m => `${m}월`).join(' / ')}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    미국 배당 공시 지급월 기준
                  </div>
                </>
              );
            }
            if (dividendCycle.includes('분기배당')) {
              return (
                <>
                  <div className="text-base font-bold text-slate-800 mt-1">
                    4월 / 5월 / 8월 / 11월
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    결산(4월) 및 분기배당(5·8·11월)
                  </div>
                </>
              );
            }
            if (dividendCycle.includes('반기배당')) {
              return (
                <>
                  <div className="text-base font-bold text-slate-800 mt-1">
                    4월 / 8월 (연 2회)
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    결산(4월) 및 중간배당(8월)
                  </div>
                </>
              );
            }
            if (dividendCycle.includes('ETF')) {
              return (
                <>
                  <div className="text-base font-bold text-slate-800 mt-1">
                    1·4·7·10월 (또는 결산)
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    ETF 분배락 기준 분기/연간 지급
                  </div>
                </>
              );
            }
            return (
              <>
                <div className="text-base font-bold text-slate-800 mt-1">
                  매년 4월 (결산배당)
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  12월 결산법인 정기주총 후 지급
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
