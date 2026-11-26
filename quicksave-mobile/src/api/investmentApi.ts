import { api } from './client';

export interface InvestmentPlan {
  id: string;
  name: string;
  description: string | null;
  category: 'FIXED_YIELD' | 'TREASURY' | 'MONEY_MARKET';
  currency: 'NGN' | 'USD' | 'GBP' | 'USDT' | 'BTC';
  annualYieldRate: number;
  minAmount: number;
  maxAmount: number | null;
  lockDays: number;
  earlyWithdrawalPenaltyRate: number;
}

export interface InvestmentPosition {
  id: string;
  planId: string;
  principal: number;
  accruedYield: number;
  currency: string;
  status: 'ACTIVE' | 'MATURED' | 'REDEEMED' | 'CANCELLED';
  startedAt: string;
  maturesAt: string | null;
  plan: InvestmentPlan;
}

export interface BrokerageAsset {
  symbol: string;
  name: string;
  assetClass: 'US_EQUITY' | 'ETF';
  exchange: string;
  price: number;
  changePercent: number;
}

export interface BrokerageHolding {
  id: string;
  symbol: string;
  assetName: string;
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPl: number;
}

export interface BrokerageOrder {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number | null;
  notionalUSD: number | null;
  filledQty: number;
  filledAvgPrice: number | null;
  status: string;
  createdAt: string;
}

export interface InvestmentPortfolio {
  fixedYield: {
    ngnPrincipal: number;
    ngnYield: number;
    usdPrincipal: number;
    usdYield: number;
    activeCount: number;
    positions: InvestmentPosition[];
  };
  brokerage: {
    provider: string;
    status: string;
    cashBalanceUSD: number;
    holdingsValueUSD: number;
    totalValueUSD: number;
    unrealizedPlUSD: number;
    holdings: BrokerageHolding[];
    recentOrders: BrokerageOrder[];
  };
}

export const investmentApi = {
  getPortfolio: () => api.get<{ data: InvestmentPortfolio }>('/investments/portfolio'),
  listPlans: () => api.get<{ data: InvestmentPlan[] }>('/investments/plans'),
  subscribePlan: (planId: string, amount: number) =>
    api.post('/investments/subscribe', { planId, amount }),
  redeemPosition: (positionId: string) =>
    api.post(`/investments/positions/${positionId}/redeem`),
  searchAssets: (q?: string) =>
    api.get<{ data: BrokerageAsset[] }>('/investments/brokerage/assets', {
      params: q ? { q } : undefined,
    }),
  fundBrokerage: (amountUSD: number) =>
    api.post('/investments/brokerage/fund', { amountUSD }),
  withdrawBrokerage: (amountUSD: number) =>
    api.post('/investments/brokerage/withdraw', { amountUSD }),
  placeOrder: (payload: {
    symbol: string;
    side: 'BUY' | 'SELL';
    orderType: 'MARKET' | 'LIMIT';
    quantity?: number;
    notionalUSD?: number;
    limitPrice?: number;
  }) => api.post('/investments/brokerage/orders', payload),
};
