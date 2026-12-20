import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Header, AppTab } from './components/Header';
import { StockDividendData } from './types';
import { TrendingUp, AlertCircle, ArrowLeft } from 'lucide-react';

// 페이지·상세 컴포넌트 코드 스플리팅 (초기 번들 최적화)
const DividendSimulator = lazy(() =>
  import('./components/DividendSimulator').then((m) => ({ default: m.DividendSimulator }))
);
const PortfolioOverviewPage = lazy(() =>
  import('./components/PortfolioOverviewPage').then((m) => ({ default: m.PortfolioOverviewPage }))
);
const InvestmentOverviewPage = lazy(() =>
  import('./components/InvestmentOverviewPage').then((m) => ({ default: m.InvestmentOverviewPage }))
);
const DividendCalendarView = lazy(() =>
  import('./components/DividendCalendarView').then((m) => ({ default: m.DividendCalendarView }))
);
const BrokerApiManagePage = lazy(() =>
  import('./components/BrokerApiManagePage').then((m) => ({ default: m.BrokerApiManagePage }))
);
const HighDividendRanking = lazy(() =>
  import('./components/HighDividendRanking').then((m) => ({ default: m.HighDividendRanking }))
);
const StockSearchBar = lazy(() =>
  import('./components/StockSearchBar').then((m) => ({ default: m.StockSearchBar }))
);
const DividendOverviewCard = lazy(() =>
  import('./components/DividendOverviewCard').then((m) => ({ default: m.DividendOverviewCard }))
);
const DividendChart = lazy(() =>
  import('./components/DividendChart').then((m) => ({ default: m.DividendChart }))
);
const DividendHistoryTable = lazy(() =>
  import('./components/DividendHistoryTable').then((m) => ({ default: m.DividendHistoryTable }))
);
const EtfPortfolioCard = lazy(() =>
  import('./components/EtfPortfolioCard').then((m) => ({ default: m.EtfPortfolioCard }))
);
const DartDisclosureCard = lazy(() =>
  import('./components/DartDisclosureCard').then((m) => ({ default: m.DartDisclosureCard }))
);
const PortfolioDartAlerts = lazy(() =>
  import('./components/PortfolioDartAlerts').then((m) => ({ default: m.PortfolioDartAlerts }))
);
const GeminiChatDrawer = lazy(() =>
  import('./components/GeminiChatDrawer').then((m) => ({ default: m.GeminiChatDrawer }))
);

const VALID_TABS: readonly AppTab[] = [
  'simulator',
  'overview',
  'investment',
  'calendar',
  'detail',
  'ranking',
  'api',
];

const TAB_TITLES: Record<AppTab, string> = {
  simulator: '계좌 관리',
  overview: '종합 배당 현황',
  investment: '종합 투자 현황',
  calendar: '배당 캘린더',
  detail: '종목 조회',
  ranking: '고배당주 랭킹',
  api: 'API 키 통합 관리',
};

interface UrlState {
  tab: AppTab;
  code: string;
  group: string | null;
}

function parseUrlState(): UrlState {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawTab = params.get('tab') as AppTab | null;
    const tab: AppTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'simulator';
    const rawCode = (params.get('code') || params.get('stock') || '').trim();
    const code = rawCode || '005930';
    const rawGroup = params.get('group');
    const group = rawGroup && rawGroup.trim() ? rawGroup.trim() : null;
    return { tab, code, group };
  } catch {
    return { tab: 'simulator', code: '005930', group: null };
  }
}

function buildAppUrl(
  next: { tab: AppTab; code?: string; group?: string | null },
  preserveSub?: boolean
): string {
  const params = new URLSearchParams();
  if (next.tab !== 'simulator' || next.group || preserveSub) {
    params.set('tab', next.tab);
  }
  if (next.tab === 'detail' && next.code) {
    params.set('code', next.code);
  }
  if (next.tab === 'simulator' && next.group) {
    params.set('group', next.group);
  }
  if (preserveSub) {
    try {
      const curSub = new URLSearchParams(window.location.search).get('sub');
      if (curSub) params.set('sub', curSub);
    } catch {}
  }
  const qs = params.toString();
  return qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
}

const PageLoadingFallback: React.FC = () => (
  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
    <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
    <div className="text-slate-500 font-medium text-sm">화면을 불러오는 중입니다...</div>
  </div>
);

