import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database, Plus, Search, RefreshCw, Upload, Edit, Archive,
  RotateCcw, Trash2, Eye, X, CheckCircle2, AlertCircle,
  FileText, Image as ImageIcon, Mic, Video, Layers, Loader2, HardDrive
} from 'lucide-react';
import { documentApi } from '../../api/services/documentApi';
import { extractErrorMessage } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';

function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export default function KnowledgeBaseManagement() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // 'ALL' | 'ACTIVE' | 'ARCHIVED'

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', slug: '', visibility: 'PRIVATE' });
  const [createSubmitting, setCreateSubmitting] = useState(false);

  const [editKb, setEditKb] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', description: '', visibility: 'PRIVATE' });
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [detailsKb, setDetailsKb] = useState(null);
  const [deleteKb, setDeleteKb] = useState(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  // Fetch Knowledge Bases
  const fetchKnowledgeBases = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      const data = await documentApi.getKnowledgeBases();
      const list = Array.isArray(data) ? data : [];
      setKnowledgeBases(list);
    } catch (err) {
      console.error('Failed to load knowledge bases:', err);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKnowledgeBases(true);
  }, [fetchKnowledgeBases]);

  // Handle auto-slug creation
  const handleNameChange = (e) => {
    const val = e.target.value;
    const autoSlug = val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    setCreateForm((prev) => ({
      ...prev,
      name: val,
      slug: prev.slugModified ? prev.slug : autoSlug,
    }));
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim()) {
      setError('Knowledge Base name is required.');
      return;
    }

    setCreateSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: createForm.name.trim(),
        description: createForm.description.trim() || undefined,
        slug: createForm.slug.trim() || undefined,
        visibility: createForm.visibility,
        ownerId: user?.id || user?.userId || '71d7427c-bc80-46d9-a3fb-e5ee7d21f915',
      };
      await documentApi.createKnowledgeBase(payload);
      setSuccessMsg(`Knowledge Base "${createForm.name}" created successfully.`);
      setShowCreateModal(false);
      setCreateForm({ name: '', description: '', slug: '', visibility: 'PRIVATE' });
      fetchKnowledgeBases(false);
    } catch (err) {
      setError(`Failed to create knowledge base: ${extractErrorMessage(err)}`);
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editKb) return;

    setEditSubmitting(true);
    setError(null);
    try {
      await documentApi.updateKnowledgeBase(editKb.id, {
        name: editForm.name.trim(),
        description: editForm.description.trim() || undefined,
        visibility: editForm.visibility,
      });
      setSuccessMsg(`Knowledge Base "${editForm.name}" updated successfully.`);
      setEditKb(null);
      fetchKnowledgeBases(false);
    } catch (err) {
      setError(`Failed to update knowledge base: ${extractErrorMessage(err)}`);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleArchive = async (kb) => {
    try {
      await documentApi.archiveKnowledgeBase(kb.id);
      setSuccessMsg(`Knowledge Base "${kb.name}" archived.`);
      fetchKnowledgeBases(false);
    } catch (err) {
      setError(`Failed to archive knowledge base: ${extractErrorMessage(err)}`);
    }
  };

  const handleRestore = async (kb) => {
    try {
      await documentApi.restoreKnowledgeBase(kb.id);
      setSuccessMsg(`Knowledge Base "${kb.name}" restored.`);
      fetchKnowledgeBases(false);
    } catch (err) {
      setError(`Failed to restore knowledge base: ${extractErrorMessage(err)}`);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteKb) return;
    setDeleteSubmitting(true);
    setError(null);
    try {
      await documentApi.deleteKnowledgeBase(deleteKb.id);
      setSuccessMsg(`Knowledge Base "${deleteKb.name}" and associated FAISS index deleted.`);
      setDeleteKb(null);
      fetchKnowledgeBases(false);
    } catch (err) {
      setError(`Failed to delete knowledge base: ${extractErrorMessage(err)}`);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  // Filtered knowledge bases
  const filteredKbs = knowledgeBases.filter((kb) => {
    if (statusFilter !== 'ALL' && kb.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      (kb.name && kb.name.toLowerCase().includes(term)) ||
      (kb.slug && kb.slug.toLowerCase().includes(term)) ||
      (kb.description && kb.description.toLowerCase().includes(term)) ||
      (kb.id && String(kb.id).toLowerCase().includes(term))
    );
  });

  // Aggregated totals
  const totalKbs = knowledgeBases.length;
  const totalEvidence = knowledgeBases.reduce((acc, kb) => acc + (kb.totalDocuments || 0), 0);
  const totalBytes = knowledgeBases.reduce((acc, kb) => acc + (kb.totalSizeBytes || 0), 0);
  const totalDocs = knowledgeBases.reduce((acc, kb) => acc + (kb.documentCount || 0), 0);
  const totalImages = knowledgeBases.reduce((acc, kb) => acc + (kb.imageCount || 0), 0);
  const totalAudio = knowledgeBases.reduce((acc, kb) => acc + (kb.audioCount || 0), 0);
  const totalVideo = knowledgeBases.reduce((acc, kb) => acc + (kb.videoCount || 0), 0);

  return (
    <div style={{ padding: '24px 32px', maxWidth: 1400, margin: '0 auto' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Database size={26} color="#7c3aed" /> Knowledge Base Management
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: '#94a3b8' }}>
            Manage isolated multimodal corpora, access control, and dedicated FAISS vector indexes.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={() => fetchKnowledgeBases(true)}
            disabled={loading}
            style={secondaryBtn}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            style={primaryBtn}
          >
            <Plus size={16} /> New Knowledge Base
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div style={errorBox}>
          <AlertCircle size={16} color="#ef4444" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{error}</span>
          <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer' }}>
            <X size={14} />
          </button>
        </div>
      )}

      {successMsg && (
        <div style={successBox}>
          <CheckCircle2 size={16} color="#10b981" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} style={{ background: 'none', border: 'none', color: '#6ee7b7', cursor: 'pointer' }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Overview Metrics Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={statCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Active Knowledge Stores</span>
            <Layers size={18} color="#7c3aed" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 700, color: '#f8fafc' }}>{totalKbs}</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Isolated FAISS namespaces</div>
        </div>

        <div style={statCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Total Evidence Ingested</span>
            <Database size={18} color="#10b981" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 700, color: '#f8fafc' }}>{totalEvidence}</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Across all active knowledge bases</div>
        </div>

        <div style={statCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Multimodal Distribution</span>
            <FileText size={18} color="#38bdf8" />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
            <span style={{ fontSize: 12, color: '#6366f1' }}>{totalDocs} docs</span>
            <span style={{ fontSize: 12, color: '#10b981' }}>{totalImages} img</span>
            <span style={{ fontSize: 12, color: '#f59e0b' }}>{totalAudio} aud</span>
            <span style={{ fontSize: 12, color: '#a855f7' }}>{totalVideo} vid</span>
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Logical modality segmentation</div>
        </div>

        <div style={statCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Persistent Storage</span>
            <HardDrive size={18} color="#f59e0b" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 700, color: '#f8fafc' }}>{formatBytes(totalBytes)}</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Centralized evidence storage</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {['ALL', 'ACTIVE', 'ARCHIVED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              style={{
                ...filterTab,
                background: statusFilter === st ? '#7c3aed' : 'rgba(255, 255, 255, 0.04)',
                color: statusFilter === st ? '#ffffff' : '#94a3b8',
                borderColor: statusFilter === st ? '#7c3aed' : 'rgba(255, 255, 255, 0.08)',
              }}
            >
              {st}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', minWidth: 280 }}>
          <Search size={14} color="#64748b" style={{ position: 'absolute', left: 12, top: 11 }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, slug, ID..."
            style={searchInput}
          />
        </div>
      </div>

      {/* Table Card */}
      <div style={card}>
        {loading && knowledgeBases.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#94a3b8', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Loader2 size={16} className="spin" /> Loading knowledge bases...
          </div>
        ) : filteredKbs.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b' }}>
            No knowledge bases found matching current filter.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '14px 16px' }}>Knowledge Base</th>
                  <th style={{ padding: '14px 16px' }}>Visibility</th>
                  <th style={{ padding: '14px 16px' }}>Status</th>
                  <th style={{ padding: '14px 16px' }}>Evidence Modalities</th>
                  <th style={{ padding: '14px 16px' }}>Lifecycle Status</th>
                  <th style={{ padding: '14px 16px' }}>Storage</th>
                  <th style={{ padding: '14px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredKbs.map((kb) => {
                  const isArchived = kb.status === 'ARCHIVED';
                  return (
                    <tr
                      key={kb.id}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontWeight: 600, color: '#f8fafc', fontSize: 14 }}>{kb.name}</div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 3 }}>
                          <code style={{ fontSize: 11, color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '1px 5px', borderRadius: 4 }}>
                            {kb.slug}
                          </code>
                          <span style={{ fontSize: 11, color: '#64748b' }}>• ID: {String(kb.id).slice(0, 8)}...</span>
                        </div>
                        {kb.description && (
                          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {kb.description}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '14px 16px' }}>
                        <span style={getVisibilityBadge(kb.visibility)}>{kb.visibility || 'PRIVATE'}</span>
                      </td>

                      <td style={{ padding: '14px 16px' }}>
                        <span style={getStatusBadge(kb.status)}>{kb.status || 'ACTIVE'}</span>
                      </td>

                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span style={modalityBadge('#6366f1')} title="Text Documents">
                            <FileText size={11} /> {kb.documentCount || 0}
                          </span>
                          <span style={modalityBadge('#10b981')} title="Images">
                            <ImageIcon size={11} /> {kb.imageCount || 0}
                          </span>
                          <span style={modalityBadge('#f59e0b')} title="Audio Files">
                            <Mic size={11} /> {kb.audioCount || 0}
                          </span>
                          <span style={modalityBadge('#a855f7')} title="Videos">
                            <Video size={11} /> {kb.videoCount || 0}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11 }}>
                          <span style={{ color: '#10b981' }}>Indexed: {kb.indexedCount || 0}</span>
                          <span style={{ color: '#f59e0b' }}>Pending Appr: {kb.pendingApprovalCount || 0}</span>
                          {kb.failedCount > 0 && <span style={{ color: '#ef4444' }}>Failed: {kb.failedCount}</span>}
                        </div>
                      </td>

                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: 13, color: '#f1f5f9', fontWeight: 600 }}>{formatBytes(kb.totalSizeBytes)}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>{kb.totalDocuments || 0} items</div>
                      </td>

                      <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => navigate(`/controller/upload?kb=${kb.id}`)}
                            title="Upload Evidence to this Knowledge Base"
                            style={actionBtn('#7c3aed')}
                          >
                            <Upload size={14} /> Upload
                          </button>

                          <button
                            type="button"
                            onClick={() => setDetailsKb(kb)}
                            title="View Knowledge Base Details & Statistics"
                            style={actionBtn('#38bdf8')}
                          >
                            <Eye size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditKb(kb);
                              setEditForm({
                                name: kb.name || '',
                                description: kb.description || '',
                                visibility: kb.visibility || 'PRIVATE',
                              });
                            }}
                            title="Edit Knowledge Base"
                            style={actionBtn('#f59e0b')}
                          >
                            <Edit size={14} />
                          </button>

                          {isArchived ? (
                            <button
                              type="button"
                              onClick={() => handleRestore(kb)}
                              title="Restore Knowledge Base"
                              style={actionBtn('#10b981')}
                            >
                              <RotateCcw size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleArchive(kb)}
                              title="Archive Knowledge Base"
                              style={actionBtn('#94a3b8')}
                            >
                              <Archive size={14} />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setDeleteKb(kb)}
                            title="Delete Knowledge Base"
                            style={actionBtn('#ef4444')}
                          >
                            <Trash2 size={14} />
                          </button>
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

      {/* CREATE MODAL */}
      {showCreateModal && (
        <div style={modalBackdrop}>
          <div style={modalBox}>
            <div style={modalHeader}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={18} color="#7c3aed" /> Create Knowledge Base
              </h3>
              <button onClick={() => setShowCreateModal(false)} style={iconCloseBtn}><X size={16} /></button>
            </div>

            <form onSubmit={handleCreateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={formLabel}>Knowledge Base Name *</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={handleNameChange}
                  placeholder="e.g. Artificial Intelligence"
                  style={formInput}
                />
              </div>

              <div>
                <label style={formLabel}>Slug (URI Identifier)</label>
                <input
                  type="text"
                  value={createForm.slug}
                  onChange={(e) => setCreateForm({ ...createForm, slug: e.target.value, slugModified: true })}
                  placeholder="e.g. artificial-intelligence"
                  style={formInput}
                />
                <span style={{ fontSize: 11, color: '#64748b' }}>Used for physical storage and isolated vector indexing namespace.</span>
              </div>

              <div>
                <label style={formLabel}>Visibility</label>
                <select
                  value={createForm.visibility}
                  onChange={(e) => setCreateForm({ ...createForm, visibility: e.target.value })}
                  style={formSelect}
                >
                  <option value="PRIVATE">PRIVATE (Owner and authorized roles only)</option>
                  <option value="SHARED">SHARED (Team members with explicit grants)</option>
                  <option value="PUBLIC">PUBLIC (All authenticated users)</option>
                </select>
              </div>

              <div>
                <label style={formLabel}>Description</label>
                <textarea
                  rows={3}
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  placeholder="Describe the scope and domain of evidence in this knowledge base..."
                  style={formTextarea}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setShowCreateModal(false)} style={secondaryBtn}>Cancel</button>
                <button type="submit" disabled={createSubmitting} style={primaryBtn}>
                  {createSubmitting ? <><Loader2 size={14} className="spin" /> Creating...</> : 'Create Knowledge Base'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {editKb && (
        <div style={modalBackdrop}>
          <div style={modalBox}>
            <div style={modalHeader}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Edit size={18} color="#f59e0b" /> Edit Knowledge Base
              </h3>
              <button onClick={() => setEditKb(null)} style={iconCloseBtn}><X size={16} /></button>
            </div>

            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={formLabel}>Name *</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  style={formInput}
                />
              </div>

              <div>
                <label style={formLabel}>Visibility</label>
                <select
                  value={editForm.visibility}
                  onChange={(e) => setEditForm({ ...editForm, visibility: e.target.value })}
                  style={formSelect}
                >
                  <option value="PRIVATE">PRIVATE</option>
                  <option value="SHARED">SHARED</option>
                  <option value="PUBLIC">PUBLIC</option>
                </select>
              </div>

              <div>
                <label style={formLabel}>Description</label>
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  style={formTextarea}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setEditKb(null)} style={secondaryBtn}>Cancel</button>
                <button type="submit" disabled={editSubmitting} style={primaryBtn}>
                  {editSubmitting ? <><Loader2 size={14} className="spin" /> Updating...</> : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW DETAILS MODAL */}
      {detailsKb && (
        <div style={modalBackdrop}>
          <div style={modalBox}>
            <div style={modalHeader}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Database size={18} color="#38bdf8" /> Knowledge Base Details
              </h3>
              <button onClick={() => setDetailsKb(null)} style={iconCloseBtn}><X size={16} /></button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13 }}>
              <div>
                <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' }}>Name</span>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>{detailsKb.name}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' }}>Slug / Namespace</span>
                  <div style={{ fontFamily: 'monospace', color: '#a78bfa' }}>{detailsKb.slug}</div>
                </div>
                <div>
                  <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' }}>UUID</span>
                  <div style={{ fontFamily: 'monospace', fontSize: 11, color: '#cbd5e1' }}>{detailsKb.id}</div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' }}>Visibility</span>
                  <div style={{ marginTop: 4 }}><span style={getVisibilityBadge(detailsKb.visibility)}>{detailsKb.visibility}</span></div>
                </div>
                <div>
                  <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' }}>Status</span>
                  <div style={{ marginTop: 4 }}><span style={getStatusBadge(detailsKb.status)}>{detailsKb.status}</span></div>
                </div>
              </div>

              <div style={{ padding: '12px 16px', background: 'rgba(255, 255, 255, 0.03)', borderRadius: 8, border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', display: 'block', marginBottom: 8 }}>Evidence Breakdown</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, textAlign: 'center' }}>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#6366f1' }}>{detailsKb.documentCount || 0}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>Documents</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#10b981' }}>{detailsKb.imageCount || 0}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>Images</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#f59e0b' }}>{detailsKb.audioCount || 0}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>Audio</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#a855f7' }}>{detailsKb.videoCount || 0}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>Videos</div>
                  </div>
                </div>
              </div>

              <div>
                <span style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' }}>Physical Storage Path</span>
                <div style={{ fontFamily: 'monospace', fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  storage/evidence/{detailsKb.id}/ &bull; storage/faiss/indexes/{detailsKb.id}/
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" onClick={() => setDetailsKb(null)} style={secondaryBtn}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteKb && (
        <div style={modalBackdrop}>
          <div style={modalBox}>
            <div style={modalHeader}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Trash2 size={18} color="#ef4444" /> Delete Knowledge Base
              </h3>
              <button onClick={() => setDeleteKb(null)} style={iconCloseBtn}><X size={16} /></button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete knowledge base <strong style={{ color: '#f8fafc' }}>"{deleteKb.name}"</strong>?
              </p>
              <div style={{ padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 8, fontSize: 12, color: '#fca5a5' }}>
                <strong>Warning:</strong> This will delete all associated evidence records, staged chunks, and permanently purge the physical FAISS index directory for this knowledge base.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setDeleteKb(null)} style={secondaryBtn}>Cancel</button>
                <button
                  type="button"
                  onClick={handleDeleteConfirm}
                  disabled={deleteSubmitting}
                  style={{ ...primaryBtn, background: '#ef4444' }}
                >
                  {deleteSubmitting ? <><Loader2 size={14} className="spin" /> Deleting...</> : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Styling definitions
const primaryBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 16px',
  background: '#7c3aed',
  color: '#ffffff',
  border: 'none',
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'opacity 0.15s ease',
};

const secondaryBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 14px',
  background: 'rgba(255, 255, 255, 0.05)',
  color: '#cbd5e1',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

const actionBtn = (color) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '5px 10px',
  background: `${color}15`,
  color: color,
  border: `1px solid ${color}30`,
  borderRadius: 6,
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
});

const filterTab = {
  padding: '6px 14px',
  borderRadius: 8,
  border: '1px solid',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 0.15s ease',
};

const searchInput = {
  width: '100%',
  padding: '8px 14px 8px 34px',
  background: 'rgba(255, 255, 255, 0.04)',
  border: '1px solid rgba(255, 255, 255, 0.08)',
  borderRadius: 8,
  color: '#f8fafc',
  fontSize: 13,
  outline: 'none',
};

const card = {
  background: 'rgba(255, 255, 255, 0.02)',
  border: '1px solid rgba(255, 255, 255, 0.06)',
  borderRadius: 12,
  overflow: 'hidden',
};

const statCard = {
  background: 'rgba(255, 255, 255, 0.02)',
  border: '1px solid rgba(255, 255, 255, 0.06)',
  borderRadius: 12,
  padding: '16px 20px',
};

const errorBox = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '10px 16px',
  background: 'rgba(239, 68, 68, 0.1)',
  border: '1px solid rgba(239, 68, 68, 0.3)',
  borderRadius: 8,
  color: '#fca5a5',
  fontSize: 13,
  marginBottom: 16,
};

