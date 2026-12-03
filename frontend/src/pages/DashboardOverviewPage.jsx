import { useOutletContext } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { MapContainer, TileLayer } from 'react-leaflet';
import { Activity, Database, Layers, Map as MapIcon } from 'lucide-react';

const SHELL_CHART_PREVIEW = [
  { label: 'Q1', baseline: 0 },
  { label: 'Q2', baseline: 0 },
  { label: 'Q3', baseline: 0 },
  { label: 'Q4', baseline: 0 }
];

export default function DashboardOverviewPage() {
  const { apiStatus, healthPayload } = useOutletContext() || {};

  const kpiCards = [
    {
      title: 'Demand-Supply Gap Index',
      value: 'Pending Ingestion',
      subtitle: 'Awaiting Day 2–6 data pipelines',
      icon: Layers
    },
    {
      title: 'District Coverage',
      value: 'Shell Ready',
      subtitle: 'Leaflet geospatial canvas initialized',
      icon: MapIcon
    },
    {
      title: 'Forecasting Engine',
      value: 'Spring Boot Ready',
      subtitle: 'Time-series engine scheduled next phase',
      icon: Database
    },
    {
      title: 'API Gateway Status',
      value: apiStatus === 'online' ? 'Connected' : 'Standby',
      subtitle: healthPayload?.timestamp
        ? `Last check: ${new Date(healthPayload.timestamp).toLocaleTimeString()}`
        : 'Start api-gateway on port 5000',
      icon: Activity
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-slate-900">National Overview Shell</h2>
          <p className="text-sm text-slate-600">
            Day 1 architectural foundation — layout, routing, Recharts, and Leaflet containers verified.
          </p>
        </div>
        <span className="inline-flex w-fit items-center rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-700">
          Phase: Day 1 Initialization
        </span>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map(({ title, value, subtitle, icon: Icon }) => (
          <div
            key={title}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {title}
              </span>
              <Icon className="h-4 w-4 text-nexus-navy" />
            </div>
            <p className="mt-3 text-lg font-bold text-slate-900">{value}</p>
            <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Demand vs. Certified Supply (Recharts Container)
              </h3>
              <p className="text-xs text-slate-500">
                Empty baseline shell; live metrics will bind after ingestion &amp; gap engine setup.
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={SHELL_CHART_PREVIEW}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="baseline" fill="#0F2744" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              India Geospatial Analytics Canvas (Leaflet)
            </h3>
            <p className="text-xs text-slate-500">
              Centered on India (22.97° N, 78.65° E). District choropleth layers arrive in upcoming phases.
            </p>
          </div>
          <div className="h-64 w-full overflow-hidden rounded-lg border border-slate-200">
            <MapContainer
              center={[22.9734, 78.6569]}
              zoom={4}
              scrollWheelZoom={false}
              className="h-full w-full"
            >
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
            </MapContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
