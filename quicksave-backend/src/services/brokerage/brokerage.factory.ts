import { env } from '../../config/env';
import { AlpacaBrokerageProvider } from './alpaca.provider';
import { IBrokerageProvider } from './brokerage.types';
import { MockBrokerageProvider } from './mock.provider';

const mockProvider = new MockBrokerageProvider();
const alpacaProvider = new AlpacaBrokerageProvider();

export function getBrokerageProvider(): IBrokerageProvider {
  if (env.BROKERAGE_PROVIDER === 'mock') {
    return mockProvider;
  }

  if (env.BROKERAGE_PROVIDER === 'alpaca') {
    if (!env.ALPACA_API_KEY || !env.ALPACA_SECRET_KEY) {
      throw new Error('BROKERAGE_PROVIDER=alpaca requires ALPACA_API_KEY and ALPACA_SECRET_KEY');
    }
    return alpacaProvider;
  }

  // 'auto': use Alpaca when credentials are configured, otherwise fall back to Mock
  if (env.ALPACA_API_KEY && env.ALPACA_SECRET_KEY) {
    return alpacaProvider;
  }

  return mockProvider;
}
