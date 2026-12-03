import { api } from './client';

export interface BudgetCategory {
  id: string;
  name: string;
  percentage: number;
  allocatedAmount: number;
  spentAmount: number;
}

export interface SalaryDisbursement {
  id: string;
  amount: number;
  currency: string;
  type: 'SCHEDULED' | 'EMERGENCY';
  reason: string | null;
  dispensedAt: string;
}

export interface SalaryPlan {
  id: string;
  title: string;
  monthlySalary: number;
  remainingBalance: number;
  currency: 'NGN' | 'USD' | 'USDT';
  dispenseFrequency: 'DAILY' | 'WEEKLY';
  dispensePercentage: number;
  dailyExpenditureLimit: number;
  allowedWithdrawalDays: number[];
  emergencyOnly: boolean;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
  nextDispenseAt: string;
  lastDispensedAt: string | null;
  categories: BudgetCategory[];
  disbursements: SalaryDisbursement[];
}

export const budgetApi = {
  getMyPlans: () => api.get<{ data: SalaryPlan[] }>('/budget/salary-plans'),
  createPlan: (payload: {
    title: string;
    monthlySalary: number;
    currency: 'NGN' | 'USD' | 'USDT';
    dispenseFrequency: 'DAILY' | 'WEEKLY';
    dispensePercentage?: number;
    dailyExpenditureLimit: number;
    allowedWithdrawalDays: number[];
    categories: { name: string; percentage: number }[];
  }) => api.post('/budget/salary-plans', payload),
  logExpense: (
    planId: string,
    payload: { categoryId?: string; amount: number; description?: string }
  ) => api.post(`/budget/salary-plans/${planId}/expenses`, payload),
  emergencyWithdraw: (planId: string, payload: { amount: number; reason: string }) =>
    api.post(`/budget/salary-plans/${planId}/emergency-withdraw`, payload),
  dispenseNow: (planId: string) =>
    api.post(`/budget/salary-plans/${planId}/dispense-now`),
};
