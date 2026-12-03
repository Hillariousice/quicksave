import { Request, Response } from 'express';
import prisma from '../../config/database';
import { catchAsync } from '../../utils/catchAsync';
import { sendSuccess } from '../../utils/response';
import { timeAgoTwo } from '../../utils/time';
import { AppError } from '../../utils/AppError';
import bcrypt from 'bcryptjs';

export const getDashboardStats = catchAsync(async (req: Request, res: Response) => {
  const { range } = req.query; // '7', '30', '90', '365'

  const parsedDays = range ? parseInt(String(range), 10) : 30;
  const days = Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 30;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const [
    newGroups,
    newUsers,
    totalGroups,
    totalUsers,
    activeInvestments,
    openTickets,
    walletAgg,
    investmentAgg,
    payoutAgg,
    rangeTransactions,
    recentTransactions,
    recentGroupsRaw,
    recentMembersRaw,
  ] = await Promise.all([
    prisma.group.count({ where: { createdAt: { gte: startDate } } }),
    prisma.user.count({ where: { createdAt: { gte: startDate } } }),
    prisma.group.count(),
    prisma.user.count(),
    prisma.investmentPosition.count({ where: { status: { in: ['ACTIVE', 'MATURED'] } } }),
    prisma.supportTicket.count({ where: { status: 'OPEN' } }),
    prisma.wallet.aggregate({ _sum: { balance: true } }),
    prisma.investmentPosition.aggregate({
      where: { status: { in: ['ACTIVE', 'MATURED'] } },
      _sum: { principal: true },
    }),
    prisma.transaction.aggregate({
      where: { type: 'PAYOUT', status: 'SUCCESS' },
      _sum: { amount: true },
    }),
    prisma.transaction.findMany({
      where: { createdAt: { gte: startDate }, status: 'SUCCESS' },
      select: { amount: true, type: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.transaction.findMany({
      where: { createdAt: { gte: startDate } },
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { wallet: { include: { user: true } } },
    }),
    prisma.group.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { members: true } } },
    }),
    prisma.user.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const totalWalletBalance = Number(
    (walletAgg._sum as { balance?: unknown } | undefined)?.balance ?? 0,
  );
  const totalInvestmentPrincipal = Number(
    (investmentAgg._sum as { principal?: unknown } | undefined)?.principal ?? 0,
  );
  const totalPlatformSavings = totalWalletBalance + totalInvestmentPrincipal;

  // Bucket transactions into 4 periods across the selected date range
  const bucketCount = 4;
  const bucketMs = Math.max(1, days * 24 * 60 * 60 * 1000) / bucketCount;
  const buckets = Array.from({ length: bucketCount }, (_, i) => ({
    name: days <= 7 ? `DAY ${i * 2 + 1}` : `WEEK ${i + 1}`,
    contributions: 0,
    payouts: 0,
  }));

  for (const tx of rangeTransactions) {
    const elapsed = tx.createdAt.getTime() - startDate.getTime();
    const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor(elapsed / bucketMs)));
    if (tx.type === 'CONTRIBUTION' || tx.type === 'FUNDING' || tx.type === 'INVESTMENT_DEPOSIT') {
      buckets[idx].contributions += Number(tx.amount);
    } else if (tx.type === 'PAYOUT' || tx.type === 'WITHDRAWAL') {
      buckets[idx].payouts += Number(tx.amount);
    }
  }

  const dashboardData = {
    stats: {
      totalGroups,
      totalUsers,
      newGroupsInRange: newGroups,
      newUsersInRange: newUsers,
      totalPlatformSavings,
      activeInvestments,
      openTickets,
      totalPayouts: Number(
        (payoutAgg._sum as { amount?: unknown } | undefined)?.amount ?? 0,
      ),
    },
    chartData: buckets,
    recentGroups: recentGroupsRaw.map((g: any) => ({
      id: g.id,
      name: g.name,
      initial: g.name.charAt(0).toUpperCase(),
      sub: `${g._count?.members || 0}/${g.maxCapacity} members • ${g.frequency}`,
      time: timeAgoTwo(g.createdAt),
    })),
    recentMembers: recentMembersRaw.map((u: any) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`,
      email: u.email,
      initial: `${u.firstName?.charAt(0) || ''}${u.lastName?.charAt(0) || ''}`.toUpperCase(),
      sub: `${u.email} • ${u.kycTier}`,
      time: timeAgoTwo(u.createdAt),
    })),
    recentTransactions: recentTransactions.map((tx: any) => ({
      id: tx.id,
      member: tx.wallet?.user ? `${tx.wallet.user.firstName} ${tx.wallet.user.lastName}` : 'System',
      email: tx.wallet?.user?.email || '',
      type: tx.type,
      amount: `₦${Number(tx.amount).toLocaleString()}`,
      date: tx.createdAt.toISOString().split('T')[0],
      status: tx.status,
    })),
  };

  return sendSuccess(res, dashboardData, 'Dashboard stats retrieved', 200);
});

export const getAllGroupsAdmin = catchAsync(async (req: Request, res: Response) => {
  const groups = await prisma.group.findMany({
    include: { _count: { select: { members: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const formattedGroups = groups.map((g: any) => ({
    id: g.id,
    name: g.name,
    initial: g.name.charAt(0).toUpperCase(),
    members: `${g._count?.members} / ${g.maxCapacity}`,
    totalAmount: g.contributionAmount * g.maxCapacity,
    frequency: g.frequency.charAt(0) + g.frequency.slice(1).toLowerCase(),
    status: g.status,
    nextPayout: g.nextPayoutDate ? g.nextPayoutDate.toISOString().split('T')[0] : '--',
  }));

  return sendSuccess(res, formattedGroups, 'Groups directory retrieved', 200);
});

export const getGroupAnalyticsAdmin = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;

  const group = await prisma.group.findUnique({
    where: { id },
    include: {
      members: { include: { user: { select: { firstName: true, lastName: true, avatar: true } } } },
      rotationSlots: {
        orderBy: { position: 'asc' },
        include: { user: { select: { firstName: true, lastName: true } } },
      },
      contributions: true,
      wallet: true,
    },
  });

  if (!group) {
    throw new AppError('Group not found', 404);
  }

  const intervalDays = group.frequency === 'DAILY' ? 1 : group.frequency === 'WEEKLY' ? 7 : 30;
  const computedEndDate = group.startDate
    ? new Date(group.startDate.getTime() + intervalDays * group.maxCapacity * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0]
    : 'N/A';

  const contributionsByUser = new Map<string, boolean[]>();
  for (const c of (group as any).contributions || []) {
    const arr = contributionsByUser.get(c.userId) || [];
    arr.push(c.status === 'CONFIRMED');
    contributionsByUser.set(c.userId, arr);
  }

  const analytics = {
    id: group.id,
    name: group.name,
    status: group.status,
    meta: {
      startDate: group.startDate ? group.startDate.toISOString().split('T')[0] : 'N/A',
      endDate: computedEndDate,
      frequency: group.frequency,
      members: (group as any).members?.length,
    },
    stats: {
      totalPool: group.contributionAmount * group.maxCapacity,
      cycleAmount: group.contributionAmount,
      nextPayout: group.nextPayoutDate ? group.nextPayoutDate.toISOString().split('T')[0] : 'N/A',
    },
    rotation: (group as any).rotationSlots.map((slot: any) => ({
      pos: slot.position,
      name: `${slot.user.firstName} ${slot.user.lastName.charAt(0)}.`,
      status: slot.status,
    })),
    matrix: (group as any).members.map((m: any) => {
      const userCycles = contributionsByUser.get(m.userId) || [];
      return {
        name: `${m.user.firstName} ${m.user.lastName.charAt(0)}.`,
        cycles: userCycles.length > 0 ? userCycles.slice(-5) : [],
      };
    }),
  };

  return sendSuccess(res, analytics, 'Group analytics retrieved', 200);
});

export const getAllMembersAdmin = catchAsync(async (req: Request, res: Response) => {
  const { status, tier, q, startDate, endDate } = req.query;

  const where: any = {
    ...(status && status !== 'All Statuses' && { status: String(status) }),
    ...(tier && tier !== 'All Tiers' && { tier: String(tier) }),
    ...(q && {
      OR: [
        { firstName: { contains: String(q), mode: 'insensitive' as any } },
        { email: { contains: String(q), mode: 'insensitive' as any } },
      ],
    }),
    ...((startDate || endDate) && {
      createdAt: {
        ...(startDate && { gte: new Date(startDate as string) }),
        ...(endDate && { lte: new Date(endDate as string) }),
      },
    }),
  };

  const users = await prisma.user.findMany({
    where,
    include: {
      wallet: true,
      contributions: { select: { status: true } },
      _count: { select: { contributions: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const formattedUsers = users.map((u: any) => {
    const total = u.contributions?.length || 0;
    const confirmed = u.contributions?.filter((c: any) => c.status === 'CONFIRMED').length || 0;
    return {
      id: u.id,
      name: `${u.firstName} ${u.lastName}`,
      email: u.email,
      avatar: u.avatar || `https://ui-avatars.com/api/?name=${u.firstName}`,
      status: u.status,
      tier: (u._count?.contributions || 0) > 10 ? 'ELITE' : 'STANDARD',
      totalTransactions: u._count.contributions,
      balance: u.wallet?.balance || 0,
      reliabilityScore: total > 0 ? Math.round((confirmed / total) * 100) : 100,
    };
  });

  const stats = {
    totalMembers: users.length,
    verifiedStatus: users.filter((u) => u.isVerified).length,
    activeNow: users.filter((u) => u.status === 'ACTIVE').length,
    avgBalance:
      users.reduce((acc, u: any) => acc + (u.wallet?.balance || 0), 0) / (users.length || 1),
  };

  return sendSuccess(res, { members: formattedUsers, stats }, 'Members directory retrieved', 200);
});

