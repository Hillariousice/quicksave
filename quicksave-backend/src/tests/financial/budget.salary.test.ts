import { describe, it, expect } from '@jest/globals';
import prisma from '../../config/database';
import { budgetService } from '../../services/budget.service';

describe('Budgeting & Salary Dispensing Engine', () => {
  async function createFundedUser(balance = 300000) {
    return prisma.user.create({
      data: {
        email: `sal_${Date.now()}_${Math.random()}@ajo.test`,
        phone: `0803${Math.floor(1000000 + Math.random() * 9000000)}`,
        firstName: 'Chidi',
        lastName: 'Eze',
        passwordHash: 'hash',
        isVerified: true,
        kycTier: 'TIER_2',
        wallet: { create: { balance, balanceNGN: balance } },
      },
      include: { wallet: true },
    });
  }

  it('locks monthly salary, computes dispensePercentage from daily expenditure, and creates budget categories', async () => {
    const user = await createFundedUser(300000);

    const plan = await budgetService.createSalaryPlan(user.id, {
      title: 'December Salary',
      monthlySalary: 200000,
      currency: 'NGN',
      dispenseFrequency: 'DAILY',
      dailyExpenditureLimit: 5000,
      allowedWithdrawalDays: [new Date().getDay()],
      categories: [
        { name: 'Food', percentage: 40 },
        { name: 'Transport', percentage: 20 },
      ],
    });

    expect(plan.remainingBalance).toBe(200000);
    expect(plan.dispensePercentage).toBe(2.5); // 5,000 / 200,000 = 2.5%
    expect(plan.categories.length).toBe(2);

    const wallet = await prisma.wallet.findUnique({ where: { id: user.wallet!.id } });
    expect(wallet?.balance).toBe(100000);
  });

  it('logs expenses against categories and fires BUDGET_ALERT at 90%+', async () => {
    const user = await createFundedUser(200000);
    const plan = await budgetService.createSalaryPlan(user.id, {
      title: 'Test Salary',
      monthlySalary: 100000,
      currency: 'NGN',
      dispenseFrequency: 'WEEKLY',
      dailyExpenditureLimit: 2000,
      allowedWithdrawalDays: [new Date().getDay()],
      categories: [{ name: 'Food', percentage: 50 }],
    });

    const foodCat = plan.categories[0];
    await budgetService.logExpense(user.id, plan.id, {
      categoryId: foodCat.id,
      amount: 46000,
      description: 'Monthly groceries',
    });

    const alerts = await prisma.notification.findMany({
      where: { userId: user.id, type: 'BUDGET_ALERT' },
    });
    expect(alerts.length).toBe(1);
  });

  it('enforces allowedWithdrawalDays for emergency withdrawals and dispenses scheduled payouts', async () => {
    const user = await createFundedUser(200000);
    const today = new Date().getDay();
    const otherDay = (today + 1) % 7;

    const blockedPlan = await budgetService.createSalaryPlan(user.id, {
      title: 'Restricted Salary',
      monthlySalary: 100000,
      currency: 'NGN',
      dispenseFrequency: 'DAILY',
      dailyExpenditureLimit: 5000,
      allowedWithdrawalDays: [otherDay],
      categories: [],
    });

    await expect(
      budgetService.emergencyWithdraw(user.id, blockedPlan.id, {
        amount: 10000,
        reason: 'Medical emergency',
      })
    ).rejects.toThrow(/only permitted on/i);

    const allowedPlan = await budgetService.createSalaryPlan(user.id, {
      title: 'Flexible Emergency Days',
      monthlySalary: 50000,
      currency: 'NGN',
      dispenseFrequency: 'WEEKLY',
      dispensePercentage: 20,
      dailyExpenditureLimit: 0,
      allowedWithdrawalDays: [today],
      categories: [],
    });

    const emg = await budgetService.emergencyWithdraw(user.id, allowedPlan.id, {
      amount: 10000,
      reason: 'Urgent car repair',
    });
    expect(emg.plan.remainingBalance).toBe(40000);

    const disp = await budgetService.dispensePlan(allowedPlan.id);
    expect(disp?.amount).toBe(10000); // 20% of 50,000
  });
});
