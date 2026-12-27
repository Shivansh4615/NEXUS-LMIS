import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from './components/layout/DashboardLayout.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';

const OverviewPage = lazy(() => import('./pages/OverviewPage.jsx'));
const LabourDemandPage = lazy(() => import('./pages/LabourDemandPage.jsx'));
const SkillSupplyPage = lazy(() => import('./pages/SkillSupplyPage.jsx'));
const ForecastingPage = lazy(() => import('./pages/ForecastingPage.jsx'));
const SkillGapsPage = lazy(() => import('./pages/SkillGapsPage.jsx'));
const GeographyPage = lazy(() => import('./pages/GeographyPage.jsx'));
const AlertsPage = lazy(() => import('./pages/AlertsPage.jsx'));
const RecommendationsPage = lazy(() => import('./pages/RecommendationsPage.jsx'));
const DataSourcesPage = lazy(() => import('./pages/DataSourcesPage.jsx'));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'));

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<OverviewPage />} />
        <Route path="/demand" element={<LabourDemandPage />} />
        <Route path="/supply" element={<SkillSupplyPage />} />
        <Route path="/forecasting" element={<ForecastingPage />} />
        <Route path="/skill-gaps" element={<SkillGapsPage />} />
        <Route path="/geography" element={<GeographyPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/recommendations" element={<RecommendationsPage />} />
        <Route path="/data-sources" element={<DataSourcesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
