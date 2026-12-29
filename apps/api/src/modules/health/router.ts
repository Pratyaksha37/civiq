import { Router } from 'express';
import { AppError } from '../../lib/errors.js';

export function healthRouter(isDatabaseReady: () => Promise<boolean>) {
  const router = Router();
  router.get('/live', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ data: { status: 'alive' } });
  });
  router.get('/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!(await isDatabaseReady()))
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Service is not ready.');
    res.json({ data: { status: 'ready' } });
  });
  return router;
}
