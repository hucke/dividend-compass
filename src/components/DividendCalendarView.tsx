import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Wallet,
  CalendarCheck,
  Clock,
} from 'lucide-react';
import { CalendarEventItem, PortfolioCalendarResponse } from '../types';
import { formatMoney } from '../utils/format';

interface DividendCalendarViewProps {
  afterTax: boolean;
  setAfterTax: (val: boolean) => void;
  onSelectStock: (code: string) => void;
  onOpenApiManage?: () => void;
}

type EventFilter = 'ALL' | 'PAY' | 'RECORD';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const DividendCalendarView: React.FC<DividendCalendarViewProps> = ({
  afterTax,
  setAfterTax,
  onSelectStock,
  onOpenApiManage,
}) => {
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth()); // 0-indexed
  const [eventFilter, setEventFilter] = useState<EventFilter>('ALL');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const [data, setData] = useState<PortfolioCalendarResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // DART API 키 입력 상태
  const [dartKeyInput, setDartKeyInput] = useState<string>('');
  const [savingKey, setSavingKey] = useState<boolean>(false);
  const [keyMessage, setKeyMessage] = useState<string | null>(null);

  const fetchCalendar = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/portfolio/calendar?afterTax=${afterTax}`);
      if (!res.ok) {
        throw new Error('배당 캘린더 데이터를 불러오지 못했습니다.');
      }
      const json: PortfolioCalendarResponse = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err.message || '캘린더 로딩 오류');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCalendar();
  }, [afterTax]);

  const handleSaveDartKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dartKeyInput.trim()) return;
    setSavingKey(true);
    setKeyMessage(null);
    try {
      const res = await fetch('/api/dart/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: dartKeyInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'API 키 저장에 실패했습니다.');
      }
      setDartKeyInput('');
      setKeyMessage('DART API 키가 저장되었습니다. 최신 배당 공시를 불러옵니다.');
      await fetchCalendar();
    } catch (err: any) {
      setKeyMessage(err.message || '키 저장 오류');
    } finally {
      setSavingKey(false);
    }
  };

  const handlePrevMonth = () => {
    setSelectedDate(null);
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDate(null);
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const today = new Date();
    setYear(today.getFullYear());
    setMonth(today.getMonth());
    setSelectedDate(null);
  };

  const currentMonthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const filteredEvents = useMemo(() => {
    if (!data?.events) return [];
    return data.events.filter((ev) => {
      if (eventFilter !== 'ALL' && ev.eventType !== eventFilter) return false;
      return true;
    });
  }, [data, eventFilter]);

  const monthEvents = useMemo(() => {
    return filteredEvents
      .filter((ev) => ev.date.startsWith(currentMonthPrefix))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredEvents, currentMonthPrefix]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    for (const ev of monthEvents) {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    }
    return map;
  }, [monthEvents]);

  // 해당 월 요약 통계
  const monthSummary = useMemo(() => {
    const allMonthEvents = (data?.events || []).filter((ev) =>
      ev.date.startsWith(currentMonthPrefix)
    );
    let krwPayTotal = 0;
    let usdPayTotal = 0;
    let payCount = 0;
    let recordCount = 0;

    for (const ev of allMonthEvents) {
      if (ev.eventType === 'PAY') {
        payCount += 1;
        if (ev.currency === 'USD') {
          usdPayTotal += ev.totalAmount;
        } else {
          krwPayTotal += ev.totalAmount;
        }
      } else {
        recordCount += 1;
      }
    }

    const exchangeRate = data?.exchangeRate || 1400;
    const totalKrwEquivalent = Math.round(krwPayTotal + usdPayTotal * exchangeRate);

    return {
      krwPayTotal,
      usdPayTotal,
      totalKrwEquivalent,
      payCount,
      recordCount,
    };
  }, [data, currentMonthPrefix]);

  // 달력 그리드 셀 계산 (이전 달/다음 달 패딩 포함)
  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((firstDayOfMonth + daysInMonth) / 7) * 7;

    const cells: Array<{ day: number | null; dateStr: string | null; weekday: number }> = [];
    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - firstDayOfMonth + 1;
      if (dayNum < 1 || dayNum > daysInMonth) {
        cells.push({ day: null, dateStr: null, weekday: i % 7 });
      } else {
        const dateStr = `${currentMonthPrefix}-${String(dayNum).padStart(2, '0')}`;
        cells.push({ day: dayNum, dateStr, weekday: i % 7 });
      }
    }
    return cells;
  }, [year, month, currentMonthPrefix]);

  const displayedListEvents = useMemo(() => {
    const base = selectedDate
      ? monthEvents.filter((ev) => ev.date === selectedDate)
      : monthEvents;
    return [...base].sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      if (a.eventType === b.eventType) return a.name.localeCompare(b.name, 'ko');
      return a.eventType === 'PAY' ? -1 : 1;
    });
  }, [monthEvents, selectedDate]);

  return (
    <div className="space-y-6">
      {/* 상단 헤더 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CalendarDays className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">배당 캘린더</h1>
              <p className="text-sm text-slate-500">
                보유 종목의 DART 배당 공시, 국내 월배당 ETF 및 미국 주식 배당 일정을 한눈에 확인합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 세전 / 세후 토글 */}
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                onClick={() => setAfterTax(false)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  !afterTax
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                세전
              </button>
              <button
                onClick={() => setAfterTax(true)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  afterTax
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                세후 (15.4%/15%)
              </button>
            </div>

            <button
              onClick={fetchCalendar}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>
          </div>
        </div>
      </div>

      {/* DART API 키 미설정 시 안내 배너 */}
      {data && !data.dartConfigured && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <KeyRound className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-amber-900">
                  OpenDART API 키가 설정되어 있지 않습니다
                </h2>
                <p className="text-xs text-amber-800 mt-1">
                  국내 개별 주식의 정확한 배당금 결정 공시(배당 지급일, 배당 기준일, 주당 배당금)를 불러오려면
                  OpenDART 인증키를 입력하세요. 키가 없어도 국내 ETF 및 미국 주식 일정은 표시됩니다.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <form onSubmit={handleSaveDartKey} className="flex items-center gap-2">
                <input
                  type="password"
                  value={dartKeyInput}
                  onChange={(e) => setDartKeyInput(e.target.value)}
                  placeholder="OpenDART API Key 입력"
                  className="px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 w-56"
                />
                <button
                  type="submit"
                  disabled={savingKey || !dartKeyInput.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg disabled:opacity-50"
                >
                  {savingKey ? '저장 중...' : '키 저장'}
                </button>
              </form>
              {onOpenApiManage && (
                <button
                  type="button"
                  onClick={onOpenApiManage}
                  className="px-3 py-2 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors"
                >
                  API 관리 →
                </button>
              )}
            </div>
          </div>
          {keyMessage && (
            <p className="text-xs font-medium text-amber-900 mt-2">{keyMessage}</p>
          )}
        </div>
      )}

      {/* 에러 표시 */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center gap-3 text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span className="text-sm font-medium">{error}</span>
        </div>
      )}

      {/* 월별 요약 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>{month + 1}월 예상 수령 배당금 ({afterTax ? '세후' : '세전'})</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {formatMoney(monthSummary.totalKrwEquivalent, 'KRW')}
          </div>
          <div className="text-xs text-slate-500 mt-1 space-x-2">
            {monthSummary.krwPayTotal > 0 && (
              <span>원화 {formatMoney(monthSummary.krwPayTotal, 'KRW')}</span>
            )}
            {monthSummary.usdPayTotal > 0 && (
              <span>달러 {formatMoney(monthSummary.usdPayTotal, 'USD', true)}</span>
            )}
            {monthSummary.krwPayTotal === 0 && monthSummary.usdPayTotal === 0 && (
              <span>해당 월 지급 예정 내역 없음</span>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>{month + 1}월 배당 지급 건수</span>
            <CalendarCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700">{monthSummary.payCount}건</div>
          <div className="text-xs text-slate-500 mt-1">실제 계좌 입금 예정 일정</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>{month + 1}월 기준일 / 배당락일</span>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-sky-700">{monthSummary.recordCount}건</div>
          <div className="text-xs text-slate-500 mt-1">배당 권리 확정 기준 일정</div>
        </div>
      </div>

      {/* 달력 컨트롤 & 7열 그리드 */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* 달력 상단 바 */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrevMonth}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
              aria-label="이전 달"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-lg font-bold text-slate-900 min-w-[120px] text-center">
              {year}년 {month + 1}월
            </h2>
            <button
              onClick={handleNextMonth}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
              aria-label="다음 달"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={handleToday}
              className="ml-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              오늘
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'ALL', label: '전체' },
                  { id: 'PAY', label: '배당 지급일' },
                  { id: 'RECORD', label: '기준일/배당락일' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => setEventFilter(item.id)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    eventFilter === item.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {data?.dartConfigured && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                DART 연동됨
              </span>
            )}
          </div>
        </div>

        {/* 요일 헤더 */}
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
          {WEEKDAYS.map((w, idx) => (
            <div
              key={w}
              className={`py-2.5 text-center text-xs font-semibold ${
                idx === 0 ? 'text-rose-600' : idx === 6 ? 'text-blue-600' : 'text-slate-600'
              }`}
            >
              {w}
            </div>
          ))}
        </div>

        {/* 날짜 셀 */}
        {loading && !data ? (
          <div className="p-16 text-center">
            <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-sm text-slate-500 font-medium">
              DART 공시 및 보유 종목 배당 일정을 조회하는 중입니다...
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.dateStr) {
                return <div key={`empty-${idx}`} className="min-h-[104px] bg-slate-50/50" />;
              }

              const dayEvents = eventsByDate[cell.dateStr] || [];
              const isToday = cell.dateStr === todayStr;
              const isSelected = cell.dateStr === selectedDate;

              return (
                <div
                  key={cell.dateStr}
                  onClick={() =>
                    setSelectedDate((prev) => (prev === cell.dateStr ? null : cell.dateStr))
                  }
                  className={`min-h-[108px] p-1.5 sm:p-2 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/60 ring-1 ring-inset ring-emerald-400'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 text-xs font-semibold rounded-full ${
                        isToday
                          ? 'bg-emerald-600 text-white'
                          : cell.weekday === 0
                          ? 'text-rose-600'
                          : cell.weekday === 6
                          ? 'text-blue-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="text-[10px] font-medium text-slate-400">
                        {dayEvents.length}건
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectStock(ev.code);
                        }}
                        title={`${ev.name} - ${
                          ev.eventType === 'PAY' ? '지급일' : '기준일'
                        } (${formatMoney(ev.totalAmount, ev.currency, true)})`}
                        className={`w-full text-left px-1.5 py-0.5 rounded border text-[11px] leading-tight truncate block transition-opacity hover:opacity-85 ${
                          ev.eventType === 'PAY'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-sky-50 text-sky-800 border-sky-200'
                        }`}
                      >
                        <span className="font-semibold">
                          {ev.eventType === 'PAY' ? '지급' : '기준'}
                        </span>{' '}
                        <span>{ev.name}</span>
                        {ev.eventType === 'PAY' && ev.totalAmount > 0 && (
                          <span className="hidden sm:inline font-medium ml-1">
                            ({formatMoney(ev.totalAmount, ev.currency, true)})
                          </span>
                        )}
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] font-semibold text-slate-500 pl-1">
                        +{dayEvents.length - 3}건 더보기
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 월간 / 선택일 상세 내역 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {selectedDate
                ? `${selectedDate} ${
                    eventFilter === 'PAY'
                      ? '배당 지급 일정'
                      : eventFilter === 'RECORD'
                      ? '기준일/배당락일 일정'
                      : '배당 일정'
                  } (${displayedListEvents.length}건)`
                : `${year}년 ${month + 1}월 ${
                    eventFilter === 'PAY'
                      ? '배당 지급 일정'
                      : eventFilter === 'RECORD'
                      ? '기준일/배당락일 일정'
                      : '전체 배당 일정'
                  } (${displayedListEvents.length}건)`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {eventFilter === 'PAY'
                ? '배당 지급일 일정입니다. 종목명 클릭 시 상세 조회로 이동합니다.'
                : eventFilter === 'RECORD'
                ? '배당 기준일 / 배당락일 일정입니다. 종목명 클릭 시 상세 조회로 이동합니다.'
                : '배당 지급일 및 기준일/배당락일 전체 일정입니다. 종목명 클릭 시 상세 조회로 이동합니다.'}
            </p>
          </div>
          {selectedDate && (
            <button
              onClick={() => setSelectedDate(null)}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              전체 일정 보기
            </button>
          )}
        </div>

        {displayedListEvents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            해당 기간에 표시할 배당 일정이 없습니다.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">날짜</th>
                  <th className="py-3 px-4">구분</th>
                  <th className="py-3 px-4">종목</th>
                  <th className="py-3 px-4 text-right">보유 수량</th>
                  <th className="py-3 px-4 text-right">주당 배당금</th>
                  <th className="py-3 px-4 text-right">예상 배당금</th>
                  <th className="py-3 px-4">출처 / 비고</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedListEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-700 whitespace-nowrap">
                      {ev.date}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                          ev.eventType === 'PAY'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-sky-50 text-sky-700 border border-sky-200'
                        }`}
                      >
                        {ev.eventType === 'PAY' ? '지급일' : '기준/락일'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        onClick={() => onSelectStock(ev.code)}
                        className="font-semibold text-slate-900 hover:text-emerald-700 hover:underline text-left"
                      >
                        {ev.name}
                      </button>
                      <span className="ml-1.5 text-xs text-slate-400">{ev.code}</span>
                      {ev.accountName && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{ev.accountName}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600 whitespace-nowrap">
                      {ev.quantity.toLocaleString()}주
                    </td>
                    <td className="py-3 px-4 text-right text-slate-700 whitespace-nowrap">
                      {ev.dps > 0 ? formatMoney(ev.dps, ev.currency, true) : '-'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold whitespace-nowrap ${
                        ev.eventType === 'PAY' ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {ev.totalAmount > 0 ? formatMoney(ev.totalAmount, ev.currency, true) : '-'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      <div className="flex items-center gap-2">
                        <span>
                          {ev.source} ({ev.divType})
                        </span>
                        {ev.dartUrl && (
                          <a
                            href={ev.dartUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline font-medium"
                          >
                            DART 공시
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
