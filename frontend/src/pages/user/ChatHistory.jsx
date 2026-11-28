import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, MessageSquare, ArrowRight, Clock, Trash2,
  CheckCircle2, Loader2, Sparkles
} from 'lucide-react';
import { conversationApi } from '../../api/services/conversationApi';
import { useAuth } from '../../contexts/AuthContext';

export default function ChatHistory() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState(null);

  const activeConvId = user?.id ? localStorage.getItem(`omragul_active_conv_${user.id}`) : null;

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await conversationApi.getConversations();
      setConversations(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load user conversations:', err);
      setError('Could not load chat history. Please verify connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const handleResume = (conv) => {
    const targetId = conv.conversationId || conv.id;
    navigate('/user/chat', { state: { conversationId: targetId } });
  };

  const handleDelete = async (e, convId) => {
    e.stopPropagation();
    if (!window.confirm('Delete this conversation from your history?')) return;
    try {
      await conversationApi.deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => (c.conversationId || c.id) !== convId));
      setSuccess('Conversation deleted successfully.');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      console.error('Failed to delete conversation:', err);
      alert('Failed to delete conversation.');
    }
  };

  const filtered = conversations.filter((c) => {
    const q = search.toLowerCase();
    const titleMatch = (c.title || '').toLowerCase().includes(q);
    const lastMsgMatch = (c.messages?.[c.messages.length - 1]?.content || '').toLowerCase().includes(q);
    return titleMatch || lastMsgMatch;
  });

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

        <button
          onClick={() => navigate('/user/chat')}
          style={primaryBtn}
        >
          <Sparkles size={14} /> New Chat Session
        </button>
      </div>

      {success && (
        <div style={successBox}>
          <CheckCircle2 size={15} color="#10b981" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div style={{ ...successBox, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', justifyContent: 'space-between' }}>
          <span>{error}</span>
          <button
            onClick={loadConversations}
            style={{ ...primaryBtn, padding: '4px 10px', fontSize: 11, background: '#ef4444' }}
          >
            Retry
          </button>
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
      {loading ? (
        <div style={{ padding: '60px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Loader2 size={16} className="spin" /> Loading your conversation history...
        </div>
      ) : error ? null : filtered.length === 0 ? (
        <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
          {search ? 'No conversations matched your filter.' : 'No saved conversations found for your account.'}
          <div style={{ marginTop: 16 }}>
            <button onClick={() => navigate('/user/chat')} style={primaryBtn}>
              Start a New Conversation
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filtered.map((c) => {
            const id = c.conversationId || c.conversation_id || c.id;
            const isActive = activeConvId && activeConvId === id;
            const msgsCount = Array.isArray(c.messages)
              ? c.messages.length
              : (c.messagesCount || c.messageCount || 0);
            const rawDate = c.updatedAt || c.updated_at || c.createdAt || c.created_at;
            const lastUpdated = rawDate
              ? new Date(rawDate).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
              : (c.lastUpdated || 'Recent');
            const preview = c.messages?.[c.messages.length - 1]?.content || c.preview || 'No message preview';

            return (
              <div
                key={id}
                onClick={() => handleResume(c)}
                style={{
                  ...historyCard,
                  borderColor: isActive ? 'rgba(16,185,129,0.4)' : 'rgba(255,255,255,0.07)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MessageSquare size={16} color={isActive ? '#10b981' : '#c084fc'} />
                    <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>{c.title || 'Untitled Conversation'}</span>
                    {isActive && (
                      <span style={{
                        fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                        background: 'rgba(16,185,129,0.15)', color: '#10b981',
                      }}>
                        Active Session
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={11} /> {lastUpdated}
                    </span>
                    <button
                      onClick={(e) => handleDelete(e, id)}
                      style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
                      title="Delete saved conversation"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <p style={{ fontSize: 12, color: '#94a3b8', margin: '8px 0 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {preview}
                </p>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 10 }}>
                  <span style={{ fontSize: 11, color: '#64748b' }}>
                    {msgsCount} message(s) stored
                  </span>
                  <span style={{ fontSize: 12, color: '#a5b4fc', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                    Resume Conversation in Chat <ArrowRight size={13} />
                  </span>
                </div>
              </div>
            );
          })}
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
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
