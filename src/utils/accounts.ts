import { AccountType, FundOwnerType } from '../types';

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

export const FUND_OWNER_OPTIONS: { value: FundOwnerType; label: string; description: string }[] = [
  { value: 'SELF', label: '나의 자금', description: '본인 명의 개인 투자 자금' },
  { value: 'GROUP', label: '모임 자금', description: '본인 명의 모임/공동 자금 (세금은 내 명의 기준)' },
  { value: 'CHILD', label: '자녀 자금', description: '자녀 명의 자금 (내 금융소득 한도 제외)' },
  { value: 'OTHER', label: '직접 입력', description: '기타 용도 자금' },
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

export function getFundOwnerLabel(ownerType?: FundOwnerType, ownerLabel?: string): string {
  if (ownerType === 'OTHER' && ownerLabel?.trim()) {
    return ownerLabel.trim();
  }
  const found = FUND_OWNER_OPTIONS.find((opt) => opt.value === ownerType);
  return found ? found.label : '나의 자금';
}

export function getFundOwnerKey(ownerType?: FundOwnerType, ownerLabel?: string): string {
  const type = ownerType || 'SELF';
  if (type === 'OTHER') {
    return `OTHER:${getFundOwnerLabel(type, ownerLabel)}`;
  }
  return type;
}

export function getFundOwnerBadgeClass(ownerType?: FundOwnerType): string {
  switch (ownerType) {
    case 'GROUP':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case 'CHILD':
      return 'bg-pink-50 text-pink-700 border-pink-200';
    case 'OTHER':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    default:
      return 'bg-sky-50 text-sky-700 border-sky-200';
  }
}

/**
 * 기본 금융소득종합과세(연 2,000만원) 합산 대상 여부 판별:
 * - 자녀 자금(CHILD): 별도 명의이므로 제외
 * - 나의 자금(SELF), 모임 자금(GROUP, 내 명의), 기타(OTHER):
 *   ISA / 연금저축(PENSION) / IRP 계좌는 제외, 일반/해외/기타 계좌는 포함
 */
export function isDefaultTaxLimitIncluded(
  ownerType?: FundOwnerType,
  accountType?: AccountType
): boolean {
  if (ownerType === 'CHILD') return false;
  if (accountType === 'ISA' || accountType === 'PENSION' || accountType === 'IRP') {
    return false;
  }
  return true;
}

export function normalizeBrokerName(broker?: string): string {
  const trimmed = (broker || '').trim();
  return trimmed || '미지정';
}
