import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleSignInButton, resetGoogleScriptCacheForTests } from '../components/ui/GoogleSignInButton.jsx';
import { FilterProvider } from '../context/FilterContext.jsx';
import AlertsPage from '../pages/AlertsPage.jsx';
import RecommendationsPage from '../pages/RecommendationsPage.jsx';
import DataSourcesPage from '../pages/DataSourcesPage.jsx';
import { buildCsvDocument, escapeCsvCell } from '../utils/csvExport.js';
import * as lmisService from '../services/lmisService.js';

vi.mock('../services/lmisService.js', () => ({
  fetchGeography: vi.fn(),
  fetchSectors: vi.fn(),
  fetchStateDistricts: vi.fn(),
  fetchTrades: vi.fn(),
  fetchAlerts: vi.fn(),
  fetchRecommendations: vi.fn(),
  fetchDataSources: vi.fn()
}));

function wrap(ui, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={qc}>
        <FilterProvider>{ui}</FilterProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe('Day 11 CSV Formula-Injection Escaping', () => {
  it('neutralizes formula prefixes and quotes RFC 4180 delimiters cleanly', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd')).toBe("'+cmd");
    expect(escapeCsvCell('-10')).toBe("'-10");
    expect(escapeCsvCell('@evil')).toBe("'@evil");
    expect(escapeCsvCell('Ludhiana, "Punjab"')).toBe('"Ludhiana, ""Punjab"""');
    expect(escapeCsvCell(null)).toBe('');

    const doc = buildCsvDocument(
      [{ label: 'Name', key: 'name' }, { label: 'Note', key: 'note' }],
      [{ name: 'CNC', note: '=HYPERLINK("http://x")' }]
    );
    expect(doc).toContain("'=HYPERLINK(\"\"http://x\"\")");
  });
});

