import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText, FlaskConical, ClipboardCheck, RefreshCw, AlertCircle,
  Activity, ArrowUpRight, CheckCircle2, Clock, XCircle, AlertTriangle
} from 'lucide-react';
import { processingApi } from '../../api/services/processingApi';
import { analyticsApi } from '../../api/services/analyticsApi';
import { documentApi } from '../../api/services/documentApi';
import { extractErrorMessage } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';

export default function ControllerDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pipelineItems, setPipelineItems] = useState([]);
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSynced, setLastSynced] = useState(new Date());

  const fetchTelemetry = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      const [jobsRes, docsRes, dashRes] = await Promise.allSettled([
        processingApi.getJobs(null, 0, 50),
        documentApi.getAllDocuments({}),
        analyticsApi.getDashboard(),
      ]);

      let jobsList = [];
      let docsList = [];

      if (jobsRes.status === 'fulfilled') {
        const data = jobsRes.value;
        if (data?.content) jobsList = data.content;
        else if (Array.isArray(data)) jobsList = data;
      }

      if (docsRes.status === 'fulfilled') {
        const dData = docsRes.value;
        if (Array.isArray(dData)) docsList = dData;
      } else if (docsRes.status === 'rejected') {
        console.error('Failed to load documents:', docsRes.reason);
        setError(`Failed to retrieve document inventory: ${extractErrorMessage(docsRes.reason)}`);
      }

      if (dashRes.status === 'fulfilled') {
        setDashboardData(dashRes.value);
      }

      // Index newest job for each document
      const jobMap = new Map();
      const sortedJobs = [...jobsList].sort((a, b) => {
        const da = new Date(b.createdAt || b.created_at || 0);
        const db = new Date(a.createdAt || a.created_at || 0);
        return da - db;
      });
      sortedJobs.forEach((j) => {
        const docId = String(j.document_id || j.documentId || '');
        if (docId && !jobMap.has(docId)) {
          jobMap.set(docId, j);
        }
      });

      // Sole source of truth for documents is persisted records in Knowledge Service
      const merged = docsList.map((doc) => {
        const docId = String(doc.id);
        const matchedJob = jobMap.get(docId);

        let finalStatus = 'UPLOADED';
        const docApproval = (doc.approvalStatus || doc.approval_status || '').toUpperCase();
        const docProc = (doc.processingStatus || doc.processing_status || '').toUpperCase();
        const jobStatus = (matchedJob?.status || '').toUpperCase();

        if (docApproval === 'APPROVED') {
          finalStatus = 'APPROVED';
        } else if (docApproval === 'REJECTED') {
          finalStatus = 'REJECTED';
        } else if (jobStatus === 'FAILED' || docProc === 'FAILED') {
          finalStatus = 'FAILED';
        } else if (
          ['QUEUED', 'VALIDATING', 'EXTRACTING', 'CHUNKING', 'EMBEDDING_INDEXING'].includes(jobStatus) ||
          ['QUEUED', 'PROCESSING', 'EXTRACTING', 'CHUNKING'].includes(docProc)
        ) {
          finalStatus = 'PROCESSING';
        } else if (docApproval === 'PENDING_APPROVAL' || jobStatus === 'COMPLETED' || docProc === 'PENDING_APPROVAL') {
          finalStatus = 'PENDING_APPROVAL';
        } else {
          finalStatus = 'UPLOADED';
        }

        return {
          documentId: docId,
          documentName: doc.name || doc.originalFilename || 'Untitled Evidence',
          documentType: doc.documentType || (doc.mimeType?.startsWith('image/') ? 'IMAGE' : doc.mimeType?.startsWith('audio/') ? 'AUDIO' : doc.mimeType?.startsWith('video/') ? 'VIDEO' : 'TEXT'),
          uploadDateTime: doc.createdAt || matchedJob?.createdAt || new Date().toISOString(),
          retries: matchedJob?.attemptCount ?? doc.retryCount ?? 0,
          status: finalStatus,
        };
      });

      setPipelineItems(merged);
      setLastSynced(new Date());
    } catch (err) {
      console.error('Error syncing telemetry:', err);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTelemetry(true);
    // Real-time synchronization interval (every 8 seconds)
    const interval = setInterval(() => {
      fetchTelemetry(false);
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchTelemetry]);

  // Derived KPI metrics
  const totalUploaded = pipelineItems.length;
  const pendingApprovals = pipelineItems.filter((p) => p.status === 'PENDING_APPROVAL').length;
  const approvedDocs = pipelineItems.filter((p) => p.status === 'APPROVED').length;
  const processingCount = pipelineItems.filter((p) => p.status === 'PROCESSING').length;
  const failedCount = pipelineItems.filter((p) => p.status === 'FAILED').length;

  const getStatusBadge = (status) => {
    switch (status) {
      case 'APPROVED':
        return { label: 'APPROVED', bg: 'rgba(16, 185, 129, 0.15)', color: '#10b981', icon: CheckCircle2 };
      case 'PENDING_APPROVAL':
        return { label: 'PENDING_APPROVAL', bg: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', icon: Clock };
      case 'PROCESSING':
        return { label: 'PROCESSING', bg: 'rgba(99, 102, 241, 0.15)', color: '#a5b4fc', icon: Activity };
      case 'FAILED':
        return { label: 'FAILED', bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', icon: XCircle };
      case 'REJECTED':
        return { label: 'REJECTED', bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171', icon: XCircle };
      case 'UPLOADED':
      default:
        return { label: 'UPLOADED', bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8', icon: Clock };
    }
  };

  return (
    <div style={wrap}>
      {/* Header & Refresh */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            Controller Operations Console
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Monitor ingestion pipeline jobs, vector store indexing, and processing telemetry
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11, color: '#64748b' }}>
            Auto-synced: {lastSynced.toLocaleTimeString()}
          </span>
          <button
            onClick={() => fetchTelemetry(true)}
            style={refreshBtn}
            disabled={loading}
          >
            <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            <span>{loading ? 'Syncing...' : 'Sync Telemetry'}</span>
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
      <div style={grid4}>
        <StatCard
          label="Total Uploaded Documents"
          value={totalUploaded.toString()}
          change={`${approvedDocs} approved · ${pendingApprovals} pending approval`}
          icon={FileText}
          color="#6366f1"
          onClick={() => navigate('/controller/evidence')}
        />
        <StatCard
          label="Pending Admin Approvals"
          value={pendingApprovals.toString()}
          change="Awaiting Administrator stage-2 verification"
          icon={Clock}
          color="#f59e0b"
          onClick={() => navigate('/controller/evidence')}
        />
        <StatCard
          label="Active Ingestion Processing"
          value={processingCount.toString()}
          change={`${processingCount} pipelines executing extraction`}
          icon={Activity}
          color="#06b6d4"
          onClick={() => navigate('/controller/evidence')}
        />
        <StatCard
          label="Failed Ingestions"
          value={failedCount.toString()}
          change={`${failedCount} jobs requiring retry`}
          icon={AlertTriangle}
          color="#ef4444"
          onClick={() => navigate('/controller/evidence')}
        />
      </div>

      {/* Processing Service Ingestion Pipeline Table */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h3 style={{ fontWeight: 700, fontSize: 16, color: '#f1f5f9', margin: 0 }}>
              Processing Service Ingestion Pipeline
            </h3>
            <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0 0' }}>
              Real-time pipeline documents, extraction modalities, retry attempts, and approval lifecycles
            </p>
          </div>
          <button
            onClick={() => navigate('/controller/evidence')}
            style={textBtn}
          >
            Evidence Corpus <ArrowUpRight size={13} />
          </button>
        </div>

        {pipelineItems.length === 0 ? (
          <div style={{ padding: '36px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
            No document pipeline records found. Upload evidence files to launch the ingestion pipeline.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '12px 14px' }}>Document Name</th>
                  <th style={{ padding: '12px 14px' }}>Document ID</th>
                  <th style={{ padding: '12px 14px' }}>Document Type</th>
                  <th style={{ padding: '12px 14px' }}>Upload Date &amp; Time</th>
                  <th style={{ padding: '12px 14px', textAlign: 'center' }}>Retries</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {pipelineItems.map((item) => {
                  const badge = getStatusBadge(item.status);
                  const Icon = badge.icon;
                  const formattedDate = item.uploadDateTime
                    ? new Date(item.uploadDateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
                    : 'N/A';

                  return (
                    <tr
                      key={item.documentId}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '12px 14px', fontWeight: 600, color: '#f8fafc', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.documentName}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <code style={{ fontSize: 11, color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '2px 6px', borderRadius: 4 }}>
                          {item.documentId.length > 16 ? `${item.documentId.slice(0, 16)}...` : item.documentId}
                        </code>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 6,
                          background: item.documentType === 'IMAGE' ? 'rgba(56, 189, 248, 0.15)' :
                                      item.documentType === 'AUDIO' ? 'rgba(168, 85, 247, 0.15)' :
                                      item.documentType === 'VIDEO' ? 'rgba(236, 72, 153, 0.15)' : 'rgba(148, 163, 184, 0.15)',
                          color: item.documentType === 'IMAGE' ? '#38bdf8' :
                                 item.documentType === 'AUDIO' ? '#a855f7' :
                                 item.documentType === 'VIDEO' ? '#ec4899' : '#cbd5e1',
                        }}>
                          {item.documentType}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {formattedDate}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'center', color: '#cbd5e1', fontWeight: 600 }}>
                        {item.retries}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '3px 9px',
                          borderRadius: 99,
                          background: badge.bg,
                          color: badge.color,
                        }}>
                          <Icon size={12} /> {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Microservice & Engine Topology */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
              AI &amp; Microservice Topology
            </span>
            <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
              Connected system microservices &amp; local inference engines
            </p>
          </div>
          <button
            onClick={() => navigate('/controller/models')}
            style={textBtn}
          >
            Model Details <ArrowUpRight size={13} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[
            { name: 'Ollama LLM (qwen2.5:0.5b)', role: 'Grounded Generative Chat', port: 11434, status: 'ONLINE', latency: '< 15 ms' },
            { name: 'Embedding Service (bge-m3)', role: '1024-dim Dense Embeddings', port: 8001, status: 'ONLINE', latency: '< 10 ms' },
            { name: 'FAISS Vector Index (RAG)', role: 'HNSW Semantic Retrieval', port: 8002, status: 'ONLINE', latency: '< 5 ms' },
            { name: 'Multimodal Engine (Whisper/OCR)', role: 'Audio Transcription & OCR', port: 8003, status: 'ONLINE', latency: '< 25 ms' },
            { name: 'Processing Job Orchestrator', role: 'Pipeline Scheduling & Retries', port: 8083, status: 'ONLINE', latency: '< 12 ms' },
          ].map((srv) => (
            <div key={srv.name} style={jobRow}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9' }}>{srv.name}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>{srv.role} · Port {srv.port}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>{srv.latency}</span>
                <span style={{
                  fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                  background: 'rgba(16,185,129,0.15)', color: '#10b981',
                }}>
                  {srv.status}
                </span>
              </div>
            </div>
          ))}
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
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'border-color 0.15s, transform 0.15s',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>{label}</span>
        <div style={{
          width: 32, height: 32, borderRadius: 8,
          background: `${color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={16} color={color} />
        </div>
      </div>

      <div>
        <div style={{ fontSize: 24, fontWeight: 800, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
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
const grid4 = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const textBtn = { display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: '#c084fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const jobRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
