import { Request, Response } from 'express';
import { catchAsync } from '../../utils/catchAsync';
import { sendSuccess } from '../../utils/response';
import { investmentService } from '../../services/investment.service';

export const getPortfolio = catchAsync(async (req: Request, res: Response) => {
  const data = await investmentService.getPortfolioSummary(req.user.id);
  return sendSuccess(res, data, 'Investment portfolio retrieved', 200);
});

// --- Fixed-Yield Vaults ---
export const listPlans = catchAsync(async (_req: Request, res: Response) => {
  const plans = await investmentService.listPlans();
  return sendSuccess(res, plans, 'Investment plans retrieved', 200);
});

export const subscribePlan = catchAsync(async (req: Request, res: Response) => {
  const { planId, amount } = req.body;
  const position = await investmentService.subscribeToPlan(req.user.id, planId, amount);
  return sendSuccess(res, position, 'Subscribed to investment plan', 201);
});

export const getPositions = catchAsync(async (req: Request, res: Response) => {
  const positions = await investmentService.getMyPositions(req.user.id);
  return sendSuccess(res, positions, 'Investment positions retrieved', 200);
});

export const redeemPosition = catchAsync(async (req: Request, res: Response) => {
  const result = await investmentService.redeemPosition(req.user.id, String(req.params.positionId));
  return sendSuccess(res, result, 'Investment position redeemed', 200);
});

// --- Third-Party Brokerage ---
export const getBrokerageAccount = catchAsync(async (req: Request, res: Response) => {
  const account = await investmentService.getOrCreateBrokerageAccount(req.user.id);
  return sendSuccess(res, account, 'Brokerage account retrieved', 200);
});

export const fundBrokerage = catchAsync(async (req: Request, res: Response) => {
  const { amountUSD } = req.body;
  const account = await investmentService.fundBrokerageFromWallet(req.user.id, amountUSD);
  return sendSuccess(res, account, 'Brokerage account funded', 200);
});

export const withdrawBrokerage = catchAsync(async (req: Request, res: Response) => {
  const { amountUSD } = req.body;
  const account = await investmentService.withdrawBrokerageToWallet(req.user.id, amountUSD);
  return sendSuccess(res, account, 'Brokerage funds withdrawn to USD wallet', 200);
});

export const searchAssets = catchAsync(async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const assets = await investmentService.searchBrokerageAssets(q);
  return sendSuccess(res, assets, 'Assets retrieved', 200);
});

export const getQuote = catchAsync(async (req: Request, res: Response) => {
  const quote = await investmentService.getBrokerageQuote(String(req.params.symbol));
  return sendSuccess(res, quote, 'Quote retrieved', 200);
});

export const placeOrder = catchAsync(async (req: Request, res: Response) => {
  const order = await investmentService.placeBrokerageOrder(req.user.id, req.body);
  return sendSuccess(res, order, 'Brokerage order placed', 201);
});

export const cancelOrder = catchAsync(async (req: Request, res: Response) => {
  const order = await investmentService.cancelBrokerageOrder(req.user.id, String(req.params.orderId));
  return sendSuccess(res, order, 'Brokerage order cancelled', 200);
});