export const App: React.FC = () => {
  const initialUrl = useRef<UrlState>(parseUrlState()).current;

  const [activeTab, setActiveTabState] = useState<AppTab>(initialUrl.tab);
  const [previousTab, setPreviousTab] = useState<AppTab | null>(null);
  const [selectedStockCode, setSelectedStockCode] = useState<string>(initialUrl.code);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initialUrl.group);
  const [afterTax, setAfterTax] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dividend_after_tax') === 'true';
    } catch {
      return false;
    }
  });
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return document.documentElement.classList.contains('dark');
    } catch {
      return false;
    }
  });
  const [dividendData, setDividendData] = useState<StockDividendData | null>(null);
  const [loadedStockCode, setLoadedStockCode] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [portfolioKrCodes, setPortfolioKrCodes] = useState<string[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('dividend_theme', isDark ? 'dark' : 'light');
    } catch {}
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem('dividend_after_tax', afterTax ? 'true' : 'false');
    } catch {}
  }, [afterTax]);

  // 브라우저 뒤로가기 / 앞으로가기(popstate) 동기화
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseUrlState();
      setActiveTabState(parsed.tab);
      setSelectedStockCode(parsed.code);
      setSelectedGroupId(parsed.group);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // 문서 제목(document.title) 동적 반영
  useEffect(() => {
    if (activeTab === 'detail' && dividendData && loadedStockCode === selectedStockCode) {
      document.title = `${dividendData.name} (${dividendData.code}) - 배당나침반`;
    } else {
      document.title = `${TAB_TITLES[activeTab]} - 배당나침반`;
    }
  }, [activeTab, dividendData, loadedStockCode, selectedStockCode]);

  // 종목 상세 데이터는 'detail' 탭에 진입했을 때만 지연 조회 (+ 중복 조회/경쟁 조건 방지)
  useEffect(() => {
    if (activeTab !== 'detail') return;
    if (loadedStockCode === selectedStockCode && dividendData && !error) return;

    const controller = new AbortController();
    const fetchStockData = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/stocks/${encodeURIComponent(selectedStockCode)}/dividend`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          throw new Error('배당 정보를 불러오지 못했습니다.');
        }
        const data = await res.json();
        if (!controller.signal.aborted) {
          setDividendData(data);
          setLoadedStockCode(selectedStockCode);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err.message || '데이터 로딩 오류');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchStockData();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedStockCode]);

  // '종목 조회' 탭 진입 시 전체 계좌의 국내 보유종목 코드를 불러와 OpenDART 최신 배당 공시 알림 표시
  useEffect(() => {
    if (activeTab !== 'detail') return;
    let cancelled = false;
    const loadPortfolioKrCodes = async () => {
      try {
        const res = await fetch('/api/portfolio/groups');
        if (!res.ok) return;
        const json = await res.json();
        const codeSet = new Set<string>();
        for (const g of json.groups || []) {
          if (g.market === 'US') continue;
          for (const item of g.items || []) {
            if (item?.code && /^\d{6}$/.test(String(item.code))) {
              codeSet.add(String(item.code));
            }
          }
        }
        if (!cancelled) {
          setPortfolioKrCodes(Array.from(codeSet));
        }
      } catch {}
    };
    loadPortfolioKrCodes();
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  const navigateTab = useCallback(
    (nextTab: AppTab) => {
      if (nextTab === activeTab) return;
      if (activeTab !== 'detail') {
        setPreviousTab(activeTab);
      }
      setActiveTabState(nextTab);
      const url = buildAppUrl({
        tab: nextTab,
        code: nextTab === 'detail' ? selectedStockCode : undefined,
        group: nextTab === 'simulator' ? selectedGroupId : null,
      });
      try {
        window.history.pushState({ tab: nextTab }, '', url);
      } catch {}
      window.scrollTo({ top: 0 });
    },
    [activeTab, selectedStockCode, selectedGroupId]
  );

  const handleSelectStock = useCallback(
    (code: string) => {
      if (activeTab !== 'detail') {
        setPreviousTab(activeTab);
      }
      setSelectedStockCode(code);
      setActiveTabState('detail');
      const url = buildAppUrl({ tab: 'detail', code });
      try {
        window.history.pushState({ tab: 'detail', code }, '', url);
      } catch {}
      window.scrollTo({ top: 0 });
    },
    [activeTab]
  );

  const handleSelectGroupFromOverview = useCallback((groupId: string) => {
    setSelectedGroupId(groupId);
    setActiveTabState('simulator');
    const url = buildAppUrl({ tab: 'simulator', group: groupId });
    try {
      window.history.pushState({ tab: 'simulator', group: groupId }, '', url);
    } catch {}
    window.scrollTo({ top: 0 });
  }, []);

  const handleGroupChange = useCallback(
    (groupId: string) => {
      setSelectedGroupId(groupId);
      if (activeTab === 'simulator') {
        const url = buildAppUrl({ tab: 'simulator', group: groupId }, true);
        try {
          window.history.replaceState({ tab: 'simulator', group: groupId }, '', url);
        } catch {}
      }
    },
    [activeTab]
  );

  const handleBackFromDetail = useCallback(() => {
    if (previousTab && previousTab !== 'detail') {
      navigateTab(previousTab);
    } else if (window.history.length > 1) {
      window.history.back();
    } else {
      navigateTab('simulator');
    }
  }, [previousTab, navigateTab]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col font-sans transition-colors">
      <Header
        activeTab={activeTab}
        setActiveTab={navigateTab}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Suspense fallback={<PageLoadingFallback />}>
          {/* 탭 1: 계좌 관리 (국내 전용 / 미국 전용 그룹 관리) */}
          {activeTab === 'simulator' && (
            <DividendSimulator
              onSelectStock={handleSelectStock}
              afterTax={afterTax}
              setAfterTax={setAfterTax}
              selectedGroupId={selectedGroupId}
              onGroupChange={handleGroupChange}
            />
          )}

          {/* 탭 2: 종합 배당 현황 (실시간 환율 원화 환산 통합 페이지) */}
          {activeTab === 'overview' && (
            <PortfolioOverviewPage
              afterTax={afterTax}
              setAfterTax={setAfterTax}
              onSelectGroup={handleSelectGroupFromOverview}
            />
          )}

          {/* 탭 2-0: 종합 투자 현황 */}
          {activeTab === 'investment' && (
            <InvestmentOverviewPage onSelectStock={handleSelectStock} />
          )}

          {/* 탭 2-1: 배당 캘린더 */}
          {activeTab === 'calendar' && (
            <DividendCalendarView
              afterTax={afterTax}
              setAfterTax={setAfterTax}
              onSelectStock={handleSelectStock}
              onOpenApiManage={() => navigateTab('api')}
            />
          )}

          {/* 탭: 증권사 OpenAPI 관리 */}
          {activeTab === 'api' && <BrokerApiManagePage />}

          {/* 탭 3: 개별 종목 배당 상세 */}
          {activeTab === 'detail' && (
            <div>
              {previousTab && previousTab !== 'detail' && (
                <div className="mb-3">
                  <button
                    type="button"
                    onClick={handleBackFromDetail}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors shadow-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {TAB_TITLES[previousTab]}(으)로 돌아가기
                  </button>
                </div>
              )}
              <StockSearchBar
                onSelectStock={handleSelectStock}
                currentCode={selectedStockCode}
              />
              {loading ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                  <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
                  <div className="text-slate-600 font-medium text-sm">
                    종목 배당 데이터를 불러오는 중입니다...
                  </div>
                </div>
              ) : error ? (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center text-red-700">
                  <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
                  <p className="font-semibold">{error}</p>
                  <button
                    onClick={() => handleSelectStock('005930')}
                    className="mt-3 px-4 py-2 bg-red-600 text-white text-xs font-medium rounded-lg"
                  >
                    삼성전자로 다시 조회
                  </button>
                </div>
              ) : dividendData ? (
                <>
                  <DividendOverviewCard data={dividendData} />
                  {dividendData.isEtf && (
                    <EtfPortfolioCard
                      stockName={dividendData.name}
                      etfInfo={dividendData.etfInfo}
                      portfolio={dividendData.etfPortfolio}
                    />
                  )}
                  {dividendData.region !== 'US' && !dividendData.isEtf && (
                    <DartDisclosureCard
                      code={dividendData.code}
                      stockName={dividendData.name}
                    />
                  )}
                  <DividendChart
                    history={dividendData.history}
                    stockName={dividendData.name}
                    currency={dividendData.currency}
                  />
                  <DividendHistoryTable
                    history={dividendData.history}
                    detailedHistory={dividendData.detailedHistory}
                    currency={dividendData.currency}
                  />
                </>
              ) : null}

              {portfolioKrCodes.length > 0 && (
                <div className="mt-6">
                  <PortfolioDartAlerts
                    codes={portfolioKrCodes}
                    onSelectStock={handleSelectStock}
                  />
                </div>
              )}
            </div>
          )}

          {/* 탭 4: 고배당주 랭킹 */}
          {activeTab === 'ranking' && (
            <HighDividendRanking onSelectStock={handleSelectStock} />
          )}
        </Suspense>
      </main>

      {/* 푸터 (우측 하단 플로팅 AI 버튼과 겹치지 않도록 하단 여백 확보) */}
      <footer className="bg-white border-t border-slate-200 pt-6 pb-16 sm:pb-14 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4">
          <p className="flex items-center justify-center gap-1.5 font-medium text-slate-500 mb-1">
            <TrendingUp className="w-4 h-4 text-emerald-600" /> 국내·미국 배당나침반 (Dividend Portfolio WebApp)
          </p>
          <p>
            제공되는 배당 데이터 및 환율은 공시 및 네이버 금융 데이터를 기반으로 가공된 정보이며 투자 권유가 아닙니다.
          </p>
        </div>
      </footer>

      {/* A안: 우측 슬라이드 Gemini AI 어시스턴트 채팅 패널 */}
      <Suspense fallback={null}>
        <GeminiChatDrawer
          afterTax={afterTax}
          activeTab={activeTab}
          selectedGroupId={selectedGroupId}
          onOpenApiManage={() => navigateTab('api')}
        />
      </Suspense>
    </div>
  );
};

export default App;
