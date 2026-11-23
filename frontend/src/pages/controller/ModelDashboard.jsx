import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Play, ArrowRight, RefreshCw, Cpu, Database,
  Activity, AlertCircle, Server
} from 'lucide-react';
import { processingApi } from '../../api/services/processingApi';
import { ragApi } from '../../api/services/ragApi';
import { extractErrorMessage } from '../../api/client';

const DEPLOYED_MODELS = [
  {
    id: 'qwen2.5-0.5b',
    name: 'Qwen 2.5 0.5B (Ollama Local)',
    role: 'Grounded Generative Chat & Reasoning',
    provider: 'Ollama Offline Engine',
    port: 11434,
    contextWindow: '32,768 tokens',
    dimensions: 'N/A (Generative)',
    status: 'ONLINE',
  },
  {
    id: 'bge-m3',
    name: 'BAAI / BGE-M3 Multilingual',
    role: 'Dense & Sparse Semantic Embeddings',
    provider: 'Local Embedding Service',
    port: 8001,
    contextWindow: '8,192 tokens',
    dimensions: '1,024 dims',
    status: 'ONLINE',
  },
  {
    id: 'faiss-hnsw',
    name: 'FAISS HNSW Vector Index',
    role: 'Sub-5ms Cosine Similarity Search',
    provider: 'RAG Microservice',
    port: 8002,
    contextWindow: 'Corpus-wide',
    dimensions: '1,024 dims',
    status: 'ONLINE',
  },
  {
    id: 'whisper-ocr',
    name: 'Whisper Base + PyMuPDF / OCR',
    role: 'Audio ASR Transcription & Document OCR',
    provider: 'Multimodal Engine',
    port: 8003,
    contextWindow: 'Streaming',
    dimensions: 'N/A (Multimodal)',
    status: 'ONLINE',
  },
];

