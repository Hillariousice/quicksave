import { Router } from 'express';
import { paystackWebhook } from '../controllers/webhook/webhook.controller';
import { quidaxWebhook } from '../controllers/webhook/quidax.controller';
import { brokerageWebhook } from '../controllers/webhook/brokerage.controller';


const router = Router();


router.post('/paystack', paystackWebhook);
router.post('/quidax', quidaxWebhook);
router.post('/brokerage', brokerageWebhook);

export default router;