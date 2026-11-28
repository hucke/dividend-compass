import React, { useState, useEffect } from 'react';
import { Bell, ExternalLink, KeyRound, ShieldCheck } from 'lucide-react';
import { DartPortfolioAlert } from '../types';

interface PortfolioDartAlertsProps {
  codes: string[];
  onSelectStock: (code: string) => void;
}

export const PortfolioDartAlerts: React.FC<PortfolioDartAlertsProps> = ({
  codes,
  onSelectStock
}) => {
  const [configured, setConfigured] = useState<boolean>(true);
  const [alerts, setAlerts] = useState<DartPortfolioAlert[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const fetchAlerts = async () => {
    if (codes.length === 0) {
      setAlerts([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/portfolio/dart-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes })
      });
      const data = await res.json();
      setConfigured(Boolean(data.configured));
      setAlerts(data.alerts || []);
    } catch (e) {
      console.error('DART 알림 조회 실패:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes.join(',')]);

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
        await fetchAlerts();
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

  if (codes.length === 0) return null;

  if (!configured) {
    return (
      <div className="bg-gradient-to-r from-blue-50/70 to-indigo-50/50 rounded-2xl border border-blue-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-blue-900">
          <KeyRound className="w-4 h-4 text-blue-600 flex-shrink-0" />
          <span>
            <strong>OpenDART 인증키</strong>를 등록하시면 보유 종목의 최신 배당 결정 공시 알림(최근 90일)을 바로 받아보실 수 있습니다.
          </span>
        </div>
        <form onSubmit={handleSaveKey} className="flex items-center gap-2">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="OpenDART 인증키 (40자리)"
            className="w-52 px-2.5 py-1.5 text-xs bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={savingKey}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            {savingKey ? '저장 중...' : '연동하기'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-blue-600" />
          <h3 className="font-bold text-slate-900 text-base">
            보유종목 OpenDART 최신 배당 공시 알림 (최근 90일)
          </h3>
          <span className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 font-semibold rounded-full border border-blue-200 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" /> 실시간 전자공시
          </span>
        </div>
        <span className="text-xs text-slate-400">
          {alerts.length > 0 ? `${alerts.length}건의 신규 공시` : '신규 공시 없음'}
        </span>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-slate-400">
          보유 종목의 OpenDART 배당 공시를 확인 중입니다...
        </div>
      ) : alerts.length > 0 ? (
        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
          {alerts.map((alert) => (
            <div
              key={`${alert.rceptNo}-${alert.code}`}
              className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={() => onSelectStock(alert.code)}
                  className="font-bold text-slate-900 hover:text-emerald-700 hover:underline flex-shrink-0"
                >
                  {alert.corpName}
                </button>
                <span className="text-slate-600 truncate">{alert.reportName}</span>
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <span className="text-slate-400 font-mono">{alert.rceptDate}</span>
                <a
                  href={alert.dartUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded font-semibold transition-colors"
                >
                  공시 보기 <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-5 text-center text-xs text-slate-400">
          최근 90일 이내에 등록된 보유 종목의 신규 배당 관련 공시가 없습니다.
        </div>
      )}
    </div>
  );
};