const successBox = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '10px 16px',
  background: 'rgba(16, 185, 129, 0.1)',
  border: '1px solid rgba(16, 185, 129, 0.3)',
  borderRadius: 8,
  color: '#6ee7b7',
  fontSize: 13,
  marginBottom: 16,
};

const getVisibilityBadge = (vis) => {
  const map = {
    PUBLIC: { bg: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: 'rgba(16, 185, 129, 0.3)' },
    SHARED: { bg: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: 'rgba(245, 158, 11, 0.3)' },
    PRIVATE: { bg: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', border: 'rgba(56, 189, 248, 0.3)' },
  };
  const conf = map[vis] || map.PRIVATE;
  return {
    padding: '3px 8px',
    borderRadius: 6,
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: '0.04em',
    background: conf.bg,
    color: conf.color,
    border: `1px solid ${conf.border}`,
  };
};

const getStatusBadge = (st) => {
  const map = {
    ACTIVE: { bg: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: 'rgba(16, 185, 129, 0.3)' },
    ARCHIVED: { bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' },
    DELETED: { bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: 'rgba(239, 68, 68, 0.3)' },
  };
  const conf = map[st] || map.ACTIVE;
  return {
    padding: '3px 8px',
    borderRadius: 6,
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: '0.04em',
    background: conf.bg,
    color: conf.color,
    border: `1px solid ${conf.border}`,
  };
};

const modalityBadge = (color) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  padding: '2px 7px',
  borderRadius: 5,
  fontSize: 11,
  fontWeight: 600,
  background: `${color}15`,
  color: color,
  border: `1px solid ${color}30`,
});

const modalBackdrop = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(0, 0, 0, 0.75)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  backdropFilter: 'blur(4px)',
};

const modalBox = {
  background: '#0d0d15',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: 14,
  padding: 24,
  width: '100%',
  maxWidth: 520,
  boxShadow: '0 20px 40px rgba(0, 0, 0, 0.5)',
};

const modalHeader = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 20,
};

const iconCloseBtn = {
  background: 'none',
  border: 'none',
  color: '#94a3b8',
  cursor: 'pointer',
};

const formLabel = {
  display: 'block',
  fontSize: 12,
  fontWeight: 600,
  color: '#cbd5e1',
  marginBottom: 6,
};

const formInput = {
  width: '100%',
  padding: '8px 12px',
  background: 'rgba(255, 255, 255, 0.04)',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: 8,
  color: '#f8fafc',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
};

const formSelect = {
  width: '100%',
  padding: '8px 12px',
  background: '#161622',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: 8,
  color: '#f8fafc',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
};

const formTextarea = {
  width: '100%',
  padding: '8px 12px',
  background: 'rgba(255, 255, 255, 0.04)',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: 8,
  color: '#f8fafc',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
  resize: 'vertical',
};
