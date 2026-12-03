import { getIntelligenceHealth } from '../services/healthService.js';

export async function getHealth(req, res, next) {
  try {
    const checkDb = Boolean(req.query.checkDb);
    const payload = await getIntelligenceHealth({ checkDb });
    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
}
