import { Router } from 'express';
import { getAdapterStatuses } from './index';

export const integrationsRouter = Router();

// GET /api/integrations/status — returns all adapter statuses
integrationsRouter.get('/status', (req, res) => {
  const statuses = getAdapterStatuses();
  res.json({
    adapters: statuses,
    summary: {
      total: statuses.length,
      enabled: statuses.filter(a => a.enabled).length,
      configured: statuses.filter(a => a.configured).length,
      disabled: statuses.filter(a => !a.enabled && !a.configured).length,
    },
  });
});

