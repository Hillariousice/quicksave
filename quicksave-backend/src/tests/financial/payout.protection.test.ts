import { describe, it, expect, beforeEach } from '@jest/globals';
import prisma from '../../config/database';
import { payoutService } from '../../services/payout.service';
import { protectionService } from '../../services/protection.service';

describe('Protected Payout & Anti-Default Engine', () => {
  async function seedTwoMemberGroup(options?: {
    vaultBalance?: number;
    member1Kyc?: 'TIER_0' | 'TIER_1' | 'TIER_2';
    member1Suspended?: boolean;
    member1Missed?: number;
  }) {
    const u1 = await prisma.user.create({
      data: {
        email: `u1_${Date.now()}@ajo.test`,
        phone: `0801${Math.floor(1000000 + Math.random() * 9000000)}`,
        firstName: 'Ada',
        lastName: 'Okafor',
        passwordHash: 'hash',
        isVerified: true,
        kycTier: options?.member1Kyc ?? 'TIER_2',
        wallet: { create: { balance: 200000 } },
      },
      include: { wallet: true },
    });

    const u2 = await prisma.user.create({
      data: {
        email: `u2_${Date.now()}@ajo.test`,
        phone: `0802${Math.floor(1000000 + Math.random() * 9000000)}`,
        firstName: 'Tunde',
        lastName: 'Bakare',
        passwordHash: 'hash',
        isVerified: true,
        kycTier: 'TIER_2',
        wallet: { create: { balance: 200000 } },
      },
      include: { wallet: true },
    });

    const group = await prisma.group.create({
      data: {
        name: 'Protected Circle',
        contributionAmount: 50000,
        frequency: 'MONTHLY',
        maxCapacity: 2,
        status: 'ACTIVE',
        inviteCode: `PROT_${Date.now()}`,
        creatorId: u1.id,
        earlyHoldbackRate: 0.4,
        collateralRequired: true,
        wallet: { create: { balance: options?.vaultBalance ?? 100000 } },
        members: {
          create: [
            {
              userId: u1.id,
              role: 'ADMIN',
              status: 'ACTIVE',
              isSuspended: options?.member1Suspended ?? false,
              missedCount: options?.member1Missed ?? 0,
            },
            { userId: u2.id, role: 'MEMBER', status: 'ACTIVE' },
          ],
        },
        rotationSlots: {
          create: [
            { userId: u1.id, position: 1, expectedPayoutDate: new Date(), status: 'PENDING' },
            { userId: u2.id, position: 2, expectedPayoutDate: new Date(), status: 'PENDING' },
          ],
        },
      },
      include: { wallet: true, members: true, rotationSlots: true },
    });

    return { u1, u2, group };
  }

  beforeEach(() => {
    // DB cleanup handled by src/tests/setup.ts
  });

  it('Layer 1: blocks payout when group vault is not fully funded', async () => {
    const { group } = await seedTwoMemberGroup({ vaultBalance: 50000 });
    await expect(payoutService.processNextPayout(group.id)).rejects.toThrow(
      /not fully funded/i
    );
  });

  it('Layer 3: blocks early-slot payout for TIER_1 users', async () => {
    const { group } = await seedTwoMemberGroup({ member1Kyc: 'TIER_1', vaultBalance: 100000 });
    await expect(payoutService.processNextPayout(group.id)).rejects.toThrow(/Tier 2/i);
  });

  it('Layer 6: blocks payout if recipient is suspended or in arrears, and allows after clearArrears', async () => {
    const { u1, group } = await seedTwoMemberGroup({
      member1Suspended: true,
      member1Missed: 1,
      vaultBalance: 100000,
    });

    await expect(payoutService.processNextPayout(group.id)).rejects.toThrow(/missed contributions/i);

    const cleared = await protectionService.clearArrears(u1.id, group.id);
    expect(cleared.cleared).toBe(true);
    expect(cleared.paidAmount).toBe(52500); // 50,000 + 5% late fee

    const res = await payoutService.processNextPayout(group.id);
    expect(res.success).toBe(true);
  });

  it('Layer 4 & 5: locks collateral, holds back 40% on early slot, and releases on final slot', async () => {
    const { u1, u2, group } = await seedTwoMemberGroup({ vaultBalance: 100000 });

    const col1 = await protectionService.depositCollateral(u1.id, group.id);
    expect(col1.collateralLocked).toBe(50000);

    // First payout: pot is 100,000 -> 40% (40,000) held back, 60,000 released
    const firstPayout = await payoutService.processNextPayout(group.id);
    expect(firstPayout.amount).toBe(60000);
    expect(firstPayout.holdbackAmount).toBe(40000);

    // Refill vault for cycle 2
    await prisma.wallet.update({
      where: { id: group.wallet!.id },
      data: { balance: 100000 },
    });

    // Final payout: slot 2 gets 100,000 AND u1 gets collateral (50,000) + holdback (40,000) released
    const secondPayout = await payoutService.processNextPayout(group.id);
    expect(secondPayout.amount).toBe(100000);
    expect(secondPayout.holdbackAmount).toBe(0);

    const u1Member = await prisma.groupMember.findUnique({
      where: { userId_groupId: { userId: u1.id, groupId: group.id } },
    });
    expect(u1Member?.collateralLocked).toBe(0);
    expect(u1Member?.holdbackBalance).toBe(0);

    const u2Wallet = await prisma.wallet.findUnique({ where: { id: u2.wallet!.id } });
    expect(u2Wallet?.balance).toBe(300000);
  });

  it('Layer 7 & Exposure Math: accepts early-slot bid and computes coverage metrics', async () => {
    const { u2, group } = await seedTwoMemberGroup({ vaultBalance: 100000 });

    const bid = await protectionService.submitSlotBid(u2.id, group.id, 1, 10);
    expect(bid.position).toBe(1);
    expect(bid.bidDiscountRate).toBe(10);

    const math = await protectionService.getGroupExposureMath(group.id);
    expect(math.potSize).toBe(100000);
    expect(math.exposureMath.remainingLiability).toBe(50000);
    expect(math.exposureMath.coverageRatioPercent).toBe(100);
  });
});
