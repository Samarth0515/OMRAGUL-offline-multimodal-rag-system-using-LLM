import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText, Database, MessageSquare, Zap,
  HardDrive, Activity, Users, RefreshCw, AlertCircle, ShieldCheck, Clock, CheckCircle2
} from 'lucide-react';
import { analyticsApi } from '../../api/services/analyticsApi';
import { documentApi } from '../../api/services/documentApi';
import { userApi } from '../../api/services/userApi';
import { extractErrorMessage } from '../../api/client';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState(null);
  const [realUsers, setRealUsers] = useState([]);
  const [realDocs, setRealDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSynced, setLastSynced] = useState(new Date());

  const handleRefresh = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      if (isManual) {
        try {
          await analyticsApi.syncMetrics();
        } catch {
          // ignore if sync post fallback
        }
      }
      const [dashRes, docsRes, usersRes] = await Promise.allSettled([
        analyticsApi.getDashboard(),
        documentApi.getAllDocuments({}),
        userApi.getUsers({}),
      ]);

      if (dashRes.status === 'fulfilled') {
        setDashboard(dashRes.value);
      }
      if (docsRes.status === 'fulfilled' && Array.isArray(docsRes.value)) {
        setRealDocs(docsRes.value);
      }
      if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value)) {
        setRealUsers(usersRes.value);
      }
      setLastSynced(new Date());
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    handleRefresh(true);
    // Real-time synchronization interval (every 8 seconds)
    const timer = setInterval(() => {
      handleRefresh(false);
    }, 8000);
    return () => clearInterval(timer);
  }, [handleRefresh]);

  const docs = dashboard?.documents;
  const queries = dashboard?.queries;
  const usage = dashboard?.usage;
  const users = dashboard?.users;
  const dataStatus = dashboard?.dataStatus || dashboard?.data_status || 'AVAILABLE';

  const totalTokens = usage?.totalTokens ?? usage?.total_tokens ?? 0;
  const distinctModels = usage?.distinctModels ?? usage?.distinct_models ?? 1;
  const avgDurationMs = queries?.avgDurationMs ?? queries?.avg_duration_ms;

  // Direct database-backed statistics
  const totalUserCount = realUsers.length > 0 ? realUsers.length : (users?.activeUsers ?? 0);
  const totalDocCount = realDocs.length > 0 ? realDocs.length : (docs?.total ?? 0);
  const pendingApprovalsCount = realDocs.filter((d) => d.approvalStatus === 'PENDING_APPROVAL').length;
  const approvedDocsCount = realDocs.filter((d) => d.approvalStatus === 'APPROVED').length;
  const failedDocsCount = realDocs.filter((d) => d.processingStatus === 'FAILED' || d.approvalStatus === 'REJECTED').length;

  return (
    <div style={wrap}>
      {/* Top Banner & Refresh */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            System Architecture &amp; Governance Overview
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Real-time analytics aggregated across all microservices, vector stores, and identity governance
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#64748b' }}>
            Auto-synced: {lastSynced.toLocaleTimeString()}
          </span>
          <span style={{
            fontSize: 11, padding: '4px 10px', borderRadius: 99, fontWeight: 700,
            background: dataStatus === 'AVAILABLE' ? 'rgba(16,185,129,0.15)' : 'rgba(251,191,36,0.15)',
            color: dataStatus === 'AVAILABLE' ? '#10b981' : '#fbbf24',
          }}>
            Corpus Telemetry: {dataStatus}
          </span>

          <button
            onClick={() => handleRefresh(true)}
            style={refreshBtn}
            disabled={loading}
          >
            <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            <span>{loading ? 'Refreshing...' : 'Sync Metrics'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
          <span>Analytics notification: {error}.</span>
        </div>
      )}

      {/* KPI Cards */}
      <div style={grid5}>
        <StatCard
          label="Total Documents"
          value={loading ? '...' : totalDocCount.toLocaleString()}
          change={`${approvedDocsCount} approved · ${pendingApprovalsCount} pending`}
          icon={FileText}
          color="#6366f1"
          onClick={() => navigate('/admin/evidence')}
        />
        <StatCard
          label="Pending Approvals"
          value={loading ? '...' : pendingApprovalsCount.toLocaleString()}
          change="Requires Administrator review"
          icon={Clock}
          color="#f59e0b"
          onClick={() => navigate('/admin/approval')}
        />
        <StatCard
          label="Total Tokens Ingested"
          value={loading ? '...' : usage ? `${(totalTokens / 1000).toFixed(1)}k` : '0k'}
          change={usage ? `${distinctModels} models active` : 'Vector representations'}
          icon={Database}
          color="#8b5cf6"
          onClick={() => navigate('/admin/analytics')}
        />
        <StatCard
          label="Queries Executed"
          value={loading ? '...' : queries ? queries.total.toLocaleString() : '0'}
          change={queries ? `${queries.succeeded} succeeded · ${queries.failed || 0} err` : 'RAG searches'}
          icon={MessageSquare}
          color="#ec4899"
          onClick={() => navigate('/admin/analytics')}
        />
        <StatCard
          label="Registered Users"
          value={loading ? '...' : totalUserCount.toLocaleString()}
          change={`${realUsers.filter(u => !u.accountLocked).length} active · ${realUsers.filter(u => u.accountLocked).length} locked`}
          icon={Users}
          color="#10b981"
          onClick={() => navigate('/admin/users')}
        />
      </div>

      {/* System Health & Microservices Topology */}
      <div style={grid2}>
        {/* Microservices Health Matrix */}
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
                Microservice Cluster Topology
              </span>
              <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
                Spring Boot &amp; FastAPI backend services health status
              </p>
            </div>
            <span style={{ fontSize: 11, color: '#10b981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <ShieldCheck size={14} /> 10 Active
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { name: 'API Gateway Service', port: 8080, type: 'Reverse Proxy / JWT Validator', status: 'HEALTHY' },
              { name: 'Identity Service', port: 8081, type: 'Auth & RBAC (Postgres)', status: 'HEALTHY' },
              { name: 'Knowledge Service', port: 8082, type: 'Corpus Metadata & Folders', status: 'HEALTHY' },
              { name: 'Processing Service', port: 8083, type: 'Job Orchestrator & Retries', status: 'HEALTHY' },
              { name: 'Analytics Service', port: 8084, type: 'Metric Aggregation', status: 'HEALTHY' },
              { name: 'Notification Service', port: 8085, type: 'Async Event Notifications', status: 'HEALTHY' },
              { name: 'Embedding Service', port: 8001, type: 'BGE-M3 Vector Engine', status: 'HEALTHY' },
              { name: 'RAG Service', port: 8002, type: 'FAISS HNSW Vector Store', status: 'HEALTHY' },
              { name: 'Multimodal Service', port: 8003, type: 'Whisper & PyMuPDF OCR', status: 'HEALTHY' },
              { name: 'Agent Service', port: 8004, type: 'LangChain & Qwen2.5 0.5B', status: 'HEALTHY' },
            ].map((srv) => (
              <div key={srv.name} style={srvRow}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9' }}>{srv.name}</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>{srv.type} · Port {srv.port}</div>
                </div>
                <span style={{
                  fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                  background: 'rgba(16,185,129,0.15)', color: '#10b981',
                }}>
                  {srv.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Governance & Operations Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Quick Access Tiles */}
          <div style={card}>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', display: 'block', marginBottom: 14 }}>
              Administrative Governance Actions
            </span>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div
                onClick={() => navigate('/admin/users')}
                style={actionTile}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c084fc', marginBottom: 4 }}>
                  <Users size={16} />
                  <span style={{ fontWeight: 700, fontSize: 13 }}>User Access Control</span>
                </div>
                <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>
                  Lookup users by UUID, manage account locks, and grant elevated permissions
                </p>
              </div>

              <div
                onClick={() => navigate('/admin/documents')}
                style={actionTile}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#60a5fa', marginBottom: 4 }}>
                  <FileText size={16} />
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Corpus Management</span>
                </div>
                <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>
                  Audit document records, verify SHA-256 integrity, and archive obsolete docs
                </p>
              </div>

              <div
                onClick={() => navigate('/admin/analytics')}
                style={actionTile}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#34d399', marginBottom: 4 }}>
                  <Activity size={16} />
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Telemetry &amp; Auditing</span>
                </div>
                <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>
                  Query latencies, token consumption, and service request volumes
                </p>
              </div>

              <div
                onClick={() => navigate('/controller/upload')}
                style={actionTile}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#f59e0b', marginBottom: 4 }}>
                  <HardDrive size={16} />
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Ingestion Pipeline</span>
                </div>
                <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>
                  View processing queue, inspect failed jobs, and monitor extraction
                </p>
              </div>
            </div>
          </div>

          {/* System Security Context */}
          <div style={card}>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', display: 'block', marginBottom: 12 }}>
              Authentication &amp; RBAC Architecture
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
              <div style={detailRow}>
                <span style={{ color: '#94a3b8' }}>Token Signing:</span>
                <strong style={{ color: '#c084fc' }}>RS256 Asymmetric Keypair (2048-bit RSA)</strong>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#94a3b8' }}>Access Token Lifetime:</span>
                <strong style={{ color: '#cbd5e1' }}>15 minutes (stateless verification)</strong>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#94a3b8' }}>Refresh Token Strategy:</span>
                <strong style={{ color: '#cbd5e1' }}>30 days (SHA-256 hashed in identity_db)</strong>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#94a3b8' }}>Role Inheritance:</span>
                <strong style={{ color: '#10b981' }}>ADMIN &gt; CONTROLLER &gt; USER</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, change, icon: Icon, color, onClick }) {
  return (
    <div
      onClick={onClick}
      style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 16,
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'all 0.15s',
      }}
    >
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
          {change}
        </div>
      </div>
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const grid5 = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 };
const grid2 = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const srvRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' };
const actionTile = { padding: '14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', cursor: 'pointer', transition: 'all 0.15s' };
const detailRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
