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
      { to: '/skill-gaps', label: 'Skill Gaps', icon: BarChart3 }
    ]
  },
  {
    label: 'Upcoming (Day 11)',
    items: [
      { to: '/geography', label: 'Geographical Intelligence', icon: MapPin, upcoming: true },
      { to: '/alerts', label: 'Alerts', icon: AlertTriangle, upcoming: true },
      { to: '/recommendations', label: 'Training Recommendations', icon: Lightbulb, upcoming: true },
      { to: '/data-sources', label: 'Data Sources', icon: Database, upcoming: true }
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
  '/geography': { title: 'Geographical Intelligence', section: 'Day 11 Roadmap' },
  '/alerts': { title: 'Alerts Console', section: 'Day 11 Roadmap' },
  '/recommendations': { title: 'Training Recommendations', section: 'Day 11 Roadmap' },
  '/data-sources': { title: 'Data Sources & Provenance', section: 'Day 11 Roadmap' },
  '/settings': { title: 'Account & Settings', section: 'System' }
};

export const UPCOMING_ICON = Activity;
