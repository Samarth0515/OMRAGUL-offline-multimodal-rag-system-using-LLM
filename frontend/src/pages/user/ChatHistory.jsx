import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, MessageSquare, ArrowRight, Clock, Trash2,
  CheckCircle2, PlusCircle
} from 'lucide-react';

const ACTIVE_STORAGE_KEY = 'omnirag_active_chat_session';
const ARCHIVE_STORAGE_KEY = 'omnirag_chat_history_archive';

export default function ChatHistory() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [success, setSuccess] = useState(null);

  const [activeSession, setActiveSession] = useState(() => {
    try {
      const activeData = localStorage.getItem(ACTIVE_STORAGE_KEY);
      if (activeData) {
        const msgs = JSON.parse(activeData);
        if (Array.isArray(msgs) && msgs.length > 0) {
          const userMsgs = msgs.filter((m) => m.role === 'user');
          const firstQuery = userMsgs.length > 0 ? userMsgs[0].content : 'General Inquiry';
          return {
            id: 'active_session',
            title: firstQuery.length > 50 ? `${firstQuery.slice(0, 50)}...` : firstQuery,
            preview: msgs[msgs.length - 1]?.content?.slice(0, 120) || 'Active retrieval session',
            messagesCount: msgs.length,
            lastUpdated: msgs[msgs.length - 1]?.time || 'Recent',
            messages: msgs,
          };
        }
      }
    } catch (e) {
      void e;
    }
    return null;
  });

  const [archivedSessions, setArchivedSessions] = useState(() => {
    try {
      const archiveData = localStorage.getItem(ARCHIVE_STORAGE_KEY);
      if (archiveData) {
        const parsed = JSON.parse(archiveData);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      void e;
    }
    return [];
  });

  const handleResume = (session) => {
    if (session.id !== 'active_session') {
      try {
        localStorage.setItem(ACTIVE_STORAGE_KEY, JSON.stringify(session.messages));
      } catch (e) {
        void e;
      }
    }
    navigate('/user/chat');
  };

  const handleArchiveCurrent = () => {
    if (!activeSession) return;
    const newArchive = [
      {
        id: `archive_${Date.now()}`,
        title: activeSession.title,
        preview: activeSession.preview,
        messagesCount: activeSession.messagesCount,
        lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        messages: activeSession.messages,
      },
      ...archivedSessions,
    ];
    setArchivedSessions(newArchive);
    try {
      localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(newArchive));
      localStorage.removeItem(ACTIVE_STORAGE_KEY);
      setActiveSession(null);
      setSuccess('Current conversation archived successfully.');
      setTimeout(() => setSuccess(null), 3000);
    } catch (e) {
      void e;
    }
  };

  const handleDeleteArchive = (id) => {
    const updated = archivedSessions.filter((s) => s.id !== id);
    setArchivedSessions(updated);
    try {
      localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      void e;
    }
  };

  const handleClearAll = () => {
    if (!window.confirm('Are you sure you want to clear your local chat history?')) return;
    localStorage.removeItem(ACTIVE_STORAGE_KEY);
    localStorage.removeItem(ARCHIVE_STORAGE_KEY);
    setActiveSession(null);
    setArchivedSessions([]);
    setSuccess('All chat history cleared from your browser.');
    setTimeout(() => setSuccess(null), 3000);
  };

  const allSessions = [
    ...(activeSession ? [{ ...activeSession, isActive: true }] : []),
    ...archivedSessions.map((s) => ({ ...s, isActive: false })),
  ];

  const filteredSessions = allSessions.filter((s) =>
    (s.title || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.preview || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            Retrieval &amp; Conversation History
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Past retrieval-augmented generation search sessions, citations, and conversation logs
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {activeSession && (
            <button onClick={handleArchiveCurrent} style={ghostBtn}>
              <PlusCircle size={14} /> Archive Current Session
            </button>
          )}

          {allSessions.length > 0 && (
            <button onClick={handleClearAll} style={dangerBtn}>
              <Trash2 size={13} /> Clear All History
            </button>
          )}
        </div>
      </div>

      {success && (
        <div style={successBox}>
          <CheckCircle2 size={15} color="#10b981" />
          <span>{success}</span>
        </div>
      )}

      {/* Search Input */}
      <div style={searchWrap}>
        <Search size={14} color="#64748b" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter conversations by keyword..."
          style={searchInput}
        />
      </div>

      {/* History Items */}
      {filteredSessions.length === 0 ? (
        <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
          No active or archived conversations found.
          <div style={{ marginTop: 12 }}>
            <button onClick={() => navigate('/user/chat')} style={primaryBtn}>
              Start New RAG Search Query
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filteredSessions.map((c) => (
            <div
              key={c.id}
              onClick={() => handleResume(c)}
              style={historyCard}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <MessageSquare size={16} color={c.isActive ? '#10b981' : '#c084fc'} />
                  <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>{c.title}</span>
                  {c.isActive && (
                    <span style={{
                      fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                      background: 'rgba(16,185,129,0.15)', color: '#10b981',
                    }}>
                      Current Active Session
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={11} /> {c.lastUpdated}
                  </span>
                  {!c.isActive && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDeleteArchive(c.id); }}
                      style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 2 }}
                      title="Delete saved conversation"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              <p style={{ fontSize: 12, color: '#94a3b8', margin: '8px 0 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.preview}
              </p>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 10 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  {c.messagesCount} message(s) exchanged
                </span>
                <span style={{ fontSize: 12, color: '#a5b4fc', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  Resume Conversation in Chat <ArrowRight size={13} />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const wrap = { padding: '24px 28px', maxWidth: 900, display: 'flex', flexDirection: 'column', gap: 20 };
const searchWrap = { display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '8px 14px', maxWidth: 440 };
const searchInput = { flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 13, color: '#f1f5f9' };
const historyCard = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '16px 18px', cursor: 'pointer', transition: 'border-color 0.15s, transform 0.15s' };
const primaryBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const dangerBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#ef4444', fontWeight: 600, fontSize: 12, cursor: 'pointer' };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
