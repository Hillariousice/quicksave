import { v4 as uuidv4 } from 'uuid';
import prisma from '../config/database';
import { getIo } from '../config/socket';
import { logger } from '../config/logger';
import { AppError } from '../utils/AppError';
import { walletService } from './wallet.service';

const TIER_1_MAX_POT = 250000;

export const protectionService = {
  /**
   * Layer 3: KYC & Slot Eligibility Check.
   * TIER_0 cannot participate; TIER_1 is capped on pot size and blocked from early slots (1..2).
   */
  async validateKycAndSlotEligibility(userId: string, groupId: string, targetPosition?: number) {
    const [user, group] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.group.findUnique({ where: { id: groupId } }),
    ]);

    if (!user || !group) throw new AppError('User or group not found', 404);

    if (user.kycTier === 'TIER_0') {
      throw new AppError('Complete BVN verification (KYC Tier 1) before joining or receiving payouts', 403);
    }

    const potSize = group.contributionAmount * group.maxCapacity;
    if (user.kycTier === 'TIER_1' && potSize > TIER_1_MAX_POT) {
      throw new AppError(
        `KYC Tier 1 accounts are limited to pots up to ₦${TIER_1_MAX_POT.toLocaleString()}. Upgrade to Tier 2.`,
        403
      );
    }

    if (user.kycTier === 'TIER_1' && targetPosition !== undefined && targetPosition <= 2) {
      throw new AppError('Early rotation slots (1–2) require KYC Tier 2 verification', 403);
    }

    return { user, group, potSize };
  },

  /**
   * Layer 4: Upfront Collateral Deposit (1x contributionAmount).
   */
  async depositCollateral(userId: string, groupId: string) {
    const [member, group, wallet] = await Promise.all([
      prisma.groupMember.findUnique({ where: { userId_groupId: { userId, groupId } } }),
      prisma.group.findUnique({ where: { id: groupId }, include: { wallet: true } }),
      walletService.getWalletByUserId(userId),
    ]);

    if (!member || !group || !group.wallet) {
      throw new AppError('Group membership or vault not found', 404);
    }

    const required = group.contributionAmount;
    if (member.collateralLocked >= required) {
      return { alreadyFunded: true, collateralLocked: member.collateralLocked };
    }

    const needed = Number((required - member.collateralLocked).toFixed(2));
    if (wallet.balance < needed) {
      throw new AppError(`Insufficient wallet balance. Need ₦${needed.toLocaleString()} for collateral.`, 400);
    }

    const reference = `COL_${Date.now()}_${uuidv4().slice(0, 8)}`;

    const updated = await prisma.$transaction(async (tx: any) => {
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { balance: { decrement: needed } },
      });

      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: needed,
          type: 'COLLATERAL_DEPOSIT',
          status: 'SUCCESS',
          reference: `${reference}_DEBIT`,
          description: `Upfront collateral deposit for ${group.name}`,
        },
      });

      await tx.wallet.update({
        where: { id: group.wallet!.id },
        data: { balance: { increment: needed } },
      });

      return tx.groupMember.update({
        where: { id: member.id },
        data: { collateralLocked: { increment: needed } },
      });
    });

    await this.broadcastGroupHealth(groupId);
    return { alreadyFunded: false, collateralLocked: updated.collateralLocked };
  },

  /**
   * Layer 7: Early Slot Bidding.
   * Member offers a discount % on their payout in exchange for an early slot; discount feeds GuaranteeReserve.
   */
  async submitSlotBid(userId: string, groupId: string, targetPosition: number, discountRate: number) {
    if (discountRate < 1 || discountRate > 20) {
      throw new AppError('Bid discount rate must be between 1% and 20%', 400);
    }

    await this.validateKycAndSlotEligibility(userId, groupId, targetPosition);

    const [mySlot, targetSlot] = await Promise.all([
      prisma.rotationSlot.findUnique({ where: { groupId_userId: { groupId, userId } } }),
      prisma.rotationSlot.findUnique({ where: { groupId_position: { groupId, position: targetPosition } } }),
    ]);

    if (!mySlot || !targetSlot) {
      throw new AppError('Rotation slots have not been generated yet', 404);
    }
    if (mySlot.status !== 'PENDING' || targetSlot.status !== 'PENDING') {
      throw new AppError('Only pending rotation slots can be swapped via bidding', 400);
    }
    if (targetPosition >= mySlot.position) {
      throw new AppError('Target slot must be earlier than your current position', 400);
    }
    if (discountRate <= targetSlot.bidDiscountRate) {
      throw new AppError(`Bid must exceed current slot bid (${targetSlot.bidDiscountRate}%)`, 400);
    }

    const oldPos = mySlot.position;
    await prisma.$transaction(async (tx: any) => {
      // Temporarily move targetSlot to -1 to satisfy unique (groupId, position)
      await tx.rotationSlot.update({ where: { id: targetSlot.id }, data: { position: -1 } });
      await tx.rotationSlot.update({
        where: { id: mySlot.id },
        data: { position: targetPosition, bidDiscountRate: discountRate },
      });
      await tx.rotationSlot.update({ where: { id: targetSlot.id }, data: { position: oldPos } });
    });

    await this.broadcastGroupHealth(groupId);
    return { position: targetPosition, bidDiscountRate: discountRate };
  },

  /**
   * Layer 2 + Layer 6 + Layer 8: Automated Cycle Collection.
   * Pulls contributions from members with autoDebitMandate; on failure marks MISSED,
   * suspends member, seizes collateral or covers gap from Reserve so pot stays whole.
   */
  async autoCollectCycleContributions(groupId: string) {
    const group: any = await prisma.group.findUnique({
      where: { id: groupId },
      include: {
        wallet: true,
        members: { where: { status: 'ACTIVE' }, include: { user: { include: { wallet: true } } } },
      },
    });

    if (!group || !group.wallet) throw new AppError('Group or vault not found', 404);

    let collected = 0;
    let missed = 0;
    let coveredByReserve = 0;

    for (const member of group.members as any[]) {
      const userWallet = member.user?.wallet;
      const amount = group.contributionAmount;
      const ref = `AUTO_${group.cycleCount}_${member.userId.slice(0, 6)}_${Date.now()}`;

      if (member.autoDebitMandate && userWallet && userWallet.balance >= amount) {
        await prisma.$transaction(async (tx: any) => {
          await tx.wallet.update({
            where: { id: userWallet.id },
            data: { balance: { decrement: amount } },
          });
          await tx.wallet.update({
            where: { id: group.wallet!.id },
            data: { balance: { increment: amount } },
          });
          await tx.transaction.create({
            data: {
              walletId: userWallet.id,
              amount,
              type: 'CONTRIBUTION',
              status: 'SUCCESS',
              reference: ref,
              description: `Auto-debit contribution for ${group.name}`,
            },
          });
          await tx.contribution.create({
            data: {
              userId: member.userId,
              groupId,
              amount,
              currency: group.currency,
              status: 'CONFIRMED',
              paidAt: new Date(),
            },
          });
          await tx.groupMember.update({
            where: { id: member.id },
            data: { trustScore: { increment: 1 } },
          });
        });
        collected += 1;
      } else {
        // Default handling: suspend member, seize collateral first, then cover remainder from Reserve
        missed += 1;
        await prisma.$transaction(async (tx: any) => {
          let gap = amount;
          let seized = 0;

          if (member.collateralLocked > 0) {
            seized = Math.min(member.collateralLocked, gap);
            gap = Number((gap - seized).toFixed(2));
            await tx.groupMember.update({
              where: { id: member.id },
              data: { collateralLocked: { decrement: seized } },
            });
            await tx.transaction.create({
              data: {
                walletId: group.wallet!.id,
                amount: seized,
                type: 'COLLATERAL_SEIZE',
                status: 'SUCCESS',
                reference: `${ref}_SEIZE`,
                description: `Seized collateral for missed contribution by ${member.user.firstName}`,
              },
            });
          }

          let covered = false;
          if (gap > 0) {
            const globalReserve = await tx.guaranteeReserve.upsert({
              where: { id: 'GLOBAL' },
              update: {},
              create: { id: 'GLOBAL' },
            });
            if (group.reserveBalance >= gap) {
              await tx.group.update({
                where: { id: groupId },
                data: { reserveBalance: { decrement: gap } },
              });
              await tx.wallet.update({
                where: { id: group.wallet!.id },
                data: { balance: { increment: gap } },
              });
              covered = true;
            } else if (globalReserve.balance >= gap) {
              await tx.guaranteeReserve.update({
                where: { id: 'GLOBAL' },
                data: { balance: { decrement: gap }, totalClaimsPaid: { increment: gap } },
              });
              await tx.wallet.update({
                where: { id: group.wallet!.id },
                data: { balance: { increment: gap } },
              });
              covered = true;
            }
          } else {
            covered = true;
          }

          if (covered) coveredByReserve += 1;

          await tx.contribution.create({
            data: {
              userId: member.userId,
              groupId,
              amount,
              currency: group.currency,
              status: covered ? 'COVERED' : 'MISSED',
            },
          });

          await tx.groupMember.update({
            where: { id: member.id },
            data: {
              isSuspended: true,
              missedCount: { increment: 1 },
              trustScore: Math.max(10, member.trustScore - 20),
            },
          });
        });
      }
    }

    await this.broadcastGroupHealth(groupId);
    return { collected, missed, coveredByReserve };
  },

  /**
   * Layer 6: Defaulter clears arrears + late fee to lift suspension.
   */
  async clearArrears(userId: string, groupId: string) {
    const [member, group, wallet] = await Promise.all([
      prisma.groupMember.findUnique({ where: { userId_groupId: { userId, groupId } } }),
      prisma.group.findUnique({ where: { id: groupId }, include: { wallet: true } }),
      walletService.getWalletByUserId(userId),
    ]);

    if (!member || !group || !group.wallet) throw new AppError('Membership not found', 404);
    if (!member.isSuspended && member.missedCount === 0) {
      return { cleared: true, paidAmount: 0 };
    }

    const arrearsPrincipal = member.missedCount * group.contributionAmount;
    const lateFee = Number((arrearsPrincipal * group.lateFeeRate).toFixed(2));
    const totalDue = Number((arrearsPrincipal + lateFee).toFixed(2));

    if (wallet.balance < totalDue) {
      throw new AppError(`Need ₦${totalDue.toLocaleString()} (principal + late fee) to clear arrears`, 400);
    }

    const ref = `ARR_${Date.now()}_${uuidv4().slice(0, 8)}`;

    await prisma.$transaction(async (tx: any) => {
      await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { decrement: totalDue } } });
      await tx.wallet.update({
        where: { id: group.wallet!.id },
        data: { balance: { increment: arrearsPrincipal } },
      });
      await tx.group.update({
        where: { id: groupId },
        data: { reserveBalance: { increment: lateFee } },
      });
      await tx.guaranteeReserve.upsert({
        where: { id: 'GLOBAL' },
        update: { balance: { increment: lateFee }, totalFundedFromFees: { increment: lateFee } },
        create: { id: 'GLOBAL', balance: lateFee, totalFundedFromFees: lateFee },
      });
      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          amount: totalDue,
          type: 'LATE_FEE',
          status: 'SUCCESS',
          reference: ref,
          description: `Cleared ${member.missedCount} missed cycle(s) + late fee for ${group.name}`,
        },
      });
      await tx.groupMember.update({
        where: { id: member.id },
        data: { isSuspended: false, missedCount: 0, trustScore: Math.min(100, member.trustScore + 10) },
      });
    });

    await this.broadcastGroupHealth(groupId);
    return { cleared: true, paidAmount: totalDue, lateFee };
  },

  /**
   * Computes exact exposure math & live group health metrics.
   */
  async getGroupExposureMath(groupId: string) {
    const group: any = await prisma.group.findUnique({
      where: { id: groupId },
      include: {
        wallet: true,
        members: { include: { user: { select: { id: true, firstName: true, lastName: true, kycTier: true } } } },
        rotationSlots: { orderBy: { position: 'asc' } },
      },
    });

    if (!group) throw new AppError('Group not found', 404);

    const activeCount = group.members.length || group.maxCapacity;
    const potSize = group.contributionAmount * activeCount;
    const totalCollateralHeld = group.members.reduce((s: number, m: any) => s + m.collateralLocked, 0);
    const totalHoldbackHeld = group.members.reduce((s: number, m: any) => s + m.holdbackBalance, 0);
    const suspendedCount = group.members.filter((m: any) => m.isSuspended).length;
    const avgTrustScore =
      group.members.length > 0
        ? Math.round(group.members.reduce((s: number, m: any) => s + m.trustScore, 0) / group.members.length)
        : 100;

    // Early-recipient worst-case exposure (1st slot pays 1 contribution, receives pot)
    const firstSlotPaid = group.contributionAmount;
    const remainingLiability = Math.max(0, potSize - firstSlotPaid);
    const firstSlotHoldback = Number((potSize * group.earlyHoldbackRate).toFixed(2));
    const firstSlotCollateral = group.collateralRequired ? group.contributionAmount : 0;
    const securedAmount = Math.min(remainingLiability, firstSlotCollateral + firstSlotHoldback);
    const unsecuredExposure = Math.max(0, remainingLiability - securedAmount);

    const globalReserve = await prisma.guaranteeReserve.findUnique({ where: { id: 'GLOBAL' } });

    return {
      groupId: group.id,
      groupName: group.name,
      potSize,
      vaultBalance: group.wallet?.balance || 0,
      groupReserveBalance: group.reserveBalance,
      globalReserveBalance: globalReserve?.balance || 0,
      exposureMath: {
        firstRecipientPaid: firstSlotPaid,
        remainingLiability,
        collateralDeposit: firstSlotCollateral,
        earlyPayoutHoldback: firstSlotHoldback,
        securedAmount,
        unsecuredExposure,
        coverageRatioPercent:
          remainingLiability > 0 ? Math.round((securedAmount / remainingLiability) * 100) : 100,
      },
      totals: {
        totalCollateralHeld,
        totalHoldbackHeld,
        suspendedMembers: suspendedCount,
        groupHealthScore: Math.max(0, avgTrustScore - suspendedCount * 10),
      },
      members: group.members.map((m: any) => ({
        userId: m.userId,
        name: `${m.user.firstName} ${m.user.lastName}`,
        kycTier: m.user.kycTier,
        trustScore: m.trustScore,
        collateralLocked: m.collateralLocked,
        holdbackBalance: m.holdbackBalance,
        isSuspended: m.isSuspended,
        missedCount: m.missedCount,
      })),
    };
  },

  async broadcastGroupHealth(groupId: string) {
    try {
      const health = await this.getGroupExposureMath(groupId);
      const io = getIo();
      io.to(groupId).emit('groupHealthUpdated', health);
    } catch (err: any) {
      logger.warn({ groupId, err: err.message }, 'Socket broadcast for group health skipped');
    }
  },
};
