import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { FilterProvider } from '../context/FilterContext.jsx';
import * as authService from '../services/authService.js';
import * as lmisService from '../services/lmisService.js';

vi.mock('../services/authService.js', () => ({
  loginWithPassword: vi.fn(),
  registerAccount: vi.fn(),
  restoreSession: vi.fn(),
  fetchCurrentUser: vi.fn(),
  logoutSession: vi.fn(),
  authenticateWithGoogleIdToken: vi.fn()
}));

vi.mock('../services/lmisService.js', () => ({
  fetchOverview: vi.fn(),
  fetchGeography: vi.fn(),
  fetchStateDistricts: vi.fn(),
  fetchDistrictDetail: vi.fn(),
  fetchSectors: vi.fn(),
  fetchTrades: vi.fn(),
  fetchForecastModels: vi.fn(),
  fetchDemandForecasts: vi.fn(),
  fetchGaps: vi.fn(),
  fetchShortages: vi.fn(),
  fetchOversupply: vi.fn(),
  fetchAlerts: vi.fn(),
  fetchRecommendations: vi.fn(),
  fetchDeepHealth: vi.fn()
}));

function renderApp(initialEntries = ['/'], { skipInitialRestore = true } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  return {
    queryClient,
    ...render(
      <MemoryRouter initialEntries={initialEntries}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider skipInitialRestore={skipInitialRestore}>
            <FilterProvider>
              <App />
            </FilterProvider>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>
    )
  };
}

function setupMockDashboardData() {
  lmisService.fetchOverview.mockResolvedValue({
    data: {
      metrics: {
        jobDemandVacancies: 1200,
        availableJobSeekers: 0,
        trainingSeatsAvailable: 600,
        trainingEnrolled: 480,
        trainingCompleted: 400,
        trainingPlacements: 300,
        certifiedCandidates: 500,
        trainingGraduates: 400,
        activelySeeking: 150,
        employedWorkers: 900
      },
      counts: { districts: 12, sectors: 5, trades: 15, jobPostingRecords: 3240 },
      timeSeries: [{ reportingPeriod: '2026-06', jobDemandVacancies: 1200, trainingSeatsAvailable: 600 }],
      dataProvenance: { containsSyntheticData: true }
    },
    meta: { generatedAt: '2026-12-26T08:00:00Z' }
  });
  lmisService.fetchGeography.mockResolvedValue({
    data: { items: [{ stateId: 'PB', state: 'Punjab', districtCount: 4, jobDemandVacancies: 74521, trainingSeatsAvailable: 47447 }] }
  });
  lmisService.fetchStateDistricts.mockResolvedValue({
    data: { items: [{ districtId: 'PB-LDH', district: 'Ludhiana', state: 'Punjab', lgdVerified: false, lgdCode: null, metrics: { jobDemandVacancies: 200, trainingSeatsAvailable: 100 } }] }
  });
  lmisService.fetchSectors.mockResolvedValue({
    data: { items: [{ sectorId: 'SEC-MFG', name: 'Manufacturing', metrics: { jobDemandVacancies: 500, trainingSeatsAvailable: 250, trainingEnrolled: 200, trainingCompleted: 160, trainingPlacements: 120 } }] }
  });
  lmisService.fetchTrades.mockResolvedValue({
    data: { items: [{ tradeId: 'TRD-CNC', tradeName: 'CNC Operator', metrics: { jobDemandVacancies: 300 } }] }
  });
  lmisService.fetchShortages.mockResolvedValue({
    data: {
      summary: { totalShortages: 1, severeCount: 1 },
      items: [
        {
          districtId: 'PB-LDH',
          district: 'Ludhiana',
          sectorId: 'SEC-MFG',
          sectorName: 'Manufacturing',
          tradeId: 'TRD-CNC',
          tradeName: 'CNC Operator',
          reportingPeriod: '2026-07',
          demandVacancies: 999,
          comparableAvailableSupply: 8,
          absoluteGap: 991,
          classification: 'severe_shortage',
          supplyScenario: 'prior-period-constant-supply-assumption',
          prioritizationScore: 95.4,
          measurementCompatibility: { periodAligned: false, verifiedWorkerShortage: false },
          supportingMetrics: { supplySource: 'skilled_candidates_prior_period' }
        }
      ],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
      dataProvenance: { containsSyntheticData: true }
    },
    meta: { generatedAt: '2026-12-26T08:00:00Z' }
  });
  lmisService.fetchOversupply.mockResolvedValue({
    data: { summary: { totalOversupply: 0 }, items: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 1 } }
  });
  lmisService.fetchGaps.mockResolvedValue({
    data: { summary: { totalEvaluated: 1 }, items: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 1 } }
  });
  lmisService.fetchAlerts.mockResolvedValue({
    data: {
      summary: { totalAlerts: 3 },
      items: [
        {
          alertId: 'ALT-1',
          alertType: 'SKILL_SHORTAGE',
          severity: 'CRITICAL',
          district: 'Ludhiana',
          tradeName: 'CNC Operator',
          explanation: 'Indicative shortage',
          isVerifiedRealWorldEmergency: false,
          isRetrospective: true,
          supplyScenario: 'prior-period-constant-supply-assumption'
        }
      ]
    },
    meta: { generatedAt: '2026-12-26T08:00:00Z' }
  });
  lmisService.fetchRecommendations.mockResolvedValue({
    data: {
      items: [
        {
          recommendationId: 'REC-1',
          priority: 'CRITICAL',
          district: 'Ludhiana',
          tradeName: 'CNC Operator',
          estimatedAdditionalSeats: 305,
          explanation: 'Conditional gross seat equivalent',
          advisoryOnly: true,
          requiresHumanPlannerReview: true,
          supplyScenario: 'observed'
        }
      ]
    }
  });
  lmisService.fetchForecastModels.mockResolvedValue({
    data: {
      architecture: 'node-statistical-baselines',
      models: [{ id: 'holt-trend', name: 'Holt Damped Linear Trend', minObservations: 6, complexityRank: 5, description: 'Double exponential smoothing.' }]
    }
  });
  lmisService.fetchDemandForecasts.mockImplementation(async (params) => ({
    data: {
      summary: { totalSeriesAvailable: 1 },
      items: [
        {
          forecastId: 'FC-1',
          status: 'ok',
          district: 'Ludhiana',
          districtId: 'PB-LDH',
          sectorName: 'Manufacturing',
          tradeName: 'CNC Operator',
          model: 'holt-trend',
          modelName: 'Holt Damped Linear Trend',
          modelVersion: '1.1.0',
          horizonMonths: Number(params?.horizonMonths || 3),
          trainingEndPeriod: '2026-06',
          observations: 18,
          isRetrospective: true,
          dataQuality: { status: 'valid' },
          historicalSeries: [{ period: '2026-05', value: 118 }, { period: '2026-06', value: 116 }],
          predictions:
            String(params?.horizonMonths) === '6'
              ? [{ period: '2026-07', predictedDemand: 119, lowerBound: 111, upperBound: 127 }, { period: '2026-12', predictedDemand: 125, lowerBound: 105, upperBound: 146 }]
              : [{ period: '2026-07', predictedDemand: 119, lowerBound: 111, upperBound: 127 }],
          evaluation: {
            rmse: 4.8099,
            baselineNaiveRmse: 4.9244,
            selectionCriterion: 'lowest_1step_rolling_origin_rmse',
            multiStepEvaluation: {
              h1: { horizonMonths: 1, validationOrigins: 12, mae: 4.3, rmse: 4.8, wape: 4.5, mape: 4.6 },
              h3: { horizonMonths: 3, validationOrigins: 10, mae: 11.9, rmse: 13.6, wape: 12.0, mape: 12.1 },
              h6: { horizonMonths: 6, validationOrigins: 7, mae: 25.1, rmse: 27.9, wape: 23.3, mape: 22.5 }
            }
          },
          uncertainty: {
            supported: true,
            calibrated: false,
            isExploratory: true,
            empiricalCoverageEvaluated: false,
            residualSampleSize: 12,
            degreesOfFreedom: 11
          },
          modelComparisons: [{ modelId: 'holt-trend', modelName: 'Holt Damped Linear Trend', validationOrigins: 12, mae: 4.3, rmse: 4.8, wape: 4.5 }]
        }
      ],
      dataProvenance: { containsSyntheticData: true }
    },
    meta: { generatedAt: '2026-12-26T08:00:00Z' }
  }));
}

