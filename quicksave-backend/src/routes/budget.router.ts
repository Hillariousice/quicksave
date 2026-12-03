import { Router } from 'express';
import { requireAuth, requireAdmin } from '../middleware/auth';
import { requireKycTier1 } from '../middleware/requireKycTier1';
import { validate } from '../middleware/validate';
import {
  createSalaryPlanSchema,
  emergencyWithdrawSchema,
  logExpenseSchema,
  updateSalaryPlanSchema,
} from '../modules/budget/budget.schema';
import {
  createSalaryPlan,
  dispenseNow,
  emergencyWithdraw,
  getAdminSalaryOverview,
  getMySalaryPlans,
  logExpense,
  updateSalaryPlan,
} from '../controllers/budget/budget.controller';

const router = Router();

router.use(requireAuth);

router.get('/salary-plans', getMySalaryPlans);
router.post('/salary-plans', requireKycTier1, validate(createSalaryPlanSchema), createSalaryPlan);
router.patch('/salary-plans/:planId', validate(updateSalaryPlanSchema), updateSalaryPlan);
router.post('/salary-plans/:planId/expenses', validate(logExpenseSchema), logExpense);
router.post(
  '/salary-plans/:planId/emergency-withdraw',
  requireKycTier1,
  validate(emergencyWithdrawSchema),
  emergencyWithdraw
);
router.post('/salary-plans/:planId/dispense-now', requireKycTier1, dispenseNow);

router.get('/admin/overview', requireAdmin, getAdminSalaryOverview);

export default router;
