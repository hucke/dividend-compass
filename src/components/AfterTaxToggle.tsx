import React from 'react';

interface AfterTaxToggleProps {
  afterTax: boolean;
  onChange: (val: boolean) => void;
  scope?: 'ALL' | 'KR' | 'US';
}

export const AfterTaxToggle: React.FC<AfterTaxToggleProps> = ({
  afterTax,
  onChange,
  scope = 'ALL',
}) => {
  const afterTaxLabel =
    scope === 'KR'
      ? '세후 (-15.4%)'
      : scope === 'US'
      ? '세후 (-15%)'
      : '세후 (-15.4% / -15%)';

  const afterTaxTitle =
    scope === 'KR'
      ? '국내 배당소득세 15.4% 차감 후 실수령액 기준'
      : scope === 'US'
      ? '미국 배당소득세 15.0% 차감 후 실수령액 기준'
      : '세후 실수령액 기준 (국내 배당소득세 -15.4% / 미국 원천징수세 -15%)';

  return (
    <div
      role="group"
      aria-label="배당 세전·세후 기준 선택"
      className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold border border-slate-200/70"
    >
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!afterTax}
        title="배당소득세 차감 전 세전 기준"
        className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap ${
          !afterTax
            ? 'bg-white text-slate-900 shadow-sm font-bold'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        세전
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={afterTax}
        title={afterTaxTitle}
        className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap ${
          afterTax
            ? 'bg-amber-500 text-white shadow-sm font-bold'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        {afterTaxLabel}
      </button>
    </div>
  );
};
