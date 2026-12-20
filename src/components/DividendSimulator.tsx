import React, { useState, useEffect, useRef } from 'react';
import {
  Calculator,
  Plus,
  Trash2,
  Calendar,
  Coins,
  TrendingUp,
  Percent,
  Search,
  CheckCircle,
  History,
  FolderPlus,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Building2,
  Pencil,
  ArrowRightLeft,
  Link2,
  RefreshCw
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  PortfolioItem,
  PortfolioGroup,
  PortfolioSimulateResult,
  PortfolioHistoryResult,
  StockSearchResult,
  MarketType,
  AccountType,
  FundOwnerType
} from '../types';
import { PortfolioHistory } from './PortfolioHistory';
import { RealizedGainsPanel } from './RealizedGainsPanel';
import { ActualDividendsPanel } from './ActualDividendsPanel';
import { AfterTaxToggle } from './AfterTaxToggle';
import { NhPlugSyncModal } from './NhPlugSyncModal';
import { KiwoomSyncModal } from './KiwoomSyncModal';
import { KbSecSyncModal } from './KbSecSyncModal';
import { formatMoney, formatCompactAxis } from '../utils/format';
import {
  BROKER_PRESETS,
  ACCOUNT_TYPE_OPTIONS,
  FUND_OWNER_OPTIONS,
  getAccountTypeLabel,
  getAccountTypeBadgeClass,
  getFundOwnerKey,
  getFundOwnerLabel,
  getFundOwnerBadgeClass,
  isDefaultTaxLimitIncluded,
  normalizeBrokerName
} from '../utils/accounts';

const STOCK_COLORS = [
  '#10b981', // emerald-500
  '#6366f1', // indigo-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#06b6d4', // cyan-500
  '#ec4899', // pink-500
  '#3b82f6', // blue-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
  '#84cc16', // lime-500
];

interface QuantityInputProps {
  value: number;
  onCommit: (nextQty: number) => void;
}

const QuantityInput: React.FC<QuantityInputProps> = ({ value, onCommit }) => {
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = parseInt(draft.trim(), 10);
    const nextQty = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setDraft(String(nextQty));
    if (nextQty !== value) {
      onCommit(nextQty);
    }
  };

  return (
    <input
      type="number"
      min="0"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
      onBlur={commit}
      title="수량 입력 후 Enter를 누르면 반영됩니다"
      className="w-20 px-2 py-1 text-right text-xs border border-slate-300 rounded font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
    />
  );
};

interface DividendSimulatorProps {
  onSelectStock: (code: string) => void;
  afterTax: boolean;
  setAfterTax: (val: boolean) => void;
  selectedGroupId?: string | null;
  onGroupChange?: (groupId: string) => void;
  selectedOwnerKey?: string;
  activeOwnerLabel?: string;
}

