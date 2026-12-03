import prisma from '../config/database';
import { logger } from '../config/logger';
import { groupService } from './group.service';
import { protectionService } from './protection.service';
import { getIo } from '../config/socket';
import { sendPushNotification } from '../utils/pushNotification';

export const payoutService = {
  async processNextPayout(groupId: string) {
    logger.info({ groupId }, 'Starting protected payout processing...');

    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: { wallet: true, members: true, rotationSlots: true },
    });

    if (!group || !group.wallet) throw new Error('Group or Group Vault not found');

    const nextSlot = (await prisma.rotationSlot.findFirst({
      where: { groupId, status: 'PENDING' },
      orderBy: { position: 'asc' },
      include: { user: { include: { wallet: true } } },
    })) as any;

    if (!nextSlot) throw new Error('No pending rotation slots found for this group');
    if (!nextSlot.user.wallet) throw new Error('Recipient does not have a valid wallet');

    const recipientUserId = nextSlot.userId;
    const recipientWalletId = nextSlot.user.wallet.id;
    const recipientMember = group.members.find((m) => m.userId === recipientUserId);

    // Layer 6: Suspend defaulters — block payout if recipient is suspended or in arrears
    if (recipientMember?.isSuspended || (recipientMember?.missedCount || 0) > 0) {
      throw new Error(
        `Payout blocked: ${nextSlot.user.firstName} has missed contributions and must clear arrears first.`
      );
    }

    // Layer 3: Verify recipient KYC tier & slot eligibility
    await protectionService.validateKycAndSlotEligibility(recipientUserId, groupId, nextSlot.position);

    // Layer 1: Verify pot is fully funded (never advance money)
    const expectedPot = group.contributionAmount * group.members.length;
    if (group.wallet.balance < expectedPot) {
      throw new Error(
        `Payout blocked: pot is not fully funded. Expected ₦${expectedPot}, found ₦${group.wallet.balance}`
      );
    }

    // Idempotency guard so retries never double-pay the same slot
    const idempotencyKey = `payout:slot:${nextSlot.id}`;
    const alreadyPaid = await prisma.rotationSlot.findUnique({ where: { idempotencyKey } });
    if (alreadyPaid) {
      logger.warn({ groupId, slotId: nextSlot.id }, 'Duplicate payout attempt prevented by idempotencyKey');
      return { success: true, recipient: nextSlot.user.firstName, amount: alreadyPaid.releasedAmount };
    }

    // Layer 7: Apply early-slot bid discount (discount goes to Guarantee Reserve)
    const bidDiscount = Number(((expectedPot * (nextSlot.bidDiscountRate || 0)) / 100).toFixed(2));
    const netAfterBid = Number((expectedPot - bidDiscount).toFixed(2));

    // Layer 5: Hold back part of early payouts (first half of rotation)
    const totalSlots = group.rotationSlots.length || group.members.length;
    const isEarlySlot = nextSlot.position <= Math.ceil(totalSlots / 2);
    const holdbackAmount = isEarlySlot
      ? Number((netAfterBid * group.earlyHoldbackRate).toFixed(2))
      : 0;
    const releasedAmount = Number((netAfterBid - holdbackAmount).toFixed(2));

    const reference = `PAYOUT_${Date.now()}_${groupId.substring(0, 5)}`;

    await prisma.$transaction(async (tx: any) => {
      await tx.wallet.update({
        where: { id: group.wallet!.id },
        data: { balance: { decrement: expectedPot } },
      });

      await tx.transaction.create({
        data: {
          walletId: group.wallet!.id,
          amount: expectedPot,
          type: 'PAYOUT',
          status: 'SUCCESS',
          reference: `${reference}_GROUP_DEBIT`,
          description: `Cycle #${nextSlot.position} payout for ${nextSlot.user.firstName}`,
        },
      });

      await tx.wallet.update({
        where: { id: recipientWalletId },
        data: { balance: { increment: releasedAmount } },
      });

      await tx.transaction.create({
        data: {
          walletId: recipientWalletId,
          amount: releasedAmount,
          type: 'PAYOUT',
          status: 'SUCCESS',
          reference: `${reference}_USER_CREDIT`,
          description: `Ajo payout (${group.name})${holdbackAmount > 0 ? ` — ₦${holdbackAmount.toLocaleString()} held back until cycle end` : ''}`,
        },
      });

      if (holdbackAmount > 0 && recipientMember) {
        await tx.groupMember.update({
          where: { id: recipientMember.id },
          data: { holdbackBalance: { increment: holdbackAmount } },
        });
        await tx.transaction.create({
          data: {
            walletId: group.wallet!.id,
            amount: holdbackAmount,
            type: 'HOLDBACK_RESERVE',
            status: 'SUCCESS',
            reference: `${reference}_HOLDBACK`,
            description: `Early-slot holdback for ${nextSlot.user.firstName}`,
          },
        });
      }

      if (bidDiscount > 0) {
        await tx.group.update({
          where: { id: groupId },
          data: { reserveBalance: { increment: bidDiscount } },
        });
        await tx.guaranteeReserve.upsert({
          where: { id: 'GLOBAL' },
          update: { balance: { increment: bidDiscount }, totalFundedFromBids: { increment: bidDiscount } },
          create: { id: 'GLOBAL', balance: bidDiscount, totalFundedFromBids: bidDiscount },
        });
        await tx.transaction.create({
          data: {
            walletId: group.wallet!.id,
            amount: bidDiscount,
            type: 'RESERVE_CONTRIBUTION',
            status: 'SUCCESS',
            reference: `${reference}_BID_RESERVE`,
            description: `Slot bid discount (${nextSlot.bidDiscountRate}%) added to reserve`,
          },
        });
      }

      await tx.rotationSlot.update({
        where: { id: nextSlot.id },
        data: {
          status: 'PAID',
          holdbackAmount,
          releasedAmount,
          idempotencyKey,
        },
      });

      const remainingPending = await tx.rotationSlot.count({
        where: { groupId, status: 'PENDING' },
      });
      if (remainingPending === 0) {
        const allMembers = await tx.groupMember.findMany({
          where: { groupId },
          include: { user: { include: { wallet: true } } },
        });
        for (const m of allMembers) {
          const refundTotal = Number((m.collateralLocked + m.holdbackBalance).toFixed(2));
          if (refundTotal > 0 && m.user?.wallet && !m.isSuspended) {
            await tx.wallet.update({
              where: { id: m.user.wallet.id },
              data: { balance: { increment: refundTotal } },
            });
            await tx.groupMember.update({
              where: { id: m.id },
              data: { collateralLocked: 0, holdbackBalance: 0 },
            });
            await tx.transaction.create({
              data: {
                walletId: m.user.wallet.id,
                amount: refundTotal,
                type: 'HOLDBACK_RELEASE',
                status: 'SUCCESS',
                reference: `${reference}_RELEASE_${m.userId.slice(0, 6)}`,
                description: `Cycle completed: released collateral & holdback for ${group.name}`,
              },
            });
          }
        }
      }
    });

    const message = `🎉 ${nextSlot.user.firstName} received ₦${releasedAmount.toLocaleString()}${holdbackAmount > 0 ? ` (₦${holdbackAmount.toLocaleString()} held back for security)` : ''}!`;
    await groupService.logAndBroadcast(groupId, 'PAYOUT_SENT', message);
    await protectionService.broadcastGroupHealth(groupId);

    const io = getIo();
    io.to(`user_${recipientUserId}`).emit('walletUpdated');
    io.to(`user_${recipientUserId}`).emit('payoutReceived', {
      amount: releasedAmount,
      holdbackAmount,
      groupName: group.name,
    });

    await sendPushNotification(
      nextSlot.user.pushToken,
      'Payout Received! 🎉',
      `₦${releasedAmount.toLocaleString()} from ${group.name} was credited to your wallet.`,
      { type: 'PAYOUT', groupId, amount: releasedAmount, reference }
    );

    logger.info({ groupId, recipientUserId, releasedAmount, holdbackAmount }, 'Protected payout complete');
    return { success: true, recipient: nextSlot.user.firstName, amount: releasedAmount, holdbackAmount };
  },
};
