import { Currency, Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../config/database';
import { logger } from '../config/logger';
import { AppError } from '../utils/AppError';
import { getBrokerageProvider } from './brokerage/brokerage.factory';
import { walletService } from './wallet.service';

const DEFAULT_PLANS = [
  {
    name: 'QuickSave Flex Vault',
    description: 'Flexible NGN yield vault. Withdraw anytime with zero lock-in penalty.',
    category: 'FIXED_YIELD' as const,
    currency: 'NGN' as const,
    annualYieldRate: 12.5,
    minAmount: 1000,
    maxAmount: 10000000,
    lockDays: 0,
    earlyWithdrawalPenaltyRate: 0,
  },
  {
    name: 'Naira Treasury 90-Day',
    description: '90-day fixed-income treasury note backed by short-term money market instruments.',
    category: 'TREASURY' as const,
    currency: 'NGN' as const,
    annualYieldRate: 18.0,
    minAmount: 10000,
    maxAmount: 50000000,
    lockDays: 90,
    earlyWithdrawalPenaltyRate: 25,
  },
  {
    name: 'USD Dollar Yield 180-Day',
    description: 'Earn steady USD fixed yield over a 180-day term funded directly from your USD wallet.',
    category: 'MONEY_MARKET' as const,
    currency: 'USD' as const,
    annualYieldRate: 7.25,
    minAmount: 50,
    maxAmount: 250000,
    lockDays: 180,
    earlyWithdrawalPenaltyRate: 20,
  },
];

function getWalletBalanceField(currency: Currency): 'balanceNGN' | 'balanceUSD' | 'balanceUSDT' | 'balance' {
  switch (currency) {
    case 'NGN':
      return 'balanceNGN';
    case 'USD':
      return 'balanceUSD';
    case 'USDT':
      return 'balanceUSDT';
    default:
      return 'balance';
  }
}

function getAvailableBalance(wallet: any, currency: Currency): number {
  const field = getWalletBalanceField(currency);
  if (currency === 'NGN') {
    // Support legacy single-balance wallets where balance > 0 and balanceNGN == 0
    return wallet.balanceNGN > 0 ? wallet.balanceNGN : wallet.balance;
  }
  return Number(wallet[field] || 0);
}

async function adjustWalletBalance(
  tx: any,
  wallet: any,
  currency: Currency,
  delta: number
) {
  if (currency === 'NGN') {
    const useLegacy = wallet.balanceNGN === 0 && wallet.balance > 0;
    return tx.wallet.update({
      where: { id: wallet.id },
      data: useLegacy
        ? { balance: { increment: delta } }
        : { balanceNGN: { increment: delta }, balance: { increment: delta } },
    });
  }

  const field = getWalletBalanceField(currency);
  return tx.wallet.update({
    where: { id: wallet.id },
    data: { [field]: { increment: delta } },
  });
}

export const investmentService = {
  // =========================================================================
  // FIXED-YIELD VAULTS
  // =========================================================================

  async ensureDefaultPlans() {
    const count = await prisma.investmentPlan.count();
    if (count > 0) return;

    await prisma.investmentPlan.createMany({
      data: DEFAULT_PLANS,
      skipDuplicates: true,
    });
  },

  async listPlans() {
    await this.ensureDefaultPlans();
    return prisma.investmentPlan.findMany({
      where: { isActive: true },
      orderBy: [{ currency: 'asc' }, { annualYieldRate: 'desc' }],
    });
  },

  async subscribeToPlan(userId: string, planId: string, amount: number) {
    const plan = await prisma.investmentPlan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) {
      throw new AppError('Investment plan not found or inactive', 404);
    }

    if (amount < plan.minAmount) {
      throw new AppError(`Minimum investment for ${plan.name} is ${plan.minAmount} ${plan.currency}`, 400);
    }
    if (plan.maxAmount && amount > plan.maxAmount) {
      throw new AppError(`Maximum investment for ${plan.name} is ${plan.maxAmount} ${plan.currency}`, 400);
    }

    const wallet = await walletService.getWalletByUserId(userId);
    const available = getAvailableBalance(wallet, plan.currency);
    if (available < amount) {
      throw new AppError(`Insufficient ${plan.currency} wallet balance`, 400);
    }

    const now = new Date();
    const maturesAt =
      plan.lockDays > 0 ? new Date(now.getTime() + plan.lockDays * 24 * 60 * 60 * 1000) : null;
    const reference = `INV_${Date.now()}_${uuidv4().slice(0, 8)}`;

    const position = await prisma.$transaction(async (tx) => {
      await adjustWalletBalance(tx, wallet, plan.currency, -amount);

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount,
          type: 'INVESTMENT_DEPOSIT',
          status: 'SUCCESS',
          reference,
          description: `Subscribed to ${plan.name} (${plan.annualYieldRate}% APY)`,
        },
      });

      return tx.investmentPosition.create({
        data: {
          userId,
          planId: plan.id,
          principal: amount,
          accruedYield: 0,
          currency: plan.currency,
          status: 'ACTIVE',
          startedAt: now,
          maturesAt,
          lastAccruedAt: now,
          reference,
        },
        include: { plan: true },
      });
    });

    return position;
  },

  async getMyPositions(userId: string) {
    return prisma.investmentPosition.findMany({
      where: { userId },
      include: {
        plan: true,
        yieldPayouts: { orderBy: { payoutDate: 'desc' }, take: 10 },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async redeemPosition(userId: string, positionId: string) {
    const position = await prisma.investmentPosition.findUnique({
      where: { id: positionId },
      include: { plan: true },
    });

    if (!position || position.userId !== userId) {
      throw new AppError('Investment position not found', 404);
    }
    if (position.status === 'REDEEMED' || position.status === 'CANCELLED') {
      throw new AppError('Position has already been redeemed', 400);
    }

    const now = new Date();
    const isEarly = position.maturesAt ? now < position.maturesAt : false;
    const penaltyRate = isEarly ? position.plan.earlyWithdrawalPenaltyRate : 0;
    const penalty = Number(((position.accruedYield * penaltyRate) / 100).toFixed(2));
    const netYield = Math.max(0, Number((position.accruedYield - penalty).toFixed(2)));
    const totalPayout = Number((position.principal + netYield).toFixed(2));

    const wallet = await walletService.getWalletByUserId(userId);
    const reference = `REDEEM_${Date.now()}_${uuidv4().slice(0, 8)}`;

    const updated = await prisma.$transaction(async (tx) => {
      await adjustWalletBalance(tx, wallet, position.currency, totalPayout);

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: totalPayout,
          type: 'INVESTMENT_WITHDRAWAL',
          status: 'SUCCESS',
          reference,
          description: `Redeemed ${position.plan.name}${isEarly && penalty > 0 ? ` (Early penalty: ${penalty})` : ''}`,
        },
      });

      return tx.investmentPosition.update({
        where: { id: position.id },
        data: {
          status: 'REDEEMED',
          redeemedAt: now,
          accruedYield: netYield,
        },
        include: { plan: true },
      });
    });

    return { position: updated, totalPayout, penalty, isEarly };
  },

  async accrueDailyYield() {
    const activePositions: any[] = await prisma.investmentPosition.findMany({
      where: { status: 'ACTIVE' },
      include: { plan: true },
    });

    const now = new Date();
    let processed = 0;

    for (const pos of activePositions) {
      const dailyRate = pos.plan.annualYieldRate / 100 / 365;
      const dailyYield = Number((pos.principal * dailyRate).toFixed(4));
      if (dailyYield <= 0) continue;

      const isMatured = pos.maturesAt ? now >= pos.maturesAt : false;
      const ref = `YLD_${pos.id.slice(0, 8)}_${now.toISOString().slice(0, 10)}`;

      try {
        await prisma.$transaction(async (tx) => {
          await tx.yieldPayout.create({
            data: {
              positionId: pos.id,
              amount: dailyYield,
              currency: pos.currency,
              payoutDate: now,
              reference: ref,
            },
          });

          await tx.investmentPosition.update({
            where: { id: pos.id },
            data: {
              accruedYield: { increment: dailyYield },
              lastAccruedAt: now,
              status: isMatured ? 'MATURED' : 'ACTIVE',
            },
          });

          if (isMatured) {
            await tx.notification.create({
              data: {
                userId: pos.userId,
                type: 'INVESTMENT_MATURED',
                title: 'Investment Matured',
                message: `Your ${pos.plan.name} position has matured and is ready to redeem.`,
              },
            });
          }
        });
        processed += 1;
      } catch (err: any) {
        // Ignore duplicate daily accrual if job ran twice in the same day
        if (err?.code !== 'P2002') {
          logger.error({ positionId: pos.id, err: err.message }, 'Failed to accrue daily yield');
        }
      }
    }

    return { processed };
  },

  // =========================================================================
  // THIRD-PARTY BROKERAGE (ALPACA / MOCK ADAPTER)
  // =========================================================================

  async getOrCreateBrokerageAccount(userId: string) {
    const existing = await prisma.brokerageAccount.findUnique({
      where: { userId },
      include: {
        holdings: { orderBy: { marketValue: 'desc' } },
        orders: { orderBy: { createdAt: 'desc' }, take: 25 },
      },
    });
    if (existing) return existing;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User not found', 404);

    const provider = getBrokerageProvider();
    const remote = await provider.createOrGetAccount({
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    });

    return prisma.brokerageAccount.create({
      data: {
        userId,
        provider: provider.name,
        externalAccountId: remote.externalAccountId,
        status: remote.status,
        kycApproved: remote.kycApproved,
        cashBalanceUSD: 0,
      },
      include: {
        holdings: true,
        orders: true,
      },
    });
  },

  async fundBrokerageFromWallet(userId: string, amountUSD: number) {
    if (amountUSD <= 0) throw new AppError('Amount must be positive', 400);

    const wallet = await walletService.getWalletByUserId(userId);
    if (wallet.balanceUSD < amountUSD) {
      throw new AppError('Insufficient USD wallet balance. Swap or fund USD first.', 400);
    }

    const account = await this.getOrCreateBrokerageAccount(userId);
    const reference = `BRK_FUND_${Date.now()}_${uuidv4().slice(0, 8)}`;

    return prisma.$transaction(async (tx) => {
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { balanceUSD: { decrement: amountUSD } },
      });

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: amountUSD,
          type: 'INVESTMENT_DEPOSIT',
          status: 'SUCCESS',
          reference,
          description: `Transferred $${amountUSD.toFixed(2)} USD to Brokerage cash`,
        },
      });

      return tx.brokerageAccount.update({
        where: { id: account.id },
        data: { cashBalanceUSD: { increment: amountUSD } },
      });
    });
  },

  async withdrawBrokerageToWallet(userId: string, amountUSD: number) {
    if (amountUSD <= 0) throw new AppError('Amount must be positive', 400);

    const account = await this.getOrCreateBrokerageAccount(userId);
    if (account.cashBalanceUSD < amountUSD) {
      throw new AppError('Insufficient brokerage cash balance', 400);
    }

    const wallet = await walletService.getWalletByUserId(userId);
    const reference = `BRK_WD_${Date.now()}_${uuidv4().slice(0, 8)}`;

    return prisma.$transaction(async (tx) => {
      await tx.brokerageAccount.update({
        where: { id: account.id },
        data: { cashBalanceUSD: { decrement: amountUSD } },
      });

      await tx.wallet.update({
        where: { id: wallet.id },
        data: { balanceUSD: { increment: amountUSD } },
      });

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: amountUSD,
          type: 'INVESTMENT_WITHDRAWAL',
          status: 'SUCCESS',
          reference,
          description: `Withdrew $${amountUSD.toFixed(2)} USD from Brokerage cash`,
        },
      });

      return tx.brokerageAccount.findUnique({ where: { id: account.id } });
    });
  },

  async searchBrokerageAssets(query?: string) {
    const provider = getBrokerageProvider();
    return provider.searchAssets(query);
  },

  async getBrokerageQuote(symbol: string) {
    const provider = getBrokerageProvider();
    return provider.getQuote(symbol);
  },

  async placeBrokerageOrder(
    userId: string,
    input: {
      symbol: string;
      side: 'BUY' | 'SELL';
      orderType: 'MARKET' | 'LIMIT';
      quantity?: number;
      notionalUSD?: number;
      limitPrice?: number;
    }
  ) {
    const symbol = input.symbol.trim().toUpperCase();
    const account = await this.getOrCreateBrokerageAccount(userId);
    const provider = getBrokerageProvider();
    const quote = await provider.getQuote(symbol);
    const estPrice = input.orderType === 'LIMIT' && input.limitPrice ? input.limitPrice : quote.price;

    const estimatedCost = input.notionalUSD
      ? input.notionalUSD
      : Number(((input.quantity || 0) * estPrice).toFixed(2));

    if (estimatedCost <= 0) {
      throw new AppError('Provide either quantity or notionalUSD greater than 0', 400);
    }

    if (input.side === 'BUY' && account.cashBalanceUSD < estimatedCost) {
      throw new AppError(
        `Insufficient brokerage cash ($${account.cashBalanceUSD.toFixed(2)} available, $${estimatedCost.toFixed(2)} required)`,
        400
      );
    }

    let existingHolding: any = null;
    if (input.side === 'SELL') {
      existingHolding = await prisma.brokerageHolding.findUnique({
        where: { accountId_symbol: { accountId: account.id, symbol } },
      });
      const sellQty = input.quantity ?? Number((estimatedCost / estPrice).toFixed(6));
      if (!existingHolding || existingHolding.quantity < sellQty) {
        throw new AppError(`Insufficient ${symbol} shares to sell`, 400);
      }
    }

    const reference = `ORD_${Date.now()}_${uuidv4().slice(0, 8)}`;
    const providerRes = await provider.placeOrder({
      externalAccountId: account.externalAccountId,
      symbol,
      side: input.side,
      orderType: input.orderType,
      quantity: input.quantity,
      notionalUSD: input.notionalUSD,
      limitPrice: input.limitPrice,
      clientOrderId: reference,
    });

    const wallet = await walletService.getWalletByUserId(userId);

    const order = await prisma.$transaction(async (tx) => {
      const createdOrder = await tx.brokerageOrder.create({
        data: {
          accountId: account.id,
          externalOrderId: providerRes.externalOrderId,
          symbol,
          side: input.side,
          orderType: input.orderType,
          quantity: input.quantity ?? null,
          notionalUSD: input.notionalUSD ?? null,
          limitPrice: input.limitPrice ?? null,
          filledQty: providerRes.filledQty,
          filledAvgPrice: providerRes.filledAvgPrice ?? null,
          status: providerRes.status,
          reference,
        },
      });

      if (providerRes.status === 'FILLED' && providerRes.filledAvgPrice) {
        const fillCost = Number((providerRes.filledQty * providerRes.filledAvgPrice).toFixed(2));
        await this.applyFilledOrder(tx, account.id, wallet.id, userId, {
          symbol,
          side: input.side,
          filledQty: providerRes.filledQty,
          filledAvgPrice: providerRes.filledAvgPrice,
          fillCost,
          reference,
        });
      } else if (input.side === 'BUY') {
        // Reserve cash for pending BUY order
        await tx.brokerageAccount.update({
          where: { id: account.id },
          data: { cashBalanceUSD: { decrement: estimatedCost } },
        });
      }

      return createdOrder;
    });

    return order;
  },

  async applyFilledOrder(
    tx: any,
    accountId: string,
    walletId: string,
    userId: string,
    fill: {
      symbol: string;
      side: 'BUY' | 'SELL';
      filledQty: number;
      filledAvgPrice: number;
      fillCost: number;
      reference: string;
    }
  ) {
    const holding = await tx.brokerageHolding.findUnique({
      where: { accountId_symbol: { accountId, symbol: fill.symbol } },
    });

    if (fill.side === 'BUY') {
      await tx.brokerageAccount.update({
        where: { id: accountId },
        data: { cashBalanceUSD: { decrement: fill.fillCost } },
      });

      if (holding) {
        const newQty = Number((holding.quantity + fill.filledQty).toFixed(6));
        const totalCost = holding.quantity * holding.avgEntryPrice + fill.fillCost;
        const newAvg = Number((totalCost / newQty).toFixed(4));
        const marketValue = Number((newQty * fill.filledAvgPrice).toFixed(2));
        await tx.brokerageHolding.update({
          where: { id: holding.id },
          data: {
            quantity: newQty,
            avgEntryPrice: newAvg,
            currentPrice: fill.filledAvgPrice,
            marketValue,
            unrealizedPl: Number((marketValue - newQty * newAvg).toFixed(2)),
          },
        });
      } else {
        await tx.brokerageHolding.create({
          data: {
            accountId,
            symbol: fill.symbol,
            assetName: fill.symbol,
            assetClass: 'US_EQUITY',
            quantity: fill.filledQty,
            avgEntryPrice: fill.filledAvgPrice,
            currentPrice: fill.filledAvgPrice,
            marketValue: fill.fillCost,
            unrealizedPl: 0,
          },
        });
      }
    } else {
      await tx.brokerageAccount.update({
        where: { id: accountId },
        data: { cashBalanceUSD: { increment: fill.fillCost } },
      });

      if (holding) {
        const remainingQty = Number((holding.quantity - fill.filledQty).toFixed(6));
        if (remainingQty <= 0.000001) {
          await tx.brokerageHolding.delete({ where: { id: holding.id } });
        } else {
          const marketValue = Number((remainingQty * fill.filledAvgPrice).toFixed(2));
          await tx.brokerageHolding.update({
            where: { id: holding.id },
            data: {
              quantity: remainingQty,
              currentPrice: fill.filledAvgPrice,
              marketValue,
              unrealizedPl: Number((marketValue - remainingQty * holding.avgEntryPrice).toFixed(2)),
            },
          });
        }
      }
    }

    await tx.transaction.create({
      data: {
        walletId,
        amount: fill.fillCost,
        type: fill.side === 'BUY' ? 'BROKERAGE_BUY' : 'BROKERAGE_SELL',
        status: 'SUCCESS',
        reference: `${fill.reference}_FILL`,
        description: `${fill.side} ${fill.filledQty} ${fill.symbol} @ $${fill.filledAvgPrice.toFixed(2)}`,
      },
    });

    await tx.notification.create({
      data: {
        userId,
        type: 'BROKERAGE_ORDER_FILLED',
        title: `Order Filled: ${fill.symbol}`,
        message: `${fill.side} ${fill.filledQty} ${fill.symbol} filled at $${fill.filledAvgPrice.toFixed(2)}.`,
      },
    });
  },

  async cancelBrokerageOrder(userId: string, orderId: string) {
    const order = await prisma.brokerageOrder.findUnique({
      where: { id: orderId },
      include: { account: true },
    });

    if (!order || order.account.userId !== userId) {
      throw new AppError('Order not found', 404);
    }
    if (order.status !== 'PENDING' && order.status !== 'SUBMITTED') {
      throw new AppError(`Cannot cancel order with status ${order.status}`, 400);
    }

    if (order.externalOrderId) {
      const provider = getBrokerageProvider();
      await provider.cancelOrder(order.account.externalAccountId, order.externalOrderId);
    }

    return prisma.brokerageOrder.update({
      where: { id: order.id },
      data: { status: 'CANCELLED' },
    });
  },

  async getPortfolioSummary(userId: string) {
    const [positions, brokerageAccount]: [any[], any] = await Promise.all([
      this.getMyPositions(userId),
      this.getOrCreateBrokerageAccount(userId),
    ]);

    const fixedYieldTotals = positions
      .filter((p) => p.status === 'ACTIVE' || p.status === 'MATURED')
      .reduce(
        (acc, p) => {
          if (p.currency === 'NGN') {
            acc.ngnPrincipal += p.principal;
            acc.ngnYield += p.accruedYield;
          } else if (p.currency === 'USD') {
            acc.usdPrincipal += p.principal;
            acc.usdYield += p.accruedYield;
          }
          return acc;
        },
        { ngnPrincipal: 0, ngnYield: 0, usdPrincipal: 0, usdYield: 0 }
      );

    const brokerageHoldingsValue = (brokerageAccount.holdings || []).reduce(
      (sum: number, h: any) => sum + h.marketValue,
      0
    );
    const brokerageUnrealizedPl = (brokerageAccount.holdings || []).reduce(
      (sum: number, h: any) => sum + h.unrealizedPl,
      0
    );

    return {
      fixedYield: {
        ...fixedYieldTotals,
        activeCount: positions.filter((p) => p.status === 'ACTIVE' || p.status === 'MATURED').length,
        positions,
      },
      brokerage: {
        provider: brokerageAccount.provider,
        status: brokerageAccount.status,
        cashBalanceUSD: brokerageAccount.cashBalanceUSD,
        holdingsValueUSD: Number(brokerageHoldingsValue.toFixed(2)),
        totalValueUSD: Number((brokerageAccount.cashBalanceUSD + brokerageHoldingsValue).toFixed(2)),
        unrealizedPlUSD: Number(brokerageUnrealizedPl.toFixed(2)),
        holdings: brokerageAccount.holdings,
        recentOrders: brokerageAccount.orders,
      },
    };
  },
};