export default function ModelDashboard() {
  const navigate = useNavigate();
  const [recentJobs, setRecentJobs] = useState([]);
  const [ragHealth, setRagHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const handleReload = async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsRes, ragRes] = await Promise.allSettled([
        processingApi.getJobs(null, 0, 10),
        ragApi.health(),
      ]);

      if (jobsRes.status === 'fulfilled') {
        const data = jobsRes.value;
        if (data?.content) setRecentJobs(data.content);
        else if (Array.isArray(data)) setRecentJobs(data);
      }

      if (ragRes.status === 'fulfilled') {
        setRagHealth(ragRes.value);
      } else {
        setRagHealth({ status: 'DOWN', error: extractErrorMessage(ragRes.reason) });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.allSettled([
      processingApi.getJobs(null, 0, 10),
      ragApi.health(),
    ]).then(([jobsRes, ragRes]) => {
      if (ignore) return;
      if (jobsRes.status === 'fulfilled') {
        const data = jobsRes.value;
        if (data?.content) setRecentJobs(data.content);
        else if (Array.isArray(data)) setRecentJobs(data);
      }
      if (ragRes.status === 'fulfilled') {
        setRagHealth(ragRes.value);
      } else {
        setRagHealth({ status: 'DOWN', error: extractErrorMessage(ragRes.reason) });
      }
    }).finally(() => {
      if (!ignore) setLoading(false);
    });

    return () => {
      ignore = true;
    };
  }, []);

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            Model Telemetry &amp; Compute Orchestration
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Local inference engines, vector indexing services, and live pipeline execution telemetry
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {ragHealth && (
            <span style={{
              fontSize: 11, padding: '4px 10px', borderRadius: 99, fontWeight: 700,
              background: ragHealth.status === 'DOWN' ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)',
              color: ragHealth.status === 'DOWN' ? '#ef4444' : '#10b981',
            }}>
              RAG Engine: {ragHealth.status || 'ONLINE'}
            </span>
          )}

          <button
            onClick={handleReload}
            style={refreshBtn}
            disabled={loading}
          >
            <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            <span>{loading ? 'Refreshing...' : 'Refresh Telemetry'}</span>
          </button>

          <button
            onClick={() => navigate('/controller/testing')}
            style={primaryBtn}
          >
            <Play size={14} fill="#fff" /> Open Testing Sandbox <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Deployed Model Cards */}
      <div>
        <span style={sectionLabel}>Deployed Inference &amp; Vector Services</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
          {DEPLOYED_MODELS.map((m) => (
            <div key={m.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14, color: '#f1f5f9' }}>{m.name}</div>
                  <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', color: '#94a3b8', marginTop: 4, display: 'inline-block' }}>
                    {m.provider}
                  </span>
                </div>
                <span style={{
                  width: 8, height: 8, borderRadius: '50%',
                  background: m.status === 'ONLINE' ? '#10b981' : '#ef4444',
                  boxShadow: m.status === 'ONLINE' ? '0 0 8px rgba(16,185,129,0.5)' : 'none',
                }} />
              </div>

              <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 12px', lineHeight: 1.4 }}>{m.role}</p>

              <div style={{ fontSize: 12, color: '#64748b', display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 14 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Service Port:</span> <strong style={{ color: '#cbd5e1' }}>{m.port}</strong>
                </span>
                <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Context / Window:</span> <strong style={{ color: '#a5b4fc' }}>{m.contextWindow}</strong>
                </span>
                <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Vector Dims:</span> <strong style={{ color: '#cbd5e1' }}>{m.dimensions}</strong>
                </span>
              </div>

              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 10 }}>
                <button
                  onClick={() => navigate('/controller/testing')}
                  style={{ ...ghostBtn, width: '100%', justifyContent: 'center' }}
                >
                  Benchmark in Sandbox
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Compute Specifications */}
      <div style={card}>
        <span style={sectionLabel}>Offline System Hardware &amp; Inference Allocation</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          {[
            { label: 'Local Ollama Runtime', display: 'Qwen 2.5 0.5B Active', color: '#7c3aed', icon: Cpu },
            { label: 'Embedding Vector Memory', display: 'BGE-M3 (1,024 dims)', color: '#6366f1', icon: Database },
            { label: 'FAISS Vector Index', display: 'HNSW Cosine Graph', color: '#10b981', icon: Activity },
            { label: 'Processing Job Queue', display: `${recentJobs.length} Recent Executions`, color: '#f59e0b', icon: Server },
          ].map((r) => {
            const Icon = r.icon;
            return (
              <div key={r.label} style={{ padding: '14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <Icon size={16} color={r.color} />
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>{r.label}</span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#f1f5f9' }}>{r.display}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Processing Service Execution Logs */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
              Real-Time Pipeline Execution Telemetry
            </span>
            <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
              Actual job telemetry from Processing Service orchestrator
            </p>
          </div>
          <button onClick={() => navigate('/controller/upload')} style={textBtn}>
            View All Jobs <ArrowRight size={13} />
          </button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                {['Job UUID', 'Document UUID', 'Status', 'Stage', 'Attempts', 'Timestamp'].map((h) => (
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recentJobs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
                    No processing executions recorded. Launch a pipeline from Batch Ingestion.
                  </td>
                </tr>
              ) : (
                recentJobs.map((j, idx) => {
                  const jobId = j.id ? String(j.id) : '';
                  const docId = (j.document_id || j.documentId) ? String(j.document_id || j.documentId) : '';
                  const status = j.status || 'QUEUED';
                  const stage = j.stage || 'EXTRACTION';
                  const createdAt = j.created_at || j.createdAt;
                  const attempts = j.attempt_count ?? j.attemptCount ?? 1;

                  return (
                    <tr key={j.id || `mod_job_${idx}`}>
                      <td style={tdStyle}><code style={{ color: '#c084fc' }}>{jobId ? `${jobId.slice(0, 8)}...` : 'N/A'}</code></td>
                      <td style={tdStyle}><code style={{ color: '#94a3b8' }}>{docId ? `${docId.slice(0, 8)}...` : 'N/A'}</code></td>
                      <td style={tdStyle}>
                        <span style={{
                          fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                          background: status === 'COMPLETED' ? 'rgba(16,185,129,0.15)' : status === 'FAILED' ? 'rgba(239,68,68,0.15)' : 'rgba(99,102,241,0.15)',
                          color: status === 'COMPLETED' ? '#10b981' : status === 'FAILED' ? '#ef4444' : '#a5b4fc',
                        }}>
                          {status}
                        </span>
                      </td>
                      <td style={tdStyle}><span style={{ color: '#f1f5f9', fontWeight: 600 }}>{stage}</span></td>
                      <td style={tdStyle}>{attempts} / 3</td>
                      <td style={tdStyle}>{createdAt ? new Date(createdAt).toLocaleTimeString() : 'Recent'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const sectionLabel = { fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 12 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const primaryBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const ghostBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#c084fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const textBtn = { display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: '#c084fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const thStyle = { textAlign: 'left', padding: '10px 12px', background: 'rgba(255,255,255,0.04)', fontSize: 11, textTransform: 'uppercase', color: '#64748b' };
const tdStyle = { padding: '12px', fontSize: 12, borderBottom: '1px solid rgba(255,255,255,0.05)', color: '#94a3b8' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
