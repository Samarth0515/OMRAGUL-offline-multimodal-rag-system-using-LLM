import { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Bot, User, Send, Mic, Square, Paperclip, X, Copy, Check,
  AlertCircle, RefreshCw, Sparkles, FileText, Loader2, Video, Play, Clock, Database, Music, Image as ImageIcon
} from 'lucide-react';
import { ragApi } from '../../api/services/ragApi';
import { multimodalApi } from '../../api/services/multimodalApi';
import { documentApi } from '../../api/services/documentApi';
import { conversationApi } from '../../api/services/conversationApi';
import { useAuth } from '../../contexts/AuthContext';

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content: 'Hello! I am OMRAGUL, your offline multimodal intelligence assistant. Ask questions across your indexed knowledge corpus, or upload documents, images, and audio clips for retrieval.',
  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
};

export default function ChatPage() {
  const { user } = useAuth();
  const location = useLocation();

  const userActiveKey = user?.id ? `omragul_active_chat_${user.id}` : 'omragul_active_chat_guest';
  const userConvIdKey = user?.id ? `omragul_active_conv_${user.id}` : 'omragul_active_conv_guest';

  const [conversationId, setConversationId] = useState(() => {
    return localStorage.getItem(userConvIdKey) || crypto.randomUUID();
  });

  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(userActiveKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      void e;
    }
    return [WELCOME_MESSAGE];
  });

  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);

  // File attachment state
  const [attachment, setAttachment] = useState(null);
  const [isProcessingAttachment, setIsProcessingAttachment] = useState(false);
  const fileInputRef = useRef(null);

  // Knowledge Base and Modality scoping
  const [knowledgeBases, setKnowledgeBases] = useState([]);
  const [selectedKbId, setSelectedKbId] = useState('');
  const [selectedModality, setSelectedModality] = useState('ALL');

  // Active corpus summary
  const [corpusStats, setCorpusStats] = useState({ totalDocs: 0, loading: true });

  // Video citation player state
  const [playingVideo, setPlayingVideo] = useState(null);

  const chatEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Helper to persist conversation to backend
  const persistConversation = useCallback(async (msgList, convId) => {
    if (!msgList || !Array.isArray(msgList) || !convId) return;
    const userMsgs = msgList.filter((m) => m.role === 'user');
    if (userMsgs.length === 0) return; // Don't persist empty conversations

    const firstQuery = userMsgs[0]?.content || 'RAG Conversation';
    const title = firstQuery.length > 50 ? `${firstQuery.slice(0, 50)}...` : firstQuery;

    try {
      setIsSaving(true);
      await conversationApi.saveConversation({
        conversationId: convId,
        title,
        messages: msgList.map((m) => ({
          role: m.role,
          content: m.content,
          timestamp: new Date().toISOString(),
        })),
      });
    } catch (err) {
      console.warn('Could not persist conversation to backend:', err);
    } finally {
      setIsSaving(false);
    }
  }, []);

  // Check for resume conversation from route state
  useEffect(() => {
    const resumeId = location.state?.conversationId;
    if (resumeId) {
      setConversationId(resumeId);
      localStorage.setItem(userConvIdKey, resumeId);
      conversationApi.getConversation(resumeId)
        .then((conv) => {
          if (conv && Array.isArray(conv.messages) && conv.messages.length > 0) {
            const restored = conv.messages.map((m) => ({
              id: m.messageId || `msg-${Date.now()}-${Math.random()}`,
              role: m.role,
              content: m.content,
              time: m.timestamp ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent',
            }));
            setMessages(restored);
            localStorage.setItem(userActiveKey, JSON.stringify(restored));
          }
        })
        .catch((err) => {
          console.warn('Failed to load conversation from backend:', err);
        });
    }
  }, [location.state?.conversationId, userConvIdKey, userActiveKey]);

  // Save messages to user-scoped storage
  useEffect(() => {
    try {
      localStorage.setItem(userActiveKey, JSON.stringify(messages));
      localStorage.setItem(userConvIdKey, conversationId);
    } catch (e) {
      void e;
    }
  }, [messages, conversationId, userActiveKey, userConvIdKey]);

  // Auto-scroll on new message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // Load knowledge bases and active corpus statistics
  useEffect(() => {
    let ignore = false;
    documentApi.getKnowledgeBases()
      .then(async (kbs) => {
        if (ignore) return;
        const list = Array.isArray(kbs) ? kbs : [];
        setKnowledgeBases(list);
        if (list.length > 0) {
          const activeId = selectedKbId || list[0].id;
          if (!selectedKbId) setSelectedKbId(activeId);
          const activeKb = list.find((k) => k.id === activeId) || list[0];
          setCorpusStats({
            totalDocs: activeKb.totalDocuments || 0,
            loading: false,
          });
        } else {
          setCorpusStats({ totalDocs: 0, loading: false });
        }
      })
      .catch(() => {
        if (!ignore) setCorpusStats({ totalDocs: 0, loading: false });
      });

    return () => { ignore = true; };
  }, [selectedKbId]);

  // Handle Send Query to backend agent
  const handleSend = useCallback(async (queryToSend) => {
    const text = (queryToSend !== undefined ? queryToSend : input).trim();
    if (!text && !attachment) return;

    let fullPrompt = text;
    if (attachment && attachment.extractedText) {
      fullPrompt = text
        ? `${text}\n\n[Context from attached ${attachment.name}]:\n${attachment.extractedText}`
        : `Please analyze this attached content from ${attachment.name}:\n\n${attachment.extractedText}`;
    }

    const userMessageId = `user-${Date.now()}`;
    const userMsg = {
      id: userMessageId,
      role: 'user',
      content: text || `[Attached: ${attachment?.name}]`,
      attachmentName: attachment?.name,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAttachment(null);
    setIsTyping(true);

    try {
      // Call actual Agent Chat endpoint with isolated knowledge base and modality filter
      const modalities = selectedModality !== 'ALL' ? [selectedModality] : null;
      const data = await ragApi.chat(fullPrompt, selectedKbId || null, modalities);

      const assistantMsg = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        content: data.response || 'No response returned from the model.',
        sources: Array.isArray(data.sources) ? data.sources : [],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => {
        const next = [...prev, assistantMsg];
        persistConversation(next, conversationId);
        return next;
      });
    } catch (err) {
      const errorDetail = err.response?.data?.detail || err.response?.data?.message || err.message || 'Service unreachable';
      const errorMsg = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        isError: true,
        content: `Error retrieving response from OMRAGUL agent: ${errorDetail}`,
        failedQuery: fullPrompt,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => {
        const next = [...prev, errorMsg];
        persistConversation(next, conversationId);
        return next;
      });
    } finally {
      setIsTyping(false);
    }
  }, [input, attachment, conversationId, persistConversation, selectedKbId, selectedModality]);

  // Voice recording handlers
  const startRecording = async () => {
    setVoiceError(null);
    audioChunksRef.current = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        await handleAudioTranscription(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setVoiceError('Microphone access denied or unavailable: ' + err.message);
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      clearInterval(recordingTimerRef.current);
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      clearInterval(recordingTimerRef.current);
      mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
      audioChunksRef.current = [];
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const handleAudioTranscription = async (blob) => {
    setIsTranscribing(true);
    try {
      const file = new File([blob], 'voice_input.wav', { type: 'audio/wav' });
      const data = await multimodalApi.transcribeAudio(file);
      if (data && data.text) {
        setInput((prev) => (prev ? `${prev} ${data.text.trim()}` : data.text.trim()));
      } else {
        setVoiceError('No speech recognized in audio recording.');
      }
    } catch (err) {
      setVoiceError('Speech transcription error: ' + (err.message || 'Service unavailable'));
    } finally {
      setIsTranscribing(false);
      setRecordingSeconds(0);
    }
  };

  // Attachment handling
  const handleAttachmentSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingAttachment(true);
    try {
      let extractedText = '';
      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        const res = await multimodalApi.extractPdf(file);
        extractedText = res.text || '';
      } else if (file.type.startsWith('image/')) {
        const res = await multimodalApi.extractOcr(file);
        extractedText = res.text || '';
      } else if (file.type.startsWith('audio/')) {
        const res = await multimodalApi.transcribeAudio(file);
        extractedText = res.text || '';
      } else if (file.type.startsWith('text/') || file.name.endsWith('.txt') || file.name.endsWith('.md')) {
        extractedText = await file.text();
      }

      setAttachment({
        name: file.name,
        size: (file.size / 1024).toFixed(1) + ' KB',
        type: file.type,
        extractedText,
      });
    } catch (err) {
      alert('Could not extract text from file: ' + err.message);
    } finally {
      setIsProcessingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Copy message text
  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // New Chat action - safely persists current conversation before starting a new one
  const handleNewChat = async () => {
    // 1. Check whether current conversation contains user messages
    const hasUserMsgs = messages.some((m) => m.role === 'user');
    if (hasUserMsgs) {
      // 2. Persist previous conversation before clearing
      await persistConversation(messages, conversationId);
    }

    // 3. Create fresh conversation with new unique UUID
    const newConvId = crypto.randomUUID();
    const reset = [
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: 'New chat session started. Ask any question about your indexed documents.',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ];

    setConversationId(newConvId);
    setMessages(reset);
    try {
      localStorage.setItem(userActiveKey, JSON.stringify(reset));
      localStorage.setItem(userConvIdKey, newConvId);
    } catch (e) {
      void e;
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      background: 'var(--bg-base, #05050a)',
      color: 'var(--text-primary, #f1f5f9)',
      position: 'relative',
    }}>
      {/* Top Banner / Corpus Info */}
      <div style={{
        padding: '10px 20px',
        borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: 'rgba(13, 13, 21, 0.6)',
        fontSize: 12,
        flexWrap: 'wrap',
        gap: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Database size={15} color="#8b5cf6" />
            <span style={{ color: '#94a3b8', fontWeight: 600 }}>Scope:</span>
            {knowledgeBases.length > 0 ? (
              <select
                value={selectedKbId}
                onChange={(e) => setSelectedKbId(e.target.value)}
                style={{
                  background: '#161622',
                  border: '1px solid rgba(139, 92, 246, 0.4)',
                  color: '#f8fafc',
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '4px 8px',
                  borderRadius: 6,
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {knowledgeBases.map((kb) => (
                  <option key={kb.id} value={kb.id}>
                    {kb.name} ({kb.slug}) • {kb.totalDocuments || 0} items
                  </option>
                ))}
              </select>
            ) : (
              <span style={{ color: '#cbd5e1', fontWeight: 600 }}>Default Corpus</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: '#10b981',
              display: 'inline-block',
              boxShadow: '0 0 8px #10b981',
            }} />
            <span style={{ color: '#94a3b8' }}>
              {corpusStats.loading ? 'Checking...' : `${corpusStats.totalDocs} indexed evidence file(s)`}
            </span>
          </div>

          {isSaving && (
            <span style={{ color: '#c084fc', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Loader2 size={11} className="spin" /> Syncing conversation...
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            color: '#c084fc',
            padding: '5px 12px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Sparkles size={13} /> New Chat
        </button>
      </div>

      {/* Voice Error Banner */}
      {voiceError && (
        <div style={{
          padding: '8px 16px',
          background: 'rgba(239, 68, 68, 0.15)',
          borderBottom: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#fca5a5',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span>{voiceError}</span>
          <button type="button" onClick={() => setVoiceError(null)} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer' }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Message Feed */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '24px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}>
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isError = msg.isError;

          return (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                gap: 14,
                alignSelf: isUser ? 'flex-end' : 'flex-start',
                maxWidth: isUser ? '80%' : '85%',
              }}
            >
              {!isUser && (
                <div style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: isError ? 'rgba(239, 68, 68, 0.2)' : 'linear-gradient(135deg, #7c3aed, #a855f7)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  marginTop: 2,
                }}>
                  {isError ? <AlertCircle size={18} color="#ef4444" /> : <Bot size={18} color="#fff" />}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{
                  padding: '14px 18px',
                  borderRadius: 14,
                  background: isUser
                    ? 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)'
                    : isError
                    ? 'rgba(239, 68, 68, 0.08)'
                    : 'rgba(255, 255, 255, 0.03)',
                  border: isError
                    ? '1px solid rgba(239, 68, 68, 0.25)'
                    : isUser
                    ? 'none'
                    : '1px solid rgba(255, 255, 255, 0.06)',
                  color: isError ? '#fca5a5' : '#f8fafc',
                  fontSize: 14,
                  lineHeight: 1.6,
                  whiteSpace: 'pre-wrap',
                  boxShadow: isUser ? '0 4px 14px rgba(99, 102, 241, 0.25)' : 'none',
                }}>
                  {msg.attachmentName && (
                    <div style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      background: 'rgba(0, 0, 0, 0.2)',
                      padding: '4px 8px',
                      borderRadius: 6,
                      marginBottom: 8,
                      fontSize: 12,
                      color: '#e2e8f0',
                    }}>
                      <Paperclip size={12} /> {msg.attachmentName}
                    </div>
                  )}

                  <div>{msg.content}</div>

                  {/* Grounded Sources / Citations */}
                  {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                    <div style={{
                      marginTop: 12,
                      paddingTop: 10,
                      borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                      fontSize: 12,
                    }}>
                      <span style={{ fontWeight: 700, color: '#a78bfa', display: 'block', marginBottom: 6 }}>
                        Retrieved Sources & Citations:
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {msg.sources.map((src, sIdx) => {
                          const isVid = src.source_type === 'VIDEO' || Boolean(src.display_timestamp);
                          const docId = src.document_id || src.doc_id;
                          return (
                            <div
                              key={sIdx}
                              onClick={() => {
                                if (isVid && docId) {
                                  setPlayingVideo({
                                    docId,
                                    filename: src.filename || 'Video',
                                    startTime: src.start_time || 0,
                                    displayTimestamp: src.display_timestamp
                                  });
                                }
                              }}
                              title={src.excerpt ? `Excerpt: ${src.excerpt}` : (isVid ? 'Click to play at timestamp' : '')}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: isVid ? 'rgba(124, 58, 237, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                                border: isVid ? '1px solid rgba(124, 58, 237, 0.4)' : '1px solid rgba(255, 255, 255, 0.1)',
                                color: isVid ? '#c084fc' : '#cbd5e1',
                                padding: '3px 10px',
                                borderRadius: 8,
                                fontSize: 11,
                                cursor: isVid && docId ? 'pointer' : 'default',
                                transition: 'all 0.15s',
                              }}
                            >
                              {isVid ? <Video size={12} /> : <FileText size={12} />}
                              <span style={{ fontWeight: 600 }}>{src.filename || src.title || `Source #${sIdx + 1}`}</span>
                              {src.display_timestamp && (
                                <span style={{
                                  background: 'rgba(0, 0, 0, 0.3)',
                                  padding: '1px 5px',
                                  borderRadius: 4,
                                  color: '#a78bfa',
                                  fontWeight: 700
                                }}>
                                  ⏱ {src.display_timestamp}
                                </span>
                              )}
                              {isVid && docId && <Play size={10} fill="#c084fc" />}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Retry action for error messages */}
                  {isError && msg.failedQuery && (
                    <button
                      type="button"
                      onClick={() => handleSend(msg.failedQuery)}
                      style={{
                        marginTop: 10,
                        background: 'rgba(239, 68, 68, 0.2)',
                        border: '1px solid rgba(239, 68, 68, 0.4)',
                        color: '#fca5a5',
                        padding: '4px 10px',
                        borderRadius: 6,
                        fontSize: 12,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <RefreshCw size={12} /> Retry Query
                    </button>
                  )}
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 11,
                  color: '#64748b',
                  padding: '0 4px',
                  alignSelf: isUser ? 'flex-end' : 'flex-start',
                }}>
                  <span>{msg.time}</span>
                  {!isUser && !isError && (
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      title="Copy response"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: copiedId === msg.id ? '#10b981' : '#64748b',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: 0,
                      }}
                    >
                      {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              </div>

              {isUser && (
                <div style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  marginTop: 2,
                }}>
                  <User size={18} color="#94a3b8" />
                </div>
              )}
            </div>
          );
        })}

        {/* Typing / Thinking Indicator */}
        {isTyping && (
          <div style={{ display: 'flex', gap: 14, alignSelf: 'flex-start' }}>
            <div style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <Bot size={18} color="#fff" />
            </div>
            <div style={{
              padding: '12px 18px',
              borderRadius: 14,
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: '#a78bfa',
              fontSize: 13,
            }}>
              <span className="spin" style={{ display: 'inline-block' }}>⟳</span>
              <span>Searching knowledge base and reasoning...</span>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Composer Container */}
      <div style={{
        padding: '16px 20px',
        background: 'rgba(13, 13, 21, 0.95)',
        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
      }}>
        {/* Attachment Chip Preview */}
        {attachment && (
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            background: 'rgba(124, 58, 237, 0.15)',
            border: '1px solid rgba(124, 58, 237, 0.3)',
            borderRadius: 8,
            marginBottom: 10,
            fontSize: 12,
            color: '#e2e8f0',
          }}>
            <FileText size={14} color="#c084fc" />
            <span style={{ fontWeight: 600 }}>{attachment.name}</span>
            <span style={{ color: '#94a3b8' }}>({attachment.size})</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Recording active bar */}
        {isRecording && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: 10,
            marginBottom: 10,
            fontSize: 13,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: '#ef4444',
                animation: 'pulse 1s infinite',
              }} />
              <span style={{ color: '#fca5a5', fontWeight: 600 }}>
                Listening... {recordingSeconds}s
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={stopRecording}
                style={{
                  background: '#ef4444',
                  color: '#fff',
                  border: 'none',
                  padding: '4px 12px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Square size={12} fill="#fff" /> Done
              </button>
              <button
                type="button"
                onClick={cancelRecording}
                style={{
                  background: 'transparent',
                  color: '#94a3b8',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {isTranscribing && (
          <div style={{
            padding: '6px 12px',
            background: 'rgba(99, 102, 241, 0.15)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: 8,
            marginBottom: 10,
            fontSize: 12,
            color: '#a5b4fc',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}>
            <span className="spin">⟳</span>
            <span>Transcribing speech using offline Whisper AI model...</span>
          </div>
        )}

        {/* Modality Filter Pills */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Filter Modality:</span>
          {[
            { id: 'ALL', label: 'All Modalities' },
            { id: 'DOCUMENT', label: 'Documents' },
            { id: 'IMAGE', label: 'Images' },
            { id: 'AUDIO', label: 'Audio' },
            { id: 'VIDEO', label: 'Videos' },
          ].map((m) => {
            const active = selectedModality === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedModality(m.id)}
                style={{
                  padding: '3px 9px',
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  border: '1px solid',
                  cursor: 'pointer',
                  background: active ? '#7c3aed' : 'rgba(255, 255, 255, 0.04)',
                  borderColor: active ? '#7c3aed' : 'rgba(255, 255, 255, 0.08)',
                  color: active ? '#ffffff' : '#94a3b8',
                  transition: 'all 0.15s ease',
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Input box */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 10,
          background: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 14,
          padding: '8px 12px',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.2)',
        }}>
          {/* File attach button */}
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleAttachmentSelect}
            style={{ display: 'none' }}
            accept=".pdf,.png,.jpg,.jpeg,.txt,.wav,.mp3,.flac"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingAttachment}
            title="Attach document, image, or audio"
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Paperclip size={18} />
          </button>

          {/* Voice Mic Button */}
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isTranscribing}
            title={isRecording ? 'Stop recording' : 'Speak your query'}
            style={{
              background: isRecording ? '#ef4444' : 'none',
              border: 'none',
              color: isRecording ? '#fff' : '#94a3b8',
              cursor: 'pointer',
              padding: 6,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s',
            }}
          >
            <Mic size={18} color={isRecording ? '#fff' : '#94a3b8'} />
          </button>

          {/* Text input */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={isRecording ? 'Listening...' : 'Ask a question across your documents... (Shift+Enter for newline)'}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              color: '#f8fafc',
              fontSize: 14,
              resize: 'none',
              outline: 'none',
              padding: '6px 4px',
              maxHeight: 120,
              fontFamily: 'inherit',
            }}
          />

          {/* Send button */}
          <button
            type="button"
            onClick={() => handleSend()}
            disabled={isTyping || (!input.trim() && !attachment)}
            style={{
              background: (input.trim() || attachment) && !isTyping
                ? 'linear-gradient(135deg, #7c3aed, #6366f1)'
                : 'rgba(255, 255, 255, 0.05)',
              border: 'none',
              color: (input.trim() || attachment) && !isTyping ? '#fff' : '#64748b',
              cursor: (input.trim() || attachment) && !isTyping ? 'pointer' : 'default',
              padding: '8px 14px',
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: 700,
              transition: 'all 0.15s',
            }}
          >
            <Send size={15} />
          </button>
        </div>
      </div>

      {/* Video Citation Playback Modal */}
      {playingVideo && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.85)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: 20,
        }} onClick={() => setPlayingVideo(null)}>
          <div style={{
            background: '#0d0d15',
            borderRadius: 14,
            border: '1px solid rgba(255, 255, 255, 0.1)',
            padding: 20,
            maxWidth: 680,
            width: '100%',
          }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Video size={18} color="#c084fc" />
                <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>{playingVideo.filename}</span>
                {playingVideo.displayTimestamp && (
                  <span style={{ background: 'rgba(124, 58, 237, 0.2)', color: '#c084fc', padding: '2px 8px', borderRadius: 6, fontSize: 12 }}>
                    ⏱ {playingVideo.displayTimestamp}
                  </span>
                )}
              </div>
              <button type="button" onClick={() => setPlayingVideo(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <video
              key={`${playingVideo.docId}-${playingVideo.startTime}`}
              controls
              autoPlay
              style={{ width: '100%', maxHeight: 400, borderRadius: 8, background: '#000' }}
              src={documentApi.getDocumentFileUrl(playingVideo.docId)}
              onLoadedMetadata={(e) => {
                if (playingVideo.startTime && playingVideo.startTime > 0) {
                  e.target.currentTime = playingVideo.startTime;
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
