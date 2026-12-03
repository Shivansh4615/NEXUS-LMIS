import { getGatewayHealth } from '../services/healthService.js';

export async function getHealth(req, res, next) {
  try {
    const deep = Boolean(req.query.deep);
    const payload = await getGatewayHealth({ deep });
    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
}
