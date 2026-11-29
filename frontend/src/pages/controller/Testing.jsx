import { useState, useEffect } from 'react';
import {
  Sparkles, Play, Clock, AlertCircle, Loader2, Layers, Search, Database, Eye
} from 'lucide-react';
import { ragApi } from '../../api/services/ragApi';
import { multimodalApi } from '../../api/services/multimodalApi';
import { documentApi } from '../../api/services/documentApi';
import { extractErrorMessage } from '../../api/client';
import { EvidenceViewer } from '../../components/EvidenceViewer';

export default function Testing() {
  const [testMode, setTestMode] = useState('rag_search'); // 'rag_search' | 'agent_chat' | 'chunking'
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [selectedKbId, setSelectedKbId] = useState('');
  const [selectedModality, setSelectedModality] = useState('ALL');
  const [prompt, setPrompt] = useState('What are the compliance and financial audit procedures?');
  const [sampleText, setSampleText] = useState(
    'The enterprise multi-modal RAG system ingests documents, images, and audio streams. Extracted tokens are embedded into 1,024-dimensional dense vectors using BGE-M3. Similarity lookup is performed via FAISS HNSW index with cosine distance metrics. Ingested items are partitioned into semantic chunks with overlap to retain context across window boundaries.'
  );
  const [topK, setTopK] = useState(3);
  const [chunkSize, setChunkSize] = useState(250);
  const [chunkOverlap, setChunkOverlap] = useState(50);

  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [latencyMs, setLatencyMs] = useState(null);
  const [error, setError] = useState(null);
  const [serviceHealth, setServiceHealth] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);

  // Check RAG service health on mount & load knowledge bases
  useEffect(() => {
    let ignore = false;
    ragApi.health()
      .then((data) => {
        if (!ignore) setServiceHealth({ status: 'UP', details: data });
      })
      .catch((err) => {
        if (!ignore) setServiceHealth({ status: 'DOWN', error: extractErrorMessage(err) });
      });

    documentApi.getKnowledgeBases()
      .then((kbs) => {
        if (!ignore && Array.isArray(kbs)) {
          setKnowledgeBases(kbs);
          if (kbs.length > 0) setSelectedKbId(kbs[0].id);
        }
      })
      .catch(() => {});

    return () => { ignore = true; };
  }, []);

  const runTest = async () => {
    if (testMode === 'chunking' && !sampleText.trim()) return;
    if ((testMode === 'rag_search' || testMode === 'agent_chat') && !prompt.trim()) return;

    setLoading(true);
    setError(null);
    setResults(null);
    setLatencyMs(null);

    const startTime = performance.now();
    const modalities = selectedModality !== 'ALL' ? [selectedModality] : null;

    try {
      if (testMode === 'rag_search') {
        const res = await ragApi.search(prompt.trim(), Number(topK), selectedKbId || null, modalities);
        const duration = Math.round(performance.now() - startTime);
        setLatencyMs(duration);
        setResults({
          type: 'rag_search',
          query: prompt,
          chunks: res.results || res.matches || res.chunks || (Array.isArray(res) ? res : []),
          raw: res,
        });
      } else if (testMode === 'agent_chat') {
        const res = await ragApi.chat(prompt.trim(), selectedKbId || null, modalities, Number(topK));
        const duration = Math.round(performance.now() - startTime);
        setLatencyMs(duration);
        setResults({
          type: 'agent_chat',
          query: prompt,
          response: res.response || res.answer || res.content || JSON.stringify(res),
          citations: res.citations || res.sources || [],
          raw: res,
        });
      } else if (testMode === 'chunking') {
        const res = await multimodalApi.chunkText(sampleText.trim(), Number(chunkSize), Number(chunkOverlap));
        const duration = Math.round(performance.now() - startTime);
        setLatencyMs(duration);
        setResults({
          type: 'chunking',
          chunks: res.chunks || res || [],
          totalChunks: res.total_chunks || (res.chunks ? res.chunks.length : Array.isArray(res) ? res.length : 0),
          raw: res,
        });
      }
    } catch (err) {
      const duration = Math.round(performance.now() - startTime);
      setLatencyMs(duration);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            Model Testing &amp; Vector Sandbox
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Benchmark FAISS HNSW semantic similarity, test LLM reasoning latencies, and inspect semantic chunking
          </p>
        </div>

        {/* Live Service Indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontSize: 11, padding: '4px 10px', borderRadius: 99, fontWeight: 700,
            background: serviceHealth?.status === 'UP' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
            color: serviceHealth?.status === 'UP' ? '#10b981' : '#ef4444',
          }}>
            RAG Service: {serviceHealth?.status || 'CHECKING'}
          </span>
        </div>
      </div>

      {/* Mode Selector Tabs */}
      <div style={modeTabWrap}>
        {[
          { id: 'rag_search', label: 'FAISS Vector Search (Top-K)', icon: Search },
          { id: 'agent_chat', label: 'Agent LLM Reasoning & Citations', icon: Sparkles },
          { id: 'chunking',   label: 'Semantic Text Chunking Engine', icon: Layers },
        ].map((tab) => {
          const active = testMode === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => { setTestMode(tab.id); setResults(null); setError(null); }}
              style={{
                ...modeTabBtn,
                background: active ? '#7c3aed' : 'rgba(255,255,255,0.03)',
                borderColor: active ? '#7c3aed' : 'rgba(255,255,255,0.08)',
                color: active ? '#fff' : '#94a3b8',
                fontWeight: active ? 700 : 500,
              }}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
          <span>Inference Error: {error}</span>
        </div>
      )}

      {/* Main Grid: Parameters on Left, Output on Right */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(400px, 1.4fr)', gap: 18 }}>
        {/* Left Column: Input Form & Parameters */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={card}>
            <span style={sectionLabel}>Test Execution Parameters</span>

            {testMode === 'chunking' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <label style={label}>Input Text Corpus for Chunking</label>
                <textarea
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                  rows={6}
                  style={textarea}
                  placeholder="Paste text to chunk..."
                />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={label}>Chunk Size (Tokens/Chars)</label>
                    <input
                      type="number"
                      value={chunkSize}
                      onChange={(e) => setChunkSize(e.target.value)}
                      min={50}
                      max={2000}
                      step={50}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={label}>Chunk Overlap</label>
                    <input
                      type="number"
                      value={chunkOverlap}
                      onChange={(e) => setChunkOverlap(e.target.value)}
                      min={0}
                      max={500}
                      step={25}
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={label}>Target Knowledge Base</label>
                  <select
                    value={selectedKbId}
                    onChange={(e) => setSelectedKbId(e.target.value)}
                    style={selectStyle}
                  >
                    <option value="">All Knowledge Bases (Merged)</option>
                    {knowledgeBases.map((kb) => (
                      <option key={kb.id} value={kb.id}>
                        {kb.name} ({kb.slug}) • {kb.totalDocuments || 0} items
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={label}>Modality Filter</label>
                  <select
                    value={selectedModality}
                    onChange={(e) => setSelectedModality(e.target.value)}
                    style={selectStyle}
                  >
                    <option value="ALL">All Modalities</option>
                    <option value="DOCUMENT">DOCUMENT</option>
                    <option value="IMAGE">IMAGE</option>
                    <option value="AUDIO">AUDIO</option>
                    <option value="VIDEO">VIDEO</option>
                  </select>
                </div>

                <div>
                  <label style={label}>Retrieval Query</label>
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={4}
                    style={textarea}
                    placeholder="Enter a prompt to query the vector index..."
                  />
                </div>

                {testMode === 'rag_search' && (
                  <div>
                    <label style={label}>Top-K Similar Chunks</label>
                    <input
                      type="number"
                      value={topK}
                      onChange={(e) => setTopK(e.target.value)}
                      min={1}
                      max={20}
                      style={inputStyle}
                    />
                  </div>
                )}
              </div>
            )}

            <button
              onClick={runTest}
              disabled={loading}
              style={{ ...submitBtn, marginTop: 16, opacity: loading ? 0.7 : 1 }}
            >
              {loading ? (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Loader2 size={15} style={{ animation: 'spin 0.8s linear infinite' }} /> Executing Sandbox Test...
                </span>
              ) : (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Play size={14} fill="#fff" /> Execute Test
                </span>
              )}
            </button>
          </div>

          {/* Model Topology Details */}
          <div style={card}>
            <span style={sectionLabel}>Active Engine Topology</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
              <div style={topoRow}>
                <span style={{ color: '#94a3b8' }}>Embedding Model:</span>
                <strong style={{ color: '#c084fc' }}>BGE-M3 (1024 dimensions)</strong>
              </div>
              <div style={topoRow}>
                <span style={{ color: '#94a3b8' }}>Vector Index:</span>
                <strong style={{ color: '#38bdf8' }}>FAISS HNSW (Cosine Distance)</strong>
              </div>
              <div style={topoRow}>
                <span style={{ color: '#94a3b8' }}>Generative LLM:</span>
                <strong style={{ color: '#34d399' }}>Qwen 2.5 0.5B (Local Ollama)</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Results */}
        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 460 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
              Execution Telemetry &amp; Retrieved Output
            </span>
            {latencyMs !== null && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={12} color="#a5b4fc" />
                <span style={{
                  fontSize: 11, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                  background: 'rgba(16,185,129,0.15)', color: '#10b981',
                }}>
                  Latency: {latencyMs} ms
                  {results?.raw?.embedding_latency_ms !== undefined && (
                    <span style={{ color: '#94a3b8', fontWeight: 500, marginLeft: 4 }}>
                      (Embed: {results.raw.embedding_latency_ms}ms | FAISS: {results.raw.search_latency_ms}ms)
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          {results ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* RAG Search Results */}
              {results.type === 'rag_search' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Retrieved <strong>{results.chunks.length}</strong> semantic chunks from FAISS:
                  </div>
                  {results.chunks.length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                      No matching chunks found above similarity threshold. Ingest documents in Upload Docs first.
                    </div>
                  ) : (
                    results.chunks.map((chunk, i) => {
                      const score = chunk.score || chunk.similarity || chunk.distance;
                      const text = chunk.text || chunk.content || chunk.chunk_text || (chunk.document && (chunk.document.text || chunk.document.content)) || JSON.stringify(chunk);
                      const docName = chunk.source_filename || chunk.metadata?.document_name || (chunk.document && (chunk.document.filename || chunk.document.name || chunk.document.original_filename));
                      const modality = chunk.modality || (chunk.document && (chunk.document.modality || chunk.document.source_type));
                      return (
                        <div key={i} style={chunkCard}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <span style={{ fontWeight: 700, fontSize: 12, color: '#a5b4fc' }}>
                              Chunk #{i + 1} {modality && `[${modality}] `}{docName && `· ${docName}`}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {chunk.document_id && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const d = await documentApi.getDocumentById(chunk.document_id);
                                      setPreviewDoc(d);
                                    } catch (e) {
                                      console.warn('Failed to load evidence for citation:', e);
                                    }
                                  }}
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#a5b4fc', fontSize: 10, padding: '2px 8px', borderRadius: 4, cursor: 'pointer' }}
                                >
                                  <Eye size={10} /> View Evidence
                                </button>
                              )}
                              {score !== undefined && (
                                <span style={{ fontSize: 11, color: '#10b981', fontWeight: 600 }}>
                                  Similarity: {typeof score === 'number' ? score.toFixed(4) : score}
                                </span>
                              )}
                            </div>
                          </div>
                          <p style={{ fontSize: 12, color: '#cbd5e1', margin: 0, lineHeight: 1.6 }}>{text}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* Agent Chat Results */}
              {results.type === 'agent_chat' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{
                    padding: '14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(255,255,255,0.06)', fontSize: 13, color: '#f1f5f9', lineHeight: 1.7,
                  }}>
                    {results.response}
                  </div>

                  {results.citations && results.citations.length > 0 && (
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                        Retrieved Grounded Citations ({results.citations.length})
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                        {results.citations.map((c, i) => (
                          <div key={i} style={chunkCard}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#a5b4fc' }}>
                              {c.document_name || `Source #${i + 1}`}
                            </div>
                            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{c.snippet || c.content || c.text}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Chunking Results */}
              {results.type === 'chunking' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Generated <strong>{results.totalChunks}</strong> semantic chunks:
                  </div>
                  {(Array.isArray(results.chunks) ? results.chunks : []).map((c, i) => (
                    <div key={i} style={chunkCard}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#c084fc', marginBottom: 4 }}>
                        Chunk {i + 1} {c.token_count && `(${c.token_count} tokens)`}
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.5 }}>
                        {typeof c === 'string' ? c : c.text || c.content || JSON.stringify(c)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: 13, textAlign: 'center', padding: '24px' }}>
              Configure test parameters and click &quot;Execute Test&quot; to inspect real-time vector embeddings and retrieval scores.
            </div>
          )}
        </div>
      </div>

      {previewDoc && (
        <EvidenceViewer
          document={previewDoc}
          onClose={() => setPreviewDoc(null)}
          isAdmin={false}
        />
      )}
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 1240, display: 'flex', flexDirection: 'column', gap: 20 };
const modeTabWrap = { display: 'flex', gap: 10, flexWrap: 'wrap' };
const modeTabBtn = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 10, border: '1px solid', fontSize: 13, cursor: 'pointer', transition: 'all 0.15s' };
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const sectionLabel = { fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 12 };
const label = { fontSize: 12, color: '#94a3b8', fontWeight: 600, display: 'block', marginBottom: 6 };
const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#f1f5f9', fontSize: 13, outline: 'none', boxSizing: 'border-box' };
const textarea = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#f1f5f9', fontSize: 13, outline: 'none', resize: 'vertical', boxSizing: 'border-box' };
const selectStyle = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#13131f', color: '#f1f5f9', fontSize: 13, outline: 'none', boxSizing: 'border-box', cursor: 'pointer' };
const submitBtn = { width: '100%', padding: '11px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#6366f1)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 16px rgba(124,58,237,0.3)' };
const topoRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' };
const chunkCard = { padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
