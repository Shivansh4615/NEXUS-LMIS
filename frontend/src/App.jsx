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
const UpcomingModulePage = lazy(() => import('./pages/UpcomingModulePage.jsx'));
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
        <Route path="/geography" element={<UpcomingModulePage moduleKey="geography" />} />
        <Route path="/alerts" element={<UpcomingModulePage moduleKey="alerts" />} />
        <Route path="/recommendations" element={<UpcomingModulePage moduleKey="recommendations" />} />
        <Route path="/data-sources" element={<UpcomingModulePage moduleKey="data-sources" />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
