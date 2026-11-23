import { useState, useEffect, useMemo } from 'react';
import {
  FileText, RefreshCw, AlertCircle,
  Archive, RotateCcw, Trash2, Play, Search, CheckCircle2
} from 'lucide-react';
import { documentApi } from '../../api/services/documentApi';
import { processingApi } from '../../api/services/processingApi';
import { extractErrorMessage } from '../../api/client';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function AdminDocuments() {
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [selectedKbId, setSelectedKbId] = useState('');
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'ARCHIVED'

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const handleSync = async () => {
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
      setSelectedDoc((prev) => {
        if (!prev && docs && docs.length > 0) return docs[0];
        if (prev) {
          const refreshed = (docs || []).find((d) => d.id === prev.id);
          return refreshed || prev;
        }
        return null;
      });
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
        setSelectedDoc((prev) => {
          if (!prev && docs && docs.length > 0) return docs[0];
          if (prev) {
            const refreshed = (docs || []).find((d) => d.id === prev.id);
            return refreshed || prev;
          }
          return null;
        });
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

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && (d.status === 'ACTIVE' || !d.status)) ||
        (statusFilter === 'ARCHIVED' && d.status === 'ARCHIVED');

      const matchesSearch =
        !search.trim() ||
        (d.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (d.originalFilename || '').toLowerCase().includes(search.toLowerCase()) ||
        d.id.toLowerCase().includes(search.toLowerCase());

      return matchesStatus && matchesSearch;
    });
  }, [documents, statusFilter, search]);

  const handleArchive = async (id) => {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.archiveDocument(id);
      setSuccess('Document archived successfully.');
      handleSync();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestore = async (id) => {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.restoreDocument(id);
      setSuccess('Document restored to active status.');
      handleSync();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this document from the knowledge base?')) return;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.deleteDocument(id);
      setSuccess('Document soft-deleted.');
      if (selectedDoc?.id === id) setSelectedDoc(null);
      handleSync();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleReindex = async (doc) => {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await processingApi.createJob({
        document_id: doc.id,
        knowledge_base_id: selectedKbId,
        idempotency_key: `reindex_${doc.id}_${Date.now()}`,
      });
      setSuccess(`Re-indexing pipeline job scheduled for "${doc.name || doc.originalFilename}".`);
      handleSync();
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
            Enterprise Corpus &amp; Document Registry
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Knowledge base document governance, SHA-256 integrity audit, and storage inspection
          </p>
        </div>

        <button onClick={handleSync} style={refreshBtn} disabled={loading || actionLoading}>
          <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          <span>{loading ? 'Syncing...' : 'Sync Registry'}</span>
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

      {/* Filter and Search Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {['ALL', 'ACTIVE', 'ARCHIVED'].map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                style={{
                  ...filterBtn,
                  background: active ? '#7c3aed' : 'rgba(255,255,255,0.03)',
                  borderColor: active ? '#7c3aed' : 'rgba(255,255,255,0.08)',
                  color: active ? '#fff' : '#94a3b8',
                }}
              >
                {st === 'ALL' ? 'All Documents' : st}
              </button>
            );
          })}
        </div>

        <div style={searchWrap}>
          <Search size={14} color="#64748b" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or UUID..."
            style={searchInput}
          />
        </div>
      </div>

      {/* Main 2-Column Layout: Document List on Left, Detail Card on Right */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(340px, 1.2fr) minmax(360px, 1fr)', gap: 18 }}>
        {/* Document List */}
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
              Corpus Records ({filteredDocs.length})
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
            {filteredDocs.length === 0 ? (
              <div style={{ padding: '36px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                {loading ? 'Loading documents...' : 'No documents found matching your filter.'}
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const isSelected = selectedDoc?.id === doc.id;
                const ext = (doc.fileExtension || 'pdf').toUpperCase();
                const procStatus = doc.processingStatus || 'COMPLETED';

                return (
                  <div
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    style={{
                      ...docListItem,
                      borderColor: isSelected ? '#7c3aed' : 'rgba(255,255,255,0.05)',
                      background: isSelected ? 'rgba(124,58,237,0.1)' : 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <FileText size={18} color={isSelected ? '#c084fc' : '#a5b4fc'} style={{ flexShrink: 0 }} />
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                          {doc.name || doc.originalFilename}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          {ext} · {formatBytes(doc.fileSizeBytes)} · <code style={{ color: '#94a3b8' }}>{doc.id.slice(0, 8)}...</code>
                        </div>
                      </div>
                    </div>

                    <span style={{
                      fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                      background: procStatus === 'COMPLETED' ? 'rgba(16,185,129,0.15)' : procStatus === 'FAILED' ? 'rgba(239,68,68,0.15)' : 'rgba(99,102,241,0.15)',
                      color: procStatus === 'COMPLETED' ? '#10b981' : procStatus === 'FAILED' ? '#ef4444' : '#a5b4fc',
                    }}>
                      {procStatus}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Document Detail & Lifecycle Actions */}
        <div style={card}>
          {selectedDoc ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <span style={{
                    fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                    background: selectedDoc.status === 'ARCHIVED' ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)',
                    color: selectedDoc.status === 'ARCHIVED' ? '#f87171' : '#10b981',
                  }}>
                    {selectedDoc.status || 'ACTIVE'}
                  </span>
                  <span style={{ fontSize: 11, color: '#64748b' }}>
                    Created: {selectedDoc.createdAt ? new Date(selectedDoc.createdAt).toLocaleString() : 'Recent'}
                  </span>
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: '#f1f5f9', margin: '8px 0 2px' }}>
                  {selectedDoc.name || selectedDoc.originalFilename}
                </h3>
                <code style={{ fontSize: 11, color: '#a5b4fc' }}>UUID: {selectedDoc.id}</code>
              </div>

              {/* Metadata Attributes */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>Original Filename:</span>
                  <span style={{ color: '#cbd5e1' }}>{selectedDoc.originalFilename}</span>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>Stored Filename:</span>
                  <code style={{ color: '#cbd5e1', fontSize: 11 }}>{selectedDoc.storedFilename || 'Auto-generated'}</code>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>Storage Path:</span>
                  <code style={{ color: '#94a3b8', fontSize: 11 }}>{selectedDoc.storagePath || 'minio://omnirag-corpus/...'}</code>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>MIME Type:</span>
                  <span style={{ color: '#cbd5e1' }}>{selectedDoc.mimeType || 'application/octet-stream'}</span>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>File Size:</span>
                  <span style={{ color: '#cbd5e1' }}>{formatBytes(selectedDoc.fileSizeBytes)}</span>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>Integrity (SHA-256):</span>
                  <code style={{ color: '#c084fc', fontSize: 11 }}>{selectedDoc.checksum || 'N/A'}</code>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>Owner UUID:</span>
                  <code style={{ color: '#cbd5e1', fontSize: 11 }}>{selectedDoc.ownerId || 'N/A'}</code>
                </div>
                <div style={detailRow}>
                  <span style={{ color: '#94a3b8' }}>Processing Status:</span>
                  <strong style={{ color: selectedDoc.processingStatus === 'COMPLETED' ? '#10b981' : '#f59e0b' }}>
                    {selectedDoc.processingStatus || 'COMPLETED'}
                  </strong>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <button
                  onClick={() => handleReindex(selectedDoc)}
                  disabled={actionLoading}
                  style={primaryBtn}
                >
                  <Play size={13} fill="#fff" /> Re-Index Vector Store
                </button>

                {selectedDoc.status !== 'ARCHIVED' ? (
                  <button
                    onClick={() => handleArchive(selectedDoc.id)}
                    disabled={actionLoading}
                    style={ghostBtn}
                  >
                    <Archive size={13} /> Archive Document
                  </button>
                ) : (
                  <button
                    onClick={() => handleRestore(selectedDoc.id)}
                    disabled={actionLoading}
                    style={successBtn}
                  >
                    <RotateCcw size={13} /> Restore to Active
                  </button>
                )}

                <button
                  onClick={() => handleDelete(selectedDoc.id)}
                  disabled={actionLoading}
                  style={dangerBtn}
                >
                  <Trash2 size={13} /> Soft Delete
                </button>
              </div>
            </div>
          ) : (
            <div style={{ padding: '48px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              Select a document from the left to view detailed integrity metrics and lifecycle governance options.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const filterBtn = { padding: '6px 14px', borderRadius: 8, border: '1px solid', fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s' };
const searchWrap = { display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '6px 12px' };
const searchInput = { background: 'none', border: 'none', outline: 'none', fontSize: 12, color: '#f1f5f9', width: 200 };
const docListItem = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: 10, border: '1px solid', cursor: 'pointer', transition: 'all 0.15s' };
const detailRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' };
const primaryBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const successBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const dangerBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
