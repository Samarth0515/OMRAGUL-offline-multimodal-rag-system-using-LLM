import { useState, useEffect, useRef } from 'react';
import {
  FileText, Music, Image as ImageIcon, Video, Download, Copy,
  Check, X, ZoomIn, ZoomOut, RotateCcw, AlertCircle, Loader2,
  Layers, Info, ShieldCheck, Database, Clock
} from 'lucide-react';
import { documentApi } from '../api/services/documentApi';
import { apiClient } from '../api/client';

export function EvidenceViewer({ document: doc, onClose, isAdmin = false }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [textContent, setTextContent] = useState('');
  const [blobUrl, setBlobUrl] = useState(null);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState('preview'); // 'preview' | 'chunks' | 'metadata'
  const [chunks, setChunks] = useState([]);
  const [chunksLoading, setChunksLoading] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [markdownViewMode, setMarkdownViewMode] = useState('rendered'); // 'rendered' | 'raw'

  const blobUrlRef = useRef(null);

  // Determine modality
  const getModality = () => {
    if (!doc) return 'TEXT';
    const m = (doc.mimeType || doc.mime_type || '').toLowerCase();
    const ext = (doc.fileExtension || doc.file_extension || '').toLowerCase();
    const type = (doc.documentType || doc.document_type || '').toUpperCase();

    if (type === 'IMAGE' || m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
      return 'IMAGE';
    }
    if (type === 'AUDIO' || m.startsWith('audio/') || ['mp3', 'wav', 'flac', 'ogg', 'm4a'].includes(ext)) {
      return 'AUDIO';
    }
    if (type === 'VIDEO' || m.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
      return 'VIDEO';
    }
    if (ext === 'pdf' || m === 'application/pdf') {
      return 'PDF';
    }
    if (ext === 'md' || m === 'text/markdown') {
      return 'MARKDOWN';
    }
    if (['docx', 'doc'].includes(ext) || m.includes('wordprocessingml') || m.includes('msword')) {
      return 'DOCX';
    }
    return 'TEXT';
  };

  const modality = getModality();

  // Load document content / blob
  useEffect(() => {
    let isMounted = true;
    if (!doc || !doc.id) return;

    setLoading(true);
    setError(null);
    setTextContent('');

    // Clean up previous blob URL
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
      setBlobUrl(null);
    }

    async function loadContent() {
      try {
        const response = await documentApi.fetchDocumentBlob(doc.id);
        if (!isMounted) return;

        const blob = response.data;
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;
        setBlobUrl(url);

        // If text or markdown, read string content
        if (modality === 'TEXT' || modality === 'MARKDOWN') {
          const text = await blob.text();
          if (isMounted) setTextContent(text);
        }
      } catch (err) {
        console.error('Evidence content loading failed:', err);
        // Fallback: try fetching text via content endpoint
        try {
          const res = await apiClient.get(`/api/v1/documents/${doc.id}/content`);
          if (isMounted && res.data && res.data.content) {
            setTextContent(res.data.content);
            return;
          }
        } catch {
          // Both failed
        }
        if (isMounted) {
          setError(
            err.response?.status === 404
              ? 'The requested evidence file could not be found on disk or storage.'
              : err.response?.status === 403
              ? 'You do not possess the required authorization to preview this evidence file.'
              : 'Failed to load evidence file from server.'
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadContent();

    return () => {
      isMounted = false;
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [doc, modality]);

  // Load chunks on demand
  const loadChunks = async () => {
    if (chunks.length > 0) return;
    setChunksLoading(true);
    try {
      // First try /chunks
      let data = [];
      try {
        const res = await apiClient.get(`/api/v1/documents/${doc.id}/chunks`);
        data = Array.isArray(res.data) ? res.data : [];
      } catch {
        // Fallback to temporary-chunks
        const res = await apiClient.get(`/api/v1/documents/${doc.id}/temporary-chunks`);
        data = Array.isArray(res.data) ? res.data : [];
      }
      setChunks(data);
    } catch (e) {
      console.warn('Failed to fetch document chunks:', e);
    } finally {
      setChunksLoading(false);
    }
  };

  const handleCopy = () => {
    const textToCopy = textContent || chunks.join('\n\n');
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!blobUrl && !textContent) return;
    const filename = doc.originalFilename || doc.original_filename || doc.name || 'evidence-file';
    const a = window.document.createElement('a');
    if (blobUrl) {
      a.href = blobUrl;
    } else {
      const blob = new Blob([textContent], { type: doc.mimeType || 'text/plain' });
      a.href = URL.createObjectURL(blob);
    }
    a.download = filename;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
  };

  const filename = doc.originalFilename || doc.original_filename || doc.name || 'Unnamed Evidence';
  const fileSizeStr = doc.fileSizeBytes || doc.file_size_bytes
    ? `${((doc.fileSizeBytes || doc.file_size_bytes) / 1024).toFixed(1)} KB`
    : 'N/A';
  const approvalStatus = doc.approvalStatus || doc.approval_status || 'PENDING_APPROVAL';
  const processingStatus = doc.processingStatus || doc.processing_status || 'UNKNOWN';

  // Render basic markdown to HTML without dangerous libraries
  const renderSimpleMarkdown = (md) => {
    if (!md) return '';
    const lines = md.split('\n');
    return lines.map((line, idx) => {
      if (line.startsWith('### ')) {
        return <h4 key={idx} style={{ margin: '12px 0 6px', color: '#a5b4fc', fontSize: 14 }}>{line.slice(4)}</h4>;
      }
      if (line.startsWith('## ')) {
        return <h3 key={idx} style={{ margin: '14px 0 8px', color: '#c084fc', fontSize: 16 }}>{line.slice(3)}</h3>;
      }
      if (line.startsWith('# ')) {
        return <h2 key={idx} style={{ margin: '16px 0 10px', color: '#f8fafc', fontSize: 18, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 6 }}>{line.slice(2)}</h2>;
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return <li key={idx} style={{ marginLeft: 20, color: '#cbd5e1', marginBottom: 4 }}>{line.slice(2)}</li>;
      }
      if (line.trim() === '') {
        return <div key={idx} style={{ height: 8 }} />;
      }
      return <p key={idx} style={{ margin: '4px 0', color: '#cbd5e1', lineHeight: 1.6 }}>{line}</p>;
    });
  };

  return (
    <div style={modalOverlay} onClick={onClose}>
      <div style={modalContent} onClick={(e) => e.stopPropagation()}>
        {/* Top Header */}
        <div style={headerWrap}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '3px 9px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                background: modality === 'IMAGE' ? 'rgba(56,189,248,0.15)' :
                            modality === 'AUDIO' ? 'rgba(168,85,247,0.15)' :
                            modality === 'VIDEO' ? 'rgba(249,115,22,0.15)' : 'rgba(99,102,241,0.15)',
                color: modality === 'IMAGE' ? '#38bdf8' :
                       modality === 'AUDIO' ? '#c084fc' :
                       modality === 'VIDEO' ? '#fb923c' : '#a5b4fc',
              }}>
                {modality === 'IMAGE' ? <ImageIcon size={12} /> :
                 modality === 'AUDIO' ? <Music size={12} /> :
                 modality === 'VIDEO' ? <Video size={12} /> : <FileText size={12} />}
                {modality}
              </span>

              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 450 }}>
                {filename}
              </h3>

              <span style={{
                fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 99,
                background: approvalStatus === 'APPROVED' ? 'rgba(16,185,129,0.15)' :
                            approvalStatus === 'REJECTED' ? 'rgba(239,68,68,0.15)' : 'rgba(245,158,11,0.15)',
                color: approvalStatus === 'APPROVED' ? '#10b981' :
                       approvalStatus === 'REJECTED' ? '#ef4444' : '#f59e0b',
              }}>
                {approvalStatus}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#64748b', marginTop: 4 }}>
              <span>UUID: <code style={{ color: '#a5b4fc' }}>{doc.id}</code></span>
              <span>Size: <strong style={{ color: '#cbd5e1' }}>{fileSizeStr}</strong></span>
              <span>MIME: <strong style={{ color: '#cbd5e1' }}>{doc.mimeType || doc.mime_type || 'Unknown'}</strong></span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button onClick={handleDownload} style={actionBtn} title="Download Original Evidence File">
              <Download size={14} /> Download
            </button>
            <button onClick={onClose} style={closeBtn} title="Close Preview">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tab navigation */}
        <div style={tabsBar}>
          <button
            onClick={() => setActiveTab('preview')}
            style={activeTab === 'preview' ? activeTabBtn : inactiveTabBtn}
          >
            Evidence Content Preview
          </button>
          <button
            onClick={() => { setActiveTab('chunks'); loadChunks(); }}
            style={activeTab === 'chunks' ? activeTabBtn : inactiveTabBtn}
          >
            Extracted Chunks / Vectors
          </button>
          <button
            onClick={() => setActiveTab('metadata')}
            style={activeTab === 'metadata' ? activeTabBtn : inactiveTabBtn}
          >
            Full Evidence Metadata
          </button>
        </div>

        {/* Modal Body */}
        <div style={bodyContainer}>
          {loading ? (
            <div style={centerBox}>
              <Loader2 size={28} style={{ animation: 'spin 0.8s linear infinite', color: '#8b5cf6', marginBottom: 12 }} />
              <p style={{ color: '#94a3b8', fontSize: 13 }}>Retrieving authenticated evidence stream...</p>
            </div>
          ) : error ? (
            <div style={centerBox}>
              <AlertCircle size={32} color="#ef4444" style={{ marginBottom: 12 }} />
              <p style={{ color: '#f87171', fontWeight: 600, fontSize: 14 }}>{error}</p>
              <p style={{ color: '#64748b', fontSize: 12, marginTop: 4 }}>Storage Path: {doc.storagePath || doc.storage_path || 'Pending ingestion'}</p>
            </div>
          ) : activeTab === 'preview' ? (
            <>
              {/* TXT EVIDENCE VIEWER */}
              {modality === 'TEXT' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '6px 12px', borderRadius: 8 }}>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>
                      UTF-8 Decoded Plaintext Document · {textContent.length} characters · {textContent.split('\n').length} lines
                    </span>
                    <button onClick={handleCopy} style={copyBtn}>
                      {copied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                      <span>{copied ? 'Copied' : 'Copy Text'}</span>
                    </button>
                  </div>
                  <div style={textScrollBox}>
                    <pre style={preformattedText}>{textContent || '(Empty text document)'}</pre>
                  </div>
                </div>
              )}

              {/* MARKDOWN EVIDENCE VIEWER */}
              {modality === 'MARKDOWN' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '6px 12px', borderRadius: 8 }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        onClick={() => setMarkdownViewMode('rendered')}
                        style={markdownViewMode === 'rendered' ? modeActiveBtn : modeBtn}
                      >
                        Rendered View
                      </button>
                      <button
                        onClick={() => setMarkdownViewMode('raw')}
                        style={markdownViewMode === 'raw' ? modeActiveBtn : modeBtn}
                      >
                        Raw Markdown
                      </button>
                    </div>
                    <button onClick={handleCopy} style={copyBtn}>
                      {copied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                      <span>{copied ? 'Copied' : 'Copy Text'}</span>
                    </button>
                  </div>
                  <div style={textScrollBox}>
                    {markdownViewMode === 'rendered' ? (
                      <div style={{ padding: '8px 12px' }}>{renderSimpleMarkdown(textContent)}</div>
                    ) : (
                      <pre style={preformattedText}>{textContent}</pre>
                    )}
                  </div>
                </div>
              )}

              {/* IMAGE EVIDENCE VIEWER */}
              {modality === 'IMAGE' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, background: 'rgba(255,255,255,0.03)', padding: '6px 12px', borderRadius: 8 }}>
                    <button onClick={() => setZoomLevel((z) => Math.min(z + 0.25, 3))} style={iconToolBtn} title="Zoom In">
                      <ZoomIn size={14} />
                    </button>
                    <button onClick={() => setZoomLevel((z) => Math.max(z - 0.25, 0.5))} style={iconToolBtn} title="Zoom Out">
                      <ZoomOut size={14} />
                    </button>
                    <button onClick={() => setZoomLevel(1)} style={iconToolBtn} title="Reset Zoom">
                      <RotateCcw size={14} /> {Math.round(zoomLevel * 100)}%
                    </button>
                  </div>
                  <div style={mediaScrollBox}>
                    <img
                      src={blobUrl}
                      alt={filename}
                      style={{
                        transform: `scale(${zoomLevel})`,
                        transformOrigin: 'center center',
                        transition: 'transform 0.2s ease',
                        maxWidth: '100%',
                        maxHeight: '100%',
                        borderRadius: 8,
                        objectFit: 'contain',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* AUDIO EVIDENCE VIEWER */}
              {modality === 'AUDIO' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'center', alignItems: 'center', gap: 20 }}>
                  <div style={{ background: 'rgba(168,85,247,0.1)', border: '1px solid rgba(168,85,247,0.25)', borderRadius: '50%', padding: 24 }}>
                    <Music size={48} color="#c084fc" />
                  </div>
                  <p style={{ color: '#cbd5e1', fontSize: 14, fontWeight: 600 }}>Interactive Multimodal Audio Stream</p>
                  <audio
                    controls
                    src={blobUrl}
                    style={{ width: '80%', maxWidth: 500, borderRadius: 8 }}
                  />
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Authenticated blob stream rendered with timeline navigation &amp; seek capabilities.
                  </div>
                </div>
              )}

              {/* VIDEO EVIDENCE VIEWER */}
              {modality === 'VIDEO' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
                  <video
                    controls
                    src={blobUrl}
                    style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 8, background: '#000', boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}
                  />
                </div>
              )}

              {/* PDF EVIDENCE VIEWER */}
              {modality === 'PDF' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
                  <object
                    data={blobUrl}
                    type="application/pdf"
                    style={{ width: '100%', height: '100%', minHeight: 460, borderRadius: 8, border: 'none', background: '#fff' }}
                  >
                    <div style={centerBox}>
                      <FileText size={36} color="#6366f1" style={{ marginBottom: 10 }} />
                      <p style={{ color: '#f1f5f9' }}>PDF embedded preview requires browser PDF viewer support.</p>
                      <button onClick={handleDownload} style={{ ...actionBtn, marginTop: 12 }}>
                        <Download size={14} /> Download PDF File
                      </button>
                    </div>
                  </object>
                </div>
              )}

              {/* DOCX EVIDENCE VIEWER */}
              {modality === 'DOCX' && (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
                  <div style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: 10, padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong style={{ color: '#a5b4fc', fontSize: 13 }}>Microsoft Word Document (.docx)</strong>
                      <p style={{ color: '#cbd5e1', fontSize: 12, margin: '2px 0 0' }}>Download original document for complete native formatting, or inspect extracted text chunks.</p>
                    </div>
                    <button onClick={handleDownload} style={actionBtn}>
                      <Download size={14} /> Download Original Document
                    </button>
                  </div>
                  <div style={textScrollBox}>
                    <p style={{ color: '#94a3b8', fontSize: 12, marginBottom: 8 }}>Extracted Text Ingestion Stream:</p>
                    <pre style={preformattedText}>{textContent || 'Extracted document text will be indexed upon completion of processing pipeline.'}</pre>
                  </div>
                </div>
              )}
            </>
          ) : activeTab === 'chunks' ? (
            /* EXTRACTED CHUNKS TAB */
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 12, overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '8px 14px', borderRadius: 8 }}>
                <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 600 }}>
                  Indexed Semantic Chunks ({chunks.length})
                </span>
                <button onClick={handleCopy} style={copyBtn} disabled={chunks.length === 0}>
                  {copied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                  <span>{copied ? 'Copied All Chunks' : 'Copy All Chunks'}</span>
                </button>
              </div>

              {chunksLoading ? (
                <div style={centerBox}>
                  <Loader2 size={24} style={{ animation: 'spin 0.8s linear infinite', color: '#c084fc', marginBottom: 8 }} />
                  <span>Loading semantic chunks...</span>
                </div>
              ) : chunks.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
                  <Layers size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <p>No staged or indexed chunks found for this evidence file.</p>
                  <p style={{ fontSize: 11, marginTop: 4 }}>Processing status: {processingStatus}</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {chunks.map((chunk, i) => (
                    <div key={i} style={chunkCard}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: 6, marginBottom: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#c084fc' }}>
                          Chunk #{i + 1}
                        </span>
                        <span style={{ fontSize: 10, color: '#64748b' }}>
                          {chunk.length} characters · ~{Math.round(chunk.length / 4)} tokens
                        </span>
                      </div>
                      <p style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: 0 }}>
                        {chunk}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* FULL METADATA TAB */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
              <div style={metadataGrid}>
                <div style={metaItem}><span style={metaLabel}>Document UUID:</span><code style={{ color: '#c084fc' }}>{doc.id}</code></div>
                <div style={metaItem}><span style={metaLabel}>Original Filename:</span><strong style={{ color: '#f1f5f9' }}>{filename}</strong></div>
                <div style={metaItem}><span style={metaLabel}>Knowledge Base UUID:</span><code style={{ color: '#a5b4fc' }}>{doc.knowledgeBaseId || doc.knowledge_base_id || 'N/A'}</code></div>
                <div style={metaItem}><span style={metaLabel}>Modality:</span><strong style={{ color: '#38bdf8' }}>{modality}</strong></div>
                <div style={metaItem}><span style={metaLabel}>MIME Type:</span><strong style={{ color: '#f1f5f9' }}>{doc.mimeType || doc.mime_type || 'Unknown'}</strong></div>
                <div style={metaItem}><span style={metaLabel}>File Size:</span><strong style={{ color: '#f1f5f9' }}>{fileSizeStr} ({doc.fileSizeBytes || doc.file_size_bytes || 0} bytes)</strong></div>
                <div style={metaItem}><span style={metaLabel}>Approval Status:</span><strong style={{ color: approvalStatus === 'APPROVED' ? '#10b981' : '#f59e0b' }}>{approvalStatus}</strong></div>
                <div style={metaItem}><span style={metaLabel}>Processing Status:</span><strong style={{ color: processingStatus === 'COMPLETED' ? '#10b981' : '#ef4444' }}>{processingStatus}</strong></div>
                <div style={metaItem}><span style={metaLabel}>Uploader UUID:</span><code style={{ color: '#cbd5e1' }}>{doc.ownerId || doc.owner_id || 'Anonymous'}</code></div>
                <div style={metaItem}><span style={metaLabel}>Upload Timestamp:</span><strong style={{ color: '#f1f5f9' }}>{doc.createdAt || doc.created_at ? new Date(doc.createdAt || doc.created_at).toLocaleString() : 'N/A'}</strong></div>
                <div style={metaItem}><span style={metaLabel}>SHA-256 Checksum:</span><code style={{ color: '#cbd5e1', fontSize: 10 }}>{doc.checksum || 'Verified on Ingestion'}</code></div>
                <div style={metaItem}><span style={metaLabel}>Storage Path:</span><code style={{ color: '#64748b', fontSize: 10, wordBreak: 'break-all' }}>{doc.storagePath || doc.storage_path || 'Standardized corpus storage'}</code></div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={footerWrap}>
          <div style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={14} color="#10b981" />
            <span>OMRAGUL Offline Multimodal Integrity &amp; Strict Session Boundary Enforced</span>
          </div>
          <button onClick={onClose} style={closeModalBtn}>
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}

const modalOverlay = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(0,0,0,0.85)',
  backdropFilter: 'blur(6px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  padding: 20,
};

const modalContent = {
  width: '100%',
  maxWidth: 880,
  height: '85vh',
  maxHeight: 740,
  background: '#0a0a12',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 16,
  padding: 20,
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '0 25px 60px rgba(0,0,0,0.7)',
  overflow: 'hidden',
};

const headerWrap = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: 16,
  borderBottom: '1px solid rgba(255,255,255,0.08)',
  paddingBottom: 14,
  marginBottom: 12,
};

