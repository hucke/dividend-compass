import React from 'react';
import {
  TrendingUp,
  BarChart3,
  Calculator,
  Globe,
  CalendarDays,
  PieChart,
  Moon,
  Sun,
  KeyRound,
} from 'lucide-react';

export type AppTab =
  | 'simulator'
  | 'overview'
  | 'investment'
  | 'calendar'
  | 'detail'
  | 'ranking'
  | 'api';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  isDark,
  onToggleTheme,
}) => {
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* 로고 */}
          <div
            className="flex items-center gap-3 cursor-pointer"
            onClick={() => setActiveTab('simulator')}
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-md shadow-emerald-100">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-700 to-teal-700">
                배당나침반
              </span>
            </div>
          </div>

          {/* 상단 탭 네비게이션 */}
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="주요 메뉴">
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              title="나의 포트폴리오"
              aria-label="나의 포트폴리오"
              aria-current={activeTab === 'simulator' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'simulator'
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">나의 포트폴리오</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              title="종합 배당 현황"
              aria-label="종합 배당 현황"
              aria-current={activeTab === 'overview' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'overview'
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">종합 배당 현황</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('investment')}
              title="종합 투자 현황"
              aria-label="종합 투자 현황"
              aria-current={activeTab === 'investment' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'investment'
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <PieChart className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">종합 투자 현황</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              title="배당 캘린더"
              aria-label="배당 캘린더"
              aria-current={activeTab === 'calendar' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'calendar'
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">배당 캘린더</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('detail')}
              title="종목 조회"
              aria-label="종목 조회"
              aria-current={activeTab === 'detail' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'detail'
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">종목 조회</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ranking')}
              title="고배당주 랭킹"
              aria-label="고배당주 랭킹"
              aria-current={activeTab === 'ranking' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'ranking'
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">고배당주 랭킹</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('api')}
              title="API 키 통합 관리"
              aria-label="API 키 통합 관리"
              aria-current={activeTab === 'api' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'api'
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">API 관리</span>
            </button>

            {/* 라이트 / 다크 테마 전환 버튼 */}
            <button
              type="button"
              onClick={onToggleTheme}
              className="ml-1 p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              title={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
              aria-label={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
};
