import { Link } from 'react-router-dom';
import { CalendarClock, ArrowLeft } from 'lucide-react';
import { PageHeader } from '../components/dashboard/DashboardWidgets.jsx';
import { Badge, Card } from '../components/ui/Primitives.jsx';

const UPCOMING_DETAILS = {
  geography: {
    title: 'Geographical Intelligence',
    description: 'Interactive Leaflet choropleth and district-level drilldown map across covered Indian pilot states.',
    highlights: ['Interactive state & district map markers', 'District detail slide-over powered by /api/analytics/districts/:districtId', 'Unverified LGD code transparency']
  },
  alerts: {
    title: 'Alerts Console',
    description: 'Full triage workspace for the 7 deterministic, rule-based labour-market alert indicators.',
    highlights: ['Severity & alert-type filters', 'Retrospective & synthetic indicator labels', 'Human review framing (non-emergency)']
  },
  recommendations: {
    title: 'Training Recommendations',
    description: 'Full planner workspace reviewing conditional gross seat equivalents and pipeline yield evidence.',
    highlights: ['Priority & proposed-action filters', 'Completion × placement denominator breakdown', 'Advisory-only planner notes']
  },
  'data-sources': {
    title: 'Data Sources & Provenance',
    description: 'Registry view documenting source metadata, pilot coverage, ingestion history, and official code verification status.',
    highlights: ['10 evaluated Indian labour-market sources', 'Synthetic pilot provenance tracking', 'Kafka ingestion status summary']
  }
};

export function UpcomingModulePage({ moduleKey }) {
  const details = UPCOMING_DETAILS[moduleKey] || {
    title: 'Scheduled Module',
    description: 'This workspace is scheduled for Day 11.',
    highlights: []
  };

  return (
    <div>
      <PageHeader
        title={details.title}
        subtitle={details.description}
        actions={<Badge variant="neutral">Scheduled · Day 11</Badge>}
      />
      <Card className="max-w-2xl">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
            <CalendarClock className="h-5 w-5 text-nexus-muted" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-nexus-text">Coming in Day 11</h2>
            <p className="text-xs text-nexus-muted mt-1 leading-relaxed">
              This module is intentionally marked as upcoming rather than presenting placeholder or mock data. The supporting backend APIs are already active and verified.
            </p>
            {details.highlights.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-xs text-nexus-text list-disc list-inside">
                {details.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            )}
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-nexus-primary hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Overview
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default UpcomingModulePage;
