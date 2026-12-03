import { getLivenessStatus, getReadinessStatus } from '../services/healthService.js';

export function getHealth(_req, res) {
  res.status(200).json(getLivenessStatus());
}

export async function getReady(_req, res, next) {
  try {
    const { ready, payload } = await getReadinessStatus();
    res.status(ready ? 200 : 503).json(payload);
  } catch (error) {
    next(error);
  }
}