describe('Day 10 Frontend Authentication, Protected Routes & Enterprise Pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMockDashboardData();
  });

  it('redirects unauthenticated users to login, validates form, and displays backend errors', async () => {
    renderApp(['/']);
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign in to dashboard/i }));
    expect(await screen.findByText(/email address is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    authService.loginWithPassword.mockRejectedValueOnce({
      response: { status: 401, data: { error: { message: 'Invalid email or password' } } }
    });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'user@example.org' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'wrongpass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in to dashboard/i }));
    expect(await screen.findByText(/invalid email or password/i)).toBeInTheDocument();
  });

  it('restores session via refresh, renders Overview with synthetic banner and genuine 0 KPI', async () => {
    authService.restoreSession.mockResolvedValueOnce({
      accessToken: 'jwt-abc',
      permissions: ['analytics:read'],
      user: { userId: 'u1', name: 'Test Analyst', email: 'test@nexus.local', role: 'analyst' }
    });

    renderApp(['/'], { skipInitialRestore: false });

    expect(await screen.findByRole('heading', { name: /labour market overview/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/synthetic pilot dataset/i)).toBeInTheDocument();
    expect(await screen.findByText('1,200')).toBeInTheDocument();
    // Genuine zero availableJobSeekers displays as "0", NOT "Unavailable"
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('renders Forecasting page with retrospective banner, uncalibrated interval disclosure, h=1/h=3/h=6 table, and horizon toggle', async () => {
    authService.restoreSession.mockResolvedValueOnce({
      accessToken: 'jwt-abc',
      permissions: ['analytics:read'],
      user: { userId: 'u1', name: 'Test Analyst', email: 'test@nexus.local', role: 'analyst' }
    });

    renderApp(['/forecasting'], { skipInitialRestore: false });

    expect(await screen.findByRole('heading', { name: /demand forecasting/i })).toBeInTheDocument();
    expect(await screen.findByText(/retrospective forecast horizon/i)).toBeInTheDocument();
    expect(screen.getByText(/exploratory prediction range — uncalibrated/i)).toBeInTheDocument();
    expect(screen.getByText('1-month')).toBeInTheDocument();
    expect(screen.getByText('3-month')).toBeInTheDocument();
    expect(screen.getByText('6-month')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '6 Months' }));
    await waitFor(() => {
      expect(lmisService.fetchDemandForecasts).toHaveBeenCalledWith(
        expect.objectContaining({ horizonMonths: '6' }),
        expect.anything()
      );
    });
  });

  it('renders Skill-Gap page with prior-period constant-supply assumption label and switches tabs', async () => {
    authService.restoreSession.mockResolvedValueOnce({
      accessToken: 'jwt-abc',
      permissions: ['analytics:read'],
      user: { userId: 'u1', name: 'Test Analyst', email: 'test@nexus.local', role: 'analyst' }
    });

    renderApp(['/skill-gaps'], { skipInitialRestore: false });

    expect(await screen.findByRole('heading', { name: /skill-gap intelligence/i })).toBeInTheDocument();
    expect(await screen.findByText(/prior-period constant-supply assumption/i)).toBeInTheDocument();
    expect(screen.getAllByText(/heuristic potential mismatch indicator/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('tab', { name: /potential oversupply/i }));
    await waitFor(() => {
      expect(lmisService.fetchOversupply).toHaveBeenCalled();
    });
  });

  it('renders flat /api/analytics/geography state totals correctly on Labour Demand page', async () => {
    authService.restoreSession.mockResolvedValueOnce({
      accessToken: 'jwt-abc',
      permissions: ['analytics:read'],
      user: { userId: 'u1', name: 'Test Analyst', email: 'test@nexus.local', role: 'analyst' }
    });

    renderApp(['/demand'], { skipInitialRestore: false });

    expect(await screen.findByRole('heading', { name: /^labour demand$/i })).toBeInTheDocument();
    expect(await screen.findByText('74,521')).toBeInTheDocument();
    expect(screen.getByText('47,447')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('resets dependent district filter when state changes and clears private query cache on logout', async () => {
    authService.restoreSession.mockResolvedValueOnce({
      accessToken: 'jwt-abc',
      permissions: ['analytics:read'],
      user: { userId: 'u1', name: 'Test Analyst', email: 'test@nexus.local', role: 'analyst' }
    });
    authService.logoutSession.mockResolvedValueOnce();

    const { queryClient } = renderApp(['/?stateId=PB&districtId=PB-LDH'], { skipInitialRestore: false });
    expect(await screen.findByRole('heading', { name: /labour market overview/i })).toBeInTheDocument();

    // Changing state clears dependent district selection
    const stateSelect = screen.getByLabelText(/^state$/i);
    fireEvent.change(stateSelect, { target: { value: '' } });
    await waitFor(() => {
      const districtSelect = screen.getByLabelText(/^district$/i);
      expect(districtSelect.value).toBe('');
      expect(districtSelect).toBeDisabled();
    });

    // Populate cache check and confirm logout clears private query cache completely
    expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /^sign out$/i }));
    const confirmButtons = await screen.findAllByRole('button', { name: /^sign out$/i });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
      expect(queryClient.getQueryCache().getAll().length).toBe(0);
    });
  });

  it('renders Unavailable for missing forecast evaluation metrics rather than fabricating zero or accuracy %', async () => {
    authService.restoreSession.mockResolvedValueOnce({
      accessToken: 'jwt-abc',
      permissions: ['analytics:read'],
      user: { userId: 'u1', name: 'Test Analyst', email: 'test@nexus.local', role: 'analyst' }
    });
    lmisService.fetchDemandForecasts.mockResolvedValueOnce({
      data: {
        summary: { totalSeriesAvailable: 1 },
        items: [
          {
            forecastId: 'FC-SHORT',
            status: 'insufficient_data',
            district: 'Amritsar',
            districtId: 'PB-AMR',
            sectorName: 'Logistics',
            tradeName: 'Warehouse',
            model: null,
            modelVersion: '1.1.0',
            selectionReason: 'Minimum 6 observations required; found 4',
            horizonMonths: 3,
            trainingEndPeriod: '2026-06',
            observations: 4,
            isRetrospective: true,
            dataQuality: { status: 'warning' },
            historicalSeries: [],
            predictions: [],
            evaluation: null,
            uncertainty: { supported: false, reason: 'Insufficient historical observations' },
            modelComparisons: []
          }
        ],
        dataProvenance: { containsSyntheticData: true }
      },
      meta: { generatedAt: '2026-12-26T08:00:00Z' }
    });

    renderApp(['/forecasting'], { skipInitialRestore: false });
    expect((await screen.findAllByText(/insufficient validation history/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/uncertainty bounds unavailable|insufficient historical observations/i)).toBeInTheDocument();
  });
});
