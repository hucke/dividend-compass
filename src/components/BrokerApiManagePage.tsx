import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Plus,
  Pencil,
  Trash2,
  Building2,
  PlugZap,
  Info,
  Link2,
  Globe,
  FileText,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { PortfolioGroup } from '../types';

interface ApiProfile {
  id: string;
  label: string;
  env?: 'live' | 'mock';
  baseUrl?: string;
  maskedKey: string;
  source: string;
}

interface CustomBrokerApi {
  id: string;
  brokerType: CustomBrokerType;
  brokerName: string;
  label: string;
  env: 'live' | 'mock';
  baseUrl: string;
  tokenPath: string;
  accountNo: string;
  memo: string;
  maskedKey: string;
  updatedAt: string;
}

interface NhAccount {
  acctNo: string;
  acctType: string;
  env: string;
  desc: string;
  usable: boolean;
}

interface ExternalServiceStatus {
  configured: boolean;
  maskedKey: string;
  source: 'env' | 'config' | 'none';
}

interface TestResult {
  status: 'idle' | 'testing' | 'ok' | 'error';
  message?: string;
  latencyMs?: number;
  testedAt?: string;
  accounts?: NhAccount[];
}

type NativeBrokerKind = 'kiwoom' | 'nhplug' | 'kbsec';
type CustomBrokerType = 'kis' | 'mirae' | 'shinhan' | 'custom';
type BrokerKind = NativeBrokerKind | CustomBrokerType;

const CUSTOM_BROKER_PRESETS: Record<
  CustomBrokerType,
  { name: string; liveUrl: string; mockUrl: string; tokenPath: string }
> = {
  kis: {
    name: '한국투자증권 (KIS)',
    liveUrl: 'https://openapi.koreainvestment.com:9443',
    mockUrl: 'https://openapivts.koreainvestment.com:29443',
    tokenPath: '/oauth2/tokenP',
  },
  mirae: {
    name: '미래에셋증권',
    liveUrl: 'https://openapi.miraeassetsecurities.com',
    mockUrl: 'https://openapi.miraeassetsecurities.com',
    tokenPath: '/oauth2/token',
  },
  shinhan: {
    name: '신한투자증권',
    liveUrl: '',
    mockUrl: '',
    tokenPath: '/oauth2/token',
  },
  custom: {
    name: '',
    liveUrl: '',
    mockUrl: '',
    tokenPath: '/oauth2/token',
  },
};

function isCustomKind(kind: BrokerKind): kind is CustomBrokerType {
  return kind !== 'kiwoom' && kind !== 'nhplug' && kind !== 'kbsec';
}

