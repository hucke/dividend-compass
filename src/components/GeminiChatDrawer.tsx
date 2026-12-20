import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  X,
  Send,
  RotateCcw,
  KeyRound,
  Wrench,
  Bot,
  User
} from 'lucide-react';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  usedTools?: { name: string; args?: any }[];
}

interface GeminiChatDrawerProps {
  afterTax: boolean;
  activeTab: string;
  selectedGroupId?: string | null;
  onOpenApiManage?: () => void;
}

const QUICK_PROMPTS = [
  '내 포트폴리오에서 배당이 적은 달을 채워줄 종목을 추천해줘',
  '현재 보유 종목의 배당 안정성과 편중 리스크를 분석해줘',
  '세후 기준 월 50만원 배당을 받으려면 어떤 종목을 얼마나 더 사야 할까?',
  '국내 주식과 미국 주식의 세후 배당 효율 개선 전략을 알려줘'
];

// 간단한 마크다운 텍스트 포맷터 (굵게, 리스트, 코드, 표 가독성)
function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    // 제목 (### 또는 ##)
    if (line.startsWith('### ')) {
      return (
        <h4 key={i} className="font-bold text-slate-900 text-sm mt-3 mb-1">
          {formatInline(line.slice(4))}
        </h4>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h3 key={i} className="font-bold text-slate-900 text-base mt-3 mb-1">
          {formatInline(line.slice(3))}
        </h3>
      );
    }
    // 불릿 리스트
    if (/^[\-\*]\s+/.test(line)) {
      return (
        <div key={i} className="flex items-start gap-1.5 pl-1 my-0.5">
          <span className="text-indigo-500 mt-1 text-[10px]">●</span>
          <span className="flex-1">{formatInline(line.replace(/^[\-\*]\s+/, ''))}</span>
        </div>
      );
    }
    // 번호 리스트
    if (/^\d+\.\s+/.test(line)) {
      const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
      if (numMatch) {
        return (
          <div key={i} className="flex items-start gap-1.5 pl-1 my-0.5">
            <span className="font-bold text-indigo-600 flex-shrink-0">{numMatch[1]}</span>
            <span className="flex-1">{formatInline(numMatch[2])}</span>
          </div>
        );
      }
    }
    // 마크다운 표 행 (| ... |)
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      if (line.includes('---')) return null;
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      return (
        <div
          key={i}
          className="grid gap-1 py-1 px-2 border-b border-slate-100 text-[11px] bg-slate-50/70"
          style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}
        >
          {cells.map((c, cIdx) => (
            <span key={cIdx} className="truncate font-medium text-slate-700" title={c}>
              {formatInline(c)}
            </span>
          ))}
        </div>
      );
    }
    // 빈 줄
    if (!line.trim()) {
      return <div key={i} className="h-2" />;
    }
    return (
      <p key={i} className="my-0.5 leading-relaxed">
        {formatInline(line)}
      </p>
    );
  });
}

