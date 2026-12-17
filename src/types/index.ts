export type MarketType = 'KR' | 'US';
export type CurrencyType = 'KRW' | 'USD';

export interface StockSearchResult {
  code: string;
  ticker?: string;
  name: string;
  market: string;
  region?: MarketType;
}

export interface DividendHistoryItem {
  period: string;
  dps: number | null;
  yield: number | null;
  payoutRatio: number | null;
}

export interface EtfHoldingItem {
  name: string;
  ticker?: string;
  weight: number;
  sector?: string;
}

export interface EtfInfo {
  issuerName?: string | null;
  baseIndex?: string | null;
  totalNav?: string | null;
  totalFee?: number | null;
  returnRate1m?: number | null;
  returnRate3m?: number | null;
  returnRate1y?: number | null;
  description?: string | null;
}

export interface DetailedDividendItem {
  baseDate: string;
  paymentMonth: string;
  type: string;
  dps: number | null;
  status: string;
}

export interface StockDividendData {
  code: string;
  ticker?: string;
  name: string;
  region?: MarketType;
  currency?: CurrencyType;
  currentPrice: number | null;
  per: number | null;
  pbr: number | null;
  isEtf?: boolean;
  dividendCycle: string;
  paymentMonths?: number[];
  dividendAt?: string | null;
  exDividendAt?: string | null;
  etfInfo?: EtfInfo | null;
  etfPortfolio?: EtfHoldingItem[] | null;
  latest: {
    dps: number | null;
    yield: number | null;
    payoutRatio: number | null;
  };
  history: DividendHistoryItem[];
  detailedHistory?: DetailedDividendItem[];
  quarterlyHistory?: DividendHistoryItem[];
}

export interface HighDividendItem {
  code: string;
  name: string;
  market: string;
  issuerName?: string;
  currentPrice: number | null;
  dps: number | null;
  yield: number | null;
  payoutRatio: number | null;
  marketSum?: number;
  dividendCycle?: string;
}

export type AccountType = 'GENERAL' | 'ISA' | 'PENSION' | 'IRP' | 'OVERSEAS' | 'OTHER';

export type FundOwnerType = 'SELF' | 'CHILD' | 'GROUP' | 'OTHER';

export interface PortfolioItem {
  code: string;
  name?: string;
  quantity: number;
  purchasePrice?: number;
  includedInCalendar?: boolean;
}

export interface PortfolioGroup {
  id: string;
  name: string;
  broker?: string;
  accountType?: AccountType;
  ownerType?: FundOwnerType;
  ownerLabel?: string;
  includeInTaxLimit?: boolean;
  cashBalance?: number;
  cashSyncedAt?: string;
  nhAcctNo?: string;
  kiwoomLinked?: boolean;
  kiwoomProfileId?: string;
  kbsecLinked?: boolean;
  kbsecProfileId?: string;
  market: MarketType;
  items: PortfolioItem[];
}

export interface PortfolioGroupsData {
  activeGroupId: string;
  groups: PortfolioGroup[];
}

export interface PortfolioStockHistory {
  code: string;
  name: string;
  quantity: number;
  currentPrice: number | null;
  currency?: CurrencyType;
  history: {
    period: string;
    dps: number | null;
    yield: number | null;
    payoutRatio: number | null;
    myReceived: number;
  }[];
}

export interface PortfolioHistoryResult {
  currency?: CurrencyType;
  afterTax?: boolean;
  yearlyTotals: {
    period: string;
    totalDividend: number;
    stockBreakdown: {
      code: string;
      name: string;
      dps: number;
      quantity: number;
      received: number;
    }[];
  }[];
  itemsHistory: PortfolioStockHistory[];
}

export interface MonthlyDividendItem {
  month: string;
  dividend: number;
  [key: string]: any;
}

export interface PortfolioSimulateResult {
  market?: MarketType;
  currency?: CurrencyType;
  afterTax?: boolean;
  totalInvestment: number;
  totalCostBasis?: number | null;
  totalProfitLoss?: number | null;
  totalReturnRate?: number | null;
  totalAnnualDividend: number;
  portfolioYield: number;
  availableYears?: string[];
  currentYear?: string;
  yearlyMonthlyDividends?: Record<string, MonthlyDividendItem[]>;
  monthlyDividends: MonthlyDividendItem[];
  items: {
    code: string;
    name: string;
    quantity: number;
    includedInCalendar?: boolean;
    currentPrice: number;
    purchasePrice?: number | null;
    profitLoss?: number | null;
    returnRate?: number | null;
    dps: number;
    yield: number;
    totalValue: number;
    annualDividend: number;
    dividendCycle: string;
    currency?: CurrencyType;
  }[];
}

