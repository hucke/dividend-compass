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

/**
 * ETF 여부 판별 (서버 isEtf + 국내/해외 ETF 브랜드명 보강)
 */
export function isEtfHolding(holding: { name: string; isEtf?: boolean }): boolean {
  if (holding.isEtf) return true;
  return KR_ETF_BRAND_PATTERN.test(holding.name || '');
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
