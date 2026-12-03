import { z } from 'zod';

export const createSalaryPlanSchema = z.object({
  body: z.object({
    title: z.string().min(2).max(80).default('Monthly Salary Plan'),
    monthlySalary: z.number().positive('Monthly salary must be greater than 0'),
    currency: z.enum(['NGN', 'USD', 'USDT']).default('NGN'),
    dispenseFrequency: z.enum(['DAILY', 'WEEKLY']).default('DAILY'),
    dispensePercentage: z.number().positive().max(100).optional(),
    dailyExpenditureLimit: z.number().nonnegative().default(0),
    allowedWithdrawalDays: z
      .array(z.number().int().min(0).max(6))
      .min(1, 'Select at least one allowed withdrawal day')
      .default([1, 5]),
    categories: z
      .array(
        z.object({
          name: z.string().min(1).max(50),
          percentage: z.number().positive().max(100),
        })
      )
      .default([]),
  }),
});

export const logExpenseSchema = z.object({
  params: z.object({
    planId: z.string().uuid(),
  }),
  body: z.object({
    categoryId: z.string().uuid().optional(),
    amount: z.number().positive('Expense amount must be positive'),
    description: z.string().max(160).optional(),
  }),
});

export const emergencyWithdrawSchema = z.object({
  params: z.object({
    planId: z.string().uuid(),
  }),
  body: z.object({
    amount: z.number().positive('Withdrawal amount must be positive'),
    reason: z.string().min(5, 'Please provide a valid emergency reason').max(300),
  }),
});

export const updateSalaryPlanSchema = z.object({
  params: z.object({
    planId: z.string().uuid(),
  }),
  body: z.object({
    status: z.enum(['ACTIVE', 'PAUSED']).optional(),
    dispenseFrequency: z.enum(['DAILY', 'WEEKLY']).optional(),
    dispensePercentage: z.number().positive().max(100).optional(),
    dailyExpenditureLimit: z.number().nonnegative().optional(),
    allowedWithdrawalDays: z.array(z.number().int().min(0).max(6)).min(1).optional(),
  }),
});
