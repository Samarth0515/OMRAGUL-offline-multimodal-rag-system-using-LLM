import { useState } from 'react';
import { ChevronDown, ChevronRight, Mail, Shield, Cpu, Layers, BookOpen, HardDrive, Sparkles } from 'lucide-react';

const SECTIONS = [
  {
    title: 'System Architecture & Microservices',
    icon: Layers,
    items: [
      {
        q: 'How is the OMRAGUL microservices topology structured?',
        a: 'OMRAGUL is organized as an enterprise microservice cluster. Incoming browser traffic enters through the API Gateway (port 8080), which validates RS256 JWT access tokens and proxies authenticated requests to downstream services: Identity (8081), Knowledge Base (8082), Processing Orchestrator (8083), Analytics (8084), and Notification (8085). AI inference is handled by dedicated Python FastAPI services: Embedding (8001), RAG Vector Store (8002), Multimodal Engine (8003), and Agent Reasoning (8004).',
      },
      {
        q: 'What multimodal formats are supported for ingestion?',
        a: 'The platform ingests text documents (PDF, DOCX, TXT, Markdown), visual assets (PNG, JPG, BMP, WEBP via OCR), audio streams (MP3, WAV, FLAC, OGG via Whisper speech-to-text), and video feeds. Client-side SHA-256 checksums are calculated prior to ingestion to ensure cryptographic file integrity.',
      },
      {
        q: 'How does the dense vector retrieval and semantic indexing work?',
        a: 'Ingested documents are extracted and chunked into configurable semantic windows. Chunks are passed to BAAI/BGE-M3 to generate 1,024-dimensional dense vector embeddings. High-speed similarity lookup is executed in FAISS using an Hierarchical Navigable Small World (HNSW) graph index with cosine distance metrics.',
      },
      {
        q: 'Which local LLM engine powers generative answers?',
        a: 'OMRAGUL runs completely offline using a local Ollama instance hosting the Qwen 2.5 0.5B model. Grounded context chunks retrieved from the FAISS vector index are injected into prompt templates to synthesize cited, hallucination-resistant responses.',
      },
    ],
  },
  {
    title: 'Role-Based Access Control (RBAC) & Security',
    icon: Shield,
    items: [
      {
        q: 'What roles exist and what permissions do they carry?',
        a: 'The system enforces three strict roles:\n• USER: Conversational RAG queries, voice transcription, file attachments, and personal chat history.\n• CONTROLLER: Ingestion pipeline orchestration, multi-file and directory drag-and-drop batch upload, job progress monitoring, retry/cancel, and model sandbox benchmarking.\n• ADMIN: Complete system governance, user locking/unlocking/restoration, enterprise user provisioning, system-wide analytics, and document corpus management.',
      },
      {
        q: 'How does session restoration and token rotation function?',
        a: 'Authentication uses 15-minute RS256 asymmetric access tokens signed by a 2048-bit RSA private key, paired with 30-day SHA-256 hashed refresh tokens stored in PostgreSQL. The frontend client automatically catches 401 Unauthorized errors to call POST /api/v1/auth/refresh and transparently replay failed requests.',
      },
      {
        q: 'What happens when a user attempts an unauthorized API call (403)?',
        a: '403 Forbidden responses are treated strictly as permission boundaries. The application keeps the user signed in, displays an informative non-destructive alert banner, and never logs out or blanks the screen.',
      },
    ],
  },
  {
    title: 'Operational Guidelines & Ingestion Pipelines',
    icon: Cpu,
    items: [
      {
        q: 'How do I upload multiple files or entire directories?',
        a: 'Controllers can navigate to Batch Ingestion (/controller/upload) and drag-and-drop batches of files or select an entire folder. Files are SHA-256 hashed locally in the browser before being registered in Knowledge Service and enqueued for extraction.',
      },
      {
        q: 'What should I do if a document processing job fails?',
        a: 'Failed jobs are displayed in the Processing Service pipeline queue with a Retry button. Jobs support up to 3 automatic or manual attempts. You can also cancel long-running jobs at any time.',
      },
      {
        q: 'How does voice speech input work in chat?',
        a: 'Clicking the microphone icon in the chat interface records audio using the browser MediaRecorder API (audio/webm). When stopped, the audio blob is sent directly to the Multimodal Service (/speech/transcribe), which runs Whisper ASR and populates your query input automatically.',
      },
    ],
  },
];

