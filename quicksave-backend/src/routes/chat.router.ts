import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  getChatList,
  getMessages,
  markAllAsRead,
  sendMessage,
} from '../controllers/chat/chat.controller';

const router = Router();

router.use(requireAuth);

router.get('/', getChatList);
router.post('/send', sendMessage);
router.post('/mark-all-read', markAllAsRead);
router.get('/:groupId', getMessages);

export default router;
