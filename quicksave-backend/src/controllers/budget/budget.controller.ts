import { Request, Response } from 'express';
import { catchAsync } from '../../utils/catchAsync';
import { sendSuccess } from '../../utils/response';
import { budgetService } from '../../services/budget.service';

export const createSalaryPlan = catchAsync(async (req: Request, res: Response) => {
  const plan = await budgetService.createSalaryPlan(req.user.id, req.body);
  return sendSuccess(res, plan, 'Salary dispensing plan created', 201);
});

export const getMySalaryPlans = catchAsync(async (req: Request, res: Response) => {
  const plans = await budgetService.getMySalaryPlans(req.user.id);
  return sendSuccess(res, plans, 'Salary plans retrieved', 200);
});

export const updateSalaryPlan = catchAsync(async (req: Request, res: Response) => {
  const plan = await budgetService.updateSalaryPlan(
    req.user.id,
    String(req.params.planId),
    req.body
  );
  return sendSuccess(res, plan, 'Salary plan updated', 200);
});

export const logExpense = catchAsync(async (req: Request, res: Response) => {
  const expense = await budgetService.logExpense(
    req.user.id,
    String(req.params.planId),
    req.body
  );
  return sendSuccess(res, expense, 'Expense logged', 201);
});

export const emergencyWithdraw = catchAsync(async (req: Request, res: Response) => {
  const result = await budgetService.emergencyWithdraw(
    req.user.id,
    String(req.params.planId),
    req.body
  );
  return sendSuccess(res, result, 'Emergency withdrawal processed', 200);
});

export const dispenseNow = catchAsync(async (req: Request, res: Response) => {
  const plans = await budgetService.getMySalaryPlans(req.user.id);
  const owned = plans.find((p) => p.id === String(req.params.planId));
  if (!owned) {
    return res.status(404).json({ success: false, message: 'Salary plan not found' });
  }
  const result = await budgetService.dispensePlan(owned.id);
  return sendSuccess(res, result, 'Salary disbursement processed', 200);
});

export const getAdminSalaryOverview = catchAsync(async (_req: Request, res: Response) => {
  const overview = await budgetService.getAdminOverview();
  return sendSuccess(res, overview, 'Salary & budgeting overview retrieved', 200);
});
