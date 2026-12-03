import { Currency } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../config/database';
import { logger } from '../config/logger';
import { AppError } from '../utils/AppError';
import { walletService } from './wallet.service';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getAvailableBalance(wallet: any, currency: Currency): number {
  if (currency === 'NGN') {
    return wallet.balanceNGN > 0 ? wallet.balanceNGN : wallet.balance;
  }
  if (currency === 'USD') return Number(wallet.balanceUSD || 0);
  if (currency === 'USDT') return Number(wallet.balanceUSDT || 0);
  return Number(wallet.balance || 0);
}

async function adjustWalletBalance(tx: any, wallet: any, currency: Currency, delta: number) {
  if (currency === 'NGN') {
    const useLegacy = wallet.balanceNGN === 0 && wallet.balance > 0;
    return tx.wallet.update({
      where: { id: wallet.id },
      data: useLegacy
        ? { balance: { increment: delta } }
        : { balanceNGN: { increment: delta }, balance: { increment: delta } },
    });
  }
  const field = currency === 'USD' ? 'balanceUSD' : currency === 'USDT' ? 'balanceUSDT' : 'balance';
  return tx.wallet.update({
    where: { id: wallet.id },
    data: { [field]: { increment: delta } },
  });
}

function getNextDispenseDate(from: Date, frequency: 'DAILY' | 'WEEKLY'): Date {
  const days = frequency === 'WEEKLY' ? 7 : 1;
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
}

