import React, { useState, useEffect, useRef } from 'react';
import { Search, Building2 } from 'lucide-react';
import { StockSearchResult } from '../types';

interface StockSearchBarProps {
  onSelectStock: (code: string) => void;
  currentCode?: string;
}

const QUICK_PICKS = [
  { code: '005930', label: '삼성전자' },
  { code: '005380', label: '현대차' },
  { code: '458730', label: 'TIGER 미국배당다우존스' },
  { code: '352540', label: 'KODEX 일본부동산리츠(H)' },
  { code: 'SCHD.K', label: '🇺🇸 SCHD' },
  { code: 'O', label: '🇺🇸 리얼티 인컴 (O)' }
];

export const StockSearchBar: React.FC<StockSearchBarProps> = ({
  onSelectStock,
  currentCode
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<StockSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setIsOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        const data = await res.json();
        setResults(data.results || []);
        setIsOpen(true);
      } catch (err) {
        console.error('검색 실패:', err);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (code: string) => {
    onSelectStock(code);
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm mb-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* 검색 입력창 */}
        <div ref={searchRef} className="relative flex-1 max-w-xl">
          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => query.trim() && setIsOpen(true)}
              placeholder="국내·미국 종목명, ETF 또는 티커 검색 (예: 삼성전자, TIGER 미국배당, SCHD, O)"
              className="w-full pl-11 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
          </div>

          {/* 자동완성 드롭다운 */}
          {isOpen && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl max-h-72 overflow-y-auto z-50 divide-y divide-slate-100">
              {loading ? (
                <div className="p-4 text-center text-sm text-slate-500">검색 중...</div>
              ) : results.length > 0 ? (
                results.map((item) => (
                  <button
                    key={item.code}
                    onClick={() => handleSelect(item.code)}
                    className="w-full px-4 py-3 text-left hover:bg-emerald-50 flex items-center justify-between transition-colors group"
                  >
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-slate-400 group-hover:text-emerald-600" />
                      <span className="font-medium text-slate-800 text-sm group-hover:text-emerald-700">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.region === 'US' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                          🇺🇸 {item.market}
                        </span>
                      )}
                      {item.region !== 'US' && item.market && (
                        <span
                          className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                            item.market === 'ETF'
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {item.market}
                        </span>
                      )}
                      <span className="text-xs font-mono text-slate-400">
                        {item.ticker || item.code}
                      </span>
                    </div>
                  </button>
                ))
              ) : (
                <div className="p-4 text-center text-sm text-slate-500">
                  검색 결과가 없습니다.
                </div>
              )}
            </div>
          )}
        </div>

        {/* 인기 종목 빠른 선택 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400 mr-1">빠른 조회:</span>
          {QUICK_PICKS.map((pick) => {
            const isSelected = currentCode === pick.code;
            return (
              <button
                key={pick.code}
                onClick={() => handleSelect(pick.code)}
                className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-bold'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {pick.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
