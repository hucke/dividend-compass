import React, { useState, useEffect } from 'react';
import { Header, AppTab } from './components/Header';
import { StockSearchBar } from './components/StockSearchBar';
import { DividendOverviewCard } from './components/DividendOverviewCard';
import { DividendChart } from './components/DividendChart';
import { DividendHistoryTable } from './components/DividendHistoryTable';
import { EtfPortfolioCard } from './components/EtfPortfolioCard';
import { DartDisclosureCard } from './components/DartDisclosureCard';
import { HighDividendRanking } from './components/HighDividendRanking';
import { DividendSimulator } from './components/DividendSimulator';
import { PortfolioOverviewPage } from './components/PortfolioOverviewPage';
import { InvestmentOverviewPage } from './components/InvestmentOverviewPage';
import { DividendCalendarView } from './components/DividendCalendarView';
import { BrokerApiManagePage } from './components/BrokerApiManagePage';
import { GeminiChatDrawer } from './components/GeminiChatDrawer';
import { StockDividendData } from './types';
import { TrendingUp, AlertCircle } from 'lucide-react';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>('simulator');
  const [selectedStockCode, setSelectedStockCode] = useState<string>('005930');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [afterTax, setAfterTax] = useState<boolean>(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return document.documentElement.classList.contains('dark');
    } catch {
      return false;
    }
  });
  const [dividendData, setDividendData] = useState<StockDividendData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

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
    const fetchStockData = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/stocks/${encodeURIComponent(selectedStockCode)}/dividend`);
        if (!res.ok) {
          throw new Error('배당 정보를 불러오지 못했습니다.');
        }
        const data = await res.json();
        setDividendData(data);
      } catch (err: any) {
        setError(err.message || '데이터 로딩 오류');
      } finally {
        setLoading(false);
      }
    };

    fetchStockData();
  }, [selectedStockCode]);

  const handleSelectStock = (code: string) => {
    setSelectedStockCode(code);
    setActiveTab('detail');
  };

  const handleSelectGroupFromOverview = (groupId: string) => {
    setSelectedGroupId(groupId);
    setActiveTab('simulator');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col font-sans transition-colors">
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* 탭 1: 나의 포트폴리오 (국내 전용 / 미국 전용 그룹 관리) */}
        {activeTab === 'simulator' && (
          <DividendSimulator
            onSelectStock={handleSelectStock}
            afterTax={afterTax}
            setAfterTax={setAfterTax}
            selectedGroupId={selectedGroupId}
            onGroupChange={(id) => setSelectedGroupId(id)}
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
          />
        )}

        {/* 탭: 증권사 OpenAPI 관리 */}
        {activeTab === 'api' && <BrokerApiManagePage />}

        {/* 탭 3: 개별 종목 배당 상세 */}
        {activeTab === 'detail' && (
          <div>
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
                  onClick={() => setSelectedStockCode('005930')}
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
          </div>
        )}

        {/* 탭 4: 고배당주 랭킹 */}
        {activeTab === 'ranking' && (
          <HighDividendRanking onSelectStock={handleSelectStock} />
        )}
      </main>

      {/* 푸터 */}
      <footer className="bg-white border-t border-slate-200 py-6 text-center text-xs text-slate-400">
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
      <GeminiChatDrawer
        afterTax={afterTax}
        activeTab={activeTab}
        selectedGroupId={selectedGroupId}
      />
    </div>
  );
};

export default App;
