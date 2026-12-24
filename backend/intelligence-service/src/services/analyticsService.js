import { AppError } from '../utils/AppError.js';

export class AnalyticsService {
  constructor(analyticsRepository) {
    if (!analyticsRepository) {
      throw new TypeError('AnalyticsService requires an analyticsRepository');
    }
    this.analyticsRepository = analyticsRepository;
  }

  async _timed(fn, filters, correlationId = null) {
    const start = performance.now();
    const data = await fn();
    const queryDurationMs = Number((performance.now() - start).toFixed(2));
    return {
      data,
      meta: {
        filters,
        queryDurationMs,
        correlationId,
        generatedAt: new Date().toISOString()
      }
    };
  }

  async getOverview(filters, correlationId) {
    return this._timed(() => this.analyticsRepository.getOverview(filters), filters, correlationId);
  }

  async getGeographySummary(filters, correlationId) {
    return this._timed(
      () => this.analyticsRepository.getGeographySummary(filters),
      filters,
      correlationId
    );
  }

  async getStateDistricts(stateId, filters, correlationId) {
    const res = await this._timed(
      () => this.analyticsRepository.getStateDistricts(stateId, filters),
      { ...filters, stateId },
      correlationId
    );
    if (!res.data) {
      throw new AppError(`State not found: ${stateId}`, 404, 'STATE_NOT_FOUND');
    }
    return res;
  }

  async getDistrictDetail(districtId, filters, correlationId) {
    const res = await this._timed(
      () => this.analyticsRepository.getDistrictDetail(districtId, filters),
      { ...filters, districtId },
      correlationId
    );
    if (!res.data) {
      throw new AppError(`District not found: ${districtId}`, 404, 'DISTRICT_NOT_FOUND');
    }
    return res;
  }

  async getSectorsSummary(filters, correlationId) {
    return this._timed(
      () => this.analyticsRepository.getSectorsSummary(filters),
      filters,
      correlationId
    );
  }

  async getSectorDetail(sectorId, filters, correlationId) {
    const res = await this._timed(
      () => this.analyticsRepository.getSectorDetail(sectorId, filters),
      { ...filters, sectorId },
      correlationId
    );
    if (!res.data) {
      throw new AppError(`Sector not found: ${sectorId}`, 404, 'SECTOR_NOT_FOUND');
    }
    return res;
  }

  async getTradesSummary(filters, correlationId) {
    return this._timed(
      () => this.analyticsRepository.getTradesSummary(filters),
      filters,
      correlationId
    );
  }

  async getTradeDetail(tradeId, filters, correlationId) {
    const res = await this._timed(
      () => this.analyticsRepository.getTradeDetail(tradeId, filters),
      { ...filters, tradeId },
      correlationId
    );
    if (!res.data) {
      throw new AppError(`Trade not found: ${tradeId}`, 404, 'TRADE_NOT_FOUND');
    }
    return res;
  }
}