export const getMemberDetailsAdmin = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      wallet: { include: { transactions: { take: 3, orderBy: { createdAt: 'desc' } } } },
      memberships: { include: { group: true } },
      _count: { select: { contributions: true } },
    },
  });

  if (!user) throw new AppError('User not found', 404);
  const u = user as any;

  const memberData = {
    id: u.id,
    name: `${u.firstName} ${u.lastName}`,
    email: u.email,
    phone: u.phone,
    avatar: u.avatar || `https://i.pravatar.cc/150?u=${user.id}`,
    tier: u._count.contributions > 10 ? 'Premium Pro Member' : 'Standard Member',
    location: 'Lagos, Nigeria',
    joinedDate: new Date(u.createdAt).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
    totalSaved: u.wallet?.balance || 0,
    activeGroups: u.memberships.length,
    reliabilityScore: u._count.contributions > 10 ? 98 : 75,
    recentActivity:
      u.wallet?.transactions.map((tx: any) => ({
        id: tx.id,
        title:
          tx.type === 'CONTRIBUTION'
            ? 'Group Deposit'
            : tx.type === 'PAYOUT'
              ? 'Payout Received'
              : 'Wallet Funded',
        amount:
          tx.type === 'WITHDRAWAL' || tx.type === 'CONTRIBUTION'
            ? `-₦${tx.amount}`
            : `+₦${tx.amount}`,
        date: timeAgoTwo(tx.createdAt),
        isPositive: tx.type !== 'WITHDRAWAL' && tx.type !== 'CONTRIBUTION',
      })) || [],
  };

  return sendSuccess(res, memberData, 'Member details retrieved', 200);
});

