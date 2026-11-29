import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Upload, FileText, Image as ImageIcon, Mic, Video, CheckCircle2,
  AlertCircle, Loader2, RefreshCw, X, FolderUp,
  FileCheck, Play, RotateCcw, Ban, Trash2, Database, Plus
} from 'lucide-react';
import { documentApi } from '../../api/services/documentApi';
import { processingApi } from '../../api/services/processingApi';
import { useAuth } from '../../contexts/AuthContext';
import { extractErrorMessage } from '../../api/client';

const MODULES = [
  {
    id: 'documents',
    title: 'Document Corpus',
    description: 'Process PDFs, Word Files, Text',
    accept: '.pdf,.docx,.doc,.txt,.md',
    formats: ['PDF', 'DOCX', 'TXT', 'MD'],
    icon: FileText,
    color: '#6366f1',
  },
  {
    id: 'visual',
    title: 'Visual Assets',
    description: 'Analyze Photos, Charts, Diagrams',
    accept: '.png,.jpg,.jpeg,.bmp,.webp',
    formats: ['PNG', 'JPG', 'BMP', 'WEBP'],
    icon: ImageIcon,
    color: '#10b981',
  },
  {
    id: 'audio',
    title: 'Audio Streams',
    description: 'Transcribe Audio Logs, Interviews',
    accept: '.mp3,.wav,.flac,.m4a,.ogg',
    formats: ['MP3', 'WAV', 'FLAC', 'OGG'],
    icon: Mic,
    color: '#f59e0b',
  },
  {
    id: 'video',
    title: 'Video Content',
    description: 'Index and Analyze Video Feeds',
    accept: '.mp4,.mov,.avi,.mkv,.webm,.mpeg,.mpg,.m4v',
    formats: ['MP4', 'MOV', 'AVI', 'MKV', 'WEBM', 'MPEG', 'M4V'],
    icon: Video,
    color: '#a855f7',
  },
];

async function computeSha256(file) {
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    // Fallback pseudo-hash based on file properties
    return `sha256_${Date.now()}_${file.size}_${file.name.slice(0, 10)}`;
  }
}

function getMimeType(filename, fileType) {
  if (fileType) return fileType;
  const ext = filename.split('.').pop().toLowerCase();
  const map = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    txt: 'text/plain',
    md: 'text/markdown',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    bmp: 'image/bmp',
    webp: 'image/webp',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    mkv: 'video/x-matroska',
    webm: 'video/webm',
    mpeg: 'video/mpeg',
    mpg: 'video/mpeg',
    m4v: 'video/x-m4v',
  };
  return map[ext] || 'application/octet-stream';
}

