import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';
import { logger } from '../../config/logger';
import {
  BrokerageAsset,
  BrokerageQuote,
  IBrokerageProvider,
  PlaceOrderInput,
  ProviderOrderResult,
  ProviderPosition,
} from './brokerage.types';

const CURATED_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'SPY', 'QQQ', 'VOO'];

/**
 * Alpaca Trading & Market Data REST v2 adapter.
 * Uses APCA-API-KEY-ID and APCA-API-SECRET-KEY headers against paper or live Alpaca endpoints.
 */
export class AlpacaBrokerageProvider implements IBrokerageProvider {
  readonly name = 'ALPACA' as const;

  private get headers(): Record<string, string> {
    return {
      'APCA-API-KEY-ID': env.ALPACA_API_KEY || '',
      'APCA-API-SECRET-KEY': env.ALPACA_SECRET_KEY || '',
      'Content-Type': 'application/json',
    };
  }

  private async request<T>(baseUrl: string, path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        ...this.headers,
        ...(init?.headers || {}),
      },
    });

    if (!res.ok) {
      const text = await res.text();
      logger.error({ status: res.status, path, text }, 'Alpaca API request failed');
      throw new AppError(`Brokerage provider error (${res.status}): ${text}`, res.status >= 500 ? 502 : 400);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    return res.json() as Promise<T>;
  }

  async createOrGetAccount(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  }) {
    const acct = await this.request<{ id: string; status: string }>(
      env.ALPACA_BASE_URL,
      '/v2/account'
    );
    return {
      externalAccountId: acct.id || `alpaca_${user.id}`,
      status: acct.status || 'ACTIVE',
      kycApproved: acct.status === 'ACTIVE',
    };
  }

  async searchAssets(query?: string): Promise<BrokerageAsset[]> {
    const assets = await this.request<any[]>(
      env.ALPACA_BASE_URL,
      '/v2/assets?status=active&asset_class=us_equity'
    );

    const q = (query || '').trim().toLowerCase();
    const filtered = q
      ? assets.filter(
          (a) =>
            a.tradable &&
            (a.symbol.toLowerCase().includes(q) || (a.name || '').toLowerCase().includes(q))
        )
      : assets.filter((a) => a.tradable && CURATED_SYMBOLS.includes(a.symbol));

    const top = filtered.slice(0, 15);
    const enriched = await Promise.all(
      top.map(async (a) => {
        let price = 0;
        try {
          const quote = await this.getQuote(a.symbol);
          price = quote.price;
        } catch {
          price = 0;
        }
        return {
          symbol: a.symbol,
          name: a.name || a.symbol,
          assetClass: (a.name || '').toLowerCase().includes('etf') ? 'ETF' : 'US_EQUITY',
          exchange: a.exchange || 'NASDAQ',
          tradable: Boolean(a.tradable),
          fractionable: Boolean(a.fractionable),
          price,
          changePercent: 0,
        } satisfies BrokerageAsset;
      })
    );

    return enriched;
  }

  async getQuote(symbol: string): Promise<BrokerageQuote> {
    const upper = symbol.trim().toUpperCase();
    const data = await this.request<{ quote: { ap: number; bp: number; t: string } }>(
      env.ALPACA_DATA_URL,
      `/v2/stocks/${encodeURIComponent(upper)}/quotes/latest`
    );

    const ask = data.quote?.ap || 0;
    const bid = data.quote?.bp || 0;
    const mid = ask && bid ? Number(((ask + bid) / 2).toFixed(2)) : ask || bid;

    return {
      symbol: upper,
      price: mid,
      bidPrice: bid,
      askPrice: ask,
      timestamp: data.quote?.t || new Date().toISOString(),
    };
  }

  async placeOrder(input: PlaceOrderInput): Promise<ProviderOrderResult> {
    const body: Record<string, any> = {
      symbol: input.symbol.toUpperCase(),
      side: input.side.toLowerCase(),
      type: input.orderType.toLowerCase(),
      time_in_force: input.notionalUSD && !input.quantity ? 'day' : 'gtc',
      client_order_id: input.clientOrderId,
    };

    if (input.quantity) body.qty = String(input.quantity);
    else if (input.notionalUSD) body.notional = String(input.notionalUSD);
    if (input.orderType === 'LIMIT' && input.limitPrice) {
      body.limit_price = String(input.limitPrice);
    }

    const ord = await this.request<any>(env.ALPACA_BASE_URL, '/v2/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    return {
      externalOrderId: ord.id,
      status: this.mapAlpacaStatus(ord.status),
      filledQty: Number(ord.filled_qty || 0),
      filledAvgPrice: ord.filled_avg_price ? Number(ord.filled_avg_price) : undefined,
    };
  }

  async cancelOrder(_externalAccountId: string, externalOrderId: string): Promise<boolean> {
    await this.request<void>(env.ALPACA_BASE_URL, `/v2/orders/${externalOrderId}`, {
      method: 'DELETE',
    });
    return true;
  }

  async getOrderStatus(
    _externalAccountId: string,
    externalOrderId: string
  ): Promise<ProviderOrderResult> {
    const ord = await this.request<any>(env.ALPACA_BASE_URL, `/v2/orders/${externalOrderId}`);
    return {
      externalOrderId: ord.id,
      status: this.mapAlpacaStatus(ord.status),
      filledQty: Number(ord.filled_qty || 0),
      filledAvgPrice: ord.filled_avg_price ? Number(ord.filled_avg_price) : undefined,
    };
  }

  async getPositions(_externalAccountId: string): Promise<ProviderPosition[]> {
    const positions = await this.request<any[]>(env.ALPACA_BASE_URL, '/v2/positions');
    return positions.map((p) => ({
      symbol: p.symbol,
      quantity: Number(p.qty),
      avgEntryPrice: Number(p.avg_entry_price),
      currentPrice: Number(p.current_price),
      marketValue: Number(p.market_value),
      unrealizedPl: Number(p.unrealized_pl),
    }));
  }

  private mapAlpacaStatus(status: string): ProviderOrderResult['status'] {
    switch ((status || '').toLowerCase()) {
      case 'filled':
        return 'FILLED';
      case 'partially_filled':
        return 'PARTIALLY_FILLED';
      case 'canceled':
      case 'cancelled':
      case 'expired':
        return 'CANCELLED';
      case 'rejected':
        return 'REJECTED';
      case 'new':
      case 'accepted':
        return 'SUBMITTED';
      default:
        return 'PENDING';
    }
  }
}
