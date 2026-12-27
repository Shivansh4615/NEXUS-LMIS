import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  Database,
  LayoutDashboard,
  Lightbulb,
  MapPin,
  Settings,
  TrendingUp,
  Users
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    label: 'Intelligence',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/demand', label: 'Labour Demand', icon: Briefcase },
      { to: '/supply', label: 'Skill Supply', icon: Users },
      { to: '/forecasting', label: 'Forecasting', icon: TrendingUp },
      { to: '/skill-gaps', label: 'Skill Gaps', icon: BarChart3 },
      { to: '/geography', label: 'Geography', icon: MapPin }
    ]
  },
  {
    label: 'Decision Support',
    items: [
      { to: '/alerts', label: 'Alerts', icon: AlertTriangle },
      { to: '/recommendations', label: 'Recommendations', icon: Lightbulb },
      { to: '/data-sources', label: 'Data Sources', icon: Database }
    ]
  },
  {
    label: 'System',
    items: [
      { to: '/settings', label: 'Account & Settings', icon: Settings }
    ]
  }
];

export const ROUTE_META = {
  '/': { title: 'Labour Market Overview', section: 'Intelligence' },
  '/demand': { title: 'Labour Demand', section: 'Intelligence' },
  '/supply': { title: 'Skill Supply & Training', section: 'Intelligence' },
  '/forecasting': { title: 'Demand Forecasting', section: 'Intelligence' },
  '/skill-gaps': { title: 'Skill-Gap Intelligence', section: 'Intelligence' },
  '/geography': { title: 'Geographical Intelligence', section: 'Intelligence' },
  '/alerts': { title: 'Alerts Console', section: 'Decision Support' },
  '/recommendations': { title: 'Training Recommendations', section: 'Decision Support' },
  '/data-sources': { title: 'Data Sources & Provenance', section: 'Decision Support' },
  '/settings': { title: 'Account & Settings', section: 'System' }
};

export const UPCOMING_ICON = Activity;