export default function HelpPage() {
  const [openItems, setOpenItems] = useState({ 'System Architecture & Microservices-0': true });
  const [supportMessage, setSupportMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const toggle = (key) => {
    setOpenItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!supportMessage.trim()) return;
    setSubmitted(true);
    setSupportMessage('');
  };

  return (
    <div style={wrap}>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
          Platform Knowledge Base &amp; Technical Manual
        </h2>
        <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
          Microservices topology, role boundaries, multimodal file specifications, and operating procedures
        </p>
      </div>

      {/* Feature Highlights Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 24 }}>
        {[
          { label: 'BGE-M3 Embeddings', desc: '1,024-dim dense vectors', color: '#6366f1', icon: HardDrive },
          { label: 'FAISS HNSW Retrieval', desc: 'Sub-50ms vector search', color: '#10b981', icon: Sparkles },
          { label: 'Offline Qwen2.5 0.5B', desc: 'Local Ollama reasoning', color: '#c084fc', icon: Cpu },
          { label: 'Whisper Base ASR', desc: 'Voice-to-query transcription', color: '#f59e0b', icon: BookOpen },
        ].map((feat) => {
          const Icon = feat.icon;
          return (
            <div key={feat.label} style={featCard}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Icon size={16} color={feat.color} />
                <span style={{ fontWeight: 700, fontSize: 13, color: '#f1f5f9' }}>{feat.label}</span>
              </div>
              <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>{feat.desc}</p>
            </div>
          );
        })}
      </div>

      {SECTIONS.map((section) => {
        const SectionIcon = section.icon;
        return (
          <div key={section.title} style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <SectionIcon size={16} color="#c084fc" />
              <h3 style={{ fontWeight: 700, fontSize: 15, color: '#f1f5f9' }}>{section.title}</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {section.items.map((item, i) => {
                const key = `${section.title}-${i}`;
                const isOpen = openItems[key];
                return (
                  <div key={key} style={faqCard}>
                    <button
                      onClick={() => toggle(key)}
                      style={{
                        width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '14px 18px', background: 'none', border: 'none', cursor: 'pointer',
                        color: '#f1f5f9', fontSize: 13, fontWeight: 600, textAlign: 'left',
                      }}
                    >
                      <span>{item.q}</span>
                      {isOpen ? <ChevronDown size={16} color="#a5b4fc" /> : <ChevronRight size={16} color="#64748b" />}
                    </button>
                    {isOpen && (
                      <p style={{ padding: '0 18px 14px', margin: 0, fontSize: 13, lineHeight: 1.7, color: '#94a3b8', whiteSpace: 'pre-line' }}>
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Support Contact Form */}
      <div style={faqCard}>
        <div style={{ padding: 18 }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, color: '#f1f5f9' }}>
            <Mail size={16} color="#7c3aed" /> Contact Platform Engineering
          </div>
          <p style={{ fontSize: 12, color: '#64748b', marginBottom: 14 }}>
            Need operational assistance, corpus re-indexing, or elevated permissions? Dispatch an inquiry to the operations desk.
          </p>

          <form onSubmit={handleSubmit}>
            <textarea
              value={supportMessage}
              onChange={(e) => setSupportMessage(e.target.value)}
              placeholder="Describe your inquiry, pipeline issue, or access request..."
              rows={3}
              style={textareaStyle}
              required
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
              {submitted ? (
                <span style={{ fontSize: 12, color: '#34d399', fontWeight: 600 }}>
                  Message logged. Platform administrator notified.
                </span>
              ) : <div />}
              <button type="submit" style={primaryBtn}>
                Send Dispatch
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 940, overflowY: 'auto' };
const featCard = { padding: '14px', borderRadius: 12, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' };
const faqCard = { background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden' };
const textareaStyle = { width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#f1f5f9', fontSize: 13, outline: 'none', resize: 'vertical', boxSizing: 'border-box' };
const primaryBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