export const budgetService = {
  async createSalaryPlan(
    userId: string,
    input: {
      title: string;
      monthlySalary: number;
      currency: Currency;
      dispenseFrequency: 'DAILY' | 'WEEKLY';
      dispensePercentage?: number;
      dailyExpenditureLimit: number;
      allowedWithdrawalDays: number[];
      categories: { name: string; percentage: number }[];
    }
  ) {
    const totalCategoryPct = input.categories.reduce((sum, c) => sum + c.percentage, 0);
    if (totalCategoryPct > 100) {
      throw new AppError('Total budget category percentages cannot exceed 100%', 400);
    }

    // Calculate dispensePercentage from dailyExpenditureLimit + frequency if not explicitly set
    let dispensePercentage = input.dispensePercentage;
    if (!dispensePercentage) {
      if (input.dailyExpenditureLimit > 0) {
        const cycleSpend =
          input.dispenseFrequency === 'WEEKLY'
            ? input.dailyExpenditureLimit * 7
            : input.dailyExpenditureLimit;
        dispensePercentage = Number(((cycleSpend / input.monthlySalary) * 100).toFixed(2));
      } else {
        // Default: spread remaining budget evenly over ~30 days or ~4 weeks
        dispensePercentage = input.dispenseFrequency === 'WEEKLY' ? 25 : 3.33;
      }
    }

    dispensePercentage = Math.min(100, Math.max(0.5, dispensePercentage));

    const wallet = await walletService.getWalletByUserId(userId);
    const available = getAvailableBalance(wallet, input.currency);
    if (available < input.monthlySalary) {
      throw new AppError(`Insufficient ${input.currency} wallet balance to lock monthly salary`, 400);
    }

    const now = new Date();
    const nextDispenseAt = getNextDispenseDate(now, input.dispenseFrequency);
    const reference = `SAL_${Date.now()}_${uuidv4().slice(0, 8)}`;

    const plan = await prisma.$transaction(async (tx) => {
      await adjustWalletBalance(tx, wallet, input.currency, -input.monthlySalary);

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: input.monthlySalary,
          type: 'SALARY_LOCK',
          status: 'SUCCESS',
          reference,
          description: `Locked monthly salary (${input.dispenseFrequency} ${dispensePercentage}% dispense)`,
        },
      });

      return tx.salaryPlan.create({
        data: {
          userId,
          title: input.title,
          monthlySalary: input.monthlySalary,
          remainingBalance: input.monthlySalary,
          currency: input.currency,
          dispenseFrequency: input.dispenseFrequency,
          dispensePercentage,
          dailyExpenditureLimit: input.dailyExpenditureLimit,
          allowedWithdrawalDays: Array.from(new Set(input.allowedWithdrawalDays)).sort(),
          emergencyOnly: true,
          status: 'ACTIVE',
          nextDispenseAt,
          reference,
          categories: {
            create: input.categories.map((c) => ({
              name: c.name,
              percentage: c.percentage,
              allocatedAmount: Number(((input.monthlySalary * c.percentage) / 100).toFixed(2)),
            })),
          },
        },
        include: {
          categories: true,
          disbursements: { orderBy: { dispensedAt: 'desc' }, take: 10 },
          expenses: { orderBy: { spentAt: 'desc' }, take: 10 },
        },
      });
    });

    return plan;
  },

  async getMySalaryPlans(userId: string) {
    return prisma.salaryPlan.findMany({
      where: { userId },
      include: {
        categories: true,
        disbursements: { orderBy: { dispensedAt: 'desc' }, take: 10 },
        expenses: { orderBy: { spentAt: 'desc' }, take: 15 },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async updateSalaryPlan(
    userId: string,
    planId: string,
    updates: {
      status?: 'ACTIVE' | 'PAUSED';
      dispenseFrequency?: 'DAILY' | 'WEEKLY';
      dispensePercentage?: number;
      dailyExpenditureLimit?: number;
      allowedWithdrawalDays?: number[];
    }
  ) {
    const plan = await prisma.salaryPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.userId !== userId) {
      throw new AppError('Salary plan not found', 404);
    }
    if (plan.status === 'COMPLETED' || plan.status === 'CANCELLED') {
      throw new AppError('Cannot update a completed or cancelled salary plan', 400);
    }

    return prisma.salaryPlan.update({
      where: { id: planId },
      data: {
        ...(updates.status && { status: updates.status }),
        ...(updates.dispenseFrequency && { dispenseFrequency: updates.dispenseFrequency }),
        ...(updates.dispensePercentage && { dispensePercentage: updates.dispensePercentage }),
        ...(updates.dailyExpenditureLimit !== undefined && {
          dailyExpenditureLimit: updates.dailyExpenditureLimit,
        }),
        ...(updates.allowedWithdrawalDays && {
          allowedWithdrawalDays: Array.from(new Set(updates.allowedWithdrawalDays)).sort(),
        }),
      },
      include: { categories: true },
    });
  },

  async logExpense(
    userId: string,
    planId: string,
    input: { categoryId?: string; amount: number; description?: string }
  ) {
    const plan = await prisma.salaryPlan.findUnique({
      where: { id: planId },
      include: { categories: true },
    });
    if (!plan || plan.userId !== userId) {
      throw new AppError('Salary plan not found', 404);
    }

    let category: any = null;
    if (input.categoryId) {
      category = plan.categories.find((c) => c.id === input.categoryId);
      if (!category) throw new AppError('Budget category not found in this plan', 404);
    }

    return prisma.$transaction(async (tx) => {
      const expense = await tx.expenseLog.create({
        data: {
          salaryPlanId: plan.id,
          categoryId: category?.id ?? null,
          amount: input.amount,
          description: input.description,
        },
      });

      if (category) {
        const updatedCat = await tx.budgetCategory.update({
          where: { id: category.id },
          data: { spentAmount: { increment: input.amount } },
        });

        if (updatedCat.spentAmount >= updatedCat.allocatedAmount * 0.9) {
          await tx.notification.create({
            data: {
              userId,
              type: 'BUDGET_ALERT',
              title: `Budget Alert: ${updatedCat.name}`,
              message: `You have spent ${plan.currency} ${updatedCat.spentAmount.toLocaleString()} of your ${plan.currency} ${updatedCat.allocatedAmount.toLocaleString()} ${updatedCat.name} budget.`,
            },
          });
        }
      }

      return expense;
    });
  },

  async emergencyWithdraw(
    userId: string,
    planId: string,
    input: { amount: number; reason: string }
  ) {
    const plan = await prisma.salaryPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.userId !== userId) {
      throw new AppError('Salary plan not found', 404);
    }
    if (plan.status !== 'ACTIVE' && plan.status !== 'PAUSED') {
      throw new AppError('Salary plan is no longer active', 400);
    }

    const todayDay = new Date().getDay();
    if (plan.allowedWithdrawalDays.length > 0 && !plan.allowedWithdrawalDays.includes(todayDay)) {
      const allowedNames = plan.allowedWithdrawalDays.map((d) => DAY_NAMES[d]).join(', ');
      throw new AppError(
        `Emergency withdrawals for this plan are only permitted on: ${allowedNames}`,
        400
      );
    }

    if (input.amount > plan.remainingBalance) {
      throw new AppError(
        `Requested amount exceeds remaining salary balance (${plan.currency} ${plan.remainingBalance.toLocaleString()})`,
        400
      );
    }

    const wallet = await walletService.getWalletByUserId(userId);
    const reference = `SAL_EMG_${Date.now()}_${uuidv4().slice(0, 8)}`;
    const newRemaining = Number((plan.remainingBalance - input.amount).toFixed(2));

    return prisma.$transaction(async (tx) => {
      await adjustWalletBalance(tx, wallet, plan.currency, input.amount);

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: input.amount,
          type: 'SALARY_EMERGENCY_WITHDRAWAL',
          status: 'SUCCESS',
          reference,
          description: `Emergency salary withdrawal: ${input.reason}`,
        },
      });

      const disbursement = await tx.salaryDisbursement.create({
        data: {
          salaryPlanId: plan.id,
          amount: input.amount,
          currency: plan.currency,
          type: 'EMERGENCY',
          reason: input.reason,
          reference,
        },
      });

      const updatedPlan = await tx.salaryPlan.update({
        where: { id: plan.id },
        data: {
          remainingBalance: newRemaining,
          status: newRemaining <= 0 ? 'COMPLETED' : plan.status,
        },
      });

      return { plan: updatedPlan, disbursement };
    });
  },

  async dispensePlan(planId: string) {
    const plan = await prisma.salaryPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.status !== 'ACTIVE' || plan.remainingBalance <= 0) {
      return null;
    }

    const rawCycleAmount = Number(((plan.monthlySalary * plan.dispensePercentage) / 100).toFixed(2));
    const amount = Math.min(rawCycleAmount, plan.remainingBalance);
    if (amount <= 0) return null;

    const wallet = await walletService.getWalletByUserId(plan.userId);
    const now = new Date();
    const newRemaining = Number((plan.remainingBalance - amount).toFixed(2));
    const nextDispenseAt = getNextDispenseDate(
      now,
      plan.dispenseFrequency === 'WEEKLY' ? 'WEEKLY' : 'DAILY'
    );
    const reference = `SAL_DISP_${Date.now()}_${uuidv4().slice(0, 8)}`;

    return prisma.$transaction(async (tx) => {
      await adjustWalletBalance(tx, wallet, plan.currency, amount);

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount,
          type: 'SALARY_DISPENSE',
          status: 'SUCCESS',
          reference,
          description: `${plan.dispenseFrequency} salary disbursement (${plan.title})`,
        },
      });

      const disbursement = await tx.salaryDisbursement.create({
        data: {
          salaryPlanId: plan.id,
          amount,
          currency: plan.currency,
          type: 'SCHEDULED',
          reason: `Scheduled ${plan.dispenseFrequency} payout`,
          reference,
          dispensedAt: now,
        },
      });

      await tx.salaryPlan.update({
        where: { id: plan.id },
        data: {
          remainingBalance: newRemaining,
          lastDispensedAt: now,
          nextDispenseAt,
          status: newRemaining <= 0 ? 'COMPLETED' : 'ACTIVE',
        },
      });

      await tx.notification.create({
        data: {
          userId: plan.userId,
          type: 'SALARY_DISPENSED',
          title: 'Salary Disbursed',
          message: `${plan.currency} ${amount.toLocaleString()} from "${plan.title}" has been credited to your wallet.`,
        },
      });

      return disbursement;
    });
  },

  async processDueSalaryDisbursements() {
    const now = new Date();
    const duePlans = await prisma.salaryPlan.findMany({
      where: {
        status: 'ACTIVE',
        remainingBalance: { gt: 0 },
        nextDispenseAt: { lte: now },
      },
    });

    let processed = 0;
    for (const plan of duePlans) {
      try {
        const res = await this.dispensePlan(plan.id);
        if (res) processed += 1;
      } catch (err: any) {
        logger.error({ planId: plan.id, err: err.message }, 'Scheduled salary dispense failed');
      }
    }

    return { processed };
  },

  async getAdminOverview() {
    const [plans, recentDisbursements, totals] = await Promise.all([
      prisma.salaryPlan.findMany({
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
          _count: { select: { categories: true, disbursements: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.salaryDisbursement.findMany({
        include: {
          salaryPlan: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
        },
        orderBy: { dispensedAt: 'desc' },
        take: 20,
      }),
      prisma.salaryPlan.aggregate({
        where: { status: 'ACTIVE' },
        _sum: { remainingBalance: true, monthlySalary: true },
        _count: { id: true },
      }),
    ]);

    const emergencyCount = recentDisbursements.filter((d) => d.type === 'EMERGENCY').length;

    return {
      stats: {
        activePlans: totals._count.id || 0,
        totalLockedPool: Number(totals._sum.remainingBalance || 0),
        totalMonthlyCommitted: Number(totals._sum.monthlySalary || 0),
        emergencyWithdrawals: emergencyCount,
      },
      plans,
      recentDisbursements,
    };
  },
};
