import { useState, useEffect, useCallback } from 'react';
import {
  FileCheck, CheckCircle2, XCircle, AlertCircle, RefreshCw, Eye,
  Search, Clock, ShieldCheck, FileText, Music, Image as ImageIcon, Video, X, Loader2
} from 'lucide-react';
import { documentApi } from '../../api/services/documentApi';
import { extractErrorMessage } from '../../api/client';

export default function RequestApproval() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('PENDING_APPROVAL'); // 'ALL' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'

  // Modals
  const [viewingDoc, setViewingDoc] = useState(null);
  const [rejectingDoc, setRejectingDoc] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [stagedChunks, setStagedChunks] = useState([]);
  const [chunksLoading, setChunksLoading] = useState(false);

  useEffect(() => {
    if (viewingDoc) {
      setChunksLoading(true);
      documentApi.getTemporaryChunks(viewingDoc.id)
        .then((data) => setStagedChunks(Array.isArray(data) ? data : []))
        .catch(() => setStagedChunks([]))
        .finally(() => setChunksLoading(false));
    } else {
      setStagedChunks([]);
    }
  }, [viewingDoc]);

  const fetchDocuments = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      const data = await documentApi.getAllDocuments({});
      setDocuments(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load documents for approval:', err);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments(true);
    // Polling interval for live synchronization (every 8 seconds)
    const timer = setInterval(() => {
      fetchDocuments(false);
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchDocuments]);

  const handleApprove = async (docId) => {
    if (!window.confirm('Approve this document? Staged embeddings will be committed to the permanent FAISS vector store for RAG queries.')) return;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.approveDocument(docId);
      setSuccess(`Document approved successfully and published to permanent RAG vector store.`);
      await fetchDocuments(false);
      setTimeout(() => setSuccess(null), 4000);
    } catch (err) {
      setError(`Approval failed: ${extractErrorMessage(err)}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectingDoc) return;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await documentApi.rejectDocument(rejectingDoc.id, rejectReason.trim());
      setSuccess(`Document rejected. Staged chunks cleared.`);
      setRejectingDoc(null);
      setRejectReason('');
      await fetchDocuments(false);
      setTimeout(() => setSuccess(null), 4000);
    } catch (err) {
      setError(`Rejection failed: ${extractErrorMessage(err)}`);
    } finally {
      setActionLoading(false);
    }
  };

  const filteredDocs = documents.filter((d) => {
    const q = search.toLowerCase();
    const nameMatch = (d.name || d.originalFilename || '').toLowerCase().includes(q);
    const idMatch = (d.id || '').toLowerCase().includes(q);
    const uploaderMatch = (d.ownerId || d.owner_id || '').toLowerCase().includes(q);

    if (statusFilter !== 'ALL') {
      const currentStatus = d.approvalStatus || (d.processingStatus === 'COMPLETED' ? 'PENDING_APPROVAL' : 'PENDING_APPROVAL');
      if (currentStatus !== statusFilter) return false;
    }

    return nameMatch || idMatch || uploaderMatch;
  });

  const getDocTypeIcon = (type) => {
    switch (type) {
      case 'IMAGE': return <ImageIcon size={14} color="#38bdf8" />;
      case 'AUDIO': return <Music size={14} color="#a855f7" />;
      case 'VIDEO': return <Video size={14} color="#ec4899" />;
      default: return <FileText size={14} color="#cbd5e1" />;
    }
  };

  const getApprovalBadge = (status) => {
    switch (status) {
      case 'APPROVED':
        return { label: 'APPROVED', bg: 'rgba(16, 185, 129, 0.15)', color: '#10b981', icon: CheckCircle2 };
      case 'REJECTED':
        return { label: 'REJECTED', bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', icon: XCircle };
      case 'PENDING_APPROVAL':
      default:
        return { label: 'PENDING_APPROVAL', bg: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', icon: Clock };
    }
  };

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={24} color="#8b5cf6" /> Request &amp; Approval Management
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Administrator-exclusive verification queue for staged Controller evidence before permanent FAISS indexing
          </p>
        </div>

        <button
          onClick={() => fetchDocuments(true)}
          style={refreshBtn}
          disabled={loading || actionLoading}
        >
          <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          <span>{loading ? 'Refreshing...' : 'Sync Queue'}</span>
        </button>
      </div>

      {/* Notifications */}
      {success && (
        <div style={successBox}>
          <CheckCircle2 size={16} color="#10b981" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div style={errorBox}>
          <AlertCircle size={16} color="#ef4444" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={searchWrap}>
          <Search size={14} color="#64748b" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by document name, ID, or uploader..."
            style={searchInput}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, background: 'rgba(255,255,255,0.03)', padding: 4, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)' }}>
          {['ALL', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              style={{
                background: statusFilter === st ? 'rgba(124, 58, 237, 0.25)' : 'none',
                border: statusFilter === st ? '1px solid rgba(124, 58, 237, 0.4)' : '1px solid transparent',
                color: statusFilter === st ? '#f8fafc' : '#94a3b8',
                padding: '5px 12px',
                borderRadius: 7,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Table Card */}
      <div style={card}>
        {loading && documents.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Loader2 size={16} className="spin" /> Loading approval queue...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
            No documents found matching the filter criteria.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '12px 14px' }}>Document ID</th>
                  <th style={{ padding: '12px 14px' }}>Document Name</th>
                  <th style={{ padding: '12px 14px' }}>Document Type</th>
                  <th style={{ padding: '12px 14px' }}>Uploaded By</th>
                  <th style={{ padding: '12px 14px' }}>Upload Date &amp; Time</th>
                  <th style={{ padding: '12px 14px' }}>Processing Status</th>
                  <th style={{ padding: '12px 14px' }}>Approval Status</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.map((doc) => {
                  const docType = doc.documentType || (doc.mimeType?.startsWith('image/') ? 'IMAGE' : doc.mimeType?.startsWith('audio/') ? 'AUDIO' : doc.mimeType?.startsWith('video/') ? 'VIDEO' : 'TEXT');
                  const approvalStatus = doc.approvalStatus || 'PENDING_APPROVAL';
                  const processingStatus = doc.processingStatus || 'COMPLETED';
                  const badge = getApprovalBadge(approvalStatus);
                  const BadgeIcon = badge.icon;
                  const dateStr = doc.createdAt ? new Date(doc.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'N/A';
                  const uploader = doc.ownerId ? String(doc.ownerId).slice(0, 8) : 'Controller';

                  return (
                    <tr
                      key={doc.id}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '12px 14px' }}>
                        <code style={{ fontSize: 11, color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '2px 6px', borderRadius: 4 }}>
                          {String(doc.id).slice(0, 12)}...
                        </code>
                      </td>
                      <td style={{ padding: '12px 14px', fontWeight: 600, color: '#f8fafc', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {doc.name || doc.originalFilename || 'Document'}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
                          {getDocTypeIcon(docType)} {docType}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', color: '#94a3b8' }}>
                        <code style={{ fontSize: 11, color: '#cbd5e1' }}>{uploader}</code>
                      </td>
                      <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {dateStr}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 6,
                          background: processingStatus === 'COMPLETED' ? 'rgba(16, 185, 129, 0.1)' :
                                      processingStatus === 'FAILED' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(99, 102, 241, 0.1)',
                          color: processingStatus === 'COMPLETED' ? '#10b981' :
                                 processingStatus === 'FAILED' ? '#ef4444' : '#a5b4fc',
                        }}>
                          {processingStatus}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: badge.bg,
                          color: badge.color,
                        }}>
                          <BadgeIcon size={11} /> {badge.label}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            onClick={() => setViewingDoc(doc)}
                            style={actionBtnView}
                            title="Preview evidence"
                          >
                            <Eye size={13} /> View
                          </button>
                          {approvalStatus === 'PENDING_APPROVAL' && (
                            <>
                              <button
                                onClick={() => handleApprove(doc.id)}
                                disabled={actionLoading}
                                style={actionBtnApprove}
                                title="Approve & Publish to Vector DB"
                              >
                                <CheckCircle2 size={13} /> Approve
                              </button>
                              <button
                                onClick={() => { setRejectingDoc(doc); setRejectReason(''); }}
                                disabled={actionLoading}
                                style={actionBtnReject}
                                title="Reject Document"
                              >
                                <XCircle size={13} /> Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* VIEW EVIDENCE PREVIEW MODAL */}
      {viewingDoc && (
        <div style={modalOverlay} onClick={() => setViewingDoc(null)}>
          <div style={modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 14, marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
                  Document Preview: {viewingDoc.name || viewingDoc.originalFilename}
                </h3>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>
                  ID: {viewingDoc.id} · Type: {viewingDoc.documentType || 'TEXT'}
                </span>
              </div>
              <button onClick={() => setViewingDoc(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ maxHeight: '60vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', fontSize: 12, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                <div><span style={{ color: '#64748b' }}>Original Filename:</span> <strong style={{ color: '#f1f5f9' }}>{viewingDoc.originalFilename || viewingDoc.name}</strong></div>
                <div><span style={{ color: '#64748b' }}>MIME Type:</span> <strong style={{ color: '#f1f5f9' }}>{viewingDoc.mimeType || 'Unknown'}</strong></div>
                <div><span style={{ color: '#64748b' }}>File Size:</span> <strong style={{ color: '#f1f5f9' }}>{viewingDoc.fileSizeBytes ? `${(viewingDoc.fileSizeBytes / 1024).toFixed(1)} KB` : 'N/A'}</strong></div>
                <div><span style={{ color: '#64748b' }}>Current Approval Status:</span> <strong style={{ color: '#f59e0b' }}>{viewingDoc.approvalStatus || 'PENDING_APPROVAL'}</strong></div>
              </div>

              {/* Secure Stream Preview */}
              <div style={{ background: '#020204', padding: 16, borderRadius: 10, border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                {viewingDoc.documentType === 'IMAGE' || viewingDoc.mimeType?.startsWith('image/') ? (
                  <img
                    src={documentApi.getDocumentFileUrl(viewingDoc.id)}
                    alt={viewingDoc.name}
                    style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 8, objectFit: 'contain' }}
                  />
                ) : viewingDoc.documentType === 'AUDIO' || viewingDoc.mimeType?.startsWith('audio/') ? (
                  <audio
                    controls
                    src={documentApi.getDocumentFileUrl(viewingDoc.id)}
                    style={{ width: '100%', marginTop: 10 }}
                  />
                ) : viewingDoc.documentType === 'VIDEO' || viewingDoc.mimeType?.startsWith('video/') ? (
                  <video
                    controls
                    src={documentApi.getDocumentFileUrl(viewingDoc.id)}
                    style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 8 }}
                  />
                ) : (
                  <iframe
                    src={documentApi.getDocumentFileUrl(viewingDoc.id)}
                    title="Document Stream Preview"
                    style={{ width: '100%', height: 360, border: 'none', borderRadius: 8, background: '#fff' }}
                  />
                )}
              </div>

              {/* Extracted Staged Content Preview */}
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#c084fc', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={14} /> Extracted Staged Chunks (Speech, OCR, Vision Descriptions)
                </div>
                {chunksLoading ? (
                  <div style={{ fontSize: 12, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Loader2 size={12} className="spin" /> Loading extracted multimodal chunks...
                  </div>
                ) : stagedChunks.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                    {stagedChunks.map((chunk, idx) => (
                      <div key={idx} style={{ background: 'rgba(0,0,0,0.3)', padding: '8px 12px', borderRadius: 6, fontSize: 12, color: '#e2e8f0', whiteSpace: 'pre-wrap', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div style={{ color: '#a78bfa', fontWeight: 600, fontSize: 11, marginBottom: 4 }}>Chunk #{idx + 1}</div>
                        {chunk}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#64748b' }}>No temporary chunks staged yet or already indexed.</div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
              <button onClick={() => setViewingDoc(null)} style={ghostBtn}>
                Close
              </button>
              {viewingDoc.approvalStatus === 'PENDING_APPROVAL' && (
                <>
                  <button
                    onClick={() => { const id = viewingDoc.id; setViewingDoc(null); handleApprove(id); }}
                    style={primaryBtn}
                  >
                    <CheckCircle2 size={14} /> Approve Document
                  </button>
                  <button
                    onClick={() => { const d = viewingDoc; setViewingDoc(null); setRejectingDoc(d); setRejectReason(''); }}
                    style={dangerBtn}
                  >
                    <XCircle size={14} /> Reject
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REJECT MODAL WITH REASON */}
      {rejectingDoc && (
        <div style={modalOverlay} onClick={() => setRejectingDoc(null)}>
          <div style={{ ...modalContent, maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f87171', display: 'flex', alignItems: 'center', gap: 8 }}>
                <XCircle size={18} /> Reject Document
              </h3>
              <button onClick={() => setRejectingDoc(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 14px' }}>
              Are you sure you want to reject <strong>{rejectingDoc.name || rejectingDoc.originalFilename}</strong>? Temporary embeddings will be permanently discarded and the document will not be indexed.
            </p>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Rejection Reason (Logged in Audit Trail):
              </label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Incomplete evidence, sensitive unredacted information, corrupt format..."
                rows={3}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  color: '#f8fafc',
                  fontSize: 13,
                  outline: 'none',
                  resize: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setRejectingDoc(null)} style={ghostBtn}>
                Cancel
              </button>
              <button onClick={handleRejectConfirm} disabled={actionLoading} style={dangerBtn}>
                {actionLoading ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const searchWrap = { display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '8px 14px', width: 340 };
const searchInput = { flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 13, color: '#f1f5f9' };
const actionBtnView = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 11, fontWeight: 600, cursor: 'pointer' };
const actionBtnApprove = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const actionBtnReject = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const primaryBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { padding: '8px 16px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const dangerBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(239,68,68,0.4)', color: '#ef4444', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 13 };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 13 };
const modalOverlay = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 };
const modalContent = { width: '100%', maxWidth: 640, background: '#0e0e17', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.6)' };
