import { useState, useEffect, useCallback } from 'react';
import {
  FileText, Music, Image as ImageIcon, Video, Search, Clock,
  RefreshCw, Eye, X, CheckCircle2, AlertCircle, ArrowUpDown, Loader2, Database
} from 'lucide-react';
import { documentApi } from '../../api/services/documentApi';
import { extractErrorMessage } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';

const TABS = [
  { id: 'ALL', label: 'All Evidence', icon: FileText },
  { id: 'TEXT', label: 'Text Documents', icon: FileText },
  { id: 'AUDIO', label: 'Audio Recordings', icon: Music },
  { id: 'IMAGE', label: 'Images', icon: ImageIcon },
  { id: 'VIDEO', label: 'Video Clips', icon: Video },
];

export default function EvidenceManagement({ isAdmin = false }) {
  const { user } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [selectedKbFilter, setSelectedKbFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters & Search
  const [activeTab, setActiveTab] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState('createdAt'); // 'name' | 'createdAt' | 'documentType'
  const [sortOrder, setSortOrder] = useState('desc'); // 'asc' | 'desc'

  // Open Preview Modal
  const [previewDoc, setPreviewDoc] = useState(null);

  // Fetch Knowledge Bases for filter
  useEffect(() => {
    async function loadKbs() {
      try {
        const kbs = await documentApi.getKnowledgeBases();
        if (Array.isArray(kbs)) {
          setKnowledgeBases(kbs);
        }
      } catch (e) {
        console.warn('Could not load knowledge bases for filter:', e);
      }
    }
    loadKbs();
  }, []);

  const fetchEvidence = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      const params = {};
      if (!isAdmin && user?.id) {
        params.ownerId = user.id;
      }
      if (selectedKbFilter !== 'ALL') {
        params.knowledgeBaseId = selectedKbFilter;
      }
      const data = await documentApi.getAllDocuments(params);
      let list = Array.isArray(data) ? data : [];

      // If controller, enforce strict client-side user isolation as well
      if (!isAdmin && user?.id) {
        list = list.filter((d) => !d.ownerId || d.ownerId === user.id);
      }
      setDocuments(list);
    } catch (err) {
      console.error('Failed to load evidence corpus:', err);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, user?.id, selectedKbFilter]);

  useEffect(() => {
    fetchEvidence(true);
    const timer = setInterval(() => {
      fetchEvidence(false);
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchEvidence]);

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const getDocType = (doc) => {
    if (doc.documentType) return doc.documentType;
    const m = (doc.mimeType || '').toLowerCase();
    const e = (doc.fileExtension || '').toLowerCase();
    if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(e)) return 'IMAGE';
    if (m.startsWith('audio/') || ['mp3', 'wav', 'flac', 'ogg'].includes(e)) return 'AUDIO';
    if (m.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv'].includes(e)) return 'VIDEO';
    return 'TEXT';
  };

  const filteredDocs = documents
    .filter((d) => {
      const type = getDocType(d);
      if (activeTab !== 'ALL' && type !== activeTab) return false;

      const q = search.toLowerCase();
      const name = (d.name || d.originalFilename || '').toLowerCase();
      const id = String(d.id || '').toLowerCase();
      const uploader = String(d.ownerId || '').toLowerCase();

      return name.includes(q) || id.includes(q) || uploader.includes(q);
    })
    .sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];
      if (sortField === 'documentType') {
        valA = getDocType(a);
        valB = getDocType(b);
      }
      if (valA == null) valA = '';
      if (valB == null) valB = '';
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

  const getDocTypeIcon = (type) => {
    switch (type) {
      case 'IMAGE': return <ImageIcon size={14} color="#38bdf8" />;
      case 'AUDIO': return <Music size={14} color="#a855f7" />;
      case 'VIDEO': return <Video size={14} color="#ec4899" />;
      default: return <FileText size={14} color="#cbd5e1" />;
    }
  };

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={24} color="#8b5cf6" />
            {isAdmin ? 'System-Wide Evidence Management' : 'My Uploaded Evidence'}
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            {isAdmin
              ? 'Comprehensive repository of multimodal evidence uploaded by all Controllers across the enterprise'
              : 'Secure multimodal evidence corpus staged for ingestion and offline AI retrieval'}
          </p>
        </div>

        <button
          onClick={() => fetchEvidence(true)}
          style={refreshBtn}
          disabled={loading}
        >
          <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          <span>{loading ? 'Syncing...' : 'Sync Evidence'}</span>
        </button>
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={16} color="#ef4444" />
          <span>{error}</span>
        </div>
      )}

      {/* Modality Tabs */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 10 }}>
        {TABS.map((t) => {
          const Icon = t.icon;
          const isSelected = activeTab === t.id;
          const count = documents.filter((d) => t.id === 'ALL' || getDocType(d) === t.id).length;

          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 8,
                background: isSelected ? 'rgba(124, 58, 237, 0.2)' : 'transparent',
                border: isSelected ? '1px solid rgba(124, 58, 237, 0.4)' : '1px solid transparent',
                color: isSelected ? '#f8fafc' : '#94a3b8',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={14} color={isSelected ? '#c084fc' : '#64748b'} />
              <span>{t.label}</span>
              <span style={{
                fontSize: 10,
                padding: '1px 6px',
                borderRadius: 99,
                background: isSelected ? 'rgba(124, 58, 237, 0.4)' : 'rgba(255,255,255,0.06)',
                color: isSelected ? '#f8fafc' : '#64748b',
              }}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Sort Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={searchWrap}>
            <Search size={14} color="#64748b" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by evidence name, ID, or uploader..."
              style={searchInput}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Database size={14} color="#8b5cf6" />
            <select
              value={selectedKbFilter}
              onChange={(e) => setSelectedKbFilter(e.target.value)}
              style={{
                padding: '6px 12px',
                background: '#0d0d15',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: 8,
                color: '#f8fafc',
                fontSize: 12,
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              <option value="ALL">All Knowledge Bases</option>
              {knowledgeBases.map((kb) => (
                <option key={kb.id} value={kb.id}>
                  {kb.name} ({kb.slug})
                </option>
              ))}
            </select>
          </div>
        </div>

        <span style={{ fontSize: 12, color: '#64748b' }}>
          Showing {filteredDocs.length} evidence file(s)
        </span>
      </div>

      {/* Evidence Table Card */}
      <div style={card}>
        {loading && documents.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Loader2 size={16} className="spin" /> Loading evidence corpus...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
            No evidence records found in this category.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '12px 14px' }}>Document ID</th>
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('name')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Document Name <ArrowUpDown size={11} />
                    </span>
                  </th>
                  <th style={{ padding: '12px 14px' }}>Knowledge Base</th>
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('documentType')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Document Type <ArrowUpDown size={11} />
                    </span>
                  </th>
                  {isAdmin && <th style={{ padding: '12px 14px' }}>Uploaded By</th>}
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('createdAt')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Upload Date &amp; Time <ArrowUpDown size={11} />
                    </span>
                  </th>
                  <th style={{ padding: '12px 14px' }}>Processing Status</th>
                  <th style={{ padding: '12px 14px' }}>Approval Status</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.map((doc) => {
                  const docType = getDocType(doc);
                  const approvalStatus = doc.approvalStatus || 'PENDING_APPROVAL';
                  const processingStatus = doc.processingStatus || 'COMPLETED';
                  const formattedDate = doc.createdAt ? new Date(doc.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'N/A';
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
                          {String(doc.id).slice(0, 10)}...
                        </code>
                      </td>
                      <td style={{ padding: '12px 14px', fontWeight: 600, color: '#f8fafc', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {doc.name || doc.originalFilename || 'Evidence File'}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          fontSize: 11,
                          color: '#a78bfa',
                          background: 'rgba(167, 139, 250, 0.1)',
                          border: '1px solid rgba(167, 139, 250, 0.25)',
                          padding: '2px 8px',
                          borderRadius: 5,
                          fontWeight: 600,
                        }}>
                          {doc.knowledgeBaseName || (knowledgeBases.find((k) => k.id === doc.knowledgeBaseId)?.name) || 'Primary'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 6,
                          background: docType === 'IMAGE' ? 'rgba(56, 189, 248, 0.15)' :
                                      docType === 'AUDIO' ? 'rgba(168, 85, 247, 0.15)' :
                                      docType === 'VIDEO' ? 'rgba(236, 72, 153, 0.15)' : 'rgba(148, 163, 184, 0.15)',
                          color: docType === 'IMAGE' ? '#38bdf8' :
                                 docType === 'AUDIO' ? '#a855f7' :
                                 docType === 'VIDEO' ? '#ec4899' : '#cbd5e1',
                        }}>
                          {getDocTypeIcon(docType)} {docType}
                        </span>
                      </td>
                      {isAdmin && (
                        <td style={{ padding: '12px 14px', color: '#94a3b8' }}>
                          <code style={{ fontSize: 11, color: '#cbd5e1' }}>{uploader}</code>
                        </td>
                      )}
                      <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {formattedDate}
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
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: approvalStatus === 'APPROVED' ? 'rgba(16, 185, 129, 0.15)' :
                                      approvalStatus === 'REJECTED' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                          color: approvalStatus === 'APPROVED' ? '#10b981' :
                                 approvalStatus === 'REJECTED' ? '#ef4444' : '#f59e0b',
                        }}>
                          {approvalStatus}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <button
                          onClick={() => setPreviewDoc(doc)}
                          style={actionBtnOpen}
                          title="Open Evidence File Preview"
                        >
                          <Eye size={13} /> Open Evidence
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* OPEN EVIDENCE MODAL PREVIEW */}
      {previewDoc && (
        <div style={modalOverlay} onClick={() => setPreviewDoc(null)}>
          <div style={modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 14, marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
                  {getDocTypeIcon(getDocType(previewDoc))} {previewDoc.name || previewDoc.originalFilename}
                </h3>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>
                  UUID: {previewDoc.id} · Type: {getDocType(previewDoc)}
                </span>
              </div>
              <button onClick={() => setPreviewDoc(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ maxHeight: '65vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Metadata strip */}
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', fontSize: 12, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                <div><span style={{ color: '#64748b' }}>Original Filename:</span> <strong style={{ color: '#f1f5f9' }}>{previewDoc.originalFilename || previewDoc.name}</strong></div>
                <div><span style={{ color: '#64748b' }}>MIME Type:</span> <strong style={{ color: '#f1f5f9' }}>{previewDoc.mimeType || 'Unknown'}</strong></div>
                <div><span style={{ color: '#64748b' }}>File Size:</span> <strong style={{ color: '#f1f5f9' }}>{previewDoc.fileSizeBytes ? `${(previewDoc.fileSizeBytes / 1024).toFixed(1)} KB` : 'N/A'}</strong></div>
                <div><span style={{ color: '#64748b' }}>Approval Status:</span> <strong style={{ color: '#f59e0b' }}>{previewDoc.approvalStatus || 'PENDING_APPROVAL'}</strong></div>
              </div>

              {/* Secure Inline Stream Preview */}
              <div style={{ background: '#020204', padding: 16, borderRadius: 10, border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                {getDocType(previewDoc) === 'IMAGE' ? (
                  <img
                    src={documentApi.getDocumentFileUrl(previewDoc.id)}
                    alt={previewDoc.name}
                    style={{ maxWidth: '100%', maxHeight: 380, borderRadius: 8, objectFit: 'contain' }}
                  />
                ) : getDocType(previewDoc) === 'AUDIO' ? (
                  <div style={{ padding: '20px 10px' }}>
                    <p style={{ fontSize: 13, color: '#cbd5e1', marginBottom: 12 }}>
                      Interactive Audio Player (Secure Backend Stream)
                    </p>
                    <audio
                      controls
                      src={documentApi.getDocumentFileUrl(previewDoc.id)}
                      style={{ width: '100%', borderRadius: 8 }}
                    />
                  </div>
                ) : getDocType(previewDoc) === 'VIDEO' ? (
                  <video
                    controls
                    src={documentApi.getDocumentFileUrl(previewDoc.id)}
                    style={{ maxWidth: '100%', maxHeight: 380, borderRadius: 8 }}
                  />
                ) : (
                  <iframe
                    src={documentApi.getDocumentFileUrl(previewDoc.id)}
                    title="Document Preview"
                    style={{ width: '100%', height: 380, border: 'none', borderRadius: 8, background: '#fff' }}
                  />
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
              <button onClick={() => setPreviewDoc(null)} style={ghostBtn}>
                Close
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
const actionBtnOpen = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 12px', borderRadius: 6, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { padding: '8px 16px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 13 };
const modalOverlay = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 };
const modalContent = { width: '100%', maxWidth: 720, background: '#0e0e17', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.6)' };
