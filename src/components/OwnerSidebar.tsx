import React, { useState } from 'react';
import {
  Users,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { FundOwnerType } from '../types';
import { AppTab } from './Header';

export interface OwnerSidebarItem {
  ownerKey: string;
  ownerType: FundOwnerType;
  ownerLabel: string;
  count: number;
}

interface OwnerSidebarProps {
  owners: OwnerSidebarItem[];
  totalAccountCount: number;
  selectedOwnerKey: string;
  onSelectOwner: (ownerKey: string) => void;
  onRenameOwner?: (ownerKey: string, oldLabel: string, newLabel: string) => Promise<void>;
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: AppTab;
}

function getOwnerDotClass(ownerType: FundOwnerType): string {
  switch (ownerType) {
    case 'GROUP':
      return 'bg-teal-500';
    case 'CHILD':
      return 'bg-pink-500';
    case 'OTHER':
      return 'bg-orange-500';
    default:
      return 'bg-emerald-500';
  }
}

export const OwnerSidebar: React.FC<OwnerSidebarProps> = ({
  owners,
  totalAccountCount,
  selectedOwnerKey,
  onSelectOwner,
  onRenameOwner,
  collapsed,
  onToggleCollapse,
  activeTab,
}) => {
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState<string>('');
  const [savingRename, setSavingRename] = useState<boolean>(false);

  const isGlobalTab = activeTab === 'ranking' || activeTab === 'api';

  const handleSubmitRename = async (item: OwnerSidebarItem, e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameInput.trim();
    if (!trimmed || trimmed === item.ownerLabel || !onRenameOwner) {
      setRenamingKey(null);
      return;
    }
    setSavingRename(true);
    try {
      await onRenameOwner(item.ownerKey, item.ownerLabel, trimmed);
      setRenamingKey(null);
    } finally {
      setSavingRename(false);
    }
  };

  return (
    <>
      {/* 모바일 · 태블릿 상단 가로 자금 용도 바 */}
      <div className="lg:hidden bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 shadow-sm mb-5">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 shrink-0 mr-0.5">
            <Users className="w-3.5 h-3.5 text-emerald-600" />
            자금 용도
          </span>
          {owners.map((item) => {
            const isSelected = selectedOwnerKey === item.ownerKey;
            return (
              <button
                key={item.ownerKey}
                type="button"
                onClick={() => onSelectOwner(item.ownerKey)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all shrink-0 ${
                  isSelected
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isSelected ? 'bg-white' : getOwnerDotClass(item.ownerType)
                  }`}
                />
                <span>{item.ownerLabel}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
          {owners.length > 1 && (
            <button
              type="button"
              onClick={() => onSelectOwner('ALL')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all shrink-0 ${
                selectedOwnerKey === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>전체 통합</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  selectedOwnerKey === 'ALL'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 text-slate-500'
                }`}
              >
                {totalAccountCount}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* 데스크톱 좌측 고정 사이드바 */}
      <aside
        aria-label="자금 용도 선택"
        className={`hidden lg:flex flex-col shrink-0 sticky top-20 self-start transition-all duration-200 ${
          collapsed ? 'w-14' : 'w-56'
        }`}
      >
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* 사이드바 헤더 */}
          <div
            className={`flex items-center border-b border-slate-100 ${
              collapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-3'
            }`}
          >
            {!collapsed && (
              <div className="flex items-center gap-1.5 min-w-0">
                <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-extrabold text-slate-800 truncate">자금 용도</span>
              </div>
            )}
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title={collapsed ? '자금 용도 사이드바 펼치기' : '자금 용도 사이드바 접기'}
              aria-label={collapsed ? '자금 용도 사이드바 펼치기' : '자금 용도 사이드바 접기'}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* 용도 목록 */}
          <div className="p-2 space-y-1">
            {owners.map((item) => {
              const isSelected = selectedOwnerKey === item.ownerKey;
              const isRenaming = !collapsed && renamingKey === item.ownerKey;

              if (isRenaming) {
                return (
                  <form
                    key={item.ownerKey}
                    onSubmit={(e) => handleSubmitRename(item, e)}
                    className="p-1.5 rounded-xl bg-slate-50 border border-indigo-300 space-y-1.5"
                  >
                    <input
                      type="text"
                      value={renameInput}
                      onChange={(e) => setRenameInput(e.target.value)}
                      className="w-full px-2 py-1 text-xs font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      autoFocus
                    />
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setRenamingKey(null)}
                        className="p-1 rounded text-slate-400 hover:text-slate-700"
                        title="취소"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="submit"
                        disabled={savingRename}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-md disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        저장
                      </button>
                    </div>
                  </form>
                );
              }

              if (collapsed) {
                return (
                  <button
                    key={item.ownerKey}
                    type="button"
                    onClick={() => onSelectOwner(item.ownerKey)}
                    title={`${item.ownerLabel} (${item.count}계좌)`}
                    aria-label={`${item.ownerLabel} (${item.count}계좌)`}
                    className={`w-full flex flex-col items-center justify-center py-2 rounded-xl text-[11px] font-bold transition-all ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full mb-1 ${
                        isSelected ? 'bg-white' : getOwnerDotClass(item.ownerType)
                      }`}
                    />
                    <span className="truncate max-w-[40px] text-[10px]">
                      {item.ownerLabel.slice(0, 2)}
                    </span>
                  </button>
                );
              }

              return (
                <div
                  key={item.ownerKey}
                  className={`group flex items-center justify-between gap-1 rounded-xl transition-all ${
                    isSelected
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectOwner(item.ownerKey)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isSelected ? 'bg-white' : getOwnerDotClass(item.ownerType)
                        }`}
                      />
                      <span className="text-xs font-bold truncate">{item.ownerLabel}</span>
                    </div>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-500 border border-slate-200/80'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>

                  {onRenameOwner && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingKey(item.ownerKey);
                        setRenameInput(item.ownerLabel);
                      }}
                      title={`'${item.ownerLabel}' 이름 변경`}
                      className={`mr-1.5 p-1 rounded-md transition-opacity ${
                        isSelected
                          ? 'text-white/75 hover:text-white opacity-70 group-hover:opacity-100'
                          : 'text-slate-400 hover:text-slate-700 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {/* 전체 통합 항목 */}
            {owners.length > 1 && (
              <div className="pt-1.5 mt-1.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onSelectOwner('ALL')}
                  title={`전체 통합 (${totalAccountCount}계좌)`}
                  aria-label={`전체 통합 (${totalAccountCount}계좌)`}
                  className={`w-full flex items-center rounded-xl transition-all ${
                    collapsed
                      ? 'flex-col justify-center py-2'
                      : 'justify-between gap-2 px-3 py-2'
                  } ${
                    selectedOwnerKey === 'ALL'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {collapsed ? (
                    <>
                      <Layers className="w-3.5 h-3.5 mb-0.5" />
                      <span className="text-[10px] font-bold">전체</span>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-xs font-bold truncate">전체 통합</span>
                      </div>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${
                          selectedOwnerKey === 'ALL'
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-500 border border-slate-200/80'
                        }`}
                      >
                        {totalAccountCount}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* 하단 안내 (펼침 시) */}
          {!collapsed && (
            <div className="px-3.5 py-2.5 bg-slate-50/70 border-t border-slate-100 text-[10px] text-slate-400 leading-relaxed">
              {isGlobalTab
                ? '현재 탭은 전체 공통 화면이며 선택한 자금 용도는 유지됩니다.'
                : '선택한 자금 용도가 계좌·배당·투자·캘린더에 공통 적용됩니다.'}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