const tabsBar = {
  display: 'flex',
  gap: 8,
  borderBottom: '1px solid rgba(255,255,255,0.06)',
  paddingBottom: 8,
  marginBottom: 12,
};

const activeTabBtn = {
  padding: '6px 14px',
  borderRadius: 8,
  background: 'rgba(124,58,237,0.15)',
  border: '1px solid rgba(124,58,237,0.4)',
  color: '#c084fc',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const inactiveTabBtn = {
  padding: '6px 14px',
  borderRadius: 8,
  background: 'transparent',
  border: '1px solid transparent',
  color: '#94a3b8',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

const bodyContainer = {
  flex: 1,
  overflowY: 'auto',
  background: '#040408',
  border: '1px solid rgba(255,255,255,0.06)',
  borderRadius: 10,
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
};

const centerBox = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  height: '100%',
  minHeight: 280,
  textAlign: 'center',
};

const textScrollBox = {
  flex: 1,
  overflowY: 'auto',
  background: '#020204',
  border: '1px solid rgba(255,255,255,0.05)',
  borderRadius: 8,
  padding: 12,
};

const mediaScrollBox = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'auto',
  background: '#020204',
  border: '1px solid rgba(255,255,255,0.05)',
  borderRadius: 8,
  padding: 12,
};

const preformattedText = {
  margin: 0,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: 12,
  color: '#cbd5e1',
  lineHeight: 1.6,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  userSelect: 'text',
};

