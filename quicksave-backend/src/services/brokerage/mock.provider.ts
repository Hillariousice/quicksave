import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../../utils/AppError';
import {
  BrokerageAsset,
  BrokerageQuote,
  IBrokerageProvider,
  PlaceOrderInput,
  ProviderOrderResult,
  ProviderPosition,
} from './brokerage.types';

const MOCK_UNIVERSE: BrokerageAsset[] = [
  { symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 228.5, changePercent: 1.24 },
  { symbol: 'MSFT', name: 'Microsoft Corporation', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 422.15, changePercent: 0.86 },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 138.4, changePercent: 2.41 },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 176.25, changePercent: -0.35 },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 207.8, changePercent: 1.12 },
  { symbol: 'META', name: 'Meta Platforms Inc.', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 582.3, changePercent: 0.95 },
  { symbol: 'TSLA', name: 'Tesla Inc.', assetClass: 'US_EQUITY', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 332.1, changePercent: -1.18 },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', assetClass: 'ETF', exchange: 'NYSE', tradable: true, fractionable: true, price: 594.75, changePercent: 0.52 },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', assetClass: 'ETF', exchange: 'NASDAQ', tradable: true, fractionable: true, price: 508.9, changePercent: 0.78 },
  { symbol: 'VOO', name: 'Vanguard S&P 500 ETF', assetClass: 'ETF', exchange: 'NYSE', tradable: true, fractionable: true, price: 546.2, changePercent: 0.51 },
];

/**
 * Deterministic sandbox brokerage provider used when Alpaca credentials are absent
 * or when BROKERAGE_PROVIDER=mock.
 */
export class MockBrokerageProvider implements IBrokerageProvider {
  readonly name = 'MOCK' as const;

  private getSimulatedPrice(basePrice: number): number {
    // Small deterministic-feeling jitter (+/- 0.3%) based on current minute
    const minuteBucket = Math.floor(Date.now() / 60000);
    const wave = Math.sin(minuteBucket + basePrice) * 0.003;
    return Number((basePrice * (1 + wave)).toFixed(2));
  }

  async createOrGetAccount(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  }) {
    return {
      externalAccountId: `mock_acct_${user.id}`,
      status: 'ACTIVE',
      kycApproved: true,
    };
  }

  async searchAssets(query?: string): Promise<BrokerageAsset[]> {
    const q = (query || '').trim().toLowerCase();
    const list = q
      ? MOCK_UNIVERSE.filter(
          (a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)
        )
      : MOCK_UNIVERSE;

    return list.map((asset) => ({
      ...asset,
      price: this.getSimulatedPrice(asset.price),
    }));
  }

  async getQuote(symbol: string): Promise<BrokerageQuote> {
    const upper = symbol.trim().toUpperCase();
    const asset = MOCK_UNIVERSE.find((a) => a.symbol === upper);
    if (!asset) {
      throw new AppError(`Asset ${upper} not found in brokerage universe`, 404);
    }

    const price = this.getSimulatedPrice(asset.price);
    return {
      symbol: upper,
      price,
      bidPrice: Number((price * 0.9995).toFixed(2)),
      askPrice: Number((price * 1.0005).toFixed(2)),
      timestamp: new Date().toISOString(),
    };
  }

  async placeOrder(input: PlaceOrderInput): Promise<ProviderOrderResult> {
    const quote = await this.getQuote(input.symbol);
    const fillPrice = input.orderType === 'LIMIT' && input.limitPrice ? input.limitPrice : quote.price;

    let filledQty = input.quantity ?? 0;
    if (!filledQty && input.notionalUSD) {
      filledQty = Number((input.notionalUSD / fillPrice).toFixed(6));
    }

    if (filledQty <= 0) {
      throw new AppError('Order quantity or notional must be positive', 400);
    }

    // Market orders fill immediately in sandbox; limit orders stay SUBMITTED if limit < market (BUY) or > market (SELL)
    const shouldFillImmediately =
      input.orderType === 'MARKET' ||
      (input.side === 'BUY' && (input.limitPrice ?? quote.price) >= quote.price) ||
      (input.side === 'SELL' && (input.limitPrice ?? quote.price) <= quote.price);

    return {
      externalOrderId: `mock_ord_${uuidv4()}`,
      status: shouldFillImmediately ? 'FILLED' : 'SUBMITTED',
      filledQty: shouldFillImmediately ? filledQty : 0,
      filledAvgPrice: shouldFillImmediately ? fillPrice : undefined,
    };
  }

  async cancelOrder(_externalAccountId: string, _externalOrderId: string): Promise<boolean> {
    return true;
  }

  async getOrderStatus(
    _externalAccountId: string,
    externalOrderId: string
  ): Promise<ProviderOrderResult> {
    return {
      externalOrderId,
      status: 'FILLED',
      filledQty: 0,
    };
  }

  async getPositions(_externalAccountId: string): Promise<ProviderPosition[]> {
    // Positions are tracked locally in BrokerageHolding for mock mode
    return [];
  }
}