export const createMemberAdmin = catchAsync(async (req: Request, res: Response) => {
  const { firstName, lastName, email, phone, password } = req.body ?? {};
  if (!firstName || !lastName || !email || !phone || !password) {
    throw new AppError('All fields are required', 400);
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: {
      firstName,
      lastName,
      email: normalizedEmail,
      phone,
      passwordHash,
      isVerified: true,
      wallet: { create: {} },
    },
  });

  const { passwordHash: _, pin: __, ...safeUser } = user as any;
  return sendSuccess(res, safeUser, 'Member created', 201);
});

export const promoteMemberToAdmin = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new AppError('User not found', 404);

  if (user.systemRole === 'ADMIN' || user.systemRole === 'SUPER_ADMIN') {
    throw new AppError('User already has administrative privileges', 400);
  }

  const updatedUser = await prisma.user.update({
    where: { id },
    data: { systemRole: 'ADMIN' },
  });

  const { passwordHash: _, pin: __, ...safeUser } = updatedUser as any;
  return sendSuccess(res, safeUser, `${user.firstName} is now an Admin`, 200);
});

export const addMemberToGroupAdmin = catchAsync(async (req: Request, res: Response) => {
  const groupId = req.params.id as string;
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

  if (!email) throw new AppError('Email is required', 400);

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new AppError('User with this email not found on the platform', 404);

  const existing = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: user.id, groupId } },
  });
  if (existing) throw new AppError('User is already a member of this group', 400);

  const group = await prisma.group.findUnique({
    where: { id: groupId },
    include: { _count: { select: { members: true } } },
  });
  if (!group) throw new AppError('Group not found', 404);
  if (group._count.members >= group.maxCapacity) {
    throw new AppError('Group is at maximum capacity', 400);
  }

  const newMember = await prisma.groupMember.create({
    data: {
      userId: user.id,
      groupId,
      role: 'MEMBER',
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });

  return sendSuccess(res, newMember, 'Member added successfully', 201);
});