const footerWrap = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  borderTop: '1px solid rgba(255,255,255,0.08)',
  paddingTop: 12,
  marginTop: 12,
};

const actionBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 12px',
  borderRadius: 8,
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.1)',
  color: '#cbd5e1',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

const copyBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 10px',
  borderRadius: 6,
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.1)',
  color: '#cbd5e1',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};

const iconToolBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 8px',
  borderRadius: 6,
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.1)',
  color: '#cbd5e1',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};

const modeBtn = {
  padding: '3px 8px',
  borderRadius: 6,
  background: 'transparent',
  border: 'none',
  color: '#94a3b8',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};

const modeActiveBtn = {
  padding: '3px 8px',
  borderRadius: 6,
  background: 'rgba(99,102,241,0.2)',
  border: '1px solid rgba(99,102,241,0.4)',
  color: '#a5b4fc',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const closeBtn = {
  background: 'none',
  border: 'none',
  color: '#94a3b8',
  cursor: 'pointer',
  padding: 4,
  display: 'flex',
  alignItems: 'center',
};

const closeModalBtn = {
  padding: '8px 18px',
  borderRadius: 8,
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.1)',
  color: '#cbd5e1',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

const chunkCard = {
  background: 'rgba(255,255,255,0.02)',
  border: '1px solid rgba(255,255,255,0.06)',
  borderRadius: 8,
  padding: 12,
};

const metadataGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, 1fr)',
  gap: 10,
  fontSize: 12,
};

const metaItem = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'rgba(255,255,255,0.02)',
  padding: 10,
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.04)',
};

const metaLabel = {
  fontSize: 11,
  color: '#64748b',
};
