import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Download,
  Building2,
  Trash2,
  Plus,
  Pencil,
  RotateCcw,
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

interface KbSecProfile {
  id: string;
  label: string;
  baseUrl: string;
  maskedKey: string;
  source: string;
}

interface KbSecBalanceItem {
  code: string;
  name: string;
  quantity: number;
  purchasePrice?: number;
  currentPrice: number;
  evalAmount: number;
  returnRate?: number;
}

interface KbSecSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingGroups: PortfolioGroup[];
  currentGroupId?: string;
  onSynced: (groups: PortfolioGroup[], activeGroupId: string) => void;
}

export const KbSecSyncModal: React.FC<KbSecSyncModalProps> = ({
  isOpen,
  onClose,
  existingGroups,
  currentGroupId,
  onSynced,
}) => {
  const [profiles, setProfiles] = useState<KbSecProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState('');

  // 키 추가/수정 폼 상태
  const [formMode, setFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState('');
  const [appKeyInput, setAppKeyInput] = useState('');
  const [appSecretInput, setAppSecretInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [revokingToken, setRevokingToken] = useState(false);

  const [selectedMarket, setSelectedMarket] = useState<MarketType>('KR');

  const [previewItems, setPreviewItems] = useState<KbSecBalanceItem[] | null>(null);
  const [previewSummary, setPreviewSummary] = useState<{
    deposit: number;
    d2Deposit?: number;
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

  const loadProfiles = async (preferredProfileId?: string) => {
    setError(null);
    try {
      const res = await fetch('/api/kbsec/status');
      const data = await res.json();
      const list: KbSecProfile[] = Array.isArray(data.profiles) ? data.profiles : [];
      setProfiles(list);

      if (list.length === 0) {
        setSelectedProfileId('');
        setFormMode('add');
        setEditingProfileId(null);
      } else {
        const currentGroup = existingGroups.find((g) => g.id === currentGroupId);
        const match =
          (preferredProfileId && list.find((p) => p.id === preferredProfileId)) ||
          (currentGroup?.kbsecProfileId &&
            list.find((p) => p.id === currentGroup.kbsecProfileId)) ||
          list[0];
        setSelectedProfileId(match.id);
        setFormMode('closed');
      }
    } catch (err: any) {
      setError(err.message || 'KB증권 연동 상태 확인 실패');
    }
  };

  useEffect(() => {
    if (isOpen) {
      const currentGroup = existingGroups.find((g) => g.id === currentGroupId);
      const initialMarket: MarketType = currentGroup?.market === 'US' ? 'US' : 'KR';
      setSelectedMarket(initialMarket);
      setNewAccountType(initialMarket === 'US' ? 'OVERSEAS' : 'GENERAL');
      setNewGroupName('');
      setPreviewItems(null);
      setPreviewSummary(null);
      setNotice(null);
      setLabelInput('');
      setAppKeyInput('');
      setAppSecretInput('');
      loadProfiles();
    }
  }, [isOpen]);

  useEffect(() => {
    const sameMarketGroups = existingGroups.filter((g) => g.market === selectedMarket);
    if (sameMarketGroups.length > 0) {
      const profileMatch = selectedProfileId
        ? sameMarketGroups.find((g) => g.kbsecProfileId === selectedProfileId)
        : null;
      const currentMatch = sameMarketGroups.find((g) => g.id === currentGroupId);
      const kbMatch = sameMarketGroups.find(
        (g) => g.kbsecLinked || g.broker === 'KB증권'
      );
      setTargetGroupId((profileMatch || currentMatch || kbMatch || sameMarketGroups[0]).id);
    } else {
      setTargetGroupId('');
    }
  }, [selectedMarket, selectedProfileId, existingGroups, currentGroupId]);

  if (!isOpen) return null;

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) || null;

  const openAddForm = () => {
    setFormMode('add');
    setEditingProfileId(null);
    setLabelInput('');
    setAppKeyInput('');
    setAppSecretInput('');
    setError(null);
    setNotice(null);
  };

  const openEditForm = (profile: KbSecProfile) => {
    setFormMode('edit');
    setEditingProfileId(profile.id);
    setLabelInput(profile.label);
    setAppKeyInput('');
    setAppSecretInput('');
    setError(null);
    setNotice(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formMode === 'add' && (!appKeyInput.trim() || !appSecretInput.trim())) return;
    setSavingKey(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/kbsec/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: formMode === 'edit' ? editingProfileId : undefined,
          label: labelInput.trim(),
          appKey: appKeyInput.trim(),
          appSecret: appSecretInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'API 키 저장 실패');

      const savedId = data.profile?.id;
      setLabelInput('');
      setAppKeyInput('');
      setAppSecretInput('');
      setPreviewItems(null);
      setPreviewSummary(null);
      setNotice(
        formMode === 'edit'
          ? `'${data.profile?.label}' 키 설정이 수정되었습니다.`
          : `'${data.profile?.label}' 계좌 키가 등록되었습니다. 조회할 시장을 선택하고 잔고를 불러오세요.`
      );
      await loadProfiles(savedId);
    } catch (err: any) {
      setError(err.message || '키 저장 오류');
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteProfile = async (profile: KbSecProfile) => {
    if (profile.source === 'env') {
      setError('.env 환경변수로 설정된 키는 .env 파일에서 직접 수정/삭제해주세요.');
      return;
    }
    if (!window.confirm(`'${profile.label}' (${profile.maskedKey}) API 키를 삭제하시겠습니까?`)) {
      return;
    }
    setError(null);
    try {
      const res = await fetch(`/api/kbsec/profiles/${encodeURIComponent(profile.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '키 삭제 실패');

      setPreviewItems(null);
      setPreviewSummary(null);
      setNotice(`'${profile.label}' API 키가 삭제되었습니다.`);
      await loadProfiles();
    } catch (err: any) {
      setError(err.message || '키 삭제 오류');
    }
  };

  const handleRevokeToken = async () => {
    if (!selectedProfileId) return;
    setRevokingToken(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/kbsec/token/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: selectedProfileId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '토큰 초기화 실패');
      setNotice(data.message || '접근 토큰 캐시가 초기화되었습니다. 다음 조회 시 새로 발급됩니다.');
    } catch (err: any) {
      setError(err.message || '토큰 초기화 오류');
    } finally {
      setRevokingToken(false);
    }
  };

  const handlePreviewBalance = async () => {
    if (!selectedProfileId) return;
    setLoadingPreview(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/kbsec/balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: selectedProfileId,
          market: selectedMarket,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '잔고 조회 실패');

      setPreviewItems(data.items || []);
      setPreviewSummary(data.summary || null);
      if (!newGroupName.trim()) {
        const marketLabel = selectedMarket === 'US' ? '미국' : '국내';
        const baseLabel = selectedProfile?.label || 'KB증권';
        setNewGroupName(`${baseLabel} (${marketLabel})`);
      }
      if ((data.items || []).length === 0) {
        setNotice(
          data.rspMsg ||
            `해당 KB증권 계좌에 보유 중인 ${selectedMarket === 'US' ? '미국' : '국내'} 종목이 없습니다.`
        );
      }
    } catch (err: any) {
      setError(err.message || '잔고 조회 오류');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSyncToPortfolio = async () => {
    if (!selectedProfileId) return;
    if (syncMode === 'replace' && targetGroupId) {
      const target = existingGroups.find((g) => g.id === targetGroupId);
      const targetBroker = normalizeBrokerName(target?.broker);
      if (target && targetBroker !== '미지정' && targetBroker !== 'KB증권') {
        const ok = window.confirm(
          `선택한 대상 계좌는 '${targetBroker} · ${target.name}'입니다.\nKB증권 잔고로 덮어쓰면 기존 ${target.items.length}개 종목이 모두 대체됩니다. 계속하시겠습니까?`
        );
        if (!ok) return;
      }
    }
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch('/api/kbsec/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: selectedProfileId,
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
  const currency = selectedMarket === 'US' ? 'USD' : 'KRW';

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
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">
                  KB증권(Open API) 계좌 불러오기
                </h2>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                  🔒 조회 전용 (거래 차단)
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                KB증권 Open API(OAuth 2.0) App Key/Secret을 등록하고 국내·미국 주식 잔고와 예수금을 연동할 수 있습니다.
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
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-900">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{notice}</span>
          </div>
        )}

        {/* 1. 계좌별 API 인증키 관리 */}
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <KeyRound className="w-4 h-4 text-amber-600" />
              <span>계좌별 API 인증키 ({profiles.length}개 등록됨)</span>
            </div>
            {profiles.length > 0 && (
              <button
                type="button"
                onClick={() => (formMode === 'add' ? setFormMode('closed') : openAddForm())}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {formMode === 'add' ? '추가 닫기' : '새 계좌 키 추가'}
              </button>
            )}
          </div>

          {/* 등록된 키 목록 선택 */}
          {profiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedProfileId}
                onChange={(e) => {
                  setSelectedProfileId(e.target.value);
                  setNewGroupName('');
                  setPreviewItems(null);
                  setPreviewSummary(null);
                  setError(null);
                  setNotice(null);
                }}
                className="flex-1 min-w-[220px] px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.maskedKey})
                  </option>
                ))}
              </select>

              {selectedProfile && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRevokeToken}
                    disabled={revokingToken}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-amber-700 bg-white border border-amber-200 rounded-lg hover:bg-amber-50 disabled:opacity-50"
                    title="네트워크/IP 변경 등으로 토큰 오류가 발생할 때 접근 토큰을 폐기하고 재발급합니다."
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${revokingToken ? 'animate-spin' : ''}`} />
                    토큰 재발급
                  </button>
                  {selectedProfile.source !== 'env' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          formMode === 'edit' && editingProfileId === selectedProfile.id
                            ? setFormMode('closed')
                            : openEditForm(selectedProfile)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                        title="선택한 계좌 키 수정"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(selectedProfile)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                        title="선택한 계좌 키 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        삭제
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 키 추가 / 수정 폼 */}
          {formMode !== 'closed' && (
            <form onSubmit={handleSaveProfile} className="space-y-3 pt-3 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-700">
                  {formMode === 'edit' ? '선택한 계좌 API 키 수정' : '새 KB증권 Open API 키 등록'}
                </span>
                {profiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFormMode('closed')}
                    className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                  >
                    취소
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                KB증권 Open API 포털(openapi.kbsec.com)에서 발급받은 App Key와 App Secret을 입력하세요.
                OAuth 2.0(client_credentials) 방식으로 토큰을 발급하며, 조회 전용 API만 호출합니다.
              </p>
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="계좌 구분 별칭 (예: KB 일반계좌, KB ISA, KB 미국주식)"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={appKeyInput}
                  onChange={(e) => setAppKeyInput(e.target.value)}
                  placeholder={
                    formMode === 'edit'
                      ? 'App Key (변경 시에만 입력)'
                      : 'KB증권 Open API App Key'
                  }
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <input
                  type="password"
                  value={appSecretInput}
                  onChange={(e) => setAppSecretInput(e.target.value)}
                  placeholder={
                    formMode === 'edit'
                      ? 'App Secret (변경 시에만 입력)'
                      : 'KB증권 Open API App Secret'
                  }
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  운영 서버: <code className="font-mono text-slate-700">developer.kbsec.com:32484</code>
                </span>
                <button
                  type="submit"
                  disabled={
                    savingKey ||
                    (formMode === 'add' && (!appKeyInput.trim() || !appSecretInput.trim()))
                  }
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  {savingKey
                    ? '저장 중...'
                    : formMode === 'edit'
                    ? '수정 저장'
                    : '계좌 키 등록'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* 2. 시장 선택 및 잔고 조회 */}
        {selectedProfile && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 bg-amber-50/60 border border-amber-200/80 rounded-xl px-4 py-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  조회 시장 선택 ({selectedProfile.label})
                </label>
                <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMarket('KR');
                      setNewAccountType('GENERAL');
                      setNewGroupName('');
                      setPreviewItems(null);
                      setPreviewSummary(null);
                      setNotice(null);
                      setError(null);
                    }}
                    className={`px-3.5 py-2 ${
                      selectedMarket === 'KR'
                        ? 'bg-amber-600 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    🇰🇷 국내주식
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMarket('US');
                      setNewAccountType('OVERSEAS');
                      setNewGroupName('');
                      setPreviewItems(null);
                      setPreviewSummary(null);
                      setNotice(null);
                      setError(null);
                    }}
                    className={`px-3.5 py-2 ${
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
                disabled={loadingPreview}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg disabled:opacity-50 shrink-0"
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
                      <strong>{formatMoney(previewSummary.totalEval, currency, true)}</strong> ·
                      {selectedMarket === 'US' ? ' 외화예수금 ' : ' 예수금(D+2) '}
                      {formatMoney(
                        selectedMarket === 'US'
                          ? previewSummary.deposit
                          : previewSummary.d2Deposit ?? previewSummary.deposit,
                        currency,
                        true
                      )}
                    </span>
                  )}
                </div>

                {previewItems.length > 0 && (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {previewItems.map((it) => {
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
                                평균매수 {formatMoney(it.purchasePrice, currency, true)} · 현재{' '}
                                {formatMoney(it.currentPrice, currency, true)}
                              </div>
                            )}
                          </div>
                          <div className="text-right whitespace-nowrap">
                            <div>
                              <span className="font-bold text-slate-800">
                                {it.quantity.toLocaleString()}주
                              </span>
                              <span className="ml-2 text-slate-500">
                                ({formatMoney(it.evalAmount, currency, true)})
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
                        className="text-amber-600"
                      />
                      <span>새 KB증권 계좌로 추가</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={syncMode === 'replace'}
                        onChange={() => setSyncMode('replace')}
                        disabled={sameMarketGroups.length === 0}
                        className="text-amber-600"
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
                      className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-sm disabled:opacity-50"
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
