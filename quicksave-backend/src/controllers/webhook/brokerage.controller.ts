import crypto from 'crypto';
import { Request, Response } from 'express';
import prisma from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { investmentService } from '../../services/investment.service';
import { walletService } from '../../services/wallet.service';

export const brokerageWebhook = async (req: Request, res: Response) => {
  try {
    if (env.ALPACA_WEBHOOK_SECRET) {
      const signature = req.headers['x-alpaca-signature'] as string | undefined;
      const expected = crypto
        .createHmac('sha256', env.ALPACA_WEBHOOK_SECRET)
        .update(JSON.stringify(req.body))
        .digest('hex');

      if (!signature || signature !== expected) {
        return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
      }
    }

    const { event, order } = req.body || {};
    if (!order?.id) {
      return res.status(200).json({ received: true });
    }

    const localOrder = await prisma.brokerageOrder.findFirst({
      where: { externalOrderId: order.id },
      include: { account: true },
    });

    if (!localOrder) {
      return res.status(200).json({ received: true });
    }

    if (event === 'fill' && localOrder.status !== 'FILLED') {
      const filledQty = Number(order.filled_qty || localOrder.quantity || 0);
      const filledAvgPrice = Number(order.filled_avg_price || 0);
      const fillCost = Number((filledQty * filledAvgPrice).toFixed(2));
      const wallet = await walletService.getWalletByUserId(localOrder.account.userId);

      await prisma.$transaction(async (tx) => {
        await tx.brokerageOrder.update({
          where: { id: localOrder.id },
          data: {
            status: 'FILLED',
            filledQty,
            filledAvgPrice,
          },
        });

        if (filledAvgPrice > 0 && filledQty > 0) {
          await investmentService.applyFilledOrder(
            tx,
            localOrder.accountId,
            wallet.id,
            localOrder.account.userId,
            {
              symbol: localOrder.symbol,
              side: localOrder.side,
              filledQty,
              filledAvgPrice,
              fillCost,
              reference: localOrder.reference,
            }
          );
        }
      });
    } else if (event === 'canceled' || event === 'rejected') {
      await prisma.brokerageOrder.update({
        where: { id: localOrder.id },
        data: { status: event === 'canceled' ? 'CANCELLED' : 'REJECTED' },
      });
    }

    return res.status(200).json({ received: true });
  } catch (error: any) {
    logger.error({ err: error.message }, 'Brokerage webhook error');
    return res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
};
