import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireKycTier1 } from '../middleware/requireKycTier1';
import { validate } from '../middleware/validate';
import {
  brokerageTransferSchema,
  placeOrderSchema,
  redeemPositionSchema,
  subscribePlanSchema,
} from '../modules/investment/investment.schema';
import {
  cancelOrder,
  fundBrokerage,
  getBrokerageAccount,
  getPortfolio,
  getPositions,
  getQuote,
  listPlans,
  placeOrder,
  redeemPosition,
  searchAssets,
  subscribePlan,
  withdrawBrokerage,
} from '../controllers/investment/investment.controller';

const router = Router();

router.use(requireAuth);

// Combined portfolio overview
router.get('/portfolio', getPortfolio);

// Fixed-Yield Vaults
router.get('/plans', listPlans);
router.get('/positions', getPositions);
router.post('/subscribe', requireKycTier1, validate(subscribePlanSchema), subscribePlan);
router.post('/positions/:positionId/redeem', requireKycTier1, validate(redeemPositionSchema), redeemPosition);

// Third-Party Brokerage (Alpaca / Mock)
router.get('/brokerage/account', getBrokerageAccount);
router.post('/brokerage/fund', requireKycTier1, validate(brokerageTransferSchema), fundBrokerage);
router.post('/brokerage/withdraw', requireKycTier1, validate(brokerageTransferSchema), withdrawBrokerage);
router.get('/brokerage/assets', searchAssets);
router.get('/brokerage/quotes/:symbol', getQuote);
router.post('/brokerage/orders', requireKycTier1, validate(placeOrderSchema), placeOrder);
router.delete('/brokerage/orders/:orderId', requireKycTier1, cancelOrder);

export default router;
