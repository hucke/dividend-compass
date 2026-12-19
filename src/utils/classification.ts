import { MarketType } from '../types';

export type InvestmentCountry = 'US' | 'KR' | 'CN' | 'GLOBAL';

export interface CountryMeta {
  code: InvestmentCountry;
  label: string;
  flag: string;
  barClass: string;
  badgeClass: string;
}

export const COUNTRY_META_MAP: Record<InvestmentCountry, CountryMeta> = {
  US: {
    code: 'US',
    label: '미국',
    flag: '🇺🇸',
    barClass: 'bg-blue-500',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  KR: {
    code: 'KR',
    label: '한국',
    flag: '🇰🇷',
    barClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CN: {
    code: 'CN',
    label: '중국',
    flag: '🇨🇳',
    barClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  GLOBAL: {
    code: 'GLOBAL',
    label: '기타 · 글로벌',
    flag: '🌐',
    barClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
};

const US_CHINA_TICKERS = new Set([
  'KWEB', 'FXI', 'MCHI', 'ASHR', 'CQQQ', 'YINN', 'YANG', 'CHIQ', 'GXC',
  'BABA', 'PDD', 'JD', 'BIDU', 'NIO', 'XPEV', 'LI', 'TCEHY', 'BILI',
  'NTES', 'YUMC', 'TCOM', 'ZTO', 'FUTU', 'BEKE', 'VIPS', 'IQ', 'MNSO',
]);

const US_GLOBAL_TICKERS = new Set([
  'VT', 'VXUS', 'VEA', 'VWO', 'EFA', 'EEM', 'IXUS', 'ACWI', 'URTH',
  'EWJ', 'INDA', 'VGK', 'EZU', 'EWZ', 'EWY', 'GLD', 'IAU', 'SLV', 'USO', 'DBC',
]);

const KR_ETF_BRAND_PATTERN =
  /\b(TIGER|KODEX|ACE|SOL|RISE|PLUS|HANARO|KIWOOM|KOSEF|KBSTAR|ARIRANG|TIMEFOLIO|WOORI|WON|FOCUS|1Q|ETF)\b|히어로즈|타임폴리오/i;

const US_ETF_TICKERS = new Set([
  'SPY', 'SPYM', 'VOO', 'IVV', 'SPLG', 'SPYG', 'SPYV', 'UPRO', 'SSO', 'VTI', 'ITOT', 'SCHB',
  'QQQ', 'QQQM', 'TQQQ', 'QLD', 'JEPQ', 'QQQI',
  'SCHD', 'VIG', 'VYM', 'DGRO', 'DVY', 'HDV', 'NOBL', 'SDY', 'SPYD',
  'TLT', 'TMF', 'EDV', 'ZROZ', 'SPTL', 'VGLT', 'IEF', 'IEI', 'BND', 'AGG', 'LQD', 'HYG', 'JNK',
  'SGOV', 'BIL', 'SHV', 'SHY', 'VGSH', 'USFR', 'TFLO', 'MINT', 'JPST',
  'SOXL', 'SOXX', 'SMH', 'PSI', 'XSD',
  'GLDM', 'GLD', 'IAU', 'SGOL', 'BAR', 'SLV', 'USO', 'DBC', 'PDBC',
  'PFF', 'PGX', 'PFFD', 'JEPI', 'QYLD', 'XYLD', 'RYLD', 'DIVO', 'SPYI', 'CONY', 'TSLY', 'MSTY', 'NVDY',
  'VNQ', 'SCHH', 'XLRE', 'IYR',
  'KWEB', 'FXI', 'MCHI', 'ASHR', 'CQQQ', 'YINN', 'YANG', 'CHIQ', 'GXC',
  'VT', 'VXUS', 'VEA', 'VWO', 'EFA', 'EEM', 'IXUS', 'ACWI', 'URTH', 'EWJ', 'INDA', 'VGK', 'EZU', 'EWZ', 'EWY',
  'ARKK', 'ARKW', 'ARKG', 'XLF', 'XLK', 'XLE', 'XLV', 'XLI', 'XLP', 'XLY', 'XLU', 'XLB', 'XLC',
]);

/**
 * ETF 여부 판별 (서버 isEtf + 국내/해외 ETF 브랜드명 및 대표 미국 ETF 티커 보강)
 */
export function isEtfHolding(holding: { code?: string; name: string; isEtf?: boolean }): boolean {
  if (holding.isEtf) return true;
  const ticker = String(holding.code || '').split('.')[0].toUpperCase();
  if (ticker && US_ETF_TICKERS.has(ticker)) return true;
  if (/ISHARES|SPDR|VANGUARD|INVESCO|SCHWAB|PROSHARES|DIREXION|GLOBAL\s?X|WISDOMTREE|TREASURY\s?BOND/i.test(holding.name || '')) {
    return true;
  }
  return KR_ETF_BRAND_PATTERN.test(holding.name || '');
}

export type EtfIndexCategory =
  | 'SP500'
  | 'NASDAQ100'
  | 'US_DIV_DOW'
  | 'US_LONG_BOND'
  | 'US_SHORT_BOND'
  | 'KR_BOND'
  | 'KR_BROAD'
  | 'KR_DIV'
  | 'REIT_INFRA'
  | 'SEMICONDUCTOR'
  | 'CHINA_TECH'
  | 'GOLD_COMMODITY'
  | 'PREFERRED_INCOME'
  | 'OTHER_ETF';

export interface EtfIndexMeta {
  code: EtfIndexCategory;
  label: string;
  shortDesc: string;
  barClass: string;
  badgeClass: string;
}

export const ETF_INDEX_META_MAP: Record<EtfIndexCategory, EtfIndexMeta> = {
  SP500: {
    code: 'SP500',
    label: 'S&P 500',
    shortDesc: '미국 대형주 대표지수',
    barClass: 'bg-blue-600',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  NASDAQ100: {
    code: 'NASDAQ100',
    label: '나스닥 100',
    shortDesc: '미국 기술·성장주 대표지수',
    barClass: 'bg-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  US_DIV_DOW: {
    code: 'US_DIV_DOW',
    label: '미국 배당 다우존스',
    shortDesc: 'Dow Jones U.S. Dividend 100',
    barClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  US_LONG_BOND: {
    code: 'US_LONG_BOND',
    label: '미국 장기국채 (20~30년)',
    shortDesc: '미국 장기 국채 금리 추종',
    barClass: 'bg-cyan-600',
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  },
  US_SHORT_BOND: {
    code: 'US_SHORT_BOND',
    label: '미국 단기국채 · 초단기채',
    shortDesc: '미국 초단기 국채(T-Bill)',
    barClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  KR_BOND: {
    code: 'KR_BOND',
    label: '국내 국고채 · 단기채권',
    shortDesc: '한국 국고채·단기채·파킹형',
    barClass: 'bg-teal-500',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  KR_BROAD: {
    code: 'KR_BROAD',
    label: '코스피 200 · 국내 대표지수',
    shortDesc: 'KOSPI 200 · 국내 대형주',
    barClass: 'bg-green-600',
    badgeClass: 'bg-green-50 text-green-700 border-green-200',
  },
  KR_DIV: {
    code: 'KR_DIV',
    label: '코리아 배당 · 고배당',
    shortDesc: '국내 고배당·배당다우존스',
    barClass: 'bg-lime-600',
    badgeClass: 'bg-lime-50 text-lime-700 border-lime-200',
  },
  REIT_INFRA: {
    code: 'REIT_INFRA',
    label: '리츠 · 부동산 · 인프라',
    shortDesc: '국내·일본·글로벌 리츠/인프라',
    barClass: 'bg-orange-500',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  SEMICONDUCTOR: {
    code: 'SEMICONDUCTOR',
    label: '미국 반도체',
    shortDesc: 'ICE / 필라델피아 반도체 지수',
    barClass: 'bg-violet-600',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  CHINA_TECH: {
    code: 'CHINA_TECH',
    label: '중국 항셍테크 · 차이나',
    shortDesc: '홍콩 항셍테크·중국 대표지수',
    barClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  GOLD_COMMODITY: {
    code: 'GOLD_COMMODITY',
    label: '금 · 원자재',
    shortDesc: '금 현물·귀금속·원자재',
    barClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  PREFERRED_INCOME: {
    code: 'PREFERRED_INCOME',
    label: '미국 우선주 · 커버드콜',
    shortDesc: '우선주·인컴/커버드콜 전략',
    barClass: 'bg-fuchsia-500',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  },
  OTHER_ETF: {
    code: 'OTHER_ETF',
    label: '기타 테마 · 액티브 ETF',
    shortDesc: '개별 테마·SPAC·기타 지수',
    barClass: 'bg-slate-500',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

/**
 * ETF를 추종 지수(벤치마크) 기준으로 분류
 */
export function classifyEtfIndex(holding: {
  code: string;
  name: string;
  market: MarketType;
  baseIndex?: string | null;
}): EtfIndexCategory {
  const ticker = String(holding.code || '').split('.')[0].toUpperCase();
  const text = `${holding.name || ''} ${holding.baseIndex || ''}`;
  const upper = text.toUpperCase();

  // 1. 코리아 배당다우존스 / 국내 고배당 (미국 다우존스보다 우선 체크)
  if (
    /코리아배당|한국배당|국내배당|고배당|배당귀족/.test(text) &&
    !/미국|US|S&P/.test(upper)
  ) {
    return 'KR_DIV';
  }

  // 2. 미국 배당 다우존스 (SCHD 계열)
  if (
    ['SCHD', 'VIG', 'VYM', 'DGRO', 'DVY', 'HDV', 'NOBL', 'SDY', 'SPYD'].includes(ticker) ||
    /미국배당|배당다우존스|DOW\s?JONES\s?U\.?S\.?\s?DIVIDEND/.test(upper)
  ) {
    return 'US_DIV_DOW';
  }

  // 3. S&P 500
  if (
    ['SPY', 'SPYM', 'VOO', 'IVV', 'SPLG', 'SPYG', 'SPYV', 'UPRO', 'SSO'].includes(ticker) ||
    /S&P\s?500|S&P500/.test(upper)
  ) {
    return 'SP500';
  }

  // 4. 나스닥 100
  if (
    ['QQQ', 'QQQM', 'TQQQ', 'QLD', 'JEPQ', 'QQQI'].includes(ticker) ||
    /나스닥\s?100|NASDAQ\s?100|NASDAQ100/.test(upper)
  ) {
    return 'NASDAQ100';
  }

  // 5. 미국 장기국채 (20~30년)
  if (
    ['TLT', 'TMF', 'EDV', 'ZROZ', 'SPTL', 'VGLT'].includes(ticker) ||
    /미국\s?30년\s?국채|미국채\s?30년|미국\s?장기\s?국채|20\+Y\s?TREASURY|LONG[\s-]TERM\s?TREASURY/.test(upper)
  ) {
    return 'US_LONG_BOND';
  }

  // 6. 미국 단기국채 · 초단기채
  if (
    ['SGOV', 'BIL', 'SHV', 'SHY', 'VGSH', 'USFR', 'TFLO'].includes(ticker) ||
    /미국\s?초단기|미국\s?단기\s?국채|0-3\s?MONTH\s?TREASURY|T-BILL/.test(upper)
  ) {
    return 'US_SHORT_BOND';
  }

  // 7. 국내 국고채 · 단기채권
  if (
    /국고채|단기채권|통안채|CD금리|KOFR|머니마켓|종합채권|회사채|국채선물/.test(text)
  ) {
    return 'KR_BOND';
  }

  // 8. 리츠 · 부동산 · 인프라
  if (
    ['VNQ', 'SCHH', 'XLRE', 'IYR'].includes(ticker) ||
    /리츠|부동산|인프라|\bREIT\b/.test(upper)
  ) {
    return 'REIT_INFRA';
  }

  // 9. 미국 반도체
  if (
    ['SOXL', 'SOXX', 'SMH', 'PSI', 'XSD'].includes(ticker) ||
    /반도체|SEMICONDUCTOR|PHLX/.test(upper)
  ) {
    return 'SEMICONDUCTOR';
  }

  // 10. 중국 항셍테크 · 차이나
  if (
    ['KWEB', 'FXI', 'MCHI', 'ASHR', 'CQQQ', 'YINN', 'YANG', 'CHIQ', 'GXC'].includes(ticker) ||
    /차이나|중국|항셍|홍콩|상해|심천|과창판|HSTECH|CSI\s?\d+/.test(upper)
  ) {
    return 'CHINA_TECH';
  }

  // 11. 금 · 원자재
  if (
    ['GLDM', 'GLD', 'IAU', 'SGOL', 'BAR', 'SLV', 'USO', 'DBC', 'PDBC'].includes(ticker) ||
    /금현물|국제금|골드|은선물|원유|구리|\bGOLD\b|\bSILVER\b/.test(upper)
  ) {
    return 'GOLD_COMMODITY';
  }

  // 12. 미국 우선주 · 커버드콜
  if (
    ['PFF', 'PGX', 'PFFD', 'JEPI', 'QYLD', 'XYLD', 'RYLD', 'DIVO', 'SPYI', 'CONY', 'TSLY', 'MSTY', 'NVDY'].includes(ticker) ||
    /커버드콜|우선주|PREFERRED|COVERED\s?CALL/.test(upper)
  ) {
    return 'PREFERRED_INCOME';
  }

  // 13. 코스피 200 · 국내 대표지수
  if (
    /\b200\b|코스피|코스닥|코리아TOP|KOSPI|KOSDAQ|KRX/.test(upper)
  ) {
    return 'KR_BROAD';
  }

  return 'OTHER_ETF';
}

/**
 * 실제 투자 대상 국가(지역) 분류 (미국, 한국, 중국, 기타·글로벌)
 * - 국내 상장 해외 ETF(예: TIGER 미국S&P500, TIGER 차이나항셍테크)는 종목명·기초지수 기준으로 실제 투자 국가로 분류
 * - 코리아/한국 키워드가 포함된 경우(예: TIGER 코리아배당다우존스) 한국으로 우선 분류
 */
export function classifyInvestmentCountry(holding: {
  code: string;
  name: string;
  market: MarketType;
  baseIndex?: string | null;
}): InvestmentCountry {
  const ticker = String(holding.code || '').split('.')[0].toUpperCase();
  const text = `${holding.name || ''} ${holding.baseIndex || ''}`;
  const upper = text.toUpperCase();

  // 1. 중국 / 홍콩 관련 종목 및 ETF
  if (
    US_CHINA_TICKERS.has(ticker) ||
    /차이나|중국|항셍|홍콩|상해|심천|과창판|중화/.test(text) ||
    /\b(CHINA|CHINESE|CSI\s?\d*|HSTECH|HSCEI|HANG\s?SENG|HONG\s?KONG|SHANGHAI|SHENZHEN)\b/.test(
      upper
    )
  ) {
    return 'CN';
  }

  // 2. 명시적 한국 지수/키워드 (예: TIGER 코리아배당다우존스 -> 미국 '다우존스'보다 우선)
  if (
    /코리아|한국|코스피|코스닥|국고채|국채선물|통안채|CD금리|KOFR/.test(text) ||
    /\b(KOREA|KOSPI|KOSDAQ|KRX)\b/.test(upper)
  ) {
    return 'KR';
  }

  // 3. 기타 국가(일본·인도·유럽·베트남 등) 및 글로벌/원자재
  if (
    US_GLOBAL_TICKERS.has(ticker) ||
    /일본|니케이|토픽스|인도|니프티|유럽|유로스톡스|독일|영국|베트남|대만|글로벌|선진국|신흥국|전세계|금현물|국제금|골드|은선물|원유|구리/.test(
      text
    ) ||
    /\b(JAPAN|NIKKEI|TOPIX|INDIA|NIFTY|EURO|STOXX|VIETNAM|TAIWAN|GLOBAL|MSCI\s?WORLD|EMERGING|GOLD|SILVER|COMMODITY)\b/.test(
      upper
    )
  ) {
    return 'GLOBAL';
  }

  // 4. 미국 관련 ETF 및 미국 시장 상장 종목
  if (
    holding.market === 'US' ||
    /미국|나스닥|다우존스|다우|러셀|필라델피아|빅테크|매그니피센트|미\s?국채|미국채/.test(text) ||
    /\b(S&P|S&P500|NASDAQ|DOW|RUSSELL|USA|U\.S\.|AMERICA|SCHD|JEPI|JEPQ|QQQ|SPY|VOO|VTI|TLT)\b/.test(
      upper
    )
  ) {
    return 'US';
  }

  // 5. 기본값: 국내 시장 상장 종목은 한국
  return 'KR';
}