export const updateGroupAdmin = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const { name, status } = req.body;

  const updatedGroup = await prisma.group.update({
    where: { id },
    data: {
      ...(name && { name }),
      ...(status && { status }),
    },
  });

  return sendSuccess(res, updatedGroup, 'Group updated successfully', 200);
});

export const getAdminTransactions = catchAsync(async (req: Request, res: Response) => {
  const transactions = await prisma.transaction.findMany({
    include: { wallet: { include: { user: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  const formattedTx = transactions.map((tx: any) => ({
    id: tx.id,
    reference: tx.reference,
    user: tx.wallet?.user ? `${tx.wallet.user.firstName} ${tx.wallet.user.lastName}` : 'System',
    email: tx.wallet?.user?.email || 'N/A',
    avatar: tx.wallet?.user?.avatar || `https://i.pravatar.cc/150?u=${tx.wallet?.userId}`,
    type: tx.type,
    amount: tx.amount,
    date: tx.createdAt.toISOString(),
    status: tx.status,
  }));

  return sendSuccess(res, formattedTx, 'Transactions retrieved', 200);
});

export const getAdminTickets = catchAsync(async (req: Request, res: Response) => {
  const tickets = await prisma.supportTicket.findMany({
    include: { user: { select: { firstName: true, lastName: true, avatar: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const stats = {
    openTickets: tickets.filter((t) => t.status === 'OPEN').length,
    resolvedToday: tickets.filter((t) => t.status === 'RESOLVED').length,
    avgResponseTime: '14m',
  };

  return sendSuccess(res, { tickets, stats }, 'Tickets retrieved', 200);
});

export const getPlatformSettings = catchAsync(async (req: Request, res: Response) => {
  let config = await prisma.platformConfig.findUnique({ where: { id: 'GLOBAL' } });

  if (!config) {
    config = await prisma.platformConfig.create({ data: { id: 'GLOBAL' } });
  }

  const adminTeam = await prisma.user.findMany({
    where: { systemRole: { in: ['ADMIN', 'SUPER_ADMIN'] } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      systemRole: true,
      status: true,
    },
  });

  const totalRevenue = await prisma.transaction.aggregate({
    where: { type: 'FEE', status: 'SUCCESS' },
    _sum: { amount: true },
  });

  return sendSuccess(res, { config, adminTeam, revenueStats: totalRevenue }, 'Settings retrieved', 200);
});

export const getPayoutsAdmin = catchAsync(async (req: Request, res: Response) => {
  const [totalPayouts, pendingRotationSlots, recentTransactions] = await Promise.all([
    prisma.transaction.aggregate({
      where: {
        type: 'PAYOUT',
        status: 'SUCCESS',
        createdAt: { gte: new Date(new Date().getFullYear(), 0, 1) },
      },
      _sum: { amount: true },
    }),
    prisma.rotationSlot.findMany({
      where: { status: { in: ['PROCESSING', 'PENDING'] } },
      include: { user: true, group: true },
      orderBy: { expectedPayoutDate: 'asc' },
      take: 10,
    }),
    prisma.transaction.findMany({
      where: { type: 'PAYOUT', status: 'SUCCESS' },
      include: { wallet: { include: { user: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);

  return sendSuccess(
    res,
    {
      stats: {
        totalYtd: Number(
          (totalPayouts._sum as { amount?: unknown } | undefined)?.amount ?? 0,
        ),
        pendingCount: pendingRotationSlots.length,
        nextRotationDate: pendingRotationSlots[0]?.expectedPayoutDate || 'N/A',
        nextRotationGroups: [...new Set(pendingRotationSlots.map((s: any) => s.groupId))].length,
      },
      pending: pendingRotationSlots.map((slot: any) => ({
        id: slot.id,
        groupId: slot.groupId,
        recipient: `${slot.user.firstName} ${slot.user.lastName}`,
        group: slot.group.name,
        amount: slot.group.contributionAmount * slot.group.maxCapacity,
        status: slot.status,
      })),
      recent: recentTransactions.map((tx: any) => ({
        id: tx.id,
        name: `${tx.wallet.user?.firstName} ${tx.wallet.user?.lastName}`,
        group: tx.description,
        amount: tx.amount,
        time: tx.createdAt,
      })),
    },
    'Payout data retrieved',
  );
});

export const getAllTransactionsAdmin = catchAsync(async (req: Request, res: Response) => {
  const { type, status, q, startDate, endDate } = req.query;

  const transactions = await prisma.transaction.findMany({
    where: {
      ...(type && type !== 'All' && { type: type as any }),
      ...(status && { status: status as any }),
      ...((startDate || endDate) && {
        createdAt: {
          ...(startDate && { gte: new Date(startDate as string) }),
          ...(endDate && { lte: new Date(endDate as string) }),
        },
      }),
      ...(q && {
        OR: [
          { reference: { contains: String(q), mode: 'insensitive' as any } },
          { wallet: { user: { firstName: { contains: String(q), mode: 'insensitive' as any } } } },
          { wallet: { user: { lastName: { contains: String(q), mode: 'insensitive' as any } } } },
        ],
      }),
    },
    include: { wallet: { include: { user: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const formatted = transactions.map((tx: any) => ({
    id: tx.id,
    user: `${tx.wallet.user?.firstName} ${tx.wallet.user?.lastName}`,
    email: tx.wallet.user?.email,
    avatar: tx.wallet.user?.avatar || `https://i.pravatar.cc/150?u=${tx.id}`,
    reference: tx.reference,
    type: tx.type,
    amount: tx.amount,
    date: tx.createdAt,
    status: tx.status,
  }));

  return sendSuccess(res, formatted, 'Transactions retrieved');
});

export const exportTransactionsAdmin = catchAsync(async (req: Request, res: Response) => {
  const transactions = await prisma.transaction.findMany({
    include: { wallet: { include: { user: true } } },
    orderBy: { createdAt: 'desc' },
  });

  let csv = 'Reference,User,Email,Type,Amount,Status,Date\n';

  transactions.forEach((tx: any) => {
    const userName = `${tx.wallet.user?.firstName} ${tx.wallet.user?.lastName}`;
    const date = tx.createdAt.toISOString();
    csv += `${tx.reference},${userName},${tx.wallet.user?.email},${tx.type},${tx.amount},${tx.status},${date}\n`;
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=transactions-${Date.now()}.csv`);

  return res.status(200).send(csv);
});

export const getAllTicketsAdmin = catchAsync(async (req: Request, res: Response) => {
  const { q, category, priority, status, page = 1 } = req.query;
  const limit = 10;
  const skip = (Number(page) - 1) * limit;

  const where = {
    ...(category && category !== 'All' && { category: String(category) }),
    ...(priority && priority !== 'All' && { priority: String(priority) }),
    ...(status && status !== 'All' && { status: String(status) }),
    ...(q && {
      OR: [
        { subject: { contains: String(q), mode: 'insensitive' } },
        { user: { firstName: { contains: String(q), mode: 'insensitive' } } },
        { id: { contains: String(q), mode: 'insensitive' } },
      ],
    }),
  } as any;

  const [tickets, total] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      include: { user: { select: { firstName: true, lastName: true, avatar: true, email: true } } },
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.supportTicket.count({ where }),
  ]);

  const formatted = tickets.map((t: any) => ({
    id: `#TK-${t.id.slice(0, 4).toUpperCase()}`,
    subject: t.subject,
    member: `${t.user.firstName} ${t.user.lastName}`,
    email: t.user.email,
    avatar: t.user.avatar || `https://i.pravatar.cc/150?u=${t.id}`,
    category: t.category,
    priority: t.priority,
    status: t.status,
    updated: t.updatedAt,
  }));

  return sendSuccess(
    res,
    { tickets: formatted, total, pages: Math.ceil(total / limit) },
    'Tickets retrieved',
  );
});

export const createTicketAdmin = catchAsync(async (req: Request, res: Response) => {
  const { subject, category, priority, userEmail } = req.body ?? {};
  const normalizedEmail = typeof userEmail === 'string' ? userEmail.trim().toLowerCase() : '';

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) throw new AppError('Member not found', 404);

  const ticket = await prisma.supportTicket.create({
    data: {
      ticketId: `TK-${Math.floor(Math.random() * 10000)}`,
      subject,
      category,
      priority,
      status: 'OPEN',
      user: {
        connect: { id: user.id }, // Connect the target member, not the admin
      },
    },
  });

  return sendSuccess(res, ticket, 'Ticket created', 201);
});

export const getTicketStatsAdmin = catchAsync(async (req: Request, res: Response) => {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [openCount, resolvedToday, totalTickets] = await Promise.all([
    prisma.supportTicket.count({ where: { status: 'OPEN' } }),
    prisma.supportTicket.count({
      where: {
        status: 'RESOLVED',
        updatedAt: { gte: startOfToday },
      },
    }),
    prisma.supportTicket.count(),
  ]);

  const resolvedTickets = await prisma.supportTicket.findMany({
    where: { status: 'RESOLVED' },
    select: { createdAt: true, updatedAt: true },
    take: 50,
  });

  const avgMinutes =
    resolvedTickets.length > 0
      ? Math.max(
          1,
          Math.round(
            resolvedTickets.reduce(
              (sum, t) => sum + (t.updatedAt.getTime() - t.createdAt.getTime()) / 60000,
              0,
            ) / resolvedTickets.length,
          ),
        )
      : 0;
  const avgResponseTime = avgMinutes > 0 ? `${avgMinutes}m` : '--';

  return sendSuccess(
    res,
    {
      openCount,
      avgResponseTime,
      resolvedToday,
      capacity: Math.round((resolvedToday / (totalTickets || 1)) * 100),
    },
    'Ticket stats retrieved',
  );
});

export const exportTicketsAdmin = catchAsync(async (_req: Request, res: Response) => {
  const tickets = await prisma.supportTicket.findMany({
    include: { user: true },
    orderBy: { createdAt: 'desc' },
  });

  let csv = 'TicketId,Subject,Category,Priority,Status,User,CreatedAt\n';
  for (const t of tickets as any[]) {
    const userName = t.user ? `${t.user.firstName} ${t.user.lastName}` : 'System';
    csv += `${t.ticketId},"${String(t.subject).replace(/"/g, '""')}",${t.category},${t.priority},${t.status},"${userName}",${t.createdAt.toISOString()}\n`;
  }

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=tickets-${Date.now()}.csv`);
  return res.status(200).send(csv);
});

export const searchAdmin = catchAsync(async (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    return sendSuccess(res, { groups: [], members: [], transactions: [] }, 'Empty search');
  }

  const [groups, members, transactions] = await Promise.all([
    prisma.group.findMany({
      where: { name: { contains: q, mode: 'insensitive' as any } },
      take: 10,
    }),
    prisma.user.findMany({
      where: {
        OR: [
          { firstName: { contains: q, mode: 'insensitive' as any } },
          { lastName: { contains: q, mode: 'insensitive' as any } },
          { email: { contains: q, mode: 'insensitive' as any } },
        ],
      },
      take: 10,
      select: { id: true, firstName: true, lastName: true, email: true, status: true },
    }),
    prisma.transaction.findMany({
      where: {
        OR: [
          { reference: { contains: q, mode: 'insensitive' as any } },
          { description: { contains: q, mode: 'insensitive' as any } },
        ],
      },
      take: 10,
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return sendSuccess(res, { groups, members, transactions }, 'Search results retrieved');
});

export const updatePlatformConfig = catchAsync(async (req: Request, res: Response) => {
  const data = req.body;
  const config = await prisma.platformConfig.upsert({
    where: { id: 'GLOBAL' },
    update: data,
    create: { id: 'GLOBAL', ...data },
  });
  return sendSuccess(res, config, 'Configuration updated');
});

export const addWhitelistedIP = catchAsync(async (req: Request, res: Response) => {
  const { name, ip } = req.body;
  let config = await prisma.platformConfig.findUnique({ where: { id: 'GLOBAL' } });
  if (!config) {
    config = await prisma.platformConfig.create({ data: { id: 'GLOBAL' } });
  }

  const ips = ((config as any)?.whitelistedIPs as any[]) || [];
  const updatedIps = [...ips, { name, ip, status: 'ACTIVE', id: Date.now() }];

  await prisma.platformConfig.update({
    where: { id: 'GLOBAL' },
    data: { whitelistedIPs: updatedIps },
  });

  return sendSuccess(res, updatedIps, 'IP added to whitelist');
});