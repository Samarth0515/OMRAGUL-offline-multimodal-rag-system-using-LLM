import { useState, useEffect, useMemo } from 'react';
import {
  FileText, Archive, RotateCcw, Trash2, CheckCircle2,
  AlertCircle, RefreshCw, Play, Search
} from 'lucide-react';
import { documentApi } from '../../api/services/documentApi';
import { processingApi } from '../../api/services/processingApi';
import { extractErrorMessage } from '../../api/client';

const FORMAT_FILTERS = [
  { id: 'all',   label: 'All Modalities' },
  { id: 'text',  label: 'Documents (PDF/DOCX/TXT)' },
  { id: 'image', label: 'Images (PNG/JPG)' },
  { id: 'audio', label: 'Audio (MP3/WAV/FLAC)' },
  { id: 'video', label: 'Video (MP4/MOV)' },
];

function getCategory(ext, mime) {
  const e = (ext || '').toLowerCase();
  const m = (mime || '').toLowerCase();
  if (e === 'pdf' || e === 'docx' || e === 'doc' || e === 'txt' || e === 'md' || m.includes('text') || m.includes('pdf')) return 'text';
  if (e === 'png' || e === 'jpg' || e === 'jpeg' || e === 'bmp' || e === 'webp' || m.includes('image')) return 'image';
  if (e === 'mp3' || e === 'wav' || e === 'flac' || e === 'ogg' || m.includes('audio')) return 'audio';
  if (e === 'mp4' || e === 'mov' || e === 'avi' || m.includes('video')) return 'video';
  return 'text';
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function RequestApproval() {
  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'pending' | 'archived'
  const [formatFilter, setFormatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [documents, setDocuments] = useState([]);
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [selectedKbId, setSelectedKbId] = useState('');
  const [selectedDocs, setSelectedDocs] = useState(new Set());

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Fetch Knowledge Bases and Documents
  const handleReload = async () => {
    setLoading(true);
    setError(null);
    try {
      let kbs = knowledgeBases;
      if (kbs.length === 0) {
        kbs = await documentApi.getKnowledgeBases();
        setKnowledgeBases(kbs || []);
      }

      const kbId = selectedKbId || (kbs && kbs.length > 0 ? kbs[0].id : null);
      if (!kbId) {
        setDocuments([]);
        return;
      }
      setSelectedKbId(kbId);

      const docs = await documentApi.getDocumentsByKnowledgeBase(kbId);
      setDocuments(docs || []);
      setSelectedDocs(new Set());
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    documentApi.getKnowledgeBases()
      .then(async (kbs) => {
        if (ignore) return;
        setKnowledgeBases(kbs || []);
        const kbId = selectedKbId || (kbs && kbs.length > 0 ? kbs[0].id : null);
        if (!kbId) {
          setDocuments([]);
          return;
        }
        setSelectedKbId(kbId);
        const docs = await documentApi.getDocumentsByKnowledgeBase(kbId);
        if (ignore) return;
        setDocuments(docs || []);
        setSelectedDocs(new Set());
      })
      .catch((err) => {
        if (!ignore) setError(extractErrorMessage(err));
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [selectedKbId]);

  // Tab counts
  const activeDocs = useMemo(
    () => documents.filter((d) => d.status === 'ACTIVE' || !d.status),
    [documents]
  );
  const pendingDocs = useMemo(
    () => documents.filter((d) => d.processingStatus === 'PENDING' || d.processingStatus === 'PROCESSING'),
    [documents]
  );
  const archivedDocs = useMemo(
    () => documents.filter((d) => d.status === 'ARCHIVED'),
    [documents]
  );

  // Current tab items filtered by format and search
  const displayedDocs = useMemo(() => {
    let list = [];
    if (activeTab === 'active') list = activeDocs;
    else if (activeTab === 'pending') list = pendingDocs;
    else if (activeTab === 'archived') list = archivedDocs;

    return list.filter((doc) => {
      const cat = getCategory(doc.fileExtension, doc.mimeType);
      const matchesFormat = formatFilter === 'all' || cat === formatFilter;
      const matchesSearch =
        !search.trim() ||
        (doc.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (doc.originalFilename || '').toLowerCase().includes(search.toLowerCase());
      return matchesFormat && matchesSearch;
    });
  }, [activeTab, activeDocs, pendingDocs, archivedDocs, formatFilter, search]);

  const toggleSelect = (id) => {
    setSelectedDocs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedDocs.size === displayedDocs.length) {
      setSelectedDocs(new Set());
    } else {
      setSelectedDocs(new Set(displayedDocs.map((d) => d.id)));
    }
  };

  // Archive a single document
  const handleArchive = async (id) => {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.archiveDocument(id);
      setSuccess('Document archived successfully.');
      handleReload();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  // Restore an archived document
  const handleRestore = async (id) => {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.restoreDocument(id);
      setSuccess('Document restored to active status.');
      handleReload();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  // Soft delete a document
  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this document from the knowledge base?')) return;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.deleteDocument(id);
      setSuccess('Document deleted successfully.');
      handleReload();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  // Trigger processing job for document
  const handleReprocess = async (doc) => {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await processingApi.createJob({
        document_id: doc.id,
        knowledge_base_id: selectedKbId,
        idempotency_key: `reprocess_${doc.id}_${Date.now()}`,
      });
      setSuccess(`Ingestion pipeline job triggered for "${doc.name || doc.originalFilename}".`);
      handleReload();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  // Batch archive selected
  const handleBatchArchive = async () => {
    setActionLoading(true);
    setError(null);
    try {
      for (const id of Array.from(selectedDocs)) {
        await documentApi.archiveDocument(id);
      }
      setSuccess(`Archived ${selectedDocs.size} documents.`);
      setSelectedDocs(new Set());
      handleReload();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            Ingestion Staging &amp; Document Governance
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Manage indexed knowledge corpus, review pending extraction jobs, and govern document lifecycle
          </p>
        </div>

        <button onClick={handleReload} style={refreshBtn} disabled={loading || actionLoading}>
          <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          <span>{loading ? 'Refreshing...' : 'Sync Corpus'}</span>
        </button>
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={successBox}>
          <CheckCircle2 size={15} color="#10b981" style={{ flexShrink: 0 }} />
          <span>{success}</span>
        </div>
      )}

      {/* Tabs */}
      <div style={tabBar}>
        {[
          { id: 'active',   label: 'Active Corpus', count: activeDocs.length },
          { id: 'pending',  label: 'Pending Ingestion', count: pendingDocs.length },
          { id: 'archived', label: 'Archived Documents', count: archivedDocs.length },
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => { setActiveTab(t.id); setSelectedDocs(new Set()); }}
              style={{
                ...tabBtn,
                color: active ? '#f1f5f9' : '#64748b',
                fontWeight: active ? 700 : 500,
                borderBottom: active ? '2px solid #7c3aed' : '2px solid transparent',
              }}
            >
              {t.label} ({t.count})
            </button>
          );
        })}
      </div>

      {/* Filter and Search Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {FORMAT_FILTERS.map((f) => {
            const active = formatFilter === f.id;
            return (
              <button
                key={f.id}
                onClick={() => setFormatFilter(f.id)}
                style={{
                  ...filterPill,
                  background: active ? '#7c3aed' : 'rgba(255,255,255,0.03)',
                  borderColor: active ? '#7c3aed' : 'rgba(255,255,255,0.08)',
                  color: active ? '#fff' : '#94a3b8',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {selectedDocs.size > 0 && activeTab === 'active' && (
            <button onClick={handleBatchArchive} style={dangerActionBtn} disabled={actionLoading}>
              <Archive size={13} /> Archive Selected ({selectedDocs.size})
            </button>
          )}

          <div style={searchWrap}>
            <Search size={14} color="#64748b" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              style={searchInput}
            />
          </div>
        </div>
      </div>

      {/* Documents Table */}
      <div style={card}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 36, textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={displayedDocs.length > 0 && selectedDocs.size === displayedDocs.length}
                    onChange={selectAll}
                    style={{ cursor: 'pointer' }}
                  />
                </th>
                {['Document Name', 'Format', 'Size', 'Processing Status', 'Integrity (SHA-256)', 'Indexed Date', 'Actions'].map((h) => (
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayedDocs.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '36px', textAlign: 'center', color: '#64748b' }}>
                    {loading ? 'Fetching corpus records...' : 'No documents found matching the selected filter.'}
                  </td>
                </tr>
              ) : (
                displayedDocs.map((doc) => {
                  const isSelected = selectedDocs.has(doc.id);
                  const ext = (doc.fileExtension || 'pdf').toUpperCase();
                  const procStatus = doc.processingStatus || 'COMPLETED';
                  const checksum = doc.checksum || 'N/A';

                  return (
                    <tr
                      key={doc.id}
                      style={{
                        background: isSelected ? 'rgba(124,58,237,0.06)' : 'transparent',
                        transition: 'background 0.15s',
                      }}
                    >
                      <td style={{ ...tdStyle, textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(doc.id)}
                          style={{ cursor: 'pointer' }}
                        />
                      </td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <FileText size={16} color="#a5b4fc" style={{ flexShrink: 0 }} />
                          <div>
                            <div style={{ fontWeight: 600, color: '#f1f5f9' }}>{doc.name || doc.originalFilename}</div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>
                              UUID: <code>{doc.id.slice(0, 8)}...</code>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <span style={formatTag}>{ext}</span>
                      </td>
                      <td style={tdStyle}>{formatBytes(doc.fileSizeBytes)}</td>
                      <td style={tdStyle}>
                        <span style={{
                          fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                          background: procStatus === 'COMPLETED' ? 'rgba(16,185,129,0.15)' : procStatus === 'FAILED' ? 'rgba(239,68,68,0.15)' : 'rgba(99,102,241,0.15)',
                          color: procStatus === 'COMPLETED' ? '#10b981' : procStatus === 'FAILED' ? '#ef4444' : '#a5b4fc',
                        }}>
                          {procStatus}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <code style={{ fontSize: 11, color: '#94a3b8' }}>{checksum.slice(0, 10)}...</code>
                      </td>
                      <td style={tdStyle}>
                        {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : 'Today'}
                      </td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <button
                            onClick={() => handleReprocess(doc)}
                            title="Re-run Ingestion Pipeline"
                            style={iconBtn}
                          >
                            <Play size={12} fill="#a5b4fc" />
                          </button>

                          {activeTab !== 'archived' ? (
                            <button
                              onClick={() => handleArchive(doc.id)}
                              title="Archive Document"
                              style={iconBtn}
                            >
                              <Archive size={12} />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleRestore(doc.id)}
                              title="Restore Document to Active"
                              style={iconBtnSuccess}
                            >
                              <RotateCcw size={12} />
                            </button>
                          )}

                          <button
                            onClick={() => handleDelete(doc.id)}
                            title="Delete Document"
                            style={iconBtnDanger}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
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
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const tabBar = { display: 'flex', gap: 20, borderBottom: '1px solid rgba(255,255,255,0.07)', paddingBottom: 4 };
const tabBtn = { padding: '10px 4px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, transition: 'all 0.15s' };
const filterPill = { padding: '5px 12px', borderRadius: 99, border: '1px solid', fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s' };
const searchWrap = { display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '6px 12px' };
const searchInput = { background: 'none', border: 'none', outline: 'none', fontSize: 12, color: '#f1f5f9', width: 160 };
const thStyle = { textAlign: 'left', padding: '10px 12px', background: 'rgba(255,255,255,0.04)', fontSize: 11, textTransform: 'uppercase', color: '#64748b' };
const tdStyle = { padding: '12px', fontSize: 12, borderBottom: '1px solid rgba(255,255,255,0.05)', color: '#94a3b8' };
const formatTag = { fontSize: 10, padding: '2px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', color: '#94a3b8', fontWeight: 600 };
const iconBtn = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#94a3b8', cursor: 'pointer' };
const iconBtnSuccess = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', cursor: 'pointer' };
const iconBtnDanger = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', cursor: 'pointer' };
const dangerActionBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