function formatBytes(bytes, decimals = 1) {
  if (!bytes) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export default function UploadDocs() {
  const { user } = useAuth();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const initialKbId = searchParams.get('kb');

  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [selectedKbId, setSelectedKbId] = useState(initialKbId || '');
  const [kbLoading, setKbLoading] = useState(true);

  // New KB Modal
  const [showCreateKbModal, setShowCreateKbModal] = useState(false);
  const [newKbName, setNewKbName] = useState('');
  const [newKbDesc, setNewKbDesc] = useState('');
  const [newKbVis, setNewKbVis] = useState('PRIVATE');
  const [creatingKb, setCreatingKb] = useState(false);

  const [selectedModule, setSelectedModule] = useState(MODULES[0]);

  // Load initial queue from sessionStorage for resilience across navigation and refresh
  const [queue, setQueue] = useState(() => {
    try {
      const saved = sessionStorage.getItem('omragul_staged_queue');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  });

  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [recentJobs, setRecentJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);

  // Sync queue changes to sessionStorage (stripping non-serializable File objects)
  useEffect(() => {
    try {
      const serializable = queue.map(({ file, ...rest }) => rest);
      sessionStorage.setItem('omragul_staged_queue', JSON.stringify(serializable));
    } catch {
      // Storage quota or private browsing
    }
  }, [queue]);

  const updateQueueItem = useCallback((id, updater) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updates = typeof updater === 'function' ? updater(item) : updater;
        return { ...item, ...updates };
      })
    );
  }, []);

  // Fetch Knowledge Bases
  const fetchKnowledgeBases = useCallback(async () => {
    setKbLoading(true);
    try {
      const data = await documentApi.getKnowledgeBases();
      const list = Array.isArray(data) ? data : [];
      setKnowledgeBases(list);
      if (initialKbId && list.some((k) => k.id === initialKbId)) {
        setSelectedKbId(initialKbId);
      } else if (list.length > 0) {
        setSelectedKbId((prev) => prev || list[0].id);
      }
    } catch (e) {
      console.warn('Could not load knowledge bases:', e);
    } finally {
      setKbLoading(false);
    }
  }, [initialKbId]);

  useEffect(() => {
    fetchKnowledgeBases();
  }, [fetchKnowledgeBases]);

  // Handle quick KB creation
  const handleQuickCreateKb = async (e) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setCreatingKb(true);
    setError(null);
    try {
      const created = await documentApi.createKnowledgeBase({
        name: newKbName.trim(),
        description: newKbDesc.trim() || undefined,
        visibility: newKbVis,
        ownerId: user?.id || user?.userId || '71d7427c-bc80-46d9-a3fb-e5ee7d21f915',
      });
      setSuccessMsg(`Knowledge Base "${created.name}" created.`);
      setShowCreateKbModal(false);
      setNewKbName('');
      setNewKbDesc('');
      await fetchKnowledgeBases();
      setSelectedKbId(created.id);
    } catch (err) {
      setError(`Failed to create knowledge base: ${extractErrorMessage(err)}`);
    } finally {
      setCreatingKb(false);
    }
  };

  // Fetch recent jobs from processing service
  const fetchRecentJobs = useCallback(async () => {
    setJobsLoading(true);
    try {
      const filter = statusFilter === 'ALL' ? null : statusFilter;
      const data = await processingApi.getJobs(filter, 0, 15);
      if (data?.content) {
        setRecentJobs(data.content);
      } else if (Array.isArray(data)) {
        setRecentJobs(data);
      }
    } catch {
      // Quietly fall back
    } finally {
      setJobsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchRecentJobs();
  }, [fetchRecentJobs]);

  // Continuous background polling for all active jobs
  useEffect(() => {
    const activeItems = queue.filter(
      (item) => ['RUNNING', 'QUEUED', 'UPLOADING', 'ENQUEUED'].includes(item.status) && item.jobId
    );

    if (activeItems.length === 0) return;

    let isMounted = true;
    const pollInterval = setInterval(async () => {
      for (const item of activeItems) {
        if (!isMounted) break;
        try {
          const statusRes = await processingApi.getJobStatus(item.jobId);
          const curStatus = (statusRes?.status || statusRes?.data_status || '').toUpperCase();
          const curStage = statusRes?.current_step || statusRes?.currentStep || statusRes?.stage || 'PROCESSING';
          const errorMsg = statusRes?.error_message || statusRes?.errorMessage;

          if (curStatus === 'COMPLETED') {
            updateQueueItem(item.id, (prev) => ({
              ...prev,
              status: 'PENDING_APPROVAL',
              stage: 'Staged & Awaiting Approval',
              progress: 100,
              error: null,
            }));
            fetchRecentJobs();
          } else if (curStatus === 'FAILED') {
            updateQueueItem(item.id, (prev) => ({
              ...prev,
              status: 'FAILED',
              stage: 'Processing Failed',
              progress: 0,
              error: errorMsg || 'Processing failed',
            }));
            fetchRecentJobs();
          } else if (curStatus === 'CANCELLED') {
            updateQueueItem(item.id, (prev) => ({
              ...prev,
              status: 'CANCELLED',
              stage: 'Cancelled',
              error: null,
            }));
            fetchRecentJobs();
          } else {
            // Secondary validation: check document directly in knowledge service
            if (item.docId) {
              try {
                const docRes = await documentApi.getAllDocuments({ search: item.name });
                const matched = Array.isArray(docRes)
                  ? docRes.find((d) => d.id === item.docId)
                  : docRes?.content?.find((d) => d.id === item.docId);

                if (matched && (matched.approvalStatus === 'PENDING_APPROVAL' || matched.processingStatus === 'PENDING_APPROVAL')) {
                  updateQueueItem(item.id, (prev) => ({
                    ...prev,
                    status: 'PENDING_APPROVAL',
                    stage: 'Staged & Awaiting Approval',
                    progress: 100,
                    error: null,
                  }));
                  fetchRecentJobs();
                  continue;
                }
              } catch {
                // Secondary check quiet fallback
              }
            }

            // Normal in-flight update: advance progress smoothly without exceeding 95%
            updateQueueItem(item.id, (prev) => {
              if (['PENDING_APPROVAL', 'COMPLETED', 'APPROVED', 'FAILED', 'CANCELLED', 'REJECTED'].includes(prev.status)) {
                return prev;
              }
              const nextProg = Math.min((prev.progress || 65) + 2, 95);
              return {
                ...prev,
                status: 'RUNNING',
                stage: curStage.length > 50 ? curStage.slice(0, 47) + '...' : curStage,
                progress: nextProg,
              };
            });
          }
        } catch {
          // Gracefully continue polling on network hiccup
        }
      }
    }, 2000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [queue, updateQueueItem, fetchRecentJobs]);

  // Handle files added to queue
  const addFilesToQueue = (files) => {
    if (!files || files.length === 0) return;
    if (!selectedKbId) {
      setError('Please select or create a Knowledge Base before adding files to the ingestion queue.');
      return;
    }
    setError(null);
    setSuccessMsg(null);

    const newItems = Array.from(files).map((file) => ({
      id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      file,
      name: file.name,
      size: file.size,
      type: file.type || getMimeType(file.name),
      ext: file.name.split('.').pop().toLowerCase(),
      status: 'STAGED', // STAGED, UPLOADING, QUEUED, RUNNING, PENDING_APPROVAL, APPROVED, FAILED, REJECTED, CANCELLED
      progress: 0,
      stage: 'Staged',
      checksum: null,
      docId: null,
      jobId: null,
      error: null,
    }));

    setQueue((prev) => [...prev, ...newItems]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer?.files) {
      addFilesToQueue(e.dataTransfer.files);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const removeFromQueue = (id) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const clearCompleted = () => {
    setQueue((prev) =>
      prev.filter(
        (item) => !['COMPLETED', 'PENDING_APPROVAL', 'APPROVED'].includes(item.status)
      )
    );
  };

  const clearAllQueue = () => {
    if (isProcessingQueue) return;
    setQueue([]);
    sessionStorage.removeItem('omragul_staged_queue');
  };

  // Process a single queue item
  const processItem = async (item, targetKbId) => {
    // Step 1: Hashing
    updateQueueItem(item.id, { status: 'UPLOADING', stage: 'Computing SHA-256', progress: 15 });
    const checksum = item.file
      ? await computeSha256(item.file)
      : (item.checksum || `sha256_${Date.now()}`);

    // Step 2: Register Document & Upload File
    updateQueueItem(item.id, {
      status: 'UPLOADING',
      checksum,
      stage: 'Knowledge Registry & Upload',
      progress: 35,
    });

    let docRecord;
    if (item.file) {
      const formData = new FormData();
      formData.append('file', item.file);
      formData.append('knowledgeBaseId', targetKbId);
      formData.append('name', item.name);
      const owner = user?.user_id || user?.userId || user?.id;
      if (owner) {
        formData.append('ownerId', owner);
      }
      docRecord = await documentApi.uploadDocument(formData);
    } else {
      docRecord = await documentApi.createDocument({
        knowledgeBaseId: targetKbId,
        name: item.name,
        originalFilename: item.name,
        storedFilename: `omragul_${Date.now()}_${item.name.replace(/\s+/g, '_')}`,
        storagePath: `minio://omragul-corpus/${item.name.replace(/\s+/g, '_')}`,
        fileExtension: item.ext,
        mimeType: item.type,
        fileSizeBytes: item.size,
        checksum,
        ownerId: user?.user_id || user?.userId || user?.id || '71d7427c-bc80-46d9-a3fb-e5ee7d21f915',
      });
    }

    const docId = docRecord.id;

    // Step 3: Enqueue Processing Job
    updateQueueItem(item.id, {
      status: 'QUEUED',
      docId,
      stage: 'Enqueuing Pipeline',
      progress: 50,
    });

    const job = await processingApi.createJob({
      document_id: docId,
      knowledge_base_id: targetKbId,
      idempotency_key: `job_${docId}_${Date.now()}`,
    });

    const jobId = job.id;

    // Step 4: Dispatch to RUNNING state. The dedicated background polling effect monitors until completion.
    updateQueueItem(item.id, {
      status: 'RUNNING',
      jobId,
      docId,
      stage: job.stage || 'Extraction & Transcription',
      progress: 65,
    });

    fetchRecentJobs();
  };

  // Start processing entire queue
  const handleStartBatch = async () => {
    const pendingItems = queue.filter((item) => ['STAGED', 'IDLE', 'FAILED'].includes(item.status));
    if (pendingItems.length === 0) {
      setError('No pending files to process in the queue.');
      return;
    }
    if (!selectedKbId) {
      setError('Please select or create a Knowledge Base first before starting ingestion.');
      return;
    }

    setIsProcessingQueue(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const targetKbId = selectedKbId;

      // Process files sequentially to maintain predictable pipeline load
      for (const item of pendingItems) {
        try {
          await processItem(item, targetKbId);
        } catch (itemErr) {
          updateQueueItem(item.id, {
            status: 'FAILED',
            stage: 'Failed',
            progress: 0,
            error: extractErrorMessage(itemErr),
          });
        }
      }

      setSuccessMsg('Batch dispatch completed! Background pipeline is actively processing and synchronizing status.');
      fetchRecentJobs();
    } catch (err) {
      setError(`Batch launch error: ${extractErrorMessage(err)}`);
    } finally {
      setIsProcessingQueue(false);
    }
  };

  // Cancel an active job
  const handleCancelJob = async (jobId, queueItemId = null) => {
    try {
      await processingApi.cancelJob(jobId);
      if (queueItemId) {
        updateQueueItem(queueItemId, { status: 'CANCELLED', stage: 'Cancelled', error: null });
      }
      fetchRecentJobs();
    } catch (err) {
      setError(`Cancel failed: ${extractErrorMessage(err)}`);
    }
  };

  // Retry a failed job
  const handleRetryJob = async (jobId) => {
    try {
      await processingApi.retryJob(jobId);
      fetchRecentJobs();
    } catch (err) {
      setError(`Retry failed: ${extractErrorMessage(err)}`);
    }
  };

  const stagedCount = queue.filter((i) => i.status === 'STAGED' || i.status === 'IDLE').length;
  const runningCount = queue.filter((i) => ['RUNNING', 'UPLOADING', 'QUEUED', 'HASHING', 'REGISTERING', 'ENQUEUED'].includes(i.status)).length;
  const completedCount = queue.filter((i) => ['PENDING_APPROVAL', 'COMPLETED', 'APPROVED'].includes(i.status)).length;
  const failedCount = queue.filter((i) => ['FAILED', 'REJECTED'].includes(i.status)).length;

  return (
    <div style={wrap}>
      {/* Header */}
      <div>
        <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
          Multimodal Document Ingestion &amp; Batch Pipeline
        </h2>
        <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
          Drag-and-drop documents, audio clips, images, and video feeds. Client computes SHA-256 integrity checksums, registers corpus records, and monitors vectorization pipelines.
        </p>
      </div>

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

      {/* Knowledge Base Selection (Mandatory) */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={sectionLabel}>1. Target Knowledge Base (Mandatory)</span>
          <button
            type="button"
            onClick={() => setShowCreateKbModal(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(124, 58, 237, 0.15)',
              border: '1px solid rgba(124, 58, 237, 0.3)',
              color: '#c084fc',
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Plus size={14} /> New Knowledge Base
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 42, height: 42, borderRadius: 10,
            background: 'rgba(124, 58, 237, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '1px solid rgba(124, 58, 237, 0.3)', flexShrink: 0,
          }}>
            <Database size={22} color="#a78bfa" />
          </div>

          <div style={{ flex: 1 }}>
            {kbLoading ? (
              <div style={{ fontSize: 13, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Loader2 size={14} className="spin" /> Loading knowledge bases...
              </div>
            ) : knowledgeBases.length === 0 ? (
              <div style={{ fontSize: 13, color: '#fca5a5' }}>
                No active knowledge bases found. Please create a knowledge base before uploading evidence.
              </div>
            ) : (
              <select
                value={selectedKbId}
                onChange={(e) => setSelectedKbId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: '#0d0d15',
                  border: '1px solid rgba(124, 58, 237, 0.4)',
                  borderRadius: 8,
                  color: '#f8fafc',
                  fontSize: 14,
                  fontWeight: 600,
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {knowledgeBases.map((kb) => (
                  <option key={kb.id} value={kb.id}>
                    {kb.name} ({kb.slug}) • {kb.visibility} • {kb.totalDocuments || 0} evidence files
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {selectedKbId && (
          <div style={{ marginTop: 12, fontSize: 11, color: '#94a3b8', display: 'flex', gap: 8, alignItems: 'center' }}>
            <span>Target Isolation Namespace:</span>
            <code style={{ color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '2px 6px', borderRadius: 4 }}>
              storage/evidence/{selectedKbId}/ &bull; storage/faiss/indexes/{selectedKbId}/
            </code>
          </div>
        )}
      </div>

      {/* Module Selector */}
      <div>
        <span style={sectionLabel}>2. Ingestion Pipeline Modality</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          {MODULES.map((mod) => {
            const isSelected = selectedModule.id === mod.id;
            const Icon = mod.icon;
            return (
              <div
                key={mod.id}
                onClick={() => setSelectedModule(mod)}
                style={{
                  ...moduleCard,
                  borderColor: isSelected ? mod.color : 'rgba(255,255,255,0.08)',
                  background: isSelected ? `${mod.color}15` : 'rgba(255,255,255,0.02)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <div style={{
                    width: 34, height: 34, borderRadius: 8,
                    background: `${mod.color}25`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icon size={18} color={mod.color} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>{mod.title}</span>
                </div>
                <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 10px', lineHeight: 1.4 }}>{mod.description}</p>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {mod.formats.map((f) => (
                    <span key={f} style={formatTag}>{f}</span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Drag & Drop Upload Zone */}
      <div style={card}>
        <span style={sectionLabel}>3. Batch Staging &amp; File Ingestion Queue</span>

        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          style={{
            ...dropZone,
            borderColor: isDragOver ? '#7c3aed' : 'rgba(255,255,255,0.12)',
            background: isDragOver ? 'rgba(124,58,237,0.08)' : 'rgba(255,255,255,0.015)',
          }}
        >
          <div style={{
            width: 52, height: 52, borderRadius: 16,
            background: 'rgba(124,58,237,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: 12, border: '1px solid rgba(124,58,237,0.3)',
          }}>
            <Upload size={24} color="#c084fc" />
          </div>

          <h3 style={{ fontSize: 15, fontWeight: 700, color: '#f1f5f9', margin: '0 0 4px' }}>
            Drag &amp; Drop files or directories here
          </h3>
          <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 16px', textAlign: 'center', maxWidth: 440 }}>
            Supports PDF, DOCX, TXT, PNG, JPG, MP3, WAV, FLAC, and MP4. Files are SHA-256 hashed locally before pipeline dispatch.
          </p>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={selectBtn}
            >
              <FileCheck size={14} /> Select Files
            </button>

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              style={ghostBtn}
            >
              <FolderUp size={14} /> Select Folder / Directory
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={selectedModule.accept}
            style={{ display: 'none' }}
            onChange={(e) => addFilesToQueue(e.target.files)}
          />
          <input
            ref={folderInputRef}
            type="file"
            webkitdirectory="true"
            directory="true"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => addFilesToQueue(e.target.files)}
          />
        </div>

        {/* Queue Items List */}
        {queue.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 13, color: '#f1f5f9' }}>
                  Staged Files ({queue.length})
                </span>
                {stagedCount > 0 && <span style={counterBadge}>{stagedCount} Staged</span>}
                {runningCount > 0 && <span style={{ ...counterBadge, background: 'rgba(99,102,241,0.2)', color: '#818cf8' }}>{runningCount} Running</span>}
                {completedCount > 0 && <span style={{ ...counterBadge, background: 'rgba(245,158,11,0.2)', color: '#fbbf24' }}>{completedCount} Awaiting Approval</span>}
                {failedCount > 0 && <span style={{ ...counterBadge, background: 'rgba(239,68,68,0.2)', color: '#f87171' }}>{failedCount} Failed</span>}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                {completedCount > 0 && (
                  <button onClick={clearCompleted} style={smallGhostBtn}>
                    Clear Completed
                  </button>
                )}
                {!isProcessingQueue && (
                  <button onClick={clearAllQueue} style={{ ...smallGhostBtn, color: '#ef4444' }}>
                    <Trash2 size={12} /> Clear Queue
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartBatch}
                  disabled={isProcessingQueue || stagedCount === 0}
                  style={{
                    ...primaryActionBtn,
                    opacity: (isProcessingQueue || stagedCount === 0) ? 0.6 : 1,
                    cursor: (isProcessingQueue || stagedCount === 0) ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isProcessingQueue ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Loader2 size={14} style={{ animation: 'spin 0.8s linear infinite' }} /> Processing Batch...
                    </span>
                  ) : (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Play size={13} fill="#fff" /> Start Batch Ingestion ({stagedCount})
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
              {queue.map((item) => (
                <div key={item.id} style={queueItemStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 200, flex: 1 }}>
                    {item.type?.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'webm', 'mpeg', 'mpg', 'm4v'].includes(item.ext) ? (
                      <Video size={18} color="#c084fc" style={{ flexShrink: 0 }} />
                    ) : item.type?.startsWith('audio/') || ['mp3', 'wav', 'flac', 'ogg'].includes(item.ext) ? (
                      <Mic size={18} color="#f59e0b" style={{ flexShrink: 0 }} />
                    ) : item.type?.startsWith('image/') || ['png', 'jpg', 'jpeg', 'bmp', 'webp'].includes(item.ext) ? (
                      <ImageIcon size={18} color="#10b981" style={{ flexShrink: 0 }} />
                    ) : (
                      <FileText size={18} color="#a5b4fc" style={{ flexShrink: 0 }} />
                    )}
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                        {item.name}
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {formatBytes(item.size)} · {item.type}
                        {item.checksum && <span> · SHA: <code>{item.checksum.slice(0, 8)}...</code></span>}
                      </div>
                    </div>
                  </div>

                  {/* Stage and Progress */}
                  <div style={{ width: 180, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span style={{ color: '#94a3b8', fontWeight: 500 }}>{item.stage}</span>
                      <span style={{ color: '#cbd5e1', fontWeight: 700 }}>{item.progress}%</span>
                    </div>
                    <div style={{ height: 4, background: 'rgba(255,255,255,0.06)', borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${item.progress}%`,
                        background: item.status === 'FAILED' || item.status === 'REJECTED'
                          ? '#ef4444'
                          : item.status === 'COMPLETED' || item.status === 'APPROVED'
                          ? '#10b981'
                          : item.status === 'PENDING_APPROVAL'
                          ? '#f59e0b'
                          : 'linear-gradient(90deg, #7c3aed, #60a5fa)',
                        borderRadius: 99,
                        transition: 'width 0.3s ease',
                      }} />
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div style={{ width: 130, textAlign: 'center' }}>
                    <span style={{
                      fontSize: 10, padding: '3px 8px', borderRadius: 99, fontWeight: 700,
                      background: item.status === 'COMPLETED' || item.status === 'APPROVED'
                        ? 'rgba(16,185,129,0.15)'
                        : item.status === 'PENDING_APPROVAL'
                        ? 'rgba(245,158,11,0.15)'
                        : item.status === 'FAILED' || item.status === 'REJECTED'
                        ? 'rgba(239,68,68,0.15)'
                        : item.status === 'RUNNING'
                        ? 'rgba(99,102,241,0.15)'
                        : item.status === 'QUEUED'
                        ? 'rgba(168,85,247,0.15)'
                        : item.status === 'UPLOADING'
                        ? 'rgba(6,182,212,0.15)'
                        : 'rgba(255,255,255,0.05)',
                      color: item.status === 'COMPLETED' || item.status === 'APPROVED'
                        ? '#10b981'
                        : item.status === 'PENDING_APPROVAL'
                        ? '#f59e0b'
                        : item.status === 'FAILED' || item.status === 'REJECTED'
                        ? '#ef4444'
                        : item.status === 'RUNNING'
                        ? '#a5b4fc'
                        : item.status === 'QUEUED'
                        ? '#c084fc'
                        : item.status === 'UPLOADING'
                        ? '#22d3ee'
                        : '#94a3b8',
                    }}>
                      {item.status}
                    </span>
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {item.jobId && item.status === 'RUNNING' && (
                      <button
                        onClick={() => handleCancelJob(item.jobId, item.id)}
                        title="Cancel Job"
                        style={iconBtnDanger}
                      >
                        <Ban size={13} />
                      </button>
                    )}
                    {item.status === 'FAILED' && (
                      <button
                        onClick={() => processItem(item, selectedKbId)}
                        title="Retry"
                        style={iconBtn}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                    {item.status !== 'RUNNING' && (
                      <button
                        onClick={() => removeFromQueue(item.id)}
                        title="Remove from queue"
                        style={iconBtn}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Processing Service Pipeline Queue Table */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
              Processing Service Ingestion Pipeline
            </span>
            <p style={{ color: '#64748b', fontSize: 12, margin: '2px 0 0' }}>
              Live orchestrator state across document extraction, chunking, and embedding
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={filterSelect}
            >
              <option value="ALL">All Statuses</option>
              <option value="QUEUED">QUEUED</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="FAILED">FAILED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>

            <button onClick={fetchRecentJobs} style={refreshBtn} disabled={jobsLoading}>
              <RefreshCw size={12} style={{ animation: jobsLoading ? 'spin 1s linear infinite' : 'none' }} />
              <span>{jobsLoading ? 'Syncing...' : 'Sync Pipeline'}</span>
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                {['Status', 'Job ID', 'Document UUID', 'Pipeline Stage', 'Retries', 'Created', 'Actions'].map((h) => (
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recentJobs.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>
                    {jobsLoading ? 'Querying processing pipeline...' : 'No jobs found matching the selected filter.'}
                  </td>
                </tr>
              ) : (
                recentJobs.map((j) => {
                  const jobId = j.id ? String(j.id) : '';
                  const docId = (j.document_id || j.documentId) ? String(j.document_id || j.documentId) : '';
                  const attemptCount = j.attempt_count ?? j.attemptCount ?? 1;
                  const maxAttempts = j.max_attempts ?? j.maxAttempts ?? 3;
                  const createdAt = j.created_at || j.createdAt;
                  const status = j.status || 'QUEUED';
                  const isTerminal = status === 'COMPLETED' || status === 'CANCELLED';
                  const isFailed = status === 'FAILED';
                  const isRunning = status === 'PROCESSING' || status === 'QUEUED';

                  return (
                    <tr key={j.id || Math.random()}>
                      <td style={tdStyle}>
                        <span style={{
                          fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                          background: status === 'COMPLETED' ? 'rgba(16,185,129,0.15)' : isFailed ? 'rgba(239,68,68,0.15)' : 'rgba(99,102,241,0.15)',
                          color: status === 'COMPLETED' ? '#10b981' : isFailed ? '#ef4444' : '#a5b4fc',
                        }}>
                          {status}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <code style={{ color: '#c084fc', fontSize: 11 }}>{jobId ? `${jobId.slice(0, 8)}...` : 'N/A'}</code>
                      </td>
                      <td style={tdStyle}>
                        <code style={{ color: '#94a3b8', fontSize: 11 }}>{docId ? `${docId.slice(0, 8)}...` : 'N/A'}</code>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ fontWeight: 600, color: '#f1f5f9' }}>{j.stage || 'EXTRACTION'}</span>
                      </td>
                      <td style={tdStyle}>{attemptCount} / {maxAttempts}</td>
                      <td style={tdStyle}>{createdAt ? new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Recent'}</td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {isRunning && (
                            <button
                              onClick={() => handleCancelJob(jobId)}
                              style={smallActionBtnDanger}
                              title="Cancel pipeline execution"
                            >
                              <Ban size={11} /> Cancel
                            </button>
                          )}
                          {isFailed && (
                            <button
                              onClick={() => handleRetryJob(jobId)}
                              style={smallActionBtn}
                              title="Retry pipeline execution"
                            >
                              <RotateCcw size={11} /> Retry
                            </button>
                          )}
                          {isTerminal && (
                            <span style={{ fontSize: 11, color: '#475569' }}>Terminal</span>
                          )}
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

      {/* Quick Create Knowledge Base Modal */}
      {showCreateKbModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, backdropFilter: 'blur(4px)',
        }}>
          <div style={{
            background: '#0d0d15', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: 14,
            padding: 24, width: '100%', maxWidth: 480, boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={16} color="#7c3aed" /> New Knowledge Base
              </h3>
              <button onClick={() => setShowCreateKbModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleQuickCreateKb} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  Knowledge Base Name *
                </label>
                <input
                  type="text"
                  required
                  value={newKbName}
                  onChange={(e) => setNewKbName(e.target.value)}
                  placeholder="e.g. Artificial Intelligence"
                  style={{ width: '100%', padding: '8px 12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#f8fafc', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  Visibility
                </label>
                <select
                  value={newKbVis}
                  onChange={(e) => setNewKbVis(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', background: '#161622', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#f8fafc', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                >
                  <option value="PRIVATE">PRIVATE (Owner and authorized roles only)</option>
                  <option value="SHARED">SHARED (Team members with explicit grants)</option>
                  <option value="PUBLIC">PUBLIC (All authenticated users)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={newKbDesc}
                  onChange={(e) => setNewKbDesc(e.target.value)}
                  placeholder="Domain scope and notes..."
                  style={{ width: '100%', padding: '8px 12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#f8fafc', fontSize: 13, outline: 'none', boxSizing: 'border-box', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" onClick={() => setShowCreateKbModal(false)} style={ghostBtn}>Cancel</button>
                <button type="submit" disabled={creatingKb} style={selectBtn}>
                  {creatingKb ? <><Loader2 size={13} className="spin" /> Creating...</> : 'Create Knowledge Base'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const sectionLabel = { fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 12 };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const moduleCard = { border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: '16px', transition: 'all 0.2s' };
const formatTag = { fontSize: 10, padding: '2px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', color: '#94a3b8', fontWeight: 600 };
const dropZone = {
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  padding: '36px 20px', borderRadius: 14, border: '2px dashed rgba(255,255,255,0.12)',
  transition: 'all 0.2s',
};
const selectBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 9, background: '#7c3aed', color: '#fff', border: 'none', fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const ghostBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 9, background: 'rgba(255,255,255,0.04)', color: '#e2e8f0', border: '1px solid rgba(255,255,255,0.1)', fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const queueItemStyle = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
  padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)',
  flexWrap: 'wrap',
};
const counterBadge = { fontSize: 11, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,255,255,0.08)', color: '#cbd5e1', fontWeight: 600 };
const smallGhostBtn = { display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 7, background: 'none', border: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', fontSize: 11, cursor: 'pointer' };
const primaryActionBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const iconBtn = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', color: '#94a3b8', cursor: 'pointer' };
const iconBtnDanger = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', cursor: 'pointer' };
const thStyle = { textAlign: 'left', padding: '10px 12px', background: 'rgba(255,255,255,0.04)', fontSize: 11, textTransform: 'uppercase', color: '#64748b' };
const tdStyle = { padding: '12px', fontSize: 12, borderBottom: '1px solid rgba(255,255,255,0.05)', color: '#94a3b8' };
const refreshBtn = { display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#a5b4fc', fontSize: 11, cursor: 'pointer' };
const filterSelect = { padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: '#0a0a14', color: '#cbd5e1', fontSize: 11, outline: 'none' };
const smallActionBtn = { display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(99,102,241,0.3)', background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', fontSize: 11, cursor: 'pointer' };
const smallActionBtnDanger = { display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.15)', color: '#fca5a5', fontSize: 11, cursor: 'pointer' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
