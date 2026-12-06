import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Download,
  Building2,
  Trash2,
} from 'lucide-react';
import {
  AccountType,
  FundOwnerType,
  MarketType,
  PortfolioGroup,
} from '../types';
import {
  ACCOUNT_TYPE_OPTIONS,
  FUND_OWNER_OPTIONS,
  getAccountTypeLabel,
  getFundOwnerLabel,
  isDefaultTaxLimitIncluded,
  normalizeBrokerName,
} from '../utils/accounts';
import { formatMoney } from '../utils/format';

interface NhAccount {
  acctNo: string;
  acctType: string;
  env: string;
  desc: string;
  usable: boolean;
}

interface NhBalanceItem {
  code: string;
  name: string;
  quantity: number;
  purchasePrice?: number;
  currentPrice: number;
  evalAmount: number;
  returnRate?: number;
}

interface NhPlugSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingGroups: PortfolioGroup[];
  currentGroupId?: string;
  onSynced: (groups: PortfolioGroup[], activeGroupId: string) => void;
}

export const NhPlugSyncModal: React.FC<NhPlugSyncModalProps> = ({
  isOpen,
  onClose,
  existingGroups,
  currentGroupId,
  onSynced,
}) => {
  const [configured, setConfigured] = useState(false);
  const [env, setEnv] = useState<'live' | 'mock'>('live');
  const [maskedKey, setMaskedKey] = useState('');
  const [showKeyForm, setShowKeyForm] = useState(false);

  const [appKeyInput, setAppKeyInput] = useState('');
  const [appSecretInput, setAppSecretInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const [accounts, setAccounts] = useState<NhAccount[]>([]);
  const [selectedAcctNo, setSelectedAcctNo] = useState('');
  const [selectedMarket, setSelectedMarket] = useState<MarketType>('KR');
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  const [previewItems, setPreviewItems] = useState<NhBalanceItem[] | null>(null);
  const [previewSummary, setPreviewSummary] = useState<{
    deposit: number;
    totalAsset: number;
    totalEval: number;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [syncMode, setSyncMode] = useState<'new' | 'replace'>('new');
  const [targetGroupId, setTargetGroupId] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newAccountType, setNewAccountType] = useState<AccountType>('GENERAL');
  const [newOwnerType, setNewOwnerType] = useState<FundOwnerType>('SELF');
  const [newOwnerLabel, setNewOwnerLabel] = useState('');
  const [newIncludeInTaxLimit, setNewIncludeInTaxLimit] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatusAndAccounts = async () => {
    setError(null);
    try {
      const res = await fetch('/api/nhplug/status');
      const data = await res.json();
      setConfigured(Boolean(data.configured));
      setEnv(data.env === 'mock' ? 'mock' : 'live');
      setMaskedKey(data.maskedKey || '');
      setShowKeyForm(!data.configured);

      if (data.configured) {
        await fetchAccounts();
      }
    } catch (err: any) {
      setError(err.message || '나무증권 연동 상태 확인 실패');
    }
  };

  const fetchAccounts = async () => {
    setLoadingAccounts(true);
    setError(null);
    try {
      const res = await fetch('/api/nhplug/accounts');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '계좌 목록 조회 실패');
      }
      const list: NhAccount[] = data.accounts || [];
      setAccounts(list);
      const currentGroup = existingGroups.find((g) => g.id === currentGroupId);
      const linkedAcct = currentGroup?.nhAcctNo
        ? list.find((a) => a.acctNo === currentGroup.nhAcctNo && a.usable)
        : null;
      const firstUsable = linkedAcct || list.find((a) => a.usable) || list[0];
      if (firstUsable) {
        setSelectedAcctNo(firstUsable.acctNo);
      }
    } catch (err: any) {
      setError(err.message || '계좌 목록 조회 중 오류가 발생했습니다.');
    } finally {
      setLoadingAccounts(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setPreviewItems(null);
      setPreviewSummary(null);
      setNotice(null);
      loadStatusAndAccounts();
    }
  }, [isOpen]);

  useEffect(() => {
    const sameMarketGroups = existingGroups.filter((g) => g.market === selectedMarket);
    if (sameMarketGroups.length > 0) {
      const currentMatch = sameMarketGroups.find((g) => g.id === currentGroupId);
      const nhMatch = sameMarketGroups.find((g) => g.broker === '나무증권(NH)');
      setTargetGroupId((currentMatch || nhMatch || sameMarketGroups[0]).id);
    } else {
      setTargetGroupId('');
    }
  }, [selectedMarket, existingGroups, currentGroupId]);

  if (!isOpen) return null;

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appKeyInput.trim() || !appSecretInput.trim()) return;
    setSavingKey(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/nhplug/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appKey: appKeyInput.trim(),
          appSecret: appSecretInput.trim(),
          env,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'API 키 저장 실패');

      setAppKeyInput('');
      setAppSecretInput('');
      setNotice('나무증권(NH PLUG) API 키가 저장되었습니다. 계좌 목록을 불러옵니다.');
      await loadStatusAndAccounts();
    } catch (err: any) {
      setError(err.message || '키 저장 오류');
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteCredentials = async () => {
    if (!window.confirm('저장된 나무증권 App Key / Secret을 삭제하시겠습니까?')) return;
    try {
      await fetch('/api/nhplug/credentials', { method: 'DELETE' });
      setConfigured(false);
      setAccounts([]);
      setPreviewItems(null);
      setShowKeyForm(true);
      setNotice('저장된 API 키가 삭제되었습니다.');
    } catch (err: any) {
      setError(err.message || '키 삭제 오류');
    }
  };

  const handlePreviewBalance = async () => {
    if (!selectedAcctNo) return;
    setLoadingPreview(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/nhplug/balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acctNo: selectedAcctNo, market: selectedMarket }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '잔고 조회 실패');

      setPreviewItems(data.items || []);
      setPreviewSummary(data.summary || null);
      if (!newGroupName.trim()) {
        setNewGroupName(
          `나무 ${selectedAcctNo.slice(0, 3)}-${selectedAcctNo.slice(-4)} (${
            selectedMarket === 'US' ? '미국' : '국내'
          })`
        );
      }
      if ((data.items || []).length === 0) {
        setNotice(data.rspMsg || '해당 계좌/시장에 보유 중인 종목이 없습니다.');
      }
    } catch (err: any) {
      setError(err.message || '잔고 조회 오류');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSyncToPortfolio = async () => {
    if (!selectedAcctNo) return;
    if (syncMode === 'replace' && targetGroupId) {
      const target = existingGroups.find((g) => g.id === targetGroupId);
      const targetBroker = normalizeBrokerName(target?.broker);
      if (target && targetBroker !== '미지정' && targetBroker !== '나무증권(NH)') {
        const ok = window.confirm(
          `선택한 대상 계좌는 '${targetBroker} · ${target.name}'입니다.\n나무증권(NH) 잔고로 덮어쓰면 기존 ${target.items.length}개 종목이 모두 대체됩니다. 계속하시겠습니까?`
        );
        if (!ok) return;
      }
    }
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch('/api/nhplug/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acctNo: selectedAcctNo,
          market: selectedMarket,
          mode: syncMode,
          targetGroupId: syncMode === 'replace' ? targetGroupId : undefined,
          groupName: syncMode === 'new' ? newGroupName.trim() : undefined,
          accountType: newAccountType,
          ownerType: newOwnerType,
          ownerLabel: newOwnerType === 'OTHER' ? newOwnerLabel.trim() : '',
          includeInTaxLimit: newIncludeInTaxLimit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '포트폴리오 반영 실패');

      onSynced(data.groups, data.activeGroupId);
      onClose();
    } catch (err: any) {
      setError(err.message || '동기화 오류');
    } finally {
      setSyncing(false);
    }
  };

  const sameMarketGroups = existingGroups.filter((g) => g.market === selectedMarket);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">
                  나무증권(NH PLUG OpenAPI) 계좌 불러오기
                </h2>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                  🔒 조회 전용 (거래 차단)
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                NH투자증권 PLUG OpenAPI App Key로 실제 보유 중인 국내·미국 주식 잔고만 조회합니다. (주문·매매·이체 API는 코드 레벨에서 차단됨)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 알림 / 에러 */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* 1. API 키 상태 / 입력 */}
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              <span>API 인증키 설정</span>
              {configured && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px]">
                  연동됨 ({env === 'mock' ? '모의투자' : '실전투자'} · {maskedKey})
                </span>
              )}
            </div>
            {configured && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowKeyForm((prev) => !prev)}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                >
                  {showKeyForm ? '닫기' : '키 변경'}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteCredentials}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  삭제
                </button>
              </div>
            )}
          </div>

          {showKeyForm && (
            <form onSubmit={handleSaveCredentials} className="space-y-3 pt-2 border-t border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={appKeyInput}
                  onChange={(e) => setAppKeyInput(e.target.value)}
                  placeholder="NH PLUG App Key"
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <input
                  type="password"
                  value={appSecretInput}
                  onChange={(e) => setAppSecretInput(e.target.value)}
                  placeholder="NH PLUG App Secret"
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-white border border-slate-300 p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setEnv('live')}
                    className={`px-3 py-1 rounded-md ${
                      env === 'live' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    실전투자 (api.nhplug.com)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnv('mock')}
                    className={`px-3 py-1 rounded-md ${
                      env === 'mock' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    모의투자 (moapi.nhplug.com)
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={savingKey || !appKeyInput.trim() || !appSecretInput.trim()}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  {savingKey ? '저장 중...' : 'API 키 저장 및 계좌 조회'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* 2. 계좌 선택 및 잔고 조회 */}
        {configured && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  나무증권 계좌 선택
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedAcctNo}
                    onChange={(e) => {
                      setSelectedAcctNo(e.target.value);
                      setPreviewItems(null);
                    }}
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {accounts.length === 0 ? (
                      <option value="">조회된 계좌가 없습니다</option>
                    ) : (
                      accounts.map((a) => (
                        <option key={a.acctNo} value={a.acctNo} disabled={!a.usable}>
                          {a.acctNo} ({a.desc}) {!a.usable ? '[환경 불일치]' : ''}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={fetchAccounts}
                    disabled={loadingAccounts}
                    className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600"
                    title="계좌 목록 새로고침"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingAccounts ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  조회 시장
                </label>
                <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMarket('KR');
                      setPreviewItems(null);
                    }}
                    className={`px-3 py-2 ${
                      selectedMarket === 'KR'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    🇰🇷 국내주식
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMarket('US');
                      setPreviewItems(null);
                    }}
                    className={`px-3 py-2 ${
                      selectedMarket === 'US'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    🇺🇸 미국주식
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handlePreviewBalance}
                disabled={loadingPreview || !selectedAcctNo}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {loadingPreview ? '조회 중...' : '잔고 불러오기'}
              </button>
            </div>

            {/* 3. 불러온 잔고 미리보기 & 반영 설정 */}
            {previewItems !== null && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-800">
                    조회된 보유 종목 ({previewItems.length}종목)
                  </span>
                  {previewSummary && (
                    <span className="text-slate-600">
                      평가금{' '}
                      <strong>
                        {formatMoney(
                          previewSummary.totalEval,
                          selectedMarket === 'US' ? 'USD' : 'KRW',
                          true
                        )}
                      </strong>{' '}
                      · 예수금{' '}
                      {formatMoney(
                        previewSummary.deposit,
                        selectedMarket === 'US' ? 'USD' : 'KRW',
                        true
                      )}
                    </span>
                  )}
                </div>

                {previewItems.length > 0 && (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {previewItems.map((it) => {
                      const cur = selectedMarket === 'US' ? 'USD' : 'KRW';
                      const rate =
                        typeof it.returnRate === 'number' && it.returnRate !== 0
                          ? it.returnRate
                          : it.purchasePrice && it.purchasePrice > 0 && it.currentPrice > 0
                          ? ((it.currentPrice - it.purchasePrice) / it.purchasePrice) * 100
                          : null;
                      return (
                        <div
                          key={it.code}
                          className="px-4 py-2 flex items-center justify-between gap-3"
                        >
                          <div>
                            <span className="font-semibold text-slate-900">{it.name}</span>
                            <span className="ml-1.5 font-mono text-slate-400">{it.code}</span>
                            {it.purchasePrice && it.purchasePrice > 0 && (
                              <div className="text-[11px] text-slate-500">
                                평균매수 {formatMoney(it.purchasePrice, cur, true)} · 현재{' '}
                                {formatMoney(it.currentPrice, cur, true)}
                              </div>
                            )}
                          </div>
                          <div className="text-right whitespace-nowrap">
                            <div>
                              <span className="font-bold text-slate-800">
                                {it.quantity.toLocaleString()}주
                              </span>
                              <span className="ml-2 text-slate-500">
                                ({formatMoney(it.evalAmount, cur, true)})
                              </span>
                            </div>
                            {rate !== null && (
                              <div
                                className={`text-[11px] font-bold ${
                                  rate > 0
                                    ? 'text-rose-600'
                                    : rate < 0
                                    ? 'text-blue-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                {rate > 0 ? '+' : ''}
                                {rate.toFixed(2)}%
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 반영 옵션 */}
                <div className="bg-slate-50/70 p-4 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={syncMode === 'new'}
                        onChange={() => setSyncMode('new')}
                        className="text-emerald-600"
                      />
                      <span>새 나무증권 계좌로 추가</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={syncMode === 'replace'}
                        onChange={() => setSyncMode('replace')}
                        disabled={sameMarketGroups.length === 0}
                        className="text-emerald-600"
                      />
                      <span className={sameMarketGroups.length === 0 ? 'text-slate-400' : ''}>
                        기존 {selectedMarket === 'US' ? '미국' : '국내'} 계좌에 덮어쓰기
                      </span>
                    </label>
                  </div>

                  {syncMode === 'new' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        placeholder="계좌 별칭"
                        className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <select
                        value={newAccountType}
                        onChange={(e) => {
                          const nextAcc = e.target.value as AccountType;
                          setNewAccountType(nextAcc);
                          setNewIncludeInTaxLimit(isDefaultTaxLimitIncluded(newOwnerType, nextAcc));
                        }}
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newOwnerType}
                        onChange={(e) => {
                          const nextOwner = e.target.value as FundOwnerType;
                          setNewOwnerType(nextOwner);
                          setNewIncludeInTaxLimit(isDefaultTaxLimitIncluded(nextOwner, newAccountType));
                        }}
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {FUND_OWNER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {newOwnerType === 'OTHER' && (
                        <input
                          type="text"
                          value={newOwnerLabel}
                          onChange={(e) => setNewOwnerLabel(e.target.value)}
                          placeholder="용도 입력"
                          className="w-28 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      )}
                      <label className="inline-flex items-center gap-1 text-xs text-slate-700 px-2 py-1 bg-white border border-slate-200 rounded-lg">
                        <input
                          type="checkbox"
                          checked={newIncludeInTaxLimit}
                          onChange={(e) => setNewIncludeInTaxLimit(e.target.checked)}
                        />
                        <span>2천만 합산</span>
                      </label>
                    </div>
                  ) : (
                    <select
                      value={targetGroupId}
                      onChange={(e) => setTargetGroupId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {sameMarketGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          [{getFundOwnerLabel(g.ownerType, g.ownerLabel)}]{' '}
                          {normalizeBrokerName(g.broker)} · {g.name} ·{' '}
                          {getAccountTypeLabel(g.accountType)} ({g.items.length}종목)
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSyncToPortfolio}
                      disabled={syncing || (syncMode === 'replace' && !targetGroupId)}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm disabled:opacity-50"
                    >
                      {syncing ? '반영 중...' : '포트폴리오에 반영하기'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
