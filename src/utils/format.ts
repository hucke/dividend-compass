export type CurrencyType = 'KRW' | 'USD';

export function formatMoney(
  value: number | null | undefined,
  currency: CurrencyType = 'KRW',
  showDecimalsForUsd: boolean = true
): string {
  if (value === null || value === undefined || isNaN(value)) return '-';
  if (currency === 'USD') {
    const formatted = value.toLocaleString('en-US', {
      minimumFractionDigits: showDecimalsForUsd ? 2 : 0,
      maximumFractionDigits: showDecimalsForUsd ? 2 : 0
    });
    return `$${formatted}`;
  }
  return `${Math.round(value).toLocaleString('ko-KR')}원`;
}

export function formatCompactAxis(value: number, currency: CurrencyType = 'KRW'): string {
  if (currency === 'USD') {
    return `$${value.toLocaleString('en-US')}`;
  }
  if (Math.abs(value) >= 10000) {
    return `${(value / 10000).toFixed(0)}만`;
  }
  return `${value.toLocaleString()}`;
}
