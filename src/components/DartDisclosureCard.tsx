import React, { useState, useEffect } from 'react';
import { FileText, KeyRound, ExternalLink, CheckCircle2, CalendarCheck2, ShieldCheck } from 'lucide-react';
import { DartStockInfo } from '../types';

interface DartDisclosureCardProps {
  code: string;
  stockName: string;
}

export const DartDisclosureCard: React.FC<DartDisclosureCardProps> = ({ code, stockName }) => {
  const [dartData, setDartData] = useState<DartStockInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [showKeyEdit, setShowKeyEdit] = useState(false);

  const fetchDartInfo = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/stocks/${encodeURIComponent(code)}/dart`);
      const data = await res.json();
      setDartData(data);
    } catch (e) {
      console.error('DART 정보 조회 실패:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDartInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    try {
      const res = await fetch('/api/dart/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKeyInput.trim() })
      });
      if (res.ok) {
        setApiKeyInput('');
        setShowKeyEdit(false);
        await fetchDartInfo();
      } else {
        const err = await res.json();
        alert(err.error || '인증키 저장 실패');
      }
    } catch {
      alert('인증키 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingKey(false);
    }
  };

  // 인증키 미설정 상태: 키 입력 배너 표시
  if (dartData && !dartData.configured) {
    return (
      <div className="bg-gradient-to-r from-slate-50 to-blue-50/60 rounded-2xl border border-blue-200 p-6 shadow-sm mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-900 font-bold text-base">
              <KeyRound className="w-5 h-5 text-blue-600" />
              <span>금융감독원 OpenDART 공식 배당 공시 연동</span>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              발급받으신 OpenDART 인증키를 입력하시면 <strong>실제 배당기준일·지급예정일·보통주/우선주 확정 배당금 및 공시 원문</strong>을 바로 조회할 수 있습니다.
            </p>
          </div>

          <form onSubmit={handleSaveKey} className="flex items-center gap-2 w-full md:w-auto">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="OpenDART 인증키 (40자리)"
              className="flex-1 md:w-64 px-3 py-2 text-xs bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={savingKey}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-sm whitespace-nowrap transition-colors"
            >
              {savingKey ? '연동 중...' : '인증키 저장'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (dartData && dartData.supported === false) {
    return null;
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm mb-6 space-y-5">
      {/* 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">
              {stockName} OpenDART 공식 배당 공시 내역
            </h2>
            <span className="text-[11px] px-2 py-0.5 bg-blue-50 text-blue-700 font-semibold rounded-full border border-blue-200">
              금융감독원 전자공시
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            사업보고서 확정 배당금(보통주/우선주) 및 최근 현금·현물배당 결정 공시 기준
          </p>
        </div>

        <button
          onClick={() => setShowKeyEdit(!showKeyEdit)}
          className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
        >
          <KeyRound className="w-3.5 h-3.5" />
          인증키 변경
        </button>
      </div>

      {/* 인증키 재설정 폼 */}
      {showKeyEdit && (
        <form onSubmit={handleSaveKey} className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="새로운 OpenDART 인증키 입력"
            className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={savingKey}
            className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            저장
          </button>
        </form>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">
          OpenDART 전자공시 데이터를 불러오는 중입니다...
        </div>
      ) : dartData?.error ? (
        <div className="p-4 bg-red-50 text-red-700 text-xs rounded-xl border border-red-100">
          {dartData.error}
        </div>
      ) : dartData ? (
        <div className="space-y-5">
          {/* 1. 사업보고서 공식 확정 배당 요약 (보통주 vs 우선주) */}
          {dartData.officialSummary && (
            <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900 mb-3">
                <CheckCircle2 className="w-4 h-4 text-blue-600" />
                <span>{dartData.officialSummary.year}년 사업보고서 공식 배당 확정치</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-white rounded-lg p-3 border border-blue-100">
                  <div className="text-slate-400 mb-0.5">보통주 1주당 배당금</div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {dartData.officialSummary.commonDps !== null
                      ? `${dartData.officialSummary.commonDps.toLocaleString()}원`
                      : '-'}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-blue-100">
                  <div className="text-slate-400 mb-0.5">우선주 1주당 배당금</div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {dartData.officialSummary.preferredDps !== null
                      ? `${dartData.officialSummary.preferredDps.toLocaleString()}원`
                      : '해당 없음'}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-blue-100">
                  <div className="text-slate-400 mb-0.5">공식 현금배당성향</div>
                  <div className="text-sm font-extrabold text-blue-700">
                    {dartData.officialSummary.payoutRatio !== null
                      ? `${dartData.officialSummary.payoutRatio}%`
                      : '-'}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-blue-100">
                  <div className="text-slate-400 mb-0.5">배당금 총액</div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {dartData.officialSummary.totalDividendMillion !== null
                      ? `${dartData.officialSummary.totalDividendMillion.toLocaleString()}백만원`
                      : '-'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. 최근 현금·현물배당 결정 공시 (배당기준일 & 지급예정일) */}
          {dartData.decisions && dartData.decisions.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 mb-2.5 flex items-center gap-1.5">
                <CalendarCheck2 className="w-4 h-4 text-emerald-600" />
                최근 현금·현물배당 결정 공시 (배당기준일 · 지급예정일)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-2.5">배당 구분</th>
                      <th className="px-4 py-2.5">배당기준일</th>
                      <th className="px-4 py-2.5">지급예정일</th>
                      <th className="px-4 py-2.5 text-right">보통주 (원)</th>
                      <th className="px-4 py-2.5 text-right">우선주 (원)</th>
                      <th className="px-4 py-2.5 text-center">공시 원문</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {dartData.decisions.map((d) => (
                      <tr key={d.rceptNo} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{d.divType}</td>
                        <td className="px-4 py-2.5 font-medium text-blue-700">
                          {d.recordDate || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{d.payDate || '-'}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                          {d.commonDps !== null ? `${d.commonDps.toLocaleString()}원` : '-'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-slate-700">
                          {d.preferredDps !== null ? `${d.preferredDps.toLocaleString()}원` : '-'}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <a
                            href={d.dartUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                          >
                            원문 <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. 최근 배당 관련 전자공시 목록 */}
          {dartData.disclosures && dartData.disclosures.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-slate-500" />
                최근 배당 관련 공시 목록 (1년)
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                {dartData.disclosures.slice(0, 5).map((disc) => (
                  <a
                    key={disc.rceptNo}
                    href={disc.dartUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors text-xs"
                  >
                    <span className="font-medium text-slate-800 hover:text-blue-700 truncate pr-4">
                      {disc.reportName}
                    </span>
                    <div className="flex items-center gap-3 flex-shrink-0 text-slate-400">
                      <span>{disc.rceptDate}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-500" />
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {(!dartData.decisions || dartData.decisions.length === 0) &&
            (!dartData.disclosures || dartData.disclosures.length === 0) &&
            !dartData.officialSummary && (
              <div className="py-4 text-center text-xs text-slate-400">
                최근 1년간 OpenDART에 접수된 배당 관련 공시가 없습니다.
              </div>
            )}
        </div>
      ) : null}
    </div>
  );
};