function formatInline(str: string): React.ReactNode {
  const parts = str.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

const TOOL_LABELS: Record<string, string> = {
  search_stocks: '종목 검색',
  get_stock_dividend: '실시간 시세·배당 조회',
  get_high_dividend_ranking: '고배당 랭킹 조회',
  get_exchange_rate: '실시간 환율 조회'
};

export const GeminiChatDrawer: React.FC<GeminiChatDrawerProps> = ({
  afterTax,
  activeTab,
  selectedGroupId,
  onOpenApiManage
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const res = await fetch('/api/ai/status');
        const data = await res.json();
        setConfigured(Boolean(data.configured));
      } catch {}
    };
    checkStatus();
    window.addEventListener('api-keys-updated', checkStatus);
    return () => window.removeEventListener('api-keys-updated', checkStatus);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    try {
      const res = await fetch('/api/ai/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKeyInput.trim() })
      });
      if (res.ok) {
        setConfigured(true);
        setShowKeyForm(false);
        setApiKeyInput('');
        window.dispatchEvent(new Event('api-keys-updated'));
      } else {
        const err = await res.json();
        alert(err.error || '인증키 저장 실패');
      }
    } catch {
      alert('인증키 저장 오류');
    } finally {
      setSavingKey(false);
    }
  };

  // 현재 포트폴리오 전체 컨텍스트를 서버에서 최신으로 조합하여 전송
  const fetchCurrentContext = async () => {
    try {
      const res = await fetch(`/api/portfolio/overview?afterTax=${afterTax}`);
      const overview = await res.json();
      const groupsRes = await fetch('/api/portfolio/groups');
      const groupsData = await groupsRes.json();

      return {
        viewMode: activeTab === 'overview' ? '종합 배당 현황(원화 환산)' : '나의 포트폴리오',
        selectedGroupId: selectedGroupId || groupsData.activeGroupId,
        taxMode: afterTax ? '세후 실수령액 (국내 -15.4%, 미국 -15.0%)' : '세전 기준',
        exchangeRateUsdKrw: overview.exchangeRate,
        totalInvestmentKrw: overview.totalInvestmentKrw,
        totalAnnualDividendKrw: overview.totalAnnualDividendKrw,
        overallYieldPercent: overview.overallYield,
        groups: (groupsData.groups || []).map((g: any) => ({
          id: g.id,
          name: g.name,
          market: g.market,
          items: g.items
        })),
        monthlyCombinedKrw2026: overview.yearlyMonthlyDividends?.['2026년'] || [],
        monthlyCombinedKrw2027Estimate: overview.yearlyMonthlyDividends?.['2027년 (예상)'] || []
      };
    } catch {
      return null;
    }
  };

  const handleSend = async (promptText?: string) => {
    const textToSend = (promptText ?? input).trim();
    if (!textToSend || loading) return;

    const userMsg: ChatMessage = { role: 'user', text: textToSend };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!promptText) setInput('');
    setLoading(true);

    try {
      const portfolioContext = await fetchCurrentContext();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          history: messages,
          portfolioContext
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI 응답 오류');
      }

      setMessages([
        ...nextHistory,
        {
          role: 'model',
          text: data.reply,
          usedTools: data.usedTools || []
        }
      ]);
    } catch (err: any) {
      setMessages([
        ...nextHistory,
        {
          role: 'model',
          text: `⚠️ 오류가 발생했습니다: ${err.message || '잠시 후 다시 시도해주세요.'}`
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* 우측 하단 컴팩트 플로팅 AI 버튼 */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          title="Gemini AI 배당 어시스턴트 열기"
          aria-label="Gemini AI 배당 어시스턴트 열기"
          className="fixed bottom-4 right-4 z-40 flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 text-white font-bold text-xs shadow-lg shadow-indigo-200 hover:shadow-xl hover:scale-105 transition-all"
        >
          <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
          <span className="hidden sm:inline">Gemini AI</span>
        </button>
      )}

      {/* A안: 우측 슬라이드 사이드 채팅 패널 */}
      <div
        className={`fixed top-0 right-0 h-full w-full sm:w-[440px] bg-white border-l border-slate-200 shadow-2xl z-50 flex flex-col transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* 패널 헤더 */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Gemini AI 배당 어시스턴트</h3>
              <p className="text-[11px] text-indigo-100">
                실시간 시세·배당 조회 및 포트폴리오 맞춤 분석
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowKeyForm(!showKeyForm)}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="Gemini API 인증키 설정"
            >
              <KeyRound className="w-4 h-4" />
            </button>
            <button
              onClick={() => setMessages([])}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="대화 초기화"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 현재 컨텍스트 상태 바 */}
        <div className="px-4 py-2 bg-indigo-50/70 border-b border-indigo-100 text-[11px] text-indigo-800 flex items-center justify-between flex-shrink-0">
          <span>
            📊 <strong>내 포트폴리오 전체 데이터</strong> 자동 연동됨
          </span>
          <span className="px-2 py-0.5 bg-white rounded-full border border-indigo-200 font-semibold">
            {afterTax ? '세후 기준' : '세전 기준'}
          </span>
        </div>

        {/* API 키 입력 폼 (미설정 또는 변경 클릭 시) */}
        {(!configured || showKeyForm) && (
          <form
            onSubmit={handleSaveKey}
            className="p-4 bg-amber-50 border-b border-amber-200 space-y-2 flex-shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                Google Gemini API 인증키 설정
              </div>
              {onOpenApiManage && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenApiManage();
                  }}
                  className="text-[11px] font-semibold text-indigo-700 hover:underline"
                >
                  API 관리에서 설정 →
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Gemini API Key 입력"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={savingKey}
                className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg"
              >
                {savingKey ? '저장 중' : '저장'}
              </button>
            </div>
          </form>
        )}

        {/* 메시지 영역 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
          {messages.length === 0 ? (
            <div className="space-y-4 py-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm text-xs text-slate-600 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Bot className="w-4 h-4 text-indigo-600" />
                  <span>무엇이든 물어보세요!</span>
                </div>
                <p className="leading-relaxed">
                  현재 등록하신 <strong>국내·미국 포트폴리오 비중, 월별 배당 캘린더, 세후 수익률</strong>을 이미 파악하고 있습니다. 궁금한 점을 입력하거나 아래 추천 질문을 눌러보세요.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-400 px-1">추천 질문</div>
                {QUICK_PROMPTS.map((q, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSend(q)}
                    disabled={!configured || loading}
                    className="w-full text-left px-3.5 py-2.5 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-xl text-xs font-medium text-slate-700 hover:text-indigo-800 transition-all shadow-sm"
                  >
                    💬 {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'model' && (
                  <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Bot className="w-4 h-4 text-indigo-600" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs shadow-sm ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-tr-sm'
                      : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm'
                  }`}
                >
                  {/* AI가 실시간 조회에 사용한 도구 뱃지 */}
                  {msg.usedTools && msg.usedTools.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-2 pb-2 border-b border-slate-100">
                      {Array.from(new Set(msg.usedTools.map((t) => t.name))).map((tName) => (
                        <span
                          key={tName}
                          className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 bg-emerald-50 text-emerald-700 font-semibold rounded-full border border-emerald-200"
                        >
                          <Wrench className="w-2.5 h-2.5" />
                          {TOOL_LABELS[tName] || tName}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                  ) : (
                    <div className="space-y-1">{renderFormattedText(msg.text)}</div>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="w-7 h-7 rounded-full bg-slate-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <User className="w-4 h-4 text-slate-600" />
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex gap-2.5 items-start">
              <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                <Bot className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-3 text-xs text-slate-500 shadow-sm flex items-center gap-2">
                <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce"></span>
                <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce [animation-delay:0.15s]"></span>
                <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce [animation-delay:0.3s]"></span>
                <span className="ml-1">실시간 데이터 조회 및 분석 중...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* 입력창 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 flex-shrink-0"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              configured
                ? '포트폴리오에 대해 무엇이든 질문해보세요...'
                : '상단에 Gemini API 키를 먼저 입력하세요'
            }
            disabled={!configured || loading}
            className="flex-1 px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!configured || loading || !input.trim()}
            className="p-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl transition-colors shadow-sm"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </>
  );
};