export interface PortfolioOverviewResult {
  afterTax: boolean;
  exchangeRate: number;
  exchangeUpdatedAt: string;
  totalInvestmentKrw: number;
  totalCashKrw?: number;
  totalAnnualDividendKrw: number;
  overallYield: number;
  breakdown: {
    krInvestmentKrw: number;
    usInvestmentKrw: number;
    krDividendKrw: number;
    usDividendKrw: number;
  };
  groups: {
    id: string;
    name: string;
    broker?: string;
    accountType?: AccountType;
    ownerType?: FundOwnerType;
    ownerLabel?: string;
    includeInTaxLimit?: boolean;
    market: MarketType;
    currency: CurrencyType;
    itemCount: number;
    totalInvestmentOriginal: number;
    totalAnnualDividendOriginal: number;
    totalInvestmentKrw: number;
    cashBalance?: number;
    cashKrw?: number;
    totalAnnualDividendKrw: number;
    preTaxAnnualDividendKrw?: number;
    portfolioYield: number;
  }[];
  brokerSummaries?: {
    broker: string;
    accountCount: number;
    itemCount: number;
    totalInvestmentKrw: number;
    cashBalance?: number;
    cashKrw?: number;
    totalAnnualDividendKrw: number;
    portfolioYield: number;
  }[];
  ownerSummaries?: {
    ownerKey: string;
    ownerType: FundOwnerType;
    ownerLabel: string;
    accountCount: number;
    itemCount: number;
    totalInvestmentKrw: number;
    cashBalance?: number;
    cashKrw?: number;
    totalAnnualDividendKrw: number;
    preTaxAnnualDividendKrw: number;
    portfolioYield: number;
  }[];
  taxLimitSummary?: {
    limitKrw: number;
    taxableSelfDividendKrw: number;
    exemptSelfDividendKrw: number;
    totalSelfDividendKrw: number;
    remainingKrw: number;
    usagePercent: number;
    isExceeded: boolean;
    includedGroupNames: string[];
  };
  availableYears: string[];
  currentYear: string;
  yearlyMonthlyDividends: Record<string, MonthlyDividendItem[]>;
}

export interface DartDecisionItem {
  rceptNo: string;
  dartUrl: string;
  divType: string;
  recordDate: string | null;
  payDate: string | null;
  boardDate: string | null;
  commonDps: number | null;
  preferredDps: number | null;
  commonYield: number | null;
}

export interface DartDisclosureItem {
  rceptNo: string;
  reportName: string;
  rceptDate: string | null;
  flrName: string;
  dartUrl: string;
}

export interface DartOfficialSummary {
  year: string;
  commonDps: number | null;
  preferredDps: number | null;
  payoutRatio: number | null;
  commonYield: number | null;
  totalDividendMillion: number | null;
}

export interface DartStockInfo {
  configured: boolean;
  supported?: boolean;
  corpCode?: string;
  error?: string;
  decisions?: DartDecisionItem[];
  disclosures?: DartDisclosureItem[];
  officialSummary?: DartOfficialSummary | null;
}

export interface DartPortfolioAlert {
  code: string;
  corpName: string;
  reportName: string;
  rceptDate: string | null;
  rceptNo: string;
  dartUrl: string;
}

export interface CalendarEventItem {
  id: string;
  date: string;
  eventType: 'PAY' | 'RECORD';
  code: string;
  name: string;
  broker?: string;
  accountName?: string;
  accountType?: AccountType;
  market: MarketType;
  currency: CurrencyType;
  quantity: number;
  dps: number;
  totalAmount: number;
  divType: string;
  source: string;
  dartUrl: string | null;
}

export interface PortfolioCalendarResponse {
  dartConfigured: boolean;
  afterTax: boolean;
  exchangeRate: number;
  events: CalendarEventItem[];
}

export interface InvestmentHoldingAccount {
  groupId: string;
  broker: string;
  accountName: string;
  accountType: AccountType;
  ownerType?: FundOwnerType;
  ownerLabel?: string;
  quantity: number;
  purchasePrice?: number;
  valueKrw: number;
}

export interface InvestmentOverviewHolding {
  code: string;
  name: string;
  market: MarketType;
  currency: CurrencyType;
  isEtf: boolean;
  baseIndex?: string | null;
  currentPrice: number;
  dps: number;
  dividendYield: number;
  totalQuantity: number;
  totalValueOriginal: number;
  totalValueKrw: number;
  annualDividendKrw: number;
  weight: number;
  accounts: InvestmentHoldingAccount[];
}

export interface InvestmentOverviewResult {
  exchangeRate: number;
  exchangeUpdatedAt: string;
  summary: {
    totalInvestmentKrw: number;
    totalCashKrw?: number;
    krInvestmentKrw: number;
    usInvestmentKrw: number;
    krWeight: number;
    usWeight: number;
    totalAccountCount: number;
    uniqueStockCount: number;
    totalHoldingRows: number;
    krStockCount: number;
    usStockCount: number;
    etfCount: number;
    stockCount: number;
    top1Weight: number;
    top3Weight: number;
    top5Weight: number;
  };
  brokerWeights: {
    broker: string;
    accountCount: number;
    itemCount: number;
    totalInvestmentKrw: number;
    weight: number;
  }[];
  accountTypeWeights: {
    accountType: AccountType;
    accountCount: number;
    totalInvestmentKrw: number;
    weight: number;
  }[];
  accountSummaries?: {
    groupId: string;
    name: string;
    broker: string;
    accountType: AccountType;
    ownerKey: string;
    ownerType: FundOwnerType;
    ownerLabel: string;
    market: MarketType;
    cashKrw: number;
    totalInvestmentKrw: number;
    itemCount: number;
  }[];
  holdings: InvestmentOverviewHolding[];
  autoSnapshotSaved?: boolean;
}

export interface InvestmentSnapshot extends InvestmentOverviewResult {
  id: string;
  savedAt: string;
  label: string;
  type: 'manual' | 'auto';
  weekKey?: string;
}