export const DividendSimulator: React.FC<DividendSimulatorProps> = ({
  onSelectStock,
  afterTax,
  setAfterTax,
  selectedGroupId,
  onGroupChange,
  selectedOwnerKey = 'ALL',
  activeOwnerLabel
}) => {
  const [groups, setGroups] = useState<PortfolioGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [groupsLoaded, setGroupsLoaded] = useState(false);

  // 새 계좌(그룹) 생성 폼 상태
  const [showNewGroupForm, setShowNewGroupForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMarket, setNewGroupMarket] = useState<MarketType>('KR');
  const [newGroupBroker, setNewGroupBroker] = useState<string>(BROKER_PRESETS[0]);
  const [newGroupCustomBroker, setNewGroupCustomBroker] = useState<string>('');
  const [newGroupAccountType, setNewGroupAccountType] = useState<AccountType>('GENERAL');
  const [newGroupOwnerType, setNewGroupOwnerType] = useState<FundOwnerType>('SELF');
  const [newGroupOwnerLabel, setNewGroupOwnerLabel] = useState<string>('');
  const [newGroupIncludeInTaxLimit, setNewGroupIncludeInTaxLimit] = useState<boolean>(true);

  // 기존 계좌(그룹) 수정 폼 상태
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupBroker, setEditGroupBroker] = useState<string>(BROKER_PRESETS[0]);
  const [editGroupCustomBroker, setEditGroupCustomBroker] = useState('');
  const [editGroupAccountType, setEditGroupAccountType] = useState<AccountType>('GENERAL');
  const [editGroupOwnerType, setEditGroupOwnerType] = useState<FundOwnerType>('SELF');
  const [editGroupOwnerLabel, setEditGroupOwnerLabel] = useState<string>('');
  const [editGroupIncludeInTaxLimit, setEditGroupIncludeInTaxLimit] = useState<boolean>(true);

  // 증권사 필터 (자금 용도는 좌측 공용 사이드바에서 제어)
  const [selectedBrokerFilter, setSelectedBrokerFilter] = useState<string>('ALL');
  const selfDispatchRef = useRef(false);

  // 예수금 인라인 수정 상태
  const [editingCash, setEditingCash] = useState(false);
  const [cashInput, setCashInput] = useState('');
  const [editGroupCash, setEditGroupCash] = useState('');

  // 자금 용도 이름 일괄 변경 상태
  const [renamingOwnerLabel, setRenamingOwnerLabel] = useState<string | null>(null);
  const [renamingOwnerInput, setRenamingOwnerInput] = useState('');

  // 계좌 간 종목 이동 모달 상태
  const [movingStock, setMovingStock] = useState<{
    code: string;
    name: string;
    quantity: number;
  } | null>(null);

  // 증권사 OpenAPI 연동 모달 상태 및 통합 최신화(잔고+거래+배당) 상태
  const [showNhSyncModal, setShowNhSyncModal] = useState(false);
  const [showKiwoomSyncModal, setShowKiwoomSyncModal] = useState(false);
  const [showKbSecSyncModal, setShowKbSecSyncModal] = useState(false);
  const [syncingGroupId, setSyncingGroupId] = useState<string | null>(null);
  const [syncStepLabel, setSyncStepLabel] = useState<string>('');
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [syncResultBanner, setSyncResultBanner] = useState<{
    groupId: string;
    type: 'ok' | 'warn' | 'error';
    text: string;
  } | null>(null);

  const [activeSubTab, setActiveSubTabState] = useState<'calendar' | 'history' | 'realized' | 'actualDiv'>(() => {
    try {
      const sub = new URLSearchParams(window.location.search).get('sub');
      if (sub === 'history' || sub === 'realized' || sub === 'actualDiv') return sub;
    } catch {}
    return 'calendar';
  });
  const setActiveSubTab = (next: 'calendar' | 'history' | 'realized' | 'actualDiv') => {
    setActiveSubTabState(next);
    try {
      const params = new URLSearchParams(window.location.search);
      if (next === 'calendar') {
        params.delete('sub');
      } else {
        params.set('tab', 'simulator');
        params.set('sub', next);
      }
      const qs = params.toString();
      window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    } catch {}
  };
  const [result, setResult] = useState<PortfolioSimulateResult | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [historyResult, setHistoryResult] = useState<PortfolioHistoryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // 종목 추가 검색 상태
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>([]);
  const [showSearch, setShowSearch] = useState(false);

  // 보유 종목 테이블 정렬 상태
  type SortKey =
    | 'name'
    | 'quantity'
    | 'currentPrice'
    | 'totalValue'
    | 'weight'
    | 'dps'
    | 'yield'
    | 'annualDividend';
  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: 'asc' | 'desc';
  } | null>(null);

  const handleSort = (key: SortKey) => {
    setSortConfig((prev) => {
      if (!prev || prev.key !== key) {
        return { key, direction: key === 'name' ? 'asc' : 'desc' };
      }
      if (key === 'name') {
        if (prev.direction === 'asc') return { key, direction: 'desc' };
        return null;
      } else {
        if (prev.direction === 'desc') return { key, direction: 'asc' };
        return null;
      }
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 transition-colors" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-emerald-600" />
    ) : (
      <ArrowDown className="w-3 h-3 text-emerald-600" />
    );
  };

  // 시뮬레이션/이력 비동기 요청 경쟁 조건 방지용 시퀀스 ID
  const simReqIdRef = useRef(0);
  const historyReqIdRef = useRef(0);

  // 1. 마운트 시 최초 1회만 서버에서 포트폴리오 그룹 불러오기
  //    (selectedGroupId 변경 때마다 재조회하면 직전 편집/저장 요청과 경쟁하여 기존 데이터로 덮어씌워지는 버그 방지)
  useEffect(() => {
    const loadGroups = async () => {
      try {
        const res = await fetch('/api/portfolio/groups');
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.groups) && data.groups.length > 0) {
          setGroups(data.groups);
          const ownerScoped =
            selectedOwnerKey && selectedOwnerKey !== 'ALL'
              ? data.groups.filter(
                  (g: PortfolioGroup) =>
                    getFundOwnerKey(g.ownerType, g.ownerLabel) === selectedOwnerKey
                )
              : data.groups;
          const candidateGroups = ownerScoped.length > 0 ? ownerScoped : data.groups;
          const initialId =
            selectedGroupId && candidateGroups.some((g: PortfolioGroup) => g.id === selectedGroupId)
              ? selectedGroupId
              : data.activeGroupId &&
                candidateGroups.some((g: PortfolioGroup) => g.id === data.activeGroupId)
              ? data.activeGroupId
              : candidateGroups[0].id;
          setActiveGroupId(initialId);
          setGroupsLoaded(true);
        }
      } catch (e) {
        console.error('그룹 불러오기 실패:', e);
      }
    };
    loadGroups();

    const handleExternalGroupsUpdated = () => {
      if (selfDispatchRef.current) {
        selfDispatchRef.current = false;
        return;
      }
      loadGroups();
    };
    window.addEventListener('portfolio-groups-updated', handleExternalGroupsUpdated);
    return () => window.removeEventListener('portfolio-groups-updated', handleExternalGroupsUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 좌측 사이드바에서 자금 용도가 바뀌면 증권사 필터 초기화 및 해당 용도의 계좌로 자동 전환
  useEffect(() => {
    setSelectedBrokerFilter('ALL');
    if (!groupsLoaded || groups.length === 0) return;
    if (!selectedOwnerKey || selectedOwnerKey === 'ALL') return;
    const matched = groups.filter(
      (g) => getFundOwnerKey(g.ownerType, g.ownerLabel) === selectedOwnerKey
    );
    if (matched.length === 0) return;
    if (!matched.some((g) => g.id === activeGroupId)) {
      const nextId = matched[0].id;
      setActiveGroupId(nextId);
      onGroupChange?.(nextId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOwnerKey, groupsLoaded]);

  // 외부(종합 현황 등)에서 selectedGroupId가 전달되면 활성 그룹 ID만 전환
  useEffect(() => {
    if (!groupsLoaded || !selectedGroupId) return;
    if (selectedGroupId !== activeGroupId && groups.some((g) => g.id === selectedGroupId)) {
      setActiveGroupId(selectedGroupId);
    }
  }, [selectedGroupId, groupsLoaded, groups, activeGroupId]);

  const activeGroup = groups.find((g) => g.id === activeGroupId) || groups[0] || null;
  const items = activeGroup?.items || [];
  const activeMarket: MarketType = activeGroup?.market || 'KR';
  const activeCurrency = activeMarket === 'US' ? 'USD' : 'KRW';

  // 서버에 그룹 전체 저장
  const saveGroupsToServer = async (updatedGroups: PortfolioGroup[], nextActiveId?: string) => {
    try {
      await fetch('/api/portfolio/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeGroupId: nextActiveId || activeGroupId,
          groups: updatedGroups
        })
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
      selfDispatchRef.current = true;
      window.dispatchEvent(new Event('portfolio-groups-updated'));
    } catch (e) {
      console.error('그룹 저장 실패:', e);
    }
  };

  // 현재 활성 그룹의 종목 리스트 업데이트 헬퍼
  const updateActiveGroupItems = (newItems: PortfolioItem[]) => {
    const updatedGroups = groups.map((g) =>
      g.id === activeGroupId ? { ...g, items: newItems } : g
    );
    setGroups(updatedGroups);
    saveGroupsToServer(updatedGroups);
  };

  // 시뮬레이션 API 호출 (최신 요청만 반영하여 탭 전환 시 이전 계좌 결과가 덮어씌워지는 현상 방지)
  const runSimulation = async (
    currentItems: PortfolioItem[],
    market: MarketType,
    isAfterTax: boolean
  ) => {
    const reqId = ++simReqIdRef.current;
    if (currentItems.length === 0) {
      setResult(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/portfolio/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: currentItems, market, afterTax: isAfterTax })
      });
      const data = await res.json();
      if (reqId !== simReqIdRef.current) return;
      setResult(data);
      if (data.availableYears && data.availableYears.length > 0) {
        setSelectedYear((prev) => {
          if (prev && data.availableYears.includes(prev)) return prev;
          return data.currentYear || data.availableYears[data.availableYears.length - 1];
        });
      }
    } catch (err) {
      if (reqId !== simReqIdRef.current) return;
      console.error('시뮬레이션 실패:', err);
    } finally {
      if (reqId === simReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  // 보유 종목 배당 이력 API 호출 (최신 요청만 반영)
  const fetchHistory = async (
    currentItems: PortfolioItem[],
    market: MarketType,
    isAfterTax: boolean
  ) => {
    const reqId = ++historyReqIdRef.current;
    if (currentItems.length === 0) {
      setHistoryResult(null);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    try {
      const res = await fetch('/api/portfolio/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: currentItems, market, afterTax: isAfterTax })
      });
      const data = await res.json();
      if (reqId !== historyReqIdRef.current) return;
      setHistoryResult(data);
    } catch (err) {
      if (reqId !== historyReqIdRef.current) return;
      console.error('배당 이력 조회 실패:', err);
    } finally {
      if (reqId === historyReqIdRef.current) {
        setHistoryLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!groupsLoaded || !activeGroup) return;
    runSimulation(items, activeMarket, afterTax);
    if (activeSubTab === 'history') {
      fetchHistory(items, activeMarket, afterTax);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupsLoaded, activeGroupId, items, activeMarket, afterTax, activeSubTab]);

  // 현재 그룹 시장(KR/US)에 맞춰 종목 검색
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(searchQuery.trim())}&market=${activeMarket}`
        );
        const data = await res.json();
        setSearchResults(data.results || []);
      } catch (err) {
        console.error(err);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, activeMarket]);

  // 그룹 전환 (activeGroupId만 서버에 반영하여 전체 계좌 데이터 덮어쓰기 방지)
  const handleSelectGroup = (id: string) => {
    setActiveGroupId(id);
    const nextGrp = groups.find((g) => g.id === id);
    const isNextOpenApi = Boolean(
      nextGrp?.kiwoomLinked ||
        nextGrp?.kiwoomProfileId ||
        nextGrp?.kbsecLinked ||
        nextGrp?.kbsecProfileId ||
        nextGrp?.nhAcctNo
    );
    if (activeSubTab === 'actualDiv' && !isNextOpenApi) {
      setActiveSubTab('calendar');
    }
    setShowSearch(false);
    setSearchQuery('');
    setEditingCash(false);
    onGroupChange?.(id);
    fetch('/api/portfolio/active-group', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activeGroupId: id })
    }).catch(() => {});
  };

  // 현재 활성 계좌 예수금 수정 / 초기화
  const handleSaveInlineCash = (nextVal?: number) => {
    if (!activeGroup) return;
    const parsed =
      nextVal !== undefined
        ? nextVal
        : Math.max(0, Number(String(cashInput).replace(/,/g, '')) || 0);
    const updatedGroups = groups.map((g) => {
      if (g.id !== activeGroup.id) return g;
      if (parsed <= 0) {
        const { cashBalance: _cb, cashSyncedAt: _cs, ...rest } = g;
        return rest;
      }
      return {
        ...g,
        cashBalance: parsed
      };
    });
    setGroups(updatedGroups);
    setEditingCash(false);
    saveGroupsToServer(updatedGroups, activeGroupId);
  };

  // 자금 용도 이름 일괄 변경 (같은 용도의 모든 계좌에 적용)
  const handleSaveRenameOwner = (oldLabel: string) => {
    const nextLabel = renamingOwnerInput.trim();
    if (!nextLabel || nextLabel === oldLabel) {
      setRenamingOwnerLabel(null);
      return;
    }
    const updatedGroups = groups.map((g) => {
      if (getFundOwnerLabel(g.ownerType, g.ownerLabel) !== oldLabel) return g;
      return {
        ...g,
        ownerLabel: nextLabel
      };
    });
    setGroups(updatedGroups);
    setRenamingOwnerLabel(null);
    saveGroupsToServer(updatedGroups, activeGroupId);
  };

  // 새 계좌(그룹) 생성
  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const resolvedBroker =
      newGroupBroker === '__CUSTOM__'
        ? newGroupCustomBroker.trim() || '미지정'
        : newGroupBroker;
    const newId = `group-${Date.now()}`;
    const newGroup: PortfolioGroup = {
      id: newId,
      name: newGroupName.trim(),
      broker: resolvedBroker,
      accountType: newGroupAccountType,
      ownerType: newGroupOwnerType,
      ownerLabel: newGroupOwnerType === 'OTHER' ? newGroupOwnerLabel.trim() : '',
      includeInTaxLimit: newGroupIncludeInTaxLimit,
      market: newGroupMarket,
      items: []
    };
    const updatedGroups = [...groups, newGroup];
    setGroups(updatedGroups);
    setActiveGroupId(newId);
    setSelectedBrokerFilter('ALL');
    setNewGroupName('');
    setNewGroupCustomBroker('');
    setNewGroupOwnerLabel('');
    setShowNewGroupForm(false);
    saveGroupsToServer(updatedGroups, newId);
  };

  // 기존 계좌(그룹) 정보 수정 시작
  const handleStartEditGroup = (g: PortfolioGroup) => {
    const brokerName = normalizeBrokerName(g.broker);
    const isPreset = (BROKER_PRESETS as readonly string[]).includes(brokerName);
    const oType = g.ownerType || 'SELF';
    const aType = g.accountType || 'GENERAL';
    setEditingGroupId(g.id);
    setEditGroupName(g.name);
    setEditGroupBroker(isPreset ? brokerName : brokerName === '미지정' ? BROKER_PRESETS[0] : '__CUSTOM__');
    setEditGroupCustomBroker(!isPreset && brokerName !== '미지정' ? brokerName : '');
    setEditGroupAccountType(aType);
    setEditGroupOwnerType(oType);
    setEditGroupOwnerLabel(g.ownerLabel || '');
    setEditGroupIncludeInTaxLimit(
      typeof g.includeInTaxLimit === 'boolean'
        ? g.includeInTaxLimit
        : isDefaultTaxLimitIncluded(oType, aType)
    );
    setEditGroupCash(g.cashBalance != null && g.cashBalance > 0 ? String(g.cashBalance) : '');
    setShowNewGroupForm(false);
  };

  // 기존 계좌(그룹) 정보 저장
  const handleSaveEditGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroupId || !editGroupName.trim()) return;
    const resolvedBroker =
      editGroupBroker === '__CUSTOM__'
        ? editGroupCustomBroker.trim() || '미지정'
        : editGroupBroker;
    const parsedCash = Math.max(0, Number(String(editGroupCash).replace(/,/g, '')) || 0);
    const updatedGroups = groups.map((g) => {
      if (g.id !== editingGroupId) return g;
      const resolvedOwnerLabel =
        editGroupOwnerType === 'OTHER'
          ? editGroupOwnerLabel.trim()
          : (g.ownerType || 'SELF') === editGroupOwnerType
          ? g.ownerLabel || ''
          : '';
      const base = {
        ...g,
        name: editGroupName.trim(),
        broker: resolvedBroker,
        accountType: editGroupAccountType,
        ownerType: editGroupOwnerType,
        ownerLabel: resolvedOwnerLabel,
        includeInTaxLimit: editGroupIncludeInTaxLimit
      };
      if (parsedCash > 0) {
        return { ...base, cashBalance: parsedCash };
      }
      const { cashBalance: _cb, cashSyncedAt: _cs, ...rest } = base;
      return rest;
    });
    setGroups(updatedGroups);
    setEditingGroupId(null);
    saveGroupsToServer(updatedGroups, activeGroupId);
  };

  // 그룹 삭제
  const handleDeleteGroup = (id: string) => {
    if (groups.length <= 1) {
      alert('최소 1개의 포트폴리오 그룹은 유지해야 합니다.');
      return;
    }
    const target = groups.find((g) => g.id === id);
    if (!window.confirm(`'${target?.name}' 그룹을 삭제하시겠습니까?`)) return;

    const updatedGroups = groups.filter((g) => g.id !== id);
    const nextId = id === activeGroupId ? updatedGroups[0].id : activeGroupId;
    setGroups(updatedGroups);
    setActiveGroupId(nextId);
    saveGroupsToServer(updatedGroups, nextId);
  };

  const handleAddStock = (stock: StockSearchResult) => {
    if (items.some((i) => i.code === stock.code)) {
      alert('이미 해당 그룹에 존재하는 종목입니다.');
      return;
    }
    const newItems = [
      ...items,
      { code: stock.code, name: stock.name, quantity: 0, includedInCalendar: true }
    ];
    updateActiveGroupItems(newItems);
    setSearchQuery('');
    setShowSearch(false);
  };

  const handleToggleCalendar = (code: string) => {
    const newItems = items.map((item) =>
      item.code === code
        ? { ...item, includedInCalendar: item.includedInCalendar === false ? true : false }
        : item
    );
    updateActiveGroupItems(newItems);
  };

  const handleToggleAllCalendar = (checked: boolean) => {
    const newItems = items.map((item) => ({ ...item, includedInCalendar: checked }));
    updateActiveGroupItems(newItems);
  };

  const handleUpdateQuantity = (code: string, newQty: number) => {
    if (newQty < 1) return;
    const newItems = items.map((item) =>
      item.code === code ? { ...item, quantity: newQty } : item
    );
    updateActiveGroupItems(newItems);
  };

  // OpenAPI 연동 계좌 통합 최신화 (1/3 잔고 → 2/3 신규 거래내역 증분 → 3/3 신규 배당금 증분)
  const runUnifiedAccountSync = async ({
    group,
    balanceEndpoint,
    balanceBody,
    accountKey,
    brokerDisplay
  }: {
    group: PortfolioGroup;
    balanceEndpoint: string;
    balanceBody: Record<string, any>;
    accountKey: string;
    brokerDisplay: string;
  }) => {
    setSyncingGroupId(group.id);
    setSyncResultBanner(null);
    const currentYear = String(new Date().getFullYear());
    const startDate = `${currentYear}0101`;

    const summaryParts: string[] = [];
    const errorParts: string[] = [];
    let successSteps = 0;

    try {
      // 1/3 잔고·예수금 갱신
      setSyncStepLabel('잔고 갱신 (1/3)...');
      try {
        const res = await fetch(balanceEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(balanceBody)
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `${brokerDisplay} 잔고 조회 실패`);
        }
        setGroups(data.groups);
        setActiveGroupId(data.activeGroupId);
        onGroupChange?.(data.activeGroupId);
        const updatedGrp = (data.groups || []).find((x: PortfolioGroup) => x.id === group.id);
        const itemCnt = updatedGrp?.items?.length ?? 0;
        summaryParts.push(`잔고 ${itemCnt}종목`);
        successSteps += 1;
      } catch (err: any) {
        errorParts.push(`잔고: ${err.message || '실패'}`);
      }

      // 증권사 API 초당 호출 제한(Rate Limit) 완화를 위한 짧은 대기
      await new Promise((r) => setTimeout(r, 350));

      // 2/3 신규 거래내역 증분 동기화
      setSyncStepLabel('거래내역 (2/3)...');
      try {
        const res = await fetch('/api/trades/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'incremental',
            accountKey,
            startDate,
            year: currentYear,
            market: 'ALL',
            ownerKey: 'ALL'
          })
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || '거래내역 동기화 실패');
        }
        const r0 = json.syncReport?.results?.[0];
        if (r0 && !r0.ok) {
          throw new Error(r0.error || '거래내역 조회 실패');
        }
        const added = Number(json.syncReport?.totalAdded || 0);
        summaryParts.push(`신규 거래 +${added}건`);
        successSteps += 1;
      } catch (err: any) {
        errorParts.push(`거래내역: ${err.message || '실패'}`);
      }

      await new Promise((r) => setTimeout(r, 350));

      // 3/3 실제 수령 배당금 증분 동기화
      setSyncStepLabel('배당금 (3/3)...');
      try {
        const res = await fetch('/api/dividends/actual/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'incremental',
            accountKey,
            startDate,
            year: currentYear
          })
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || '배당금 동기화 실패');
        }
        const r0 = json.syncReport?.results?.[0];
        if (r0 && !r0.ok) {
          throw new Error(r0.error || '배당금 조회 실패');
        }
        const added = Number(json.syncReport?.totalAdded || 0);
        summaryParts.push(`신규 배당 +${added}건`);
        successSteps += 1;
      } catch (err: any) {
        errorParts.push(`배당금: ${err.message || '실패'}`);
      }

      // 하단 거래내역/실제배당 서브탭 즉시 리프레시
      setSyncVersion((v) => v + 1);

      if (successSteps === 3) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);
        setSyncResultBanner({
          groupId: group.id,
          type: 'ok',
          text: `${brokerDisplay} 계좌 최신화 완료 — ${summaryParts.join(' · ')}`
        });
      } else if (successSteps > 0) {
        setSyncResultBanner({
          groupId: group.id,
          type: 'warn',
          text: `부분 최신화 완료 (${summaryParts.join(' · ')}) · 일부 오류: ${errorParts.join(' / ')}`
        });
      } else {
        setSyncResultBanner({
          groupId: group.id,
          type: 'error',
          text: `${brokerDisplay} 계좌 최신화 실패 — ${errorParts.join(' / ')}`
        });
      }
    } finally {
      setSyncingGroupId(null);
      setSyncStepLabel('');
    }
  };

  // 나무증권 OpenAPI 연동 계좌 최신화 (잔고 + 거래 + 배당)
  const handleQuickSyncNhGroup = async (g: PortfolioGroup) => {
    if (!g.nhAcctNo) {
      setActiveGroupId(g.id);
      setShowNhSyncModal(true);
      return;
    }
    await runUnifiedAccountSync({
      group: g,
      balanceEndpoint: '/api/nhplug/sync',
      balanceBody: {
        acctNo: g.nhAcctNo,
        market: g.market,
        mode: 'replace',
        targetGroupId: g.id
      },
      accountKey: `nhplug:${g.nhAcctNo}:${g.market}`,
      brokerDisplay: '나무증권'
    });
  };

  // 키움증권 REST API 연동 계좌 최신화 (잔고 + 거래 + 배당)
  const handleQuickSyncKiwoomGroup = async (g: PortfolioGroup) => {
    if (!g.kiwoomLinked || !g.kiwoomProfileId) {
      setActiveGroupId(g.id);
      setShowKiwoomSyncModal(true);
      return;
    }
    await runUnifiedAccountSync({
      group: g,
      balanceEndpoint: '/api/kiwoom/sync',
      balanceBody: {
        profileId: g.kiwoomProfileId,
        market: g.market,
        mode: 'replace',
        targetGroupId: g.id
      },
      accountKey: `kiwoom:${g.kiwoomProfileId}:${g.market}`,
      brokerDisplay: '키움증권'
    });
  };

  // KB증권 Open API 연동 계좌 최신화 (잔고 + 거래 + 배당)
  const handleQuickSyncKbSecGroup = async (g: PortfolioGroup) => {
    if (!g.kbsecLinked || !g.kbsecProfileId) {
      setActiveGroupId(g.id);
      setShowKbSecSyncModal(true);
      return;
    }
    await runUnifiedAccountSync({
      group: g,
      balanceEndpoint: '/api/kbsec/sync',
      balanceBody: {
        profileId: g.kbsecProfileId,
        market: g.market,
        mode: 'replace',
        targetGroupId: g.id
      },
      accountKey: `kbsec:${g.kbsecProfileId}:${g.market}`,
      brokerDisplay: 'KB증권'
    });
  };

  const handleRemoveItem = (code: string) => {
    const newItems = items.filter((item) => item.code !== code);
    updateActiveGroupItems(newItems);
  };

  const handleMoveItem = (targetGroupId: string) => {
    if (!movingStock || !activeGroup) return;
    const sourceItem = items.find((i) => i.code === movingStock.code);
    const targetGroup = groups.find((g) => g.id === targetGroupId);
    if (!sourceItem || !targetGroup) return;

    const alreadyInTarget = (targetGroup.items || []).some((i) => i.code === sourceItem.code);
    if (alreadyInTarget) {
      const targetBroker = normalizeBrokerName(targetGroup.broker);
      const targetLabel =
        targetBroker !== '미지정' ? `${targetBroker} · ${targetGroup.name}` : targetGroup.name;
      if (
        !window.confirm(
          `'${targetLabel}' 계좌에 이미 ${movingStock.name} 종목이 있습니다. 보유 수량(${sourceItem.quantity}주)을 합산하여 이동할까요?`
        )
      ) {
        return;
      }
    }

    const updatedGroups = groups.map((g) => {
      if (g.id === activeGroup.id) {
        return {
          ...g,
          items: (g.items || []).filter((i) => i.code !== sourceItem.code)
        };
      }
      if (g.id === targetGroupId) {
        const exists = (g.items || []).some((i) => i.code === sourceItem.code);
        return {
          ...g,
          items: exists
            ? (g.items || []).map((i) =>
                i.code === sourceItem.code
                  ? { ...i, quantity: (Number(i.quantity) || 0) + (Number(sourceItem.quantity) || 0) }
                  : i
              )
            : [...(g.items || []), sourceItem]
        };
      }
      return g;
    });

    setGroups(updatedGroups);
    setMovingStock(null);
    saveGroupsToServer(updatedGroups, activeGroupId);
  };

  return (
    <div className="space-y-6">
      {/* 1. 증권사 및 계좌(포트폴리오 그룹) 선택 바 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        {/* 증권사별 필터 바 (자금 용도는 좌측 공용 사이드바에서 선택) */}
        {(() => {
          const ownerScopedGroups =
            selectedOwnerKey && selectedOwnerKey !== 'ALL'
              ? groups.filter(
                  (g) => getFundOwnerKey(g.ownerType, g.ownerLabel) === selectedOwnerKey
                )
              : groups;
          const brokerList = Array.from(
            new Set(ownerScopedGroups.map((g) => normalizeBrokerName(g.broker)))
          );
          const visibleGroups = ownerScopedGroups.filter((g) => {
            if (selectedBrokerFilter !== 'ALL' && normalizeBrokerName(g.broker) !== selectedBrokerFilter) {
              return false;
            }
            return true;
          });

          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeOwnerLabel && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold mr-1">
                      {activeOwnerLabel}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
                    <Building2 className="w-3.5 h-3.5" />
                    증권사:
                  </span>
                  <button
                    onClick={() => setSelectedBrokerFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      selectedBrokerFilter === 'ALL'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    전체 ({ownerScopedGroups.length})
                  </button>
                  {brokerList.map((b) => {
                    const cnt = ownerScopedGroups.filter((g) => normalizeBrokerName(g.broker) === b).length;
                    return (
                      <button
                        key={b}
                        onClick={() => setSelectedBrokerFilter(b)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          selectedBrokerFilter === b
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {b} ({cnt})
                      </button>
                    );
                  })}
                </div>

                {/* 세전 / 세후 실수령액 토글 */}
                <AfterTaxToggle
                  afterTax={afterTax}
                  onChange={setAfterTax}
                  scope={activeMarket === 'US' ? 'US' : 'KR'}
                />
              </div>

              {/* 자금목적별 계좌 탭 목록 (자금목적마다 별도 줄로 표시) */}
              <div className="space-y-2.5">
                {(() => {
                  const ownerEntries: {
                    label: string;
                    ownerType?: FundOwnerType;
                    groups: PortfolioGroup[];
                  }[] = [];
                  const ownerMap = new Map<string, number>();

                  visibleGroups.forEach((g) => {
                    const oLabel = getFundOwnerLabel(g.ownerType, g.ownerLabel);
                    if (!ownerMap.has(oLabel)) {
                      ownerMap.set(oLabel, ownerEntries.length);
                      ownerEntries.push({
                        label: oLabel,
                        ownerType: g.ownerType,
                        groups: []
                      });
                    }
                    ownerEntries[ownerMap.get(oLabel)!].groups.push(g);
                  });

                  return ownerEntries.map((section) => {
                    // 증권사별로 계좌를 그룹화하여 증권사마다 별도 줄로 표시
                    const brokerMap = new Map<string, PortfolioGroup[]>();
                    section.groups.forEach((g) => {
                      const bName = normalizeBrokerName(g.broker);
                      if (!brokerMap.has(bName)) {
                        brokerMap.set(bName, []);
                      }
                      brokerMap.get(bName)!.push(g);
                    });

                    const brokerRows = Array.from(brokerMap.entries())
                      .sort(([bA], [bB]) => {
                        if (bA === '미지정') return 1;
                        if (bB === '미지정') return -1;
                        return bA.localeCompare(bB, 'ko');
                      })
                      .map(([brokerName, list]) => ({
                        brokerName,
                        groups: [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
                      }));

                    return (
                      <div
                        key={section.label}
                        className="flex flex-col sm:flex-row sm:items-start gap-2 py-2 border-b border-slate-100 last:border-b-0"
                      >
                        {renamingOwnerLabel === section.label ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleSaveRenameOwner(section.label);
                            }}
                            className="inline-flex items-center gap-1 shrink-0"
                          >
                            <input
                              type="text"
                              value={renamingOwnerInput}
                              onChange={(e) => setRenamingOwnerInput(e.target.value)}
                              className="w-28 px-2 py-1 text-xs font-bold border border-indigo-400 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-md"
                            >
                              저장
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingOwnerLabel(null)}
                              className="px-1.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                            >
                              취소
                            </button>
                          </form>
                        ) : (
                          <div
                            className={`inline-flex items-center justify-between gap-1.5 min-w-[96px] px-2.5 py-1.5 rounded-lg border text-xs font-bold shrink-0 self-start ${getFundOwnerBadgeClass(
                              section.ownerType
                            )}`}
                          >
                            <span>{section.label}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingOwnerLabel(section.label);
                                setRenamingOwnerInput(section.label);
                              }}
                              className="opacity-55 hover:opacity-100 transition-opacity p-0.5 rounded"
                              title={`'${section.label}' 용도 이름 변경`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <div className="flex-1 min-w-0 space-y-1.5">
                          {brokerRows.map(({ brokerName, groups: brokerGroups }) => (
                            <div
                              key={brokerName}
                              className="flex flex-wrap items-center gap-2"
                            >
                              {brokerGroups.map((g) => {
                                const isActive = g.id === activeGroupId;
                                const bName = normalizeBrokerName(g.broker);
                                return (
                                  <div
                                    key={g.id}
                                    className={`inline-flex items-center rounded-xl border text-xs font-semibold transition-all ${
                                      isActive
                                        ? g.market === 'US'
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                          : 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <button
                                      onClick={() => handleSelectGroup(g.id)}
                                      className="pl-3 pr-2 py-1.5 flex items-center gap-1.5"
                                    >
                                      <span>{g.market === 'US' ? '🇺🇸' : '🇰🇷'}</span>
                                      {bName !== '미지정' && (
                                        <span
                                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                            isActive
                                              ? 'bg-white/20 text-white'
                                              : 'bg-white text-slate-700 border border-slate-200'
                                          }`}
                                        >
                                          {bName}
                                        </span>
                                      )}
                                      <span>{g.name}</span>
                                      {g.accountType && (
                                        <span
                                          className={`text-[10px] px-1.5 py-0.5 rounded border ${
                                            isActive
                                              ? 'bg-white/15 text-white border-white/30'
                                              : getAccountTypeBadgeClass(g.accountType)
                                          }`}
                                        >
                                          {getAccountTypeLabel(g.accountType)}
                                        </span>
                                      )}
                                      <span
                                        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                          isActive
                                            ? 'bg-white/20 text-white'
                                            : 'bg-slate-200/70 text-slate-600'
                                        }`}
                                      >
                                        {g.market === 'US' ? 'USD' : 'KRW'}
                                      </span>
                                      {(g.nhAcctNo ||
                                        g.kiwoomLinked ||
                                        g.kiwoomProfileId ||
                                        g.kbsecLinked ||
                                        g.kbsecProfileId) && (
                                        <span
                                          className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-bold border ${
                                            isActive
                                              ? 'bg-white/20 text-white border-white/30'
                                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          }`}
                                          title="OpenAPI 연동 계좌 (잔고 · 거래내역 · 배당금 자동 최신화 지원)"
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              isActive ? 'bg-emerald-200' : 'bg-emerald-500'
                                            }`}
                                          />
                                          API
                                        </span>
                                      )}
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStartEditGroup(g);
                                      }}
                                      className={`px-1 py-2 opacity-60 hover:opacity-100 ${
                                        isActive ? 'text-white' : 'text-slate-400 hover:text-slate-700'
                                      }`}
                                      title="계좌 정보 수정"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    {groups.length > 1 && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteGroup(g.id);
                                        }}
                                        className={`pr-2.5 pl-1 py-2 opacity-60 hover:opacity-100 ${
                                          isActive ? 'text-white' : 'text-slate-400 hover:text-red-500'
                                        }`}
                                        title="계좌 삭제"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  });
                })()}

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => {
                      setEditingGroupId(null);
                      setShowNewGroupForm(!showNewGroupForm);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-700 hover:bg-emerald-50/50 transition-all"
                  >
                    <FolderPlus className="w-4 h-4" />
                    새 계좌 추가
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNhSyncModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-all"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    나무증권 계좌 불러오기
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowKiwoomSyncModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-all"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    키움증권 계좌 불러오기
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowKbSecSyncModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50/80 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-all"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    KB증권 계좌 불러오기
                  </button>
                </div>
              </div>
            </>
          );
        })()}

        {/* 새 계좌 생성 인라인 폼 */}
        {showNewGroupForm && (
          <form
            onSubmit={handleCreateGroup}
            className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5"
          >
            <select
              value={newGroupBroker}
              onChange={(e) => setNewGroupBroker(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {BROKER_PRESETS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              <option value="__CUSTOM__">기타 (직접 입력)</option>
            </select>
            {newGroupBroker === '__CUSTOM__' && (
              <input
                type="text"
                value={newGroupCustomBroker}
                onChange={(e) => setNewGroupCustomBroker(e.target.value)}
                placeholder="증권사명 직접 입력"
                className="w-36 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            )}
            <select
              value={newGroupAccountType}
              onChange={(e) => {
                const nextAcc = e.target.value as AccountType;
                setNewGroupAccountType(nextAcc);
                setNewGroupIncludeInTaxLimit(isDefaultTaxLimitIncluded(newGroupOwnerType, nextAcc));
              }}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={newGroupOwnerType}
              onChange={(e) => {
                const nextOwner = e.target.value as FundOwnerType;
                setNewGroupOwnerType(nextOwner);
                setNewGroupIncludeInTaxLimit(isDefaultTaxLimitIncluded(nextOwner, newGroupAccountType));
              }}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {FUND_OWNER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {newGroupOwnerType === 'OTHER' && (
              <input
                type="text"
                value={newGroupOwnerLabel}
                onChange={(e) => setNewGroupOwnerLabel(e.target.value)}
                placeholder="용도 직접 입력 (예: 부모님)"
                className="w-36 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            )}
            <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newGroupIncludeInTaxLimit}
                onChange={(e) => setNewGroupIncludeInTaxLimit(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600"
              />
              <span>2천만 합산</span>
            </label>
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="계좌 별칭 (예: 중개형 ISA, 미국배당 계좌)"
              className="flex-1 min-w-[180px] px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              autoFocus
            />
            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs font-semibold">
              <button
                type="button"
                onClick={() => setNewGroupMarket('KR')}
                className={`px-3 py-2 flex items-center gap-1 ${
                  newGroupMarket === 'KR'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                🇰🇷 국내 (₩)
              </button>
              <button
                type="button"
                onClick={() => setNewGroupMarket('US')}
                className={`px-3 py-2 flex items-center gap-1 ${
                  newGroupMarket === 'US'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                🇺🇸 미국 ($)
              </button>
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
            >
              생성하기
            </button>
          </form>
        )}

        {/* 기존 계좌 정보 수정 인라인 폼 */}
        {editingGroupId && (
          <form
            onSubmit={handleSaveEditGroup}
            className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5 bg-slate-50 p-3 rounded-xl"
          >
            <span className="text-xs font-bold text-slate-700">계좌 정보 수정:</span>
            <select
              value={editGroupBroker}
              onChange={(e) => setEditGroupBroker(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {BROKER_PRESETS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              <option value="__CUSTOM__">기타 (직접 입력)</option>
            </select>
            {editGroupBroker === '__CUSTOM__' && (
              <input
                type="text"
                value={editGroupCustomBroker}
                onChange={(e) => setEditGroupCustomBroker(e.target.value)}
                placeholder="증권사명 직접 입력"
                className="w-36 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            )}
            <select
              value={editGroupAccountType}
              onChange={(e) => {
                const nextAcc = e.target.value as AccountType;
                setEditGroupAccountType(nextAcc);
                setEditGroupIncludeInTaxLimit(isDefaultTaxLimitIncluded(editGroupOwnerType, nextAcc));
              }}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={editGroupOwnerType}
              onChange={(e) => {
                const nextOwner = e.target.value as FundOwnerType;
                setEditGroupOwnerType(nextOwner);
                setEditGroupIncludeInTaxLimit(isDefaultTaxLimitIncluded(nextOwner, editGroupAccountType));
              }}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {FUND_OWNER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {editGroupOwnerType === 'OTHER' && (
              <input
                type="text"
                value={editGroupOwnerLabel}
                onChange={(e) => setEditGroupOwnerLabel(e.target.value)}
                placeholder="용도 직접 입력"
                className="w-32 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            )}
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editGroupIncludeInTaxLimit}
                onChange={(e) => setEditGroupIncludeInTaxLimit(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600"
              />
              <span>2천만 합산</span>
            </label>
            <input
              type="text"
              value={editGroupName}
              onChange={(e) => setEditGroupName(e.target.value)}
              placeholder="계좌 별칭"
              className="flex-1 min-w-[160px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              autoFocus
            />
            <div className="inline-flex items-center gap-1">
              <span className="text-[11px] font-semibold text-slate-500">예수금:</span>
              <input
                type="number"
                step={groups.find((g) => g.id === editingGroupId)?.market === 'US' ? '0.01' : '1'}
                min="0"
                value={editGroupCash}
                onChange={(e) => setEditGroupCash(e.target.value)}
                placeholder="0"
                className="w-28 px-2.5 py-1.5 text-xs text-right border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
            >
              저장
            </button>
            <button
              type="button"
              onClick={() => setEditingGroupId(null)}
              className="px-3 py-1.5 bg-white border border-slate-300 text-slate-600 text-xs font-semibold rounded-lg hover:bg-slate-100"
            >
              취소
            </button>
          </form>
        )}
      </div>

      {/* 2. 상단 소개 & 요약 카드 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-emerald-600" />
              <h2 className="text-xl font-bold text-slate-900">
                {activeGroup?.name || '계좌 관리'} & 배당 분석
              </h2>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                  activeMarket === 'US'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {activeMarket === 'US' ? '🇺🇸 미국 전용 ($ USD)' : '🇰🇷 국내 전용 (₩ KRW)'}
              </span>
              {saveSuccess && (
                <span className="flex items-center gap-1 text-xs text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 animate-pulse">
                  <CheckCircle className="w-3.5 h-3.5" /> 서버에 안전하게 저장됨
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {activeMarket === 'US'
                ? '미국 주식 및 ETF를 달러($) 기준으로 관리하며, [종합 배당 현황]에서 원화 환산 통합 조회가 가능합니다.'
                : '국내 주식 및 ETF를 원화(₩) 기준으로 관리하며, 서버에 자동 저장되어 모든 브라우저에서 동일하게 유지됩니다.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(activeGroup?.nhAcctNo || activeGroup?.broker === '나무증권(NH)') && activeGroup && (
              <button
                type="button"
                onClick={() => handleQuickSyncNhGroup(activeGroup)}
                disabled={syncingGroupId === activeGroup.id}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl shadow-sm transition-all disabled:opacity-50"
                title={
                  activeGroup.nhAcctNo
                    ? `연결된 나무 계좌(${activeGroup.nhAcctNo}) 잔고 · 신규 거래내역 · 배당금 한 번에 최신화`
                    : '나무증권 계좌번호를 연결하여 잔고 불러오기'
                }
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncingGroupId === activeGroup.id ? 'animate-spin' : ''
                  }`}
                />
                {syncingGroupId === activeGroup.id
                  ? syncStepLabel || '최신화 중...'
                  : activeGroup.nhAcctNo
                  ? '계좌 최신화'
                  : '나무 계좌 연결'}
              </button>
            )}
            {(activeGroup?.kiwoomLinked || activeGroup?.broker === '키움증권') && activeGroup && (
                <button
                  type="button"
                  onClick={() => handleQuickSyncKiwoomGroup(activeGroup)}
                  disabled={syncingGroupId === activeGroup.id}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-xl shadow-sm transition-all disabled:opacity-50"
                  title={
                    activeGroup.kiwoomProfileId
                      ? '연결된 키움증권 계좌 잔고 · 신규 거래내역 · 배당금 한 번에 최신화'
                      : '키움증권 계좌별 API 키를 연결하여 잔고 불러오기'
                  }
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      syncingGroupId === activeGroup.id ? 'animate-spin' : ''
                    }`}
                  />
                  {syncingGroupId === activeGroup.id
                    ? syncStepLabel || '최신화 중...'
                    : activeGroup.kiwoomProfileId
                    ? '계좌 최신화'
                    : '키움 계좌 연결'}
                </button>
              )}
            {(activeGroup?.kbsecLinked || activeGroup?.broker === 'KB증권') && activeGroup && (
                <button
                  type="button"
                  onClick={() => handleQuickSyncKbSecGroup(activeGroup)}
                  disabled={syncingGroupId === activeGroup.id}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-all disabled:opacity-50"
                  title={
                    activeGroup.kbsecProfileId
                      ? '연결된 KB증권 계좌 잔고 · 신규 거래내역 · 배당금 한 번에 최신화'
                      : 'KB증권 Open API 키를 연결하여 잔고 불러오기'
                  }
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      syncingGroupId === activeGroup.id ? 'animate-spin' : ''
                    }`}
                  />
                  {syncingGroupId === activeGroup.id
                    ? syncStepLabel || '최신화 중...'
                    : activeGroup.kbsecProfileId
                    ? '계좌 최신화'
                    : 'KB 계좌 연결'}
                </button>
              )}
            <button
              onClick={() => setShowSearch(!showSearch)}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-all"
            >
              <Plus className="w-4 h-4" />
              {activeMarket === 'US' ? '미국 종목 추가' : '국내 종목 추가'}
            </button>
          </div>
        </div>

        {/* 통합 계좌 최신화 결과 알림 배너 */}
        {syncResultBanner && activeGroup && syncResultBanner.groupId === activeGroup.id && (
          <div
            className={`mb-4 px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
              syncResultBanner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : syncResultBanner.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{syncResultBanner.text}</span>
            <button
              type="button"
              onClick={() => setSyncResultBanner(null)}
              className="p-0.5 rounded hover:bg-black/5 shrink-0"
              aria-label="알림 닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 종목 추가 검색 폼 (현재 그룹 시장 전용) */}
        {showSearch && (
          <div className="bg-slate-50 border border-emerald-200 rounded-xl p-4 mb-6 transition-all">
            <div className="relative max-w-md">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeMarket === 'US'
                    ? '미국 티커 또는 종목명 검색 (예: SCHD, O, AAPL, 리얼티인컴)'
                    : '국내 종목명, ETF 또는 코드 검색 (예: 삼성전자, TIGER 미국배당)'
                }
                className="w-full pl-9 pr-4 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                autoFocus
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            </div>

            {searchResults.length > 0 && (
              <div className="mt-2 bg-white border border-slate-200 rounded-lg shadow-md max-h-48 overflow-y-auto divide-y divide-slate-100">
                {searchResults.map((stock) => (
                  <button
                    key={stock.code}
                    onClick={() => handleAddStock(stock)}
                    className="w-full px-3 py-2 text-left hover:bg-emerald-50 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-800">{stock.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                        {stock.market}
                      </span>
                    </div>
                    <span className="font-mono text-slate-400">{stock.ticker || stock.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 요약 지표 */}
        {result && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-6">
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
                <span>총 투자 평가금 ({activeCurrency})</span>
                <Coins className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-bold text-slate-900">
                {formatMoney(result.totalInvestment, activeCurrency)}
              </div>
              {result.totalReturnRate != null && result.totalProfitLoss != null && (
                <div
                  className={`text-[11px] font-bold mt-1 ${
                    result.totalReturnRate > 0
                      ? 'text-rose-600'
                      : result.totalReturnRate < 0
                      ? 'text-blue-600'
                      : 'text-slate-500'
                  }`}
                >
                  평가손익 {result.totalProfitLoss > 0 ? '+' : ''}
                  {formatMoney(result.totalProfitLoss, activeCurrency)} ({result.totalReturnRate > 0 ? '+' : ''}
                  {result.totalReturnRate.toFixed(2)}%)
                </div>
              )}
            </div>

            <div className="bg-emerald-50 rounded-xl p-4 border border-emerald-200">
              <div className="flex items-center justify-between text-emerald-800 text-xs font-semibold mb-1">
                <span>
                  연간 예상 총 배당금 ({afterTax ? '세후 실수령' : '세전'})
                </span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-emerald-700">
                {formatMoney(result.totalAnnualDividend, activeCurrency)}
              </div>
              <div className="text-[11px] text-emerald-600/90 mt-1">
                월평균 약 {formatMoney(result.totalAnnualDividend / 12, activeCurrency)}
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
                <span>
                  포트폴리오 배당수익률 ({afterTax ? '세후' : '세전'})
                </span>
                <Percent className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900">
                {result.portfolioYield.toFixed(2)}%
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. 보유 종목 목록 테이블 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-slate-900 text-base">보유 종목 목록</h3>
          </div>
          <span className="text-xs text-slate-400">
            수량 및 캘린더 포함 체크 시 자동 저장 및 재계산됩니다
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium text-xs border-b border-slate-100">
              <tr>
                <th className="px-4 py-3 text-center w-20">
                  <label className="inline-flex flex-col items-center gap-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && items.every((i) => i.includedInCalendar !== false)}
                      onChange={(e) => handleToggleAllCalendar(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      title="월별 배당 캘린더 전체 포함/제외"
                    />
                    <span className="text-[10px] text-slate-500 font-medium">캘린더</span>
                  </label>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className={`group inline-flex items-center gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'name' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>종목명</span>
                    {renderSortIcon('name')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('quantity')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'quantity' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>보유 수량</span>
                    {renderSortIcon('quantity')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('currentPrice')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'currentPrice' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>현재가</span>
                    {renderSortIcon('currentPrice')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('totalValue')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'totalValue' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>투자 평가금</span>
                    {renderSortIcon('totalValue')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('weight')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'weight' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>투자 비중</span>
                    {renderSortIcon('weight')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('dps')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'dps' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>주당 배당금</span>
                    {renderSortIcon('dps')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('yield')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'yield' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>배당수익률</span>
                    {renderSortIcon('yield')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('annualDividend')}
                    className={`group inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ${
                      sortConfig?.key === 'annualDividend' ? 'text-emerald-700 font-bold' : ''
                    }`}
                  >
                    <span>연간 배당금 ({afterTax ? '세후' : '세전'})</span>
                    {renderSortIcon('annualDividend')}
                  </button>
                </th>
                <th className="px-4 py-3 text-center w-14">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading && (!result || result.items.length === 0) ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    데이터를 불러오는 중...
                  </td>
                </tr>
              ) : result && result.items && result.items.length > 0 ? (
                (() => {
                  // 원래 순서 기반 종목별 고유 색상 맵 (정렬 시에도 캘린더와 색상 일치 유지)
                  const colorMap = new Map<string, string>();
                  result.items.forEach((s, idx) => {
                    colorMap.set(s.code, STOCK_COLORS[idx % STOCK_COLORS.length]);
                  });

                  const sortedItems = [...result.items];
                  if (sortConfig) {
                    const { key, direction } = sortConfig;
                    const dir = direction === 'asc' ? 1 : -1;
                    sortedItems.sort((a, b) => {
                      if (key === 'name') {
                        const isUsStock =
                          activeMarket === 'US' ||
                          a.currency === 'USD' ||
                          b.currency === 'USD';
                        if (isUsStock) {
                          const tickerA = a.code.split('.')[0].trim().toUpperCase();
                          const tickerB = b.code.split('.')[0].trim().toUpperCase();
                          const cmp = tickerA.localeCompare(tickerB, 'en');
                          return (cmp !== 0 ? cmp : a.code.localeCompare(b.code, 'en')) * dir;
                        }
                        return a.name.localeCompare(b.name, 'ko') * dir;
                      }
                      const getVal = (item: typeof a) => {
                        if (key === 'weight') {
                          return result.totalInvestment > 0
                            ? (item.totalValue / result.totalInvestment) * 100
                            : 0;
                        }
                        return Number(item[key] || 0);
                      };
                      return (getVal(a) - getVal(b)) * dir;
                    });
                  }

                  return sortedItems.map((stock) => {
                    const weight =
                      result.totalInvestment > 0
                        ? (stock.totalValue / result.totalInvestment) * 100
                        : 0;
                    const stockColor = colorMap.get(stock.code) || STOCK_COLORS[0];
                    const isIncluded = stock.includedInCalendar !== false;
                    const cur = stock.currency || activeCurrency;

                  return (
                    <tr
                      key={stock.code}
                      className={`transition-colors ${
                        isIncluded ? 'hover:bg-slate-50/50' : 'bg-slate-50/60 opacity-55'
                      }`}
                    >
                      <td className="px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={() => handleToggleCalendar(stock.code)}
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          title="월별 배당 캘린더에 포함 여부"
                        />
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: stockColor }}
                          ></span>
                          <button
                            type="button"
                            onClick={() => onSelectStock(stock.code)}
                            className="text-left group cursor-pointer"
                            title={`${stock.name} 배당 상세 조회`}
                          >
                            <div className="font-semibold text-slate-900 group-hover:text-emerald-700 group-hover:underline transition-colors">
                              {stock.name}
                            </div>
                            <div className="text-xs font-mono text-slate-400">{stock.code}</div>
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <QuantityInput
                          value={stock.quantity}
                          onCommit={(nextQty) => handleUpdateQuantity(stock.code, nextQty)}
                        />
                        <span className="ml-1 text-xs text-slate-500">주</span>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <div>{formatMoney(stock.currentPrice, cur, true)}</div>
                        {stock.purchasePrice && stock.purchasePrice > 0 && (
                          <div className="text-[11px] text-slate-400">
                            매수 {formatMoney(stock.purchasePrice, cur, true)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-slate-800 whitespace-nowrap">
                        <div>{formatMoney(stock.totalValue, cur)}</div>
                        {stock.returnRate != null && (
                          <div
                            className={`text-[11px] font-bold ${
                              stock.returnRate > 0
                                ? 'text-rose-600'
                                : stock.returnRate < 0
                                ? 'text-blue-600'
                                : 'text-slate-500'
                            }`}
                          >
                            {stock.returnRate > 0 ? '+' : ''}
                            {stock.returnRate.toFixed(2)}%
                            {stock.profitLoss != null && (
                              <span className="ml-1 font-medium">
                                ({stock.profitLoss > 0 ? '+' : ''}
                                {formatMoney(stock.profitLoss, cur)})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-xs font-bold text-slate-700">
                            {weight.toFixed(1)}%
                          </span>
                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.min(weight, 100)}%`,
                                backgroundColor: stockColor
                              }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right text-emerald-700 font-medium whitespace-nowrap">
                        {formatMoney(stock.dps, cur)}
                      </td>
                      <td className="px-4 py-4 text-right font-medium whitespace-nowrap">
                        {stock.yield ? `${stock.yield.toFixed(2)}%` : '-'}
                      </td>
                      <td className="px-4 py-4 text-right font-bold text-slate-900 whitespace-nowrap">
                        {formatMoney(stock.annualDividend, cur)}
                      </td>
                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {groups.some((g) => g.id !== activeGroupId && g.market === activeMarket) && (
                            <button
                              type="button"
                              onClick={() =>
                                setMovingStock({
                                  code: stock.code,
                                  name: stock.name,
                                  quantity: stock.quantity
                                })
                              }
                              className="p-1 text-slate-400 hover:text-indigo-600 transition-colors"
                              title="다른 계좌로 종목 이동"
                            >
                              <ArrowRightLeft className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleRemoveItem(stock.code)}
                            className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                            title="종목 삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                });
                })()
              ) : null}

              {/* 예수금 항목 (모든 계좌에서 직접 수정·초기화 가능) */}
              {activeGroup && (() => {
                const cashVal = Number(activeGroup.cashBalance || 0);
                const hasCashRow = cashVal > 0 || Boolean(activeGroup.cashSyncedAt) || editingCash;
                if (!hasCashRow) {
                  return (
                    <tr className="bg-slate-50/40 hover:bg-amber-50/40 transition-colors">
                      <td colSpan={10} className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setCashInput('');
                            setEditingCash(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 px-2.5 py-1 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-50 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          예수금 입력 ({activeCurrency})
                        </button>
                      </td>
                    </tr>
                  );
                }

                const totalWithCash = (result?.totalInvestment || 0) + cashVal;
                const cashWeight = totalWithCash > 0 ? (cashVal / totalWithCash) * 100 : 0;
                return (
                  <tr className="bg-amber-50/40 hover:bg-amber-50/70 transition-colors">
                    <td className="px-4 py-4 text-center text-xs text-slate-400">-</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-amber-400"></span>
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>예수금</span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                              현금
                            </span>
                          </div>
                          <div className="text-xs font-mono text-slate-400">CASH</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right text-slate-400">-</td>
                    <td className="px-4 py-4 text-right text-slate-400">-</td>
                    <td className="px-4 py-4 text-right font-semibold text-slate-800 whitespace-nowrap">
                      {editingCash ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveInlineCash();
                          }}
                          className="inline-flex items-center justify-end gap-1"
                        >
                          <input
                            type="number"
                            step={activeCurrency === 'USD' ? '0.01' : '1'}
                            min="0"
                            value={cashInput}
                            onChange={(e) => setCashInput(e.target.value)}
                            className="w-28 px-2 py-1 text-right text-xs font-bold border border-amber-400 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md"
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCash(false)}
                            className="px-1.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                          >
                            취소
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setCashInput(cashVal > 0 ? String(cashVal) : '');
                            setEditingCash(true);
                          }}
                          className="inline-flex items-center gap-1.5 hover:text-amber-700 group"
                          title="클릭하여 예수금 수정"
                        >
                          <span>{formatMoney(cashVal, activeCurrency, true)}</span>
                          <Pencil className="w-3 h-3 text-slate-400 group-hover:text-amber-600" />
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-xs font-bold text-amber-700">
                          {cashWeight.toFixed(1)}%
                        </span>
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-400"
                            style={{ width: `${Math.min(cashWeight, 100)}%` }}
                          ></div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right text-slate-400">-</td>
                    <td className="px-4 py-4 text-right text-slate-400">-</td>
                    <td className="px-4 py-4 text-right text-slate-400">-</td>
                    <td className="px-4 py-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setCashInput(cashVal > 0 ? String(cashVal) : '');
                            setEditingCash(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                          title="예수금 수정"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveInlineCash(0)}
                          className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                          title="예수금 초기화 (0원)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })()}

              {(!result || !result.items || result.items.length === 0) &&
                !(
                  activeGroup?.cashBalance != null &&
                  (activeGroup.cashBalance > 0 || Boolean(activeGroup.cashSyncedAt))
                ) && !loading && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    등록된 종목이 없습니다. 우측 상단의 '종목 추가' 버튼을 눌러 주식을 등록해보세요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. 서브 탭: 월별 배당 흐름 vs 보유종목 배당 이력 vs 거래내역 · 실현손익 */}
      <div className="flex flex-wrap border-b border-slate-200 gap-4">
        <button
          onClick={() => setActiveSubTab('calendar')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${
            activeSubTab === 'calendar'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Calendar className="w-4 h-4" />
          월별 배당 흐름
        </button>
        <button
          onClick={() => setActiveSubTab('history')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${
            activeSubTab === 'history'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          보유종목 연도별 배당 이력 &amp; 수령액 내역
        </button>
        <button
          onClick={() => setActiveSubTab('realized')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${
            activeSubTab === 'realized'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          거래내역 · 실현손익
          {(activeGroup?.kiwoomLinked ||
            activeGroup?.kiwoomProfileId ||
            activeGroup?.kbsecLinked ||
            activeGroup?.kbsecProfileId ||
            activeGroup?.nhAcctNo) && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 font-bold">
              OpenAPI
            </span>
          )}
        </button>
        {(activeGroup?.kiwoomLinked ||
          activeGroup?.kiwoomProfileId ||
          activeGroup?.kbsecLinked ||
          activeGroup?.kbsecProfileId ||
          activeGroup?.nhAcctNo) && (
          <button
            onClick={() => setActiveSubTab('actualDiv')}
            className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${
              activeSubTab === 'actualDiv'
                ? 'border-amber-500 text-amber-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Coins className="w-4 h-4" />
            실제 수령 배당금
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 font-bold">
              OpenAPI
            </span>
          </button>
        )}
      </div>

      {/* 탭 1: 월별 배당 캘린더 */}
      {activeSubTab === 'calendar' && result && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-purple-600" />
              <h3 className="font-bold text-slate-900 text-base">
                월별 배당 흐름 ({activeCurrency} · {afterTax ? '세후' : '세전'})
              </h3>
            </div>

            {result.availableYears && result.availableYears.length > 0 && (
              <div className="inline-flex p-1 bg-slate-100 rounded-xl text-xs font-semibold gap-1">
                {result.availableYears.map((yr) => (
                  <button
                    key={yr}
                    onClick={() => setSelectedYear(yr)}
                    className={`px-3 py-1.5 rounded-lg transition-all ${
                      selectedYear === yr
                        ? 'bg-purple-600 text-white shadow-sm font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            )}
          </div>

          {(() => {
            const chartData =
              result.yearlyMonthlyDividends && selectedYear && result.yearlyMonthlyDividends[selectedYear]
                ? result.yearlyMonthlyDividends[selectedYear]
                : result.monthlyDividends || [];
            const yearTotal = chartData.reduce((acc, cur) => acc + (cur.dividend || 0), 0);

            return (
              <>
                <div className="flex flex-wrap items-center justify-between bg-purple-50/60 border border-purple-100 rounded-xl px-4 py-2.5 mb-4 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-purple-900">
                      {selectedYear || '최근'} 연간 총 배당 수령액:
                    </span>
                    <span className="font-extrabold text-purple-700 text-sm">
                      {formatMoney(yearTotal, activeCurrency)}
                    </span>
                    <span className="text-purple-500 text-[11px]">
                      (월평균 약 {formatMoney(yearTotal / 12, activeCurrency)})
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {(() => {
                      const currentYearLabel = result.currentYear || `${new Date().getFullYear()}년`;
                      const isCurrentYear = selectedYear === currentYearLabel;
                      const isForecast = Boolean(selectedYear?.includes('예상'));
                      if (isCurrentYear) {
                        return (
                          <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            {selectedYear} 공시·실제 지급 이력 반영 (미확정 월 제외)
                          </span>
                        );
                      }
                      if (isForecast) {
                        const forecastYear = selectedYear.replace(/\s*\(예상\)/, '').trim();
                        return (
                          <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            {forecastYear} 컨센서스 기반 연간 예상 분배 스케줄
                          </span>
                        );
                      }
                      return (
                        <span className="text-slate-400">
                          {selectedYear
                            ? `${selectedYear} 과거 배당 지급 이력 기준`
                            : '상단 연도 버튼을 클릭하여 과거 및 예상 월별 흐름을 조회할 수 있습니다'}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* 종목별 색상 범례 */}
                {result.items && result.items.some((s) => s.includedInCalendar !== false) && (
                  <div className="flex flex-wrap items-center gap-3 mb-4 text-xs font-medium bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[11px]">차트 포함 종목:</span>
                    {result.items.map((stock, idx) =>
                      stock.includedInCalendar !== false ? (
                        <div key={stock.code} className="flex items-center gap-1.5">
                          <span
                            className="w-3 h-3 rounded-sm shadow-sm flex-shrink-0"
                            style={{ backgroundColor: STOCK_COLORS[idx % STOCK_COLORS.length] }}
                          ></span>
                          <span className="text-slate-700 font-semibold">{stock.name}</span>
                        </div>
                      ) : null
                    )}
                  </div>
                )}

                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="month" stroke="#94a3b8" tick={{ fontSize: 12 }} />
                      <YAxis
                        stroke="#94a3b8"
                        tickFormatter={(v) => formatCompactAxis(v, activeCurrency)}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (active && payload && payload.length) {
                            const totalDiv = payload.reduce(
                              (acc, p) => acc + (Number(p.value) || 0),
                              0
                            );
                            return (
                              <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-2xl text-xs space-y-2 min-w-[210px] border border-slate-800">
                                <div className="flex items-center justify-between border-b border-slate-700/80 pb-1.5">
                                  <span className="font-bold text-slate-100 text-sm">
                                    {selectedYear ? `${selectedYear} ${label}` : label} 총 배당금
                                  </span>
                                  <span className="font-extrabold text-emerald-400 text-sm">
                                    {formatMoney(totalDiv, activeCurrency)}
                                  </span>
                                </div>
                                <div className="space-y-1.5 pt-0.5">
                                  {payload
                                    .filter((p) => Number(p.value) > 0)
                                    .map((p, pIdx) => {
                                      const val = Number(p.value);
                                      const ratio =
                                        totalDiv > 0 ? ((val / totalDiv) * 100).toFixed(1) : '0';
                                      return (
                                        <div
                                          key={pIdx}
                                          className="flex items-center justify-between gap-3 text-slate-300"
                                        >
                                          <div className="flex items-center gap-1.5 truncate max-w-[120px]">
                                            <span
                                              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                              style={{ backgroundColor: p.color }}
                                            ></span>
                                            <span className="truncate">{p.name}</span>
                                          </div>
                                          <div className="flex items-center gap-1.5 font-mono">
                                            <span className="text-white font-semibold">
                                              {formatMoney(val, activeCurrency)}
                                            </span>
                                            <span className="text-slate-400 text-[10px]">
                                              ({ratio}%)
                                            </span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      {result.items.map((stock, idx) =>
                        stock.includedInCalendar !== false ? (
                          <Bar
                            key={stock.code}
                            dataKey={stock.name}
                            name={stock.name}
                            stackId="dividend"
                            fill={STOCK_COLORS[idx % STOCK_COLORS.length]}
                            maxBarSize={38}
                          />
                        ) : null
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* 탭 2: 보유종목 배당 이력 */}
      {activeSubTab === 'history' && (
        <PortfolioHistory data={historyResult} loading={historyLoading} />
      )}

      {/* 탭 3: 계좌별 거래내역 · 실현손익 (OpenAPI 연동 계좌) */}
      {activeSubTab === 'realized' && (() => {
        const activeAccountKey =
          activeGroup?.kiwoomLinked || activeGroup?.kiwoomProfileId
            ? `kiwoom:${activeGroup.kiwoomProfileId || 'kiwoom-legacy'}:${activeGroup.market}`
            : activeGroup?.kbsecLinked || activeGroup?.kbsecProfileId
              ? `kbsec:${activeGroup.kbsecProfileId || 'default'}:${activeGroup.market}`
              : activeGroup?.nhAcctNo
                ? `nhplug:${activeGroup.nhAcctNo}:${activeGroup.market}`
                : null;

        if (!activeGroup || !activeAccountKey) {
          return (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2.5 shadow-sm">
              <TrendingUp className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">
                Open API 연동 계좌에서만 거래내역 · 실현손익 조회를 지원합니다.
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                현재 선택된 <strong>{activeGroup?.name || '계좌'}</strong>는 수동 입력 계좌입니다. 키움증권 · KB증권 · 나무증권 OpenAPI로 연동된 계좌를 선택하면 해당 계좌의 월별 실현손익과 매도 내역을 바로 확인하고 증분 동기화할 수 있습니다.
              </p>
            </div>
          );
        }

        const brokerLabel = normalizeBrokerName(activeGroup.broker);
        const title =
          brokerLabel !== '미지정'
            ? `${brokerLabel} · ${activeGroup.name}`
            : activeGroup.name;

        return (
          <RealizedGainsPanel
            accountKey={activeAccountKey}
            accountTitle={title}
            effectiveOwnerKey="ALL"
            activeOwnerLabel=""
            onSelectStock={onSelectStock}
            refreshKey={syncVersion}
          />
        );
      })()}

      {/* 탭 4: OpenAPI 전 증권사(KB · 키움 · 나무) 실제 수령 배당금 */}
      {activeSubTab === 'actualDiv' &&
        activeGroup &&
        (() => {
          const isKiwoom = Boolean(activeGroup.kiwoomLinked || activeGroup.kiwoomProfileId);
          const isKb = Boolean(activeGroup.kbsecLinked || activeGroup.kbsecProfileId);
          const isNh = Boolean(activeGroup.nhAcctNo);

          const accountKey = isKiwoom
            ? `kiwoom:${activeGroup.kiwoomProfileId || 'kiwoom-legacy'}:${activeGroup.market}`
            : isKb
              ? `kbsec:${activeGroup.kbsecProfileId || 'default'}:${activeGroup.market}`
              : isNh
                ? `nhplug:${activeGroup.nhAcctNo}:${activeGroup.market}`
                : null;

          if (!accountKey) return null;

          const brokerBadge = isKiwoom
            ? '키움 OpenAPI (ust21100)'
            : isKb
              ? 'KB OpenAPI (SWQA2301)'
              : '나무 OpenAPI (종합거래내역)';

          const brokerLabel = normalizeBrokerName(activeGroup.broker);
          const title =
            brokerLabel !== '미지정'
              ? `${brokerLabel} · ${activeGroup.name}`
              : activeGroup.name;

          return (
            <ActualDividendsPanel
              accountKey={accountKey}
              accountTitle={title}
              brokerBadge={brokerBadge}
              market={activeGroup.market}
              onSelectStock={onSelectStock}
              refreshKey={syncVersion}
            />
          );
        })()}

      {/* 계좌 간 종목 이동 모달 */}
      {movingStock && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setMovingStock(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
                  다른 계좌로 종목 이동
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  <span className="font-semibold text-slate-800">{movingStock.name}</span> (
                  {movingStock.quantity.toLocaleString()}주)을 이동할{' '}
                  {activeMarket === 'US' ? '미국' : '국내'} 계좌를 선택하세요.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovingStock(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {groups
                .filter((g) => g.id !== activeGroupId && g.market === activeMarket)
                .map((g) => {
                  const bName = normalizeBrokerName(g.broker);
                  const hasSameStock = (g.items || []).some((i) => i.code === movingStock.code);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleMoveItem(g.id)}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/50 transition-all flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {bName !== '미지정' && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                            {bName}
                          </span>
                        )}
                        <span className="text-sm font-bold text-slate-900">{g.name}</span>
                        {g.accountType && (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${getAccountTypeBadgeClass(
                              g.accountType
                            )}`}
                          >
                            {getAccountTypeLabel(g.accountType)}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 shrink-0">
                        {hasSameStock ? '보유중 (수량 합산)' : `${(g.items || []).length}종목`}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* 나무증권(NH PLUG) 계좌 불러오기 모달 */}
      <NhPlugSyncModal
        isOpen={showNhSyncModal}
        onClose={() => setShowNhSyncModal(false)}
        existingGroups={groups}
        currentGroupId={activeGroupId}
        onSynced={(updatedGroups, nextActiveId) => {
          setGroups(updatedGroups);
          setActiveGroupId(nextActiveId);
          setSelectedBrokerFilter('ALL');
          onGroupChange?.(nextActiveId);
          selfDispatchRef.current = true;
          window.dispatchEvent(new Event('portfolio-groups-updated'));
        }}
      />

      {/* 키움증권(REST API) 계좌 불러오기 모달 */}
      <KiwoomSyncModal
        isOpen={showKiwoomSyncModal}
        onClose={() => setShowKiwoomSyncModal(false)}
        existingGroups={groups}
        currentGroupId={activeGroupId}
        onSynced={(updatedGroups, nextActiveId) => {
          setGroups(updatedGroups);
          setActiveGroupId(nextActiveId);
          setSelectedBrokerFilter('ALL');
          onGroupChange?.(nextActiveId);
          selfDispatchRef.current = true;
          window.dispatchEvent(new Event('portfolio-groups-updated'));
        }}
      />

      {/* KB증권(Open API) 계좌 불러오기 모달 */}
      <KbSecSyncModal
        isOpen={showKbSecSyncModal}
        onClose={() => setShowKbSecSyncModal(false)}
        existingGroups={groups}
        currentGroupId={activeGroupId}
        onSynced={(updatedGroups, nextActiveId) => {
          setGroups(updatedGroups);
          setActiveGroupId(nextActiveId);
          setSelectedBrokerFilter('ALL');
          onGroupChange?.(nextActiveId);
          selfDispatchRef.current = true;
          window.dispatchEvent(new Event('portfolio-groups-updated'));
        }}
      />
    </div>
  );
};
