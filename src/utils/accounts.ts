import { AccountType } from '../types';

export const BROKER_PRESETS = [
  '미래에셋증권',
  'KB증권',
  '신한투자증권',
  '키움증권',
  '토스증권',
  '나무증권(NH)',
] as const;

export const ACCOUNT_TYPE_OPTIONS: { value: AccountType; label: string; shortLabel: string }[] = [
  { value: 'GENERAL', label: '일반 위탁계좌', shortLabel: '일반' },
  { value: 'ISA', label: 'ISA (중개형)', shortLabel: 'ISA' },
  { value: 'PENSION', label: '연금저축펀드', shortLabel: '연금저축' },
  { value: 'IRP', label: '개인형 퇴직연금 (IRP)', shortLabel: 'IRP' },
  { value: 'OVERSEAS', label: '해외주식 계좌', shortLabel: '해외' },
  { value: 'OTHER', label: '기타 계좌', shortLabel: '기타' },
];

export function getAccountTypeLabel(accountType?: AccountType): string {
  const found = ACCOUNT_TYPE_OPTIONS.find((opt) => opt.value === accountType);
  return found ? found.shortLabel : '일반';
}

export function getAccountTypeBadgeClass(accountType?: AccountType): string {
  switch (accountType) {
    case 'ISA':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'PENSION':
    case 'IRP':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'OVERSEAS':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function normalizeBrokerName(broker?: string): string {
  const trimmed = (broker || '').trim();
  return trimmed || '미지정';
}
