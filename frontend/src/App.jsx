import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import DashboardLayout from './components/layout/DashboardLayout';
import DashboardOverviewPage from './pages/DashboardOverviewPage';
import LoginPage from './pages/LoginPage';
import SectionPlaceholderPage from './pages/SectionPlaceholderPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<DashboardOverviewPage />} />
          <Route
            path="/districts"
            element={
              <SectionPlaceholderPage
                title="State & District Analytics"
                description="District-level demand-supply comparison, ITI seat capacity, and geospatial severity drilldowns."
                scheduledPhase="Planned: Dashboard Analytics Phase"
              />
            }
          />
          <Route
            path="/sectors"
            element={
              <SectionPlaceholderPage
                title="Sector & Trade Analytics"
                description="NCVET NSQF-aligned sector & trade demand trends, placement ratios, and capacity utilization."
                scheduledPhase="Planned: Dashboard Analytics Phase"
              />
            }
          />
          <Route
            path="/forecasts"
            element={
              <SectionPlaceholderPage
                title="Skill Demand Forecasts"
                description="Time-series demand projections powered by the Spring Boot Intelligence Engine."
                scheduledPhase="Planned: Intelligence Engine Phase"
              />
            }
          />
          <Route
            path="/alerts"
            element={
              <SectionPlaceholderPage
                title="Shortage & Oversupply Alerts"
                description="Ranked alerts highlighting critical skill deficits and oversupplied trades across districts."
                scheduledPhase="Planned: Gap & Ranking Phase"
              />
            }
          />
          <Route
            path="/recommendations"
            element={
              <SectionPlaceholderPage
                title="Training Capacity Recommendations"
                description="Actionable seat reallocation recommendations for MSDE, NCVET, and State Skill Missions."
                scheduledPhase="Planned: Recommendation Engine Phase"
              />
            }
          />
          <Route
            path="/reports"
            element={
              <SectionPlaceholderPage
                title="Reports & Exports"
                description="Policy briefs, district scorecards, and structured CSV/PDF intelligence exports."
                scheduledPhase="Planned: Reporting Phase"
              />
            }
          />
          <Route
            path="/system-health"
            element={
              <SectionPlaceholderPage
                title="System Health & Observability"
                description="Gateway connectivity check and service readiness overview."
                scheduledPhase="Day 1 Active Probe"
                showHealth
              />
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
