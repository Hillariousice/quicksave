import { z } from 'zod';

export const subscribePlanSchema = z.object({
  body: z.object({
    planId: z.string().uuid('Invalid plan ID'),
    amount: z.number().positive('Amount must be positive'),
  }),
});

export const redeemPositionSchema = z.object({
  params: z.object({
    positionId: z.string().uuid('Invalid position ID'),
  }),
});

export const brokerageTransferSchema = z.object({
  body: z.object({
    amountUSD: z.number().positive('Amount in USD must be positive'),
  }),
});

export const placeOrderSchema = z.object({
  body: z
    .object({
      symbol: z.string().min(1).max(10),
      side: z.enum(['BUY', 'SELL']),
      orderType: z.enum(['MARKET', 'LIMIT']).default('MARKET'),
      quantity: z.number().positive().optional(),
      notionalUSD: z.number().positive().optional(),
      limitPrice: z.number().positive().optional(),
    })
    .refine((data) => Boolean(data.quantity || data.notionalUSD), {
      message: 'Either quantity or notionalUSD is required',
    })
    .refine((data) => data.orderType !== 'LIMIT' || Boolean(data.limitPrice), {
      message: 'limitPrice is required for LIMIT orders',
    }),
});