export const BrokerApiManagePage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<PortfolioGroup[]>([]);

  // 등록된 프로필 목록 (키움 / 나무 / KB증권 / 신규·기타 증권사)
  const [kiwoomProfiles, setKiwoomProfiles] = useState<ApiProfile[]>([]);
  const [nhProfiles, setNhProfiles] = useState<ApiProfile[]>([]);
  const [kbProfiles, setKbProfiles] = useState<ApiProfile[]>([]);
  const [customBrokers, setCustomBrokers] = useState<CustomBrokerApi[]>([]);

  // 외부 서비스 API 상태 (OpenDART / Google Gemini AI)
  const [dartStatus, setDartStatus] = useState<ExternalServiceStatus>({
    configured: false,
    maskedKey: '',
    source: 'none',
  });
  const [geminiStatus, setGeminiStatus] = useState<ExternalServiceStatus>({
    configured: false,
    maskedKey: '',
    source: 'none',
  });
  const [editingService, setEditingService] = useState<'dart' | 'gemini' | null>(null);
  const [serviceKeyInput, setServiceKeyInput] = useState('');
  const [savingServiceKey, setSavingServiceKey] = useState(false);

  // 통합 키 추가 / 수정 폼 상태
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
  const [formBroker, setFormBroker] = useState<BrokerKind>('kiwoom');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [brokerNameInput, setBrokerNameInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [appKeyInput, setAppKeyInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [envInput, setEnvInput] = useState<'live' | 'mock'>('live');
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [tokenPathInput, setTokenPathInput] = useState('/oauth2/token');
  const [accountNoInput, setAccountNoInput] = useState('');
  const [memoInput, setMemoInput] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // 테스트 결과 상태 (키: `${category}:${id}`)
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [testingAll, setTestingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAllStatus = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [kwRes, nhRes, kbRes, customRes, grpRes, dartRes, aiRes] = await Promise.all([
        fetch('/api/kiwoom/status'),
        fetch('/api/nhplug/status'),
        fetch('/api/kbsec/status'),
        fetch('/api/brokers/custom'),
        fetch('/api/portfolio/groups'),
        fetch('/api/dart/status'),
        fetch('/api/ai/status'),
      ]);
      const kwJson = await kwRes.json();
      const nhJson = await nhRes.json();
      const kbJson = kbRes.ok ? await kbRes.json() : { profiles: [] };
      const customJson = customRes.ok ? await customRes.json() : { brokers: [] };
      const grpJson = await grpRes.json();
      const dartJson = dartRes.ok ? await dartRes.json() : { configured: false, maskedKey: '', source: 'none' };
      const aiJson = aiRes.ok ? await aiRes.json() : { configured: false, maskedKey: '', source: 'none' };

      setKiwoomProfiles(Array.isArray(kwJson.profiles) ? kwJson.profiles : []);
      setNhProfiles(Array.isArray(nhJson.profiles) ? nhJson.profiles : []);
      setKbProfiles(Array.isArray(kbJson.profiles) ? kbJson.profiles : []);
      setCustomBrokers(Array.isArray(customJson.brokers) ? customJson.brokers : []);
      setGroups(Array.isArray(grpJson.groups) ? grpJson.groups : []);
      setDartStatus({
        configured: Boolean(dartJson.configured),
        maskedKey: dartJson.maskedKey || '',
        source: dartJson.source || (dartJson.configured ? 'config' : 'none'),
      });
      setGeminiStatus({
        configured: Boolean(aiJson.configured),
        maskedKey: aiJson.maskedKey || '',
        source: aiJson.source || (aiJson.configured ? 'config' : 'none'),
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'API 연동 상태를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllStatus();
  }, []);

  const applyCustomPreset = (kind: CustomBrokerType, env: 'live' | 'mock') => {
    const preset = CUSTOM_BROKER_PRESETS[kind];
    setBrokerNameInput(preset.name);
    setBaseUrlInput(env === 'mock' ? preset.mockUrl : preset.liveUrl);
    setTokenPathInput(preset.tokenPath);
  };

  const openAddForm = (broker: BrokerKind = 'kiwoom') => {
    setFormMode('add');
    setFormBroker(broker);
    setEditingId(null);
    setLabelInput('');
    setAppKeyInput('');
    setSecretInput('');
    setEnvInput('live');
    setAccountNoInput('');
    setMemoInput('');
    if (isCustomKind(broker)) {
      applyCustomPreset(broker, 'live');
    } else if (broker === 'kbsec') {
      setBrokerNameInput('KB증권');
      setBaseUrlInput('https://developer.kbsec.com:32484');
      setTokenPathInput('/oauth2/token');
    } else {
      setBrokerNameInput('');
      setBaseUrlInput('');
      setTokenPathInput('/oauth2/token');
    }
    setFormOpen(true);
    setErrorMsg(null);
    setNotice(null);
  };

  const openEditForm = (broker: NativeBrokerKind, p: ApiProfile) => {
    setFormMode('edit');
    setFormBroker(broker);
    setEditingId(p.id);
    setLabelInput(p.label);
    setAppKeyInput('');
    setSecretInput('');
    setEnvInput(p.env === 'mock' ? 'mock' : 'live');
    setBaseUrlInput(p.baseUrl || (broker === 'kbsec' ? 'https://developer.kbsec.com:32484' : ''));
    setFormOpen(true);
    setErrorMsg(null);
    setNotice(null);
  };

  const openEditCustomForm = (b: CustomBrokerApi) => {
    setFormMode('edit');
    setFormBroker(b.brokerType || 'custom');
    setEditingId(b.id);
    setBrokerNameInput(b.brokerName);
    setLabelInput(b.label);
    setAppKeyInput('');
    setSecretInput('');
    setEnvInput(b.env);
    setBaseUrlInput(b.baseUrl || '');
    setTokenPathInput(b.tokenPath || '/oauth2/token');
    setAccountNoInput(b.accountNo || '');
    setMemoInput(b.memo || '');
    setFormOpen(true);
    setErrorMsg(null);
    setNotice(null);
  };

  const handleBrokerSelectChange = (nextKind: BrokerKind) => {
    setFormBroker(nextKind);
    if (isCustomKind(nextKind)) {
      applyCustomPreset(nextKind, envInput);
    } else if (nextKind === 'kbsec') {
      setBaseUrlInput('https://developer.kbsec.com:32484');
    }
  };

  const handleEnvToggle = (nextEnv: 'live' | 'mock') => {
    setEnvInput(nextEnv);
    if (isCustomKind(formBroker) && formMode === 'add') {
      const preset = CUSTOM_BROKER_PRESETS[formBroker];
      setBaseUrlInput(nextEnv === 'mock' ? preset.mockUrl : preset.liveUrl);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formMode === 'add' && (!appKeyInput.trim() || !secretInput.trim())) return;
    setSavingForm(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      if (isCustomKind(formBroker)) {
        const res = await fetch('/api/brokers/custom', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: formMode === 'edit' ? editingId : undefined,
            brokerType: formBroker,
            brokerName: brokerNameInput.trim(),
            label: labelInput.trim(),
            appKey: appKeyInput.trim(),
            appSecret: secretInput.trim(),
            env: envInput,
            baseUrl: baseUrlInput.trim(),
            tokenPath: tokenPathInput.trim(),
            accountNo: accountNoInput.trim(),
            memo: memoInput.trim(),
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || '증권사 API 키 저장 실패');

        setFormOpen(false);
        setNotice(
          formMode === 'edit'
            ? `${json.broker?.brokerName} '${json.broker?.label}' 설정이 수정되었습니다.`
            : `${json.broker?.brokerName} '${json.broker?.label}' API 키가 추가되었습니다.`
        );
        await loadAllStatus();
        return;
      }

      const endpoint =
        formBroker === 'kiwoom'
          ? '/api/kiwoom/profiles'
          : formBroker === 'kbsec'
          ? '/api/kbsec/profiles'
          : '/api/nhplug/profiles';
      const brokerLabel =
        formBroker === 'kiwoom'
          ? '키움증권'
          : formBroker === 'kbsec'
          ? 'KB증권'
          : '나무증권(NH)';

      const payload: Record<string, any> = {
        id: formMode === 'edit' ? editingId : undefined,
        label: labelInput.trim(),
        appKey: appKeyInput.trim(),
        appSecret: secretInput.trim(),
      };
      if (formBroker === 'kbsec') {
        payload.baseUrl = baseUrlInput.trim() || 'https://developer.kbsec.com:32484';
      } else {
        payload.env = envInput;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `${brokerLabel} API 키 저장 실패`);

      setFormOpen(false);
      setLabelInput('');
      setAppKeyInput('');
      setSecretInput('');
      setNotice(
        formMode === 'edit'
          ? `${brokerLabel} '${json.profile?.label}' 키 설정이 수정되었습니다.`
          : `${brokerLabel} '${json.profile?.label}' API 키가 추가되었습니다.`
      );
      await loadAllStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'API 키 저장 오류');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteProfile = async (broker: NativeBrokerKind, p: ApiProfile) => {
    if (p.source === 'env') {
      setErrorMsg('.env 환경변수로 등록된 키는 .env 파일에서 직접 수정/삭제해주세요.');
      return;
    }
    const brokerLabel =
      broker === 'kiwoom' ? '키움증권' : broker === 'kbsec' ? 'KB증권' : '나무증권(NH)';
    if (!window.confirm(`${brokerLabel} '${p.label}' (${p.maskedKey}) 키를 삭제하시겠습니까?`)) {
      return;
    }
    setErrorMsg(null);
    setNotice(null);
    try {
      const endpoint =
        broker === 'kiwoom'
          ? `/api/kiwoom/profiles/${encodeURIComponent(p.id)}`
          : broker === 'kbsec'
          ? `/api/kbsec/profiles/${encodeURIComponent(p.id)}`
          : `/api/nhplug/profiles/${encodeURIComponent(p.id)}`;
      const res = await fetch(endpoint, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '키 삭제 실패');

      setTestResults((prev) => {
        const next = { ...prev };
        delete next[`${broker}:${p.id}`];
        return next;
      });
      setNotice(`${brokerLabel} '${p.label}' 키가 삭제되었습니다.`);
      await loadAllStatus();
    } catch (err: any) {
      setErrorMsg(err.message || '키 삭제 오류');
    }
  };

  const handleDeleteCustomBroker = async (b: CustomBrokerApi) => {
    if (!window.confirm(`${b.brokerName} '${b.label}' (${b.maskedKey}) 키를 삭제하시겠습니까?`)) {
      return;
    }
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/brokers/custom/${encodeURIComponent(b.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '키 삭제 실패');

      setTestResults((prev) => {
        const next = { ...prev };
        delete next[`custom:${b.id}`];
        return next;
      });
      setNotice(`${b.brokerName} '${b.label}' 키가 삭제되었습니다.`);
      await loadAllStatus();
    } catch (err: any) {
      setErrorMsg(err.message || '키 삭제 오류');
    }
  };

  const handleTestProfile = async (broker: NativeBrokerKind, profileId: string) => {
    const key = `${broker}:${profileId}`;
    setTestResults((prev) => ({
      ...prev,
      [key]: { status: 'testing' },
    }));
    try {
      const endpoint =
        broker === 'kiwoom'
          ? '/api/kiwoom/test'
          : broker === 'kbsec'
          ? '/api/kbsec/test'
          : '/api/nhplug/test';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '연결 테스트 실패');
      }
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          status: 'ok',
          message: json.message,
          latencyMs: json.latencyMs,
          testedAt: json.testedAt,
          accounts: json.accounts,
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          status: 'error',
          message: err.message || '연결 테스트 실패',
        },
      }));
    }
  };

  const handleTestCustomBroker = async (id: string) => {
    const key = `custom:${id}`;
    setTestResults((prev) => ({
      ...prev,
      [key]: { status: 'testing' },
    }));
    try {
      const res = await fetch(`/api/brokers/custom/${encodeURIComponent(id)}/test`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '연결 테스트 실패');
      }
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          status: 'ok',
          message: json.message,
          latencyMs: json.latencyMs,
          testedAt: json.testedAt,
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          status: 'error',
          message: err.message || '연결 테스트 실패',
        },
      }));
    }
  };

  const handleSaveServiceKey = async (service: 'dart' | 'gemini', e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceKeyInput.trim()) return;
    setSavingServiceKey(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const endpoint = service === 'dart' ? '/api/dart/key' : '/api/ai/key';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: serviceKeyInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'API 키 저장 실패');
      setEditingService(null);
      setServiceKeyInput('');
      setNotice(
        service === 'dart'
          ? 'OpenDART API 인증키가 저장되었습니다.'
          : 'Google Gemini API 인증키가 저장되었습니다.'
      );
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[`service:${service}`];
        return next;
      });
      await loadAllStatus();
      window.dispatchEvent(new Event('api-keys-updated'));
    } catch (err: any) {
      setErrorMsg(err.message || 'API 키 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingServiceKey(false);
    }
  };

  const handleDeleteServiceKey = async (service: 'dart' | 'gemini') => {
    const label = service === 'dart' ? 'OpenDART' : 'Google Gemini AI';
    if (!window.confirm(`${label} API 키를 삭제하시겠습니까?`)) return;
    setErrorMsg(null);
    setNotice(null);
    try {
      const endpoint = service === 'dart' ? '/api/dart/key' : '/api/ai/key';
      const res = await fetch(endpoint, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '삭제 실패');
      setNotice(`${label} API 키가 삭제되었습니다.`);
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[`service:${service}`];
        return next;
      });
      await loadAllStatus();
      window.dispatchEvent(new Event('api-keys-updated'));
    } catch (err: any) {
      setErrorMsg(err.message || 'API 키 삭제 중 오류가 발생했습니다.');
    }
  };

  const handleTestService = async (service: 'dart' | 'gemini') => {
    const key = `service:${service}`;
    setTestResults((prev) => ({ ...prev, [key]: { status: 'testing' } }));
    try {
      const endpoint = service === 'dart' ? '/api/dart/test' : '/api/ai/test';
      const res = await fetch(endpoint, { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '연결 테스트 실패');
      }
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          status: 'ok',
          message: json.message,
          latencyMs: json.latencyMs,
          testedAt: json.testedAt,
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          status: 'error',
          message: err.message || '연결 테스트 실패',
        },
      }));
    }
  };

  const handleTestAll = async () => {
    setTestingAll(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      for (const p of kiwoomProfiles) {
        await handleTestProfile('kiwoom', p.id);
      }
      for (const p of nhProfiles) {
        await handleTestProfile('nhplug', p.id);
      }
      for (const p of kbProfiles) {
        await handleTestProfile('kbsec', p.id);
      }
      for (const b of customBrokers) {
        await handleTestCustomBroker(b.id);
      }
      if (dartStatus.configured) {
        await handleTestService('dart');
      }
      if (geminiStatus.configured) {
        await handleTestService('gemini');
      }
    } finally {
      setTestingAll(false);
    }
  };

  const totalConfiguredKeys =
    kiwoomProfiles.length +
    nhProfiles.length +
    kbProfiles.length +
    customBrokers.length +
    (dartStatus.configured ? 1 : 0) +
    (geminiStatus.configured ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* 1. 상단 헤더 & 요약 카드 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <KeyRound className="w-6 h-6 text-indigo-600" />
              <h1 className="text-xl font-bold text-slate-900">API 키 통합 관리</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                🔒 증권사 조회 전용 (주문·매매 차단)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              증권사 OpenAPI(키움·나무·KB·신규 증권사)와 외부 데이터·AI 서비스(OpenDART · Google Gemini) 인증키를 한곳에서 등록·수정·삭제·연결 테스트합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAddForm('kis')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              새 증권사 API 추가
            </button>
            <button
              type="button"
              onClick={handleTestAll}
              disabled={testingAll || totalConfiguredKeys === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm disabled:opacity-50"
            >
              <PlugZap className={`w-3.5 h-3.5 ${testingAll ? 'animate-pulse' : ''}`} />
              {testingAll ? '전체 테스트 중...' : '전체 연결 테스트'}
            </button>
            <button
              type="button"
              onClick={loadAllStatus}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>
          </div>
        </div>

        {/* 통합 키 추가 / 수정 폼 */}
        {formOpen && (
          <form
            onSubmit={handleSaveForm}
            className="bg-slate-50 rounded-xl border border-indigo-200 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-indigo-700">
                {formMode === 'edit' ? '증권사 OpenAPI 키 수정' : '새 증권사 OpenAPI 키 등록'}
              </span>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-800 underline"
              >
                취소
              </button>
            </div>

            {formMode === 'add' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-500">
                  증권사 선택
                </label>
                <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
                  {(
                    [
                      { id: 'kiwoom', label: '키움증권 REST API' },
                      { id: 'nhplug', label: '나무증권 (NH PLUG)' },
                      { id: 'kbsec', label: 'KB증권 OpenAPI' },
                      { id: 'kis', label: '한국투자증권 (KIS)' },
                      { id: 'mirae', label: '미래에셋증권' },
                      { id: 'shinhan', label: '신한투자증권' },
                      { id: 'custom', label: '+ 직접 입력 (기타 증권사)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleBrokerSelectChange(opt.id)}
                      className={`px-3 py-1.5 rounded-lg border transition-all ${
                        formBroker === opt.id
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-indigo-400 hover:text-indigo-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {isCustomKind(formBroker) && (
                <input
                  type="text"
                  value={brokerNameInput}
                  onChange={(e) => setBrokerNameInput(e.target.value)}
                  placeholder="증권사 이름 (예: 한국투자증권, LS증권, DB금융투자)"
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              )}
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="키 별칭 (예: 국내 배당, 미국계좌, ISA 계좌)"
                className={`px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  isCustomKind(formBroker) ? '' : 'sm:col-span-2'
                }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="password"
                value={appKeyInput}
                onChange={(e) => setAppKeyInput(e.target.value)}
                placeholder={
                  formMode === 'edit' ? 'App Key (변경 시에만 입력)' : 'App Key 입력'
                }
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder={
                  formMode === 'edit'
                    ? 'App Secret / Secret Key (변경 시에만 입력)'
                    : 'App Secret / Secret Key 입력'
                }
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {formBroker === 'kbsec' && (
              <input
                type="text"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder="KB증권 API 서버 주소 (기본: https://developer.kbsec.com:32484)"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            )}

            {/* 신규·기타 증권사 전용 추가 설정 */}
            {isCustomKind(formBroker) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                  placeholder="API Base URL (예: https://openapi.koreainvestment.com:9443)"
                  className="sm:col-span-2 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="text"
                  value={tokenPathInput}
                  onChange={(e) => setTokenPathInput(e.target.value)}
                  placeholder="토큰 경로 (예: /oauth2/tokenP)"
                  className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="text"
                  value={accountNoInput}
                  onChange={(e) => setAccountNoInput(e.target.value)}
                  placeholder="계좌번호 메모 (선택, 예: 12345678-01)"
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="text"
                  value={memoInput}
                  onChange={(e) => setMemoInput(e.target.value)}
                  placeholder="비고/메모 (선택)"
                  className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {formBroker !== 'kbsec' ? (
                <div className="inline-flex rounded-lg bg-white border border-slate-300 p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => handleEnvToggle('live')}
                    className={`px-3 py-1 rounded-md ${
                      envInput === 'live' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    실전투자
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEnvToggle('mock')}
                    className={`px-3 py-1 rounded-md ${
                      envInput === 'mock' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    모의투자
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  KB증권 운영 서버: developer.kbsec.com:32484
                </span>
              )}
              <button
                type="submit"
                disabled={
                  savingForm ||
                  (formMode === 'add' && (!appKeyInput.trim() || !secretInput.trim())) ||
                  (isCustomKind(formBroker) && !brokerNameInput.trim())
                }
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg disabled:opacity-50"
              >
                {savingForm ? '저장 중...' : formMode === 'edit' ? '수정 저장' : '키 등록하기'}
              </button>
            </div>
          </form>
        )}

        {/* 알림 / 에러 */}
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2 text-xs text-red-700">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* 요약 카드 5종 (키움 / 나무 / KB증권 / 신규·기타 / 외부 서비스 OpenDART·Gemini) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 pt-2 border-t border-slate-100">
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1">
              <span>키움증권 REST API</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                  kiwoomProfiles.length > 0
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {kiwoomProfiles.length > 0 ? '연동됨' : '미연동'}
              </span>
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              {kiwoomProfiles.length}개 키
            </div>
            <div className="text-[11px] text-slate-500 mt-1">국내·미국 잔고 및 거래내역</div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1">
              <span>나무증권 (NH PLUG)</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                  nhProfiles.length > 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {nhProfiles.length > 0 ? '연동됨' : '미연동'}
              </span>
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              {nhProfiles.length}개 키
            </div>
            <div className="text-[11px] text-slate-500 mt-1">국내·미국 계좌 잔고 조회</div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1">
              <span>KB증권 OpenAPI</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                  kbProfiles.length > 0
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {kbProfiles.length > 0 ? '연동됨' : '미연동'}
              </span>
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              {kbProfiles.length}개 키
            </div>
            <div className="text-[11px] text-slate-500 mt-1">국내·미국 잔고 및 예수금 조회</div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1">
              <span>신규 · 기타 증권사</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                  customBrokers.length > 0
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {customBrokers.length > 0 ? '등록됨' : '없음'}
              </span>
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              {customBrokers.length}개 키
            </div>
            <div className="text-[11px] text-slate-500 mt-1">한투·미래에셋·신한·직접입력</div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1">
              <span>공시 · AI 서비스</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                  dartStatus.configured || geminiStatus.configured
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {(dartStatus.configured ? 1 : 0) + (geminiStatus.configured ? 1 : 0)}/2 연동
              </span>
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              {(dartStatus.configured ? 1 : 0) + (geminiStatus.configured ? 1 : 0)}개 키
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              DART {dartStatus.configured ? '✓' : '미등록'} · Gemini {geminiStatus.configured ? '✓' : '미등록'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. 키움증권 REST API 계좌별 키 관리 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                키움증권 REST API ({kiwoomProfiles.length}개 등록)
              </h2>
              <p className="text-xs text-slate-500">
                계좌별로 발급받은 App Key / Secret Key를 등록하고 연결 상태를 테스트합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddForm('kiwoom')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            키움 키 추가
          </button>
        </div>

        {kiwoomProfiles.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            등록된 키움증권 API 키가 없습니다. &lsquo;키움 키 추가&rsquo; 버튼으로 등록해보세요.
          </div>
        ) : (
          <div className="space-y-3">
            {kiwoomProfiles.map((p) => {
              const test = testResults[`kiwoom:${p.id}`] || { status: 'idle' };
              const linkedGroups = groups.filter((g) => g.kiwoomProfileId === p.id);
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">{p.label}</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                            p.env === 'mock'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          }`}
                        >
                          {p.env === 'mock' ? '모의투자' : '실전투자'}
                        </span>
                        <span className="font-mono text-xs text-slate-500">{p.maskedKey}</span>
                        {p.source === 'env' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 font-semibold">
                            .env
                          </span>
                        )}
                      </div>

                      {linkedGroups.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
                          <Link2 className="w-3 h-3 text-indigo-500" />
                          <span>연결된 포트폴리오:</span>
                          {linkedGroups.map((g) => (
                            <span
                              key={g.id}
                              className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold"
                            >
                              {g.market === 'US' ? '🇺🇸' : '🇰🇷'} {g.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTestProfile('kiwoom', p.id)}
                        disabled={test.status === 'testing'}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                      >
                        <PlugZap className="w-3.5 h-3.5" />
                        {test.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                      </button>
                      {p.source !== 'env' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm('kiwoom', p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProfile('kiwoom', p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {test.status === 'ok' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{test.message}</span>
                      </div>
                      {test.latencyMs !== undefined && (
                        <span className="text-[11px] font-mono text-emerald-700">
                          {test.latencyMs}ms
                        </span>
                      )}
                    </div>
                  )}
                  {test.status === 'error' && (
                    <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{test.message}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. 나무증권(NH PLUG OpenAPI) 키 관리 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                나무증권 (NH PLUG OpenAPI) ({nhProfiles.length}개 등록)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                NH투자증권 PLUG App Key를 등록하고 계좌 목록 조회 및 연결 상태를 테스트합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddForm('nhplug')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            나무증권 키 추가
          </button>
        </div>

        {(() => {
          const linkedNhGroups = groups.filter((g) => Boolean(g.nhAcctNo));
          if (linkedNhGroups.length === 0) return null;
          return (
            <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-600">
              <Link2 className="w-3.5 h-3.5 text-emerald-600" />
              <span className="font-semibold">연결된 포트폴리오 계좌:</span>
              {linkedNhGroups.map((g) => (
                <span
                  key={g.id}
                  className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-[11px]"
                >
                  {g.market === 'US' ? '🇺🇸' : '🇰🇷'} {g.name} ({g.nhAcctNo})
                </span>
              ))}
            </div>
          );
        })()}

        {nhProfiles.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            등록된 나무증권 API 키가 없습니다. &lsquo;나무증권 키 추가&rsquo; 버튼으로 등록해보세요.
          </div>
        ) : (
          <div className="space-y-3">
            {nhProfiles.map((p) => {
              const test = testResults[`nhplug:${p.id}`] || { status: 'idle' };
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900">{p.label}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                          p.env === 'mock'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {p.env === 'mock' ? '모의투자' : '실전투자'}
                      </span>
                      <span className="font-mono text-xs text-slate-500">{p.maskedKey}</span>
                      {p.source === 'env' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 font-semibold">
                          .env
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTestProfile('nhplug', p.id)}
                        disabled={test.status === 'testing'}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                      >
                        <PlugZap className="w-3.5 h-3.5" />
                        {test.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                      </button>
                      {p.source !== 'env' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm('nhplug', p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProfile('nhplug', p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {test.status === 'ok' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{test.message}</span>
                        </div>
                        {test.latencyMs !== undefined && (
                          <span className="text-[11px] font-mono text-emerald-700">
                            {test.latencyMs}ms
                          </span>
                        )}
                      </div>
                      {test.accounts && test.accounts.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {test.accounts.map((a) => (
                            <div
                              key={a.acctNo}
                              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs flex items-center gap-2"
                            >
                              <span className="font-mono font-bold text-slate-800">
                                {a.acctNo}
                              </span>
                              <span className="text-[11px] text-slate-500">{a.desc}</span>
                              {!a.usable && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-bold">
                                  환경 불일치
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {test.status === 'error' && (
                    <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{test.message}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. KB증권 OpenAPI 계좌별 키 관리 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                KB증권 OpenAPI ({kbProfiles.length}개 등록)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                KB증권 OpenAPI 포털(openapi.kbsec.com)에서 발급받은 계좌별 App Key / App Secret을 관리하고 연결을 테스트합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddForm('kbsec')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-xl shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            KB증권 키 추가
          </button>
        </div>

        {kbProfiles.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            등록된 KB증권 API 키가 없습니다. &lsquo;KB증권 키 추가&rsquo; 버튼으로 등록해보세요.
          </div>
        ) : (
          <div className="space-y-3">
            {kbProfiles.map((p) => {
              const test = testResults[`kbsec:${p.id}`] || { status: 'idle' };
              const linkedGroups = groups.filter((g) => g.kbsecProfileId === p.id);
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">{p.label}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-bold border bg-amber-50 text-amber-700 border-amber-200">
                          운영서버
                        </span>
                        <span className="font-mono text-xs text-slate-500">{p.maskedKey}</span>
                        {p.baseUrl && (
                          <span className="font-mono text-[11px] text-slate-400">{p.baseUrl}</span>
                        )}
                        {p.source === 'env' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 font-semibold">
                            .env
                          </span>
                        )}
                      </div>

                      {linkedGroups.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
                          <Link2 className="w-3 h-3 text-amber-500" />
                          <span>연결된 포트폴리오:</span>
                          {linkedGroups.map((g) => (
                            <span
                              key={g.id}
                              className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold"
                            >
                              {g.market === 'US' ? '🇺🇸' : '🇰🇷'} {g.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTestProfile('kbsec', p.id)}
                        disabled={test.status === 'testing'}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                      >
                        <PlugZap className="w-3.5 h-3.5" />
                        {test.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                      </button>
                      {p.source !== 'env' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm('kbsec', p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProfile('kbsec', p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {test.status === 'ok' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{test.message}</span>
                      </div>
                      {test.latencyMs !== undefined && (
                        <span className="text-[11px] font-mono text-emerald-700">
                          {test.latencyMs}ms
                        </span>
                      )}
                    </div>
                  )}
                  {test.status === 'error' && (
                    <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{test.message}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. 신규 · 기타 증권사 OpenAPI 키 관리 (한국투자증권, 미래에셋, 신한, 직접 입력) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                신규 · 기타 증권사 OpenAPI ({customBrokers.length}개 등록)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                한국투자증권(KIS), 미래에셋증권, 신한투자증권 또는 새로운 증권사의 OpenAPI 키를 자유롭게 추가·테스트합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddForm('custom')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            새 증권사 추가
          </button>
        </div>

        {customBrokers.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl space-y-2">
            <div>아직 등록된 신규·기타 증권사 OpenAPI 키가 없습니다.</div>
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              {(
                [
                  { id: 'kis', label: '+ 한국투자증권 (KIS)' },
                  { id: 'mirae', label: '+ 미래에셋증권' },
                  { id: 'shinhan', label: '+ 신한투자증권' },
                  { id: 'custom', label: '+ 직접 입력' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openAddForm(item.id)}
                  className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 hover:border-blue-200 font-semibold transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {customBrokers.map((b) => {
              const test = testResults[`custom:${b.id}`] || { status: 'idle' };
              return (
                <div
                  key={b.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-bold">
                          {b.brokerName}
                        </span>
                        <span className="font-bold text-sm text-slate-900">{b.label}</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                            b.env === 'mock'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {b.env === 'mock' ? '모의투자' : '실전투자'}
                        </span>
                        <span className="font-mono text-xs text-slate-500">{b.maskedKey}</span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                        {b.baseUrl && (
                          <span className="font-mono">
                            {b.baseUrl}
                            {b.tokenPath}
                          </span>
                        )}
                        {b.accountNo && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-700">
                            계좌: {b.accountNo}
                          </span>
                        )}
                        {b.memo && <span>· {b.memo}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTestCustomBroker(b.id)}
                        disabled={test.status === 'testing'}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                      >
                        <PlugZap className="w-3.5 h-3.5" />
                        {test.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditCustomForm(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomBroker(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        삭제
                      </button>
                    </div>
                  </div>

                  {test.status === 'ok' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{test.message}</span>
                      </div>
                      {test.latencyMs !== undefined && (
                        <span className="text-[11px] font-mono text-emerald-700">
                          {test.latencyMs}ms
                        </span>
                      )}
                    </div>
                  )}
                  {test.status === 'error' && (
                    <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{test.message}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5-1. 외부 데이터 · AI 서비스 API (OpenDART · Google Gemini AI) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                외부 데이터 · AI 서비스 API (OpenDART · Gemini AI)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                국내 배당 공시(OpenDART)와 AI 포트폴리오 어시스턴트(Google Gemini)에 사용되는 API 인증키를 관리합니다.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* OpenDART 카드 */}
          {(() => {
            const test = testResults['service:dart'] || { status: 'idle' };
            const isEditing = editingService === 'dart';
            return (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900">OpenDART 전자공시</span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                              dartStatus.configured
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {dartStatus.configured ? '연동됨' : '미연동'}
                          </span>
                          {dartStatus.source === 'env' && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                              .env 환경변수
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          국내 개별주 배당금 결정 공시 · 배당 캘린더 · 보유종목 공시 알림
                        </p>
                      </div>
                    </div>
                  </div>

                  {dartStatus.configured ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs">
                      <span className="text-slate-500">등록된 키</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {dartStatus.maskedKey}
                      </span>
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-200 text-[11px] text-amber-800 flex items-center justify-between gap-2">
                      <span>인증키 미등록 시 국내 개별주 DART 공시 일정이 제한됩니다.</span>
                      <a
                        href="https://opendart.fss.or.kr"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-bold text-amber-700 hover:underline shrink-0"
                      >
                        발급 안내
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleSaveServiceKey('dart', e)}
                      className="p-3 rounded-lg bg-white border border-emerald-300 space-y-2"
                    >
                      <input
                        type="password"
                        value={serviceKeyInput}
                        onChange={(e) => setServiceKeyInput(e.target.value)}
                        placeholder="OpenDART API 인증키(40자리) 입력"
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        autoFocus
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingService(null);
                            setServiceKeyInput('');
                          }}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          disabled={savingServiceKey || serviceKeyInput.trim().length < 10}
                          className="px-3 py-1 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                        >
                          {savingServiceKey ? '저장 중...' : '저장'}
                        </button>
                      </div>
                    </form>
                  )}

                  {test.status === 'ok' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{test.message}</span>
                      </div>
                      {test.latencyMs !== undefined && (
                        <span className="text-[11px] font-mono text-emerald-700">
                          {test.latencyMs}ms
                        </span>
                      )}
                    </div>
                  )}
                  {test.status === 'error' && (
                    <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{test.message}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-200/70">
                  {dartStatus.configured && (
                    <button
                      type="button"
                      onClick={() => handleTestService('dart')}
                      disabled={test.status === 'testing'}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                    >
                      <PlugZap className="w-3.5 h-3.5" />
                      {test.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                    </button>
                  )}
                  {dartStatus.source !== 'env' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingService(isEditing ? null : 'dart');
                        setServiceKeyInput('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    >
                      {dartStatus.configured ? (
                        <>
                          <Pencil className="w-3.5 h-3.5" />
                          키 변경
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          키 등록
                        </>
                      )}
                    </button>
                  )}
                  {dartStatus.configured && dartStatus.source !== 'env' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteServiceKey('dart')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Google Gemini AI 카드 */}
          {(() => {
            const test = testResults['service:gemini'] || { status: 'idle' };
            const isEditing = editingService === 'gemini';
            return (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 border border-purple-200 flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900">Google Gemini AI</span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                              geminiStatus.configured
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {geminiStatus.configured ? '연동됨' : '미연동'}
                          </span>
                          {geminiStatus.source === 'env' && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                              .env 환경변수
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          우측 하단 Gemini AI 배당 포트폴리오 어시스턴트 실시간 분석·상담
                        </p>
                      </div>
                    </div>
                  </div>

                  {geminiStatus.configured ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs">
                      <span className="text-slate-500">등록된 키</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {geminiStatus.maskedKey}
                      </span>
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-800 flex items-center justify-between gap-2">
                      <span>Gemini API 키를 등록하면 AI 포트폴리오 분석 채팅을 이용할 수 있습니다.</span>
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-bold text-indigo-700 hover:underline shrink-0"
                      >
                        키 발급
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleSaveServiceKey('gemini', e)}
                      className="p-3 rounded-lg bg-white border border-purple-300 space-y-2"
                    >
                      <input
                        type="password"
                        value={serviceKeyInput}
                        onChange={(e) => setServiceKeyInput(e.target.value)}
                        placeholder="Google Gemini API Key 입력 (AIza...)"
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        autoFocus
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingService(null);
                            setServiceKeyInput('');
                          }}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          disabled={savingServiceKey || serviceKeyInput.trim().length < 10}
                          className="px-3 py-1 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                        >
                          {savingServiceKey ? '저장 중...' : '저장'}
                        </button>
                      </div>
                    </form>
                  )}

                  {test.status === 'ok' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{test.message}</span>
                      </div>
                      {test.latencyMs !== undefined && (
                        <span className="text-[11px] font-mono text-emerald-700">
                          {test.latencyMs}ms
                        </span>
                      )}
                    </div>
                  )}
                  {test.status === 'error' && (
                    <div className="flex items-start gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{test.message}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-200/70">
                  {geminiStatus.configured && (
                    <button
                      type="button"
                      onClick={() => handleTestService('gemini')}
                      disabled={test.status === 'testing'}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                    >
                      <PlugZap className="w-3.5 h-3.5" />
                      {test.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                    </button>
                  )}
                  {geminiStatus.source !== 'env' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingService(isEditing ? null : 'gemini');
                        setServiceKeyInput('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    >
                      {geminiStatus.configured ? (
                        <>
                          <Pencil className="w-3.5 h-3.5" />
                          키 변경
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          키 등록
                        </>
                      )}
                    </button>
                  )}
                  {geminiStatus.configured && geminiStatus.source !== 'env' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteServiceKey('gemini')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* 6. 보안 및 저장 안내 */}
      <div className="flex items-start gap-2 text-[11px] text-slate-400 px-1">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <p>
          등록된 모든 API 키는 로컬 서버의 <code className="font-mono">server/data/config.json</code>에
          저장되며 <code className="font-mono">.gitignore</code>로 Git 업로드가 차단됩니다.
          키움증권·나무증권·KB증권은 조회 전용(Read-Only) 화이트리스트가 적용되어 주문·매매·이체 API가 코드 레벨에서 차단됩니다.
        </p>
      </div>
    </div>
  );
};
