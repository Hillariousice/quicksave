import { Request, Response } from 'express';
import { catchAsync } from '../../utils/catchAsync';
import { sendSuccess } from '../../utils/response';
import { protectionService } from '../../services/protection.service';

export const getGroupProtection = catchAsync(async (req: Request, res: Response) => {
  const data = await protectionService.getGroupExposureMath(String(req.params.id));
  return sendSuccess(res, data, 'Group protection & exposure math retrieved', 200);
});

export const depositGroupCollateral = catchAsync(async (req: Request, res: Response) => {
  const result = await protectionService.depositCollateral(req.user.id, String(req.params.id));
  return sendSuccess(res, result, 'Collateral deposit processed', 200);
});

export const bidForEarlySlot = catchAsync(async (req: Request, res: Response) => {
  const { targetPosition, discountRate } = req.body;
  const result = await protectionService.submitSlotBid(
    req.user.id,
    String(req.params.id),
    Number(targetPosition),
    Number(discountRate)
  );
  return sendSuccess(res, result, 'Early slot bid accepted', 200);
});

export const triggerAutoCollect = catchAsync(async (req: Request, res: Response) => {
  const result = await protectionService.autoCollectCycleContributions(String(req.params.id));
  return sendSuccess(res, result, 'Cycle auto-collection complete', 200);
});

export const clearMemberArrears = catchAsync(async (req: Request, res: Response) => {
  const result = await protectionService.clearArrears(req.user.id, String(req.params.id));
  return sendSuccess(res, result, 'Arrears cleared and suspension lifted', 200);
});
