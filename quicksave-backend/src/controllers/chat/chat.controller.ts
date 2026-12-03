import { Request, Response } from 'express';
import prisma from '../../config/database';
import { catchAsync } from '../../utils/catchAsync';
import { sendSuccess } from '../../utils/response';
import { getIo } from '../../config/socket';

function isSupportRoom(groupId?: string | null): boolean {
  if (!groupId) return false;
  return groupId === 'support' || groupId.startsWith('SUPPORT_');
}

export const getChatList = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user.id as string;

  const [groups, lastSupportMsg] = await Promise.all([
    prisma.group.findMany({
      where: { members: { some: { userId, status: 'ACTIVE' } } },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { sender: true } },
      },
    }),
    prisma.message.findFirst({
      where: { isSupport: true, senderId: userId },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const chatList: any[] = groups.map((g: any) => ({
    id: g.id,
    name: g.name,
    text: g.messages?.[0]?.content || 'No messages yet',
    time: g.messages?.[0]?.createdAt || g.createdAt,
    unread: 0,
    isGroup: true,
    isSupport: false,
  }));

  // Always include QuickSave Support conversation
  chatList.unshift({
    id: `SUPPORT_${userId}`,
    name: 'QuickSave Support',
    text: lastSupportMsg?.content || 'Chat with our support team',
    time: lastSupportMsg?.createdAt || new Date().toISOString(),
    unread: 0,
    isGroup: false,
    isSupport: true,
  });

  return sendSuccess(res, chatList, 'Chat list retrieved');
});

export const getMessages = catchAsync(async (req: Request, res: Response) => {
  const groupId = req.params.groupId as string;
  const userId = req.user.id as string;

  const where = isSupportRoom(groupId)
    ? { isSupport: true, senderId: userId }
    : { groupId };

  const messages = await prisma.message.findMany({
    where,
    orderBy: { createdAt: 'asc' },
    include: { sender: { select: { firstName: true, avatar: true } } },
  });

  return sendSuccess(res, messages, 'Messages retrieved');
});

export const sendMessage = catchAsync(async (req: Request, res: Response) => {
  const { groupId, content, type } = req.body;
  const senderId = req.user.id as string;
  const support = isSupportRoom(groupId);

  const message = await prisma.message.create({
    data: {
      content,
      type: type || 'TEXT',
      senderId,
      groupId: support ? null : groupId,
      isSupport: support,
    },
    include: { sender: { select: { firstName: true, avatar: true } } },
  });

  const room = support ? `user_${senderId}` : groupId;
  getIo().to(room).emit('new_message', message);

  return sendSuccess(res, message, 'Message sent', 201);
});

export const markAllAsRead = catchAsync(async (_req: Request, res: Response) => {
  return sendSuccess(res, null, 'All messages marked as read');
});
