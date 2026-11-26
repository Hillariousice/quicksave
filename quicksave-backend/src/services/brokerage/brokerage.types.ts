export interface BrokerageAsset {
  symbol: string;
  name: string;
  assetClass: 'US_EQUITY' | 'ETF';
  exchange: string;
  tradable: boolean;
  fractionable: boolean;
  price: number;
  changePercent: number;
}

export interface BrokerageQuote {
  symbol: string;
  price: number;
  bidPrice: number;
  askPrice: number;
  timestamp: string;
}

export interface PlaceOrderInput {
  externalAccountId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  quantity?: number;
  notionalUSD?: number;
  limitPrice?: number;
  clientOrderId: string;
}

export interface ProviderOrderResult {
  externalOrderId: string;
  status: 'PENDING' | 'SUBMITTED' | 'FILLED' | 'PARTIALLY_FILLED' | 'CANCELLED' | 'REJECTED';
  filledQty: number;
  filledAvgPrice?: number;
}

export interface ProviderPosition {
  symbol: string;
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPl: number;
}

export interface IBrokerageProvider {
  readonly name: 'ALPACA' | 'MOCK';
  createOrGetAccount(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  }): Promise<{ externalAccountId: string; status: string; kycApproved: boolean }>;
  searchAssets(query?: string): Promise<BrokerageAsset[]>;
  getQuote(symbol: string): Promise<BrokerageQuote>;
  placeOrder(input: PlaceOrderInput): Promise<ProviderOrderResult>;
  cancelOrder(externalAccountId: string, externalOrderId: string): Promise<boolean>;
  getOrderStatus(externalAccountId: string, externalOrderId: string): Promise<ProviderOrderResult>;
  getPositions(externalAccountId: string): Promise<ProviderPosition[]>;
}
