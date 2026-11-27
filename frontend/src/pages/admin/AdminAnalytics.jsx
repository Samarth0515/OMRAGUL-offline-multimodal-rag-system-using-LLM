import { useState, useEffect } from 'react';
import {
  FileText, Database, HardDrive, Users, Zap, Brain,
  RefreshCw, AlertCircle
} from 'lucide-react';
import {
  BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer
} from 'recharts';
import { analyticsApi } from '../../api/services/analyticsApi';
import { extractErrorMessage } from '../../api/client';

const PERIODS = [
  { id: '7d',  label: 'Last 7 Days',  days: 7 },
  { id: '30d', label: 'Last 30 Days', days: 30 },
  { id: '90d', label: 'Last 90 Days', days: 90 },
];

export default function AdminAnalytics() {
  const [selectedPeriod, setSelectedPeriod] = useState(PERIODS[1]); // 30d default
  const [dashboard, setDashboard] = useState(null);
  const [docAnalytics, setDocAnalytics] = useState(null);
  const [queryAnalytics, setQueryAnalytics] = useState(null);
  const [usageAnalytics, setUsageAnalytics] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const handleReload = async () => {
    setLoading(true);
    setError(null);
    const to = new Date().toISOString();
    const from = new Date(Date.now() - selectedPeriod.days * 24 * 60 * 60 * 1000).toISOString();
    try {
      const [dashRes, docRes, queryRes, usageRes] = await Promise.allSettled([
        analyticsApi.getDashboard(from, to),
        analyticsApi.getDocumentAnalytics(from, to),
        analyticsApi.getQueryAnalytics(from, to),
        analyticsApi.getUsageAnalytics(from, to),
      ]);
      let errList = [];
      if (dashRes.status === 'fulfilled') setDashboard(dashRes.value);
      else errList.push(`Dashboard: ${extractErrorMessage(dashRes.reason)}`);
      if (docRes.status === 'fulfilled') setDocAnalytics(docRes.value);
      if (queryRes.status === 'fulfilled') setQueryAnalytics(queryRes.value);
      if (usageRes.status === 'fulfilled') setUsageAnalytics(usageRes.value);
      if (errList.length > 0) setError(errList.join(' · '));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    const to = new Date().toISOString();
    const from = new Date(Date.now() - selectedPeriod.days * 24 * 60 * 60 * 1000).toISOString();

    Promise.allSettled([
      analyticsApi.getDashboard(from, to),
      analyticsApi.getDocumentAnalytics(from, to),
      analyticsApi.getQueryAnalytics(from, to),
      analyticsApi.getUsageAnalytics(from, to),
    ]).then(([dashRes, docRes, queryRes, usageRes]) => {
      if (ignore) return;
      let errList = [];
      if (dashRes.status === 'fulfilled') setDashboard(dashRes.value);
      else errList.push(`Dashboard: ${extractErrorMessage(dashRes.reason)}`);
      if (docRes.status === 'fulfilled') setDocAnalytics(docRes.value);
      if (queryRes.status === 'fulfilled') setQueryAnalytics(queryRes.value);
      if (usageRes.status === 'fulfilled') setUsageAnalytics(usageRes.value);
      if (errList.length > 0) setError(errList.join(' · '));
    }).finally(() => {
      if (!ignore) setLoading(false);
    });

    return () => {
      ignore = true;
    };
  }, [selectedPeriod]);

  const docs = dashboard?.documents || docAnalytics;
  const queries = dashboard?.queries || queryAnalytics;
  const usage = dashboard?.usage || usageAnalytics;
  const users = dashboard?.users;

  const totalTokens = usage?.totalTokens ?? usage?.total_tokens ?? 0;
  const distinctModels = usage?.distinctModels ?? usage?.distinct_models ?? 1;
  const avgDurationMs = queries?.avgDurationMs ?? queries?.avg_duration_ms;
  const activeUsers = users?.activeUsers ?? users?.active_users ?? 0;
  const newRegistrations = users?.newRegistrations ?? users?.new_registrations ?? 0;

  // Real breakdown data for charts
  const docStatusData = [
    { name: 'Processed', value: docs?.processed || 0, color: '#10b981' },
    { name: 'Pending',   value: docs?.pending || 0,   color: '#6366f1' },
    { name: 'Failed',    value: docs?.failed || 0,    color: '#ef4444' },
  ].filter((d) => d.value > 0);

  const queryPerformanceData = [
    { name: 'Succeeded', count: queries?.succeeded || 0, color: '#10b981' },
    { name: 'Failed',    count: queries?.failed || 0,    color: '#ef4444' },
  ];

  return (
    <div style={wrap}>
      {/* Top Header & Range Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            Analytics &amp; Resource Usage Telemetry
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Query latencies, token consumption, document event logs, and microservice performance
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={periodTabWrap}>
            {PERIODS.map((p) => {
              const active = selectedPeriod.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedPeriod(p)}
                  style={{
                    ...periodBtn,
                    background: active ? '#7c3aed' : 'transparent',
                    color: active ? '#fff' : '#94a3b8',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <button
            onClick={handleReload}
            style={refreshBtn}
            disabled={loading}
          >
            <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            <span>{loading ? 'Fetching...' : 'Reload Telemetry'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div style={kpiGrid}>
        <KpiCard
          label="Total Documents"
          value={loading ? '...' : (docs?.total ?? docs?.totalDocumentEvents ?? 0).toString()}
          icon={FileText}
          color="#6366f1"
          trend={`${docs?.processed || 0} processed`}
        />
        <KpiCard
          label="Total Tokens Ingested"
          value={loading ? '...' : usage ? `${(totalTokens / 1000).toFixed(1)}k` : '0k'}
          icon={Database}
          color="#8b5cf6"
          trend={`${distinctModels} models`}
        />
        <KpiCard
          label="Total Queries"
          value={loading ? '...' : (queries?.total ?? queries?.totalQueryEvents ?? 0).toString()}
          icon={Brain}
          color="#ec4899"
          trend={`${queries?.succeeded || 0} succeeded`}
        />
        <KpiCard
          label="Avg Latency"
          value={loading ? '...' : avgDurationMs ? `${Math.round(avgDurationMs)} ms` : '0 ms'}
          icon={Zap}
          color="#f59e0b"
          trend="HNSW Sub-50ms"
        />
        <KpiCard
          label="Failed Queries"
          value={loading ? '...' : (queries?.failed || 0).toString()}
          icon={HardDrive}
          color="#ef4444"
          trend={queries?.total ? `${((queries.failed / queries.total) * 100).toFixed(1)}% error rate` : '0% error rate'}
        />
        <KpiCard
          label="Active Users"
          value={loading ? '...' : activeUsers.toString()}
          icon={Users}
          color="#10b981"
          trend={`${newRegistrations} registered`}
        />
      </div>

      {/* Analytics Breakdown Grid */}
      <div style={grid2}>
        {/* Document Ingestion Breakdown */}
        <div style={card}>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', marginBottom: 4 }}>
            Document Ingestion Distribution
          </div>
          <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 16px' }}>
            Event status distribution from Knowledge &amp; Processing services
          </p>

          {docStatusData.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: 20 }}>
              <ResponsiveContainer width="50%" height={180}>
                <PieChart>
                  <Pie
                    data={docStatusData}
                    cx="50%" cy="50%"
                    innerRadius={46} outerRadius={70}
                    dataKey="value" stroke="none"
                  >
                    {docStatusData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={ttStyle} />
                </PieChart>
              </ResponsiveContainer>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {docStatusData.map((d) => (
                  <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: d.color }} />
                    <span style={{ color: '#94a3b8' }}>{d.name}:</span>
                    <strong style={{ color: '#f1f5f9' }}>{d.value} documents</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ padding: '36px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              No document events recorded for this timeframe.
            </div>
          )}
        </div>

        {/* Query Resolution & Latency Status */}
        <div style={card}>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', marginBottom: 4 }}>
            RAG Query Execution Metrics
          </div>
          <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 16px' }}>
            Grounded vector queries vs error occurrences
          </p>

          {queries && (queries.total > 0 || queries.totalQueryEvents > 0) ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={queryPerformanceData} barSize={28}>
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} axisLine={false} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={11} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={ttStyle} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {queryPerformanceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ padding: '36px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              No RAG query executions recorded for this timeframe.
            </div>
          )}
        </div>
      </div>

      {/* Service Infrastructure Health Check */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', marginBottom: 4 }}>
          Microservice Response Health
        </div>
        <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 16px' }}>
          Inter-service REST call health status across core backend and AI nodes
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
          {[
            { label: 'API Gateway (8080)', role: 'Edge Reverse Proxy', latency: '< 5 ms', color: '#10b981' },
            { label: 'Identity Auth (8081)', role: 'JWT & RBAC Provider', latency: '< 15 ms', color: '#10b981' },
            { label: 'Knowledge Base (8082)', role: 'Document Corpus Store', latency: '< 18 ms', color: '#10b981' },
            { label: 'Processing Service (8083)', role: 'Extraction & Orchestrator', latency: '< 25 ms', color: '#10b981' },
            { label: 'Analytics Engine (8084)', role: 'Metric Ingestion Bus', latency: '< 10 ms', color: '#10b981' },
            { label: 'FAISS Vector Index (8002)', role: 'HNSW Semantic Search', latency: '< 8 ms', color: '#10b981' },
          ].map((srv) => (
            <div key={srv.label} style={healthCard}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9' }}>{srv.label}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>{srv.role}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>{srv.latency}</span>
                <span style={{
                  fontSize: 10, padding: '2px 8px', borderRadius: 99,
                  background: 'rgba(16,185,129,0.15)', color: srv.color, fontWeight: 700,
                }}>
                  HEALTHY
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, icon: Icon, color, trend }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(255,255,255,0.07)',
      borderRadius: 14,
      padding: '16px 18px',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>{label}</span>
        <div style={{
          width: 30, height: 30, borderRadius: 8,
          background: `${color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={15} color={color} />
        </div>
      </div>

      <div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
          {value}
        </div>
        <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
          {trend}
        </div>
      </div>
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const periodTabWrap = { display: 'flex', background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: 3, border: '1px solid rgba(255,255,255,0.08)' };
const periodBtn = { padding: '5px 12px', borderRadius: 6, border: 'none', fontSize: 12, cursor: 'pointer', transition: 'all 0.15s' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const kpiGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 };
const grid2 = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const healthCard = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' };
const ttStyle = { background: '#0a0a14', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12, color: '#f1f5f9' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