describe('Day 11 Google Identity Services Button', () => {
  beforeEach(() => {
    resetGoogleScriptCacheForTests();
    delete window.google;
    document.head.querySelectorAll('script[src*="accounts.google.com"]').forEach((s) => s.remove());
  });

  it('shows honest unavailable state when VITE_GOOGLE_CLIENT_ID is unconfigured', () => {
    render(<GoogleSignInButton clientId="" />);
    expect(screen.getByText(/VITE_GOOGLE_CLIENT_ID/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('initializes GIS, handles valid credential callback, and handles empty cancelled callback', async () => {
    let capturedCallback = null;
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((cfg) => {
            capturedCallback = cfg.callback;
          }),
          renderButton: vi.fn((el) => {
            el.setAttribute('data-gis-rendered', 'true');
          })
        }
      }
    };

    const onCredential = vi.fn().mockResolvedValue(undefined);
    const onError = vi.fn();
    render(<GoogleSignInButton clientId="12345.apps.googleusercontent.com" onCredential={onCredential} onError={onError} />);

    await waitFor(() => {
      expect(window.google.accounts.id.initialize).toHaveBeenCalledWith(
        expect.objectContaining({ client_id: '12345.apps.googleusercontent.com' })
      );
    });

    capturedCallback({ credential: 'header.payload.signature' });
    await waitFor(() => {
      expect(onCredential).toHaveBeenCalledWith('header.payload.signature');
    });

    capturedCallback({ credential: '' });
    await waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
  });
});

describe('Day 11 Alerts, Recommendations & Data Sources Workspaces', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lmisService.fetchGeography.mockResolvedValue({ data: { items: [] } });
    lmisService.fetchSectors.mockResolvedValue({ data: { items: [] } });
    lmisService.fetchStateDistricts.mockResolvedValue({ data: { items: [] } });
    lmisService.fetchTrades.mockResolvedValue({ data: { items: [] } });
  });

  it('renders Alerts summary from full metadata, non-emergency disclaimer, supplyScenario, and no fake resolve buttons', async () => {
    lmisService.fetchAlerts.mockResolvedValue({
      data: {
        summary: {
          totalAlerts: 502,
          filteredCount: 502,
          bySeverity: { CRITICAL: 141, HIGH: 15, MEDIUM: 158, LOW: 188 },
          policySource: 'heuristic_configurable_not_official_msde'
        },
        items: [
          {
            alertId: 'ALT-TEST-1',
            alertType: 'SKILL_SHORTAGE',
            severity: 'CRITICAL',
            stateId: 'PB',
            districtId: 'PB-LDH',
            district: 'Ludhiana',
            sectorId: 'SEC-MFG',
            sectorName: 'Manufacturing',
            tradeId: 'TRD-CNC',
            tradeName: 'CNC Operator',
            reportingPeriod: '2026-06',
            explanation: 'Demand exceeds supply indicator.',
            recommendedNextAction: 'Review training capacity.',
            isVerifiedRealWorldEmergency: false,
            alertBasis: 'synthetic_pilot_indicator',
            supplyScenario: 'prior-period-constant-supply-assumption',
            supplySource: 'skilled_candidates_prior_period',
            isSynthetic: true,
            isRetrospective: true
          }
        ],
        pagination: { page: 1, limit: 15, total: 502, totalPages: 34 },
        dataProvenance: { containsSyntheticData: true }
      },
      meta: { generatedAt: '2026-12-27T10:00:00Z' }
    });

    wrap(<AlertsPage />, ['/alerts']);
    expect((await screen.findAllByText(/502/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/not verified real-world emergencies/i)).toBeInTheDocument();
    expect(screen.getAllByText(/prior-period constant-supply assumption/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('button', { name: /acknowledge|resolve/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^severity$/i), { target: { value: 'CRITICAL' } });
    await waitFor(() => {
      expect(lmisService.fetchAlerts).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'CRITICAL' }),
        expect.anything()
      );
    });
  });

  it('renders Recommendations with advisory-only framing, denominators, conditional gross seats, and in-flight cohort disclosure', async () => {
    lmisService.fetchRecommendations.mockResolvedValue({
      data: {
        summary: { totalRecommendations: 180, filteredCount: 180, byAction: { EXPAND_TRAINING_CAPACITY: 163, REVIEW_POTENTIAL_OVERSUPPLY: 5 } },
        items: [
          {
            recommendationId: 'REC-1',
            priority: 'CRITICAL',
            proposedAction: 'EXPAND_TRAINING_CAPACITY',
            stateId: 'DL',
            state: 'Delhi',
            districtId: 'DL-CDL',
            district: 'Central Delhi',
            sectorId: 'SEC-HLT',
            sectorName: 'Healthcare',
            tradeId: 'TRD-NRA',
            tradeName: 'Nursing Assistant',
            reportingPeriod: '2026-06',
            currentDemand: 204,
            comparableCandidateSupply: 20,
            existingTrainingCapacity: 66,
            estimatedGap: 184,
            estimatedAdditionalSeats: 305,
            seatEstimateType: 'conditional_gross_seat_equivalent',
            supplyScenario: 'observed',
            supplySource: 'skilled_candidates',
            supportingMetrics: {
              observedCompletionRate: 0.8448,
              observedPlacementRate: 0.7143,
              effectiveYieldRate: 0.6034,
              netsOutInFlightCohorts: false
            },
            assumptions: ['Does not equate 1 training seat with 1 placed worker.'],
            dataLimitations: ['Derived from synthetic pilot data.'],
            isSynthetic: true,
            advisoryOnly: true,
            requiresHumanPlannerReview: true,
            explanation: 'Conditional gross seat equivalent of 305 seats.'
          }
        ],
        pagination: { page: 1, limit: 15, total: 180, totalPages: 12 },
        dataProvenance: { containsSyntheticData: true }
      },
      meta: { generatedAt: '2026-12-27T10:00:00Z' }
    });

    wrap(<RecommendationsPage />, ['/recommendations']);
    expect((await screen.findAllByText(/305/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/advisory only — human planner review required/i)).toBeInTheDocument();
    expect(screen.getByText(/84\.48%/)).toBeInTheDocument();
    expect(screen.getByText(/71\.43%/)).toBeInTheDocument();
    expect(screen.getByText(/export current page/i)).toBeInTheDocument();
  });

  it('renders Data Sources workspace with live MongoDB counts, unverified codes, and Not Integrated official portals', async () => {
    lmisService.fetchDataSources.mockResolvedValue({
      data: {
        datasets: [
          { datasetId: 'historical_demand', label: 'Historical Demand', recordCount: 3240, periodStart: '2025-01', periodEnd: '2026-06', isSyntheticOnly: true, warningCount: 3240, missingExpiryCount: null, latestCollectionDate: '2026-12-06' },
          { datasetId: 'job_postings', label: 'Job Postings', recordCount: 3240, periodStart: '2025-01', periodEnd: '2026-06', isSyntheticOnly: true, warningCount: 3240, missingExpiryCount: 3240, latestCollectionDate: '2026-12-06' }
        ],
        coverage: { states: ['Delhi', 'Haryana', 'Punjab'], districtsTotal: 12, tradesTotal: 15 },
        classificationVerification: { lgd: { verified: 0, total: 12 }, nco: { verified: 0, total: 15 }, nsqf: { verified: 0, total: 15 } },
        dataQualityScore: null,
        dataQualityScoreNote: 'No synthetic percentage quality score is generated.',
        researchedOfficialSources: [
          { name: 'National Career Service (NCS)', org: 'MoLE', status: 'researched_not_integrated', apiStatus: 'No open public API', url: 'https://www.ncs.gov.in' }
        ]
      },
      meta: { generatedAt: '2026-12-27T10:00:00Z' }
    });

    wrap(<DataSourcesPage />, ['/data-sources']);
    expect(await screen.findByText('Historical Demand')).toBeInTheDocument();
    expect(screen.getByText('National Career Service (NCS)')).toBeInTheDocument();
    expect(screen.getByText('Not Integrated')).toBeInTheDocument();
    expect(screen.getByText(/unavailable/i)).toBeInTheDocument();
  });
});
