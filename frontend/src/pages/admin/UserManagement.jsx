import { useState } from 'react';
import {
  Lock, Unlock, AlertCircle, Check, Loader2, Key,
  UserPlus, RotateCcw, Trash2, X
} from 'lucide-react';
import { userApi } from '../../api/services/userApi';
import { extractErrorMessage } from '../../api/client';

const SEEDED_USERS = [
  { username: 'samarth', role: 'ADMIN', uuid: '71d7427c-bc80-46d9-a3fb-e5ee7d21f915', desc: 'System Administrator' },
  { username: 'sumit', role: 'CONTROLLER', uuid: 'cacddd16-2a9f-4479-9a00-6695df1da2fa', desc: 'Ingestion Controller' },
  { username: 'testuser', role: 'USER', uuid: '09ed0a28-d3a9-405f-a8d8-ec10570e729d', desc: 'Standard RAG Consumer' },
];

const ROLES = [
  { id: 'c2d615d1-7fac-4332-aaf5-e321623b74aa', name: 'USER', label: 'User (Standard RAG Querying)' },
  { id: '2edc5939-3fb1-430d-b13d-f2289093051e', name: 'CONTROLLER', label: 'Controller (Ingestion & Pipelines)' },
  { id: '5da5dbe2-6ab2-4fb7-a3bb-3c5f6b2f1ed2', name: 'ADMIN', label: 'Admin (Full System Governance)' },
];

export default function UserManagement() {
  const [lookupId, setLookupId] = useState('');
  const [liveUser, setLiveUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Create User Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('Password@123');
  const [newRoleId, setNewRoleId] = useState(ROLES[0].id);
  const [createLoading, setCreateLoading] = useState(false);

  const handleLookup = async (idToSearch) => {
    const id = (idToSearch || lookupId).trim();
    if (!id) {
      setError('Please provide a valid User UUID.');
      return;
    }

    setLookupId(id);
    setLoading(true);
    setError(null);
    setSuccess(null);
    setLiveUser(null);

    try {
      const data = await userApi.getUserById(id);
      try {
        const roles = await userApi.getUserRoles(id);
        data.roles = roles;
      } catch (roleErr) {
        console.warn('Could not load user roles:', roleErr);
      }
      setLiveUser(data);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleToggleLock = async () => {
    if (!liveUser) return;
    const userId = liveUser.user_id || liveUser.userId || liveUser.id;
    setActionLoading(true);
    setError(null);
    setSuccess(null);

    const isLocked = liveUser.status === 'LOCKED';
    try {
      if (isLocked) {
        await userApi.unlockUser(userId);
        setSuccess(`User ${liveUser.username} unlocked successfully.`);
        setLiveUser((prev) => ({ ...prev, status: 'ACTIVE' }));
      } else {
        await userApi.lockUser(userId);
        setSuccess(`User ${liveUser.username} locked successfully.`);
        setLiveUser((prev) => ({ ...prev, status: 'LOCKED' }));
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestoreUser = async () => {
    if (!liveUser) return;
    const userId = liveUser.user_id || liveUser.userId || liveUser.id;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await userApi.restoreUser(userId);
      setSuccess(`User ${liveUser.username} restored to ACTIVE status.`);
      setLiveUser((prev) => ({ ...prev, status: 'ACTIVE' }));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!liveUser) return;
    if (!window.confirm(`Are you sure you want to soft-delete user "${liveUser.username}"?`)) return;
    const userId = liveUser.user_id || liveUser.userId || liveUser.id;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await userApi.deleteUser(userId);
      setSuccess(`User ${liveUser.username} soft-deleted successfully.`);
      setLiveUser((prev) => ({ ...prev, status: 'DELETED' }));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreateLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await userApi.createUser({
        username: newUsername.trim(),
        email: newEmail.trim(),
        password: newPassword,
      });
      const createdId = created.user_id || created.userId || created.id;
      
      // If a non-USER role was selected, assign it
      if (newRoleId && newRoleId !== ROLES[0].id) {
        try {
          await userApi.assignRole(createdId, newRoleId);
        } catch (roleAssignErr) {
          console.warn('Role assign failed after creation:', roleAssignErr);
        }
      }

      setSuccess(`New enterprise user "${created.username || newUsername}" created successfully! UUID: ${createdId}`);
      setShowCreateModal(false);
      setNewUsername('');
      setNewEmail('');
      setLookupId(createdId);
      handleLookup(createdId);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setCreateLoading(false);
    }
  };

  return (
    <div style={wrap}>
      {/* Page Title & Action */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em' }}>
            User Governance &amp; Access Control
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Direct Identity Service governance: inspect accounts, toggle security locks, and provision enterprise users
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          style={primaryBtn}
        >
          <UserPlus size={14} /> Provision New User
        </button>
      </div>

      {error && (
        <div style={errorBox}>
          <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={successBox}>
          <Check size={15} color="#10b981" style={{ flexShrink: 0 }} />
          <span>{success}</span>
        </div>
      )}

      {/* Seeded Accounts Quick Selector */}
      <div style={card}>
        <span style={sectionLabel}>Quick Inspect Seeded Accounts</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
          {SEEDED_USERS.map((su) => (
            <div
              key={su.uuid}
              onClick={() => handleLookup(su.uuid)}
              style={seededCard}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 13, color: '#f1f5f9' }}>{su.username}</span>
                <span style={{
                  fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                  background: su.role === 'ADMIN' ? 'rgba(236,72,153,0.15)' : su.role === 'CONTROLLER' ? 'rgba(99,102,241,0.15)' : 'rgba(16,185,129,0.15)',
                  color: su.role === 'ADMIN' ? '#ec4899' : su.role === 'CONTROLLER' ? '#a5b4fc' : '#10b981',
                }}>
                  {su.role}
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginBottom: 4 }}>{su.desc}</div>
              <code style={{ fontSize: 11, color: '#94a3b8' }}>{su.uuid.slice(0, 16)}...</code>
            </div>
          ))}
        </div>
      </div>

      {/* Direct UUID Lookup Tool */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Key size={16} color="#c084fc" />
          <span style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>
            Identity Service User Inspector
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Enter User UUID (e.g., 71d7427c-bc80-46d9-a3fb-e5ee7d21f915)"
            style={inputStyle}
          />
          <button
            type="button"
            onClick={() => handleLookup()}
            disabled={loading}
            style={primaryBtn}
          >
            {loading ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Loader2 size={14} style={{ animation: 'spin 0.8s linear infinite' }} /> Querying...
              </span>
            ) : (
              'Lookup User by UUID'
            )}
          </button>
        </div>

        {/* Live User Result Card */}
        {liveUser && (
          <div style={userResultCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{
                  width: 44, height: 44, borderRadius: '50%',
                  background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: 16,
                }}>
                  {(liveUser.username || 'U')[0].toUpperCase()}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 800, fontSize: 16, color: '#f1f5f9' }}>
                      {liveUser.username}
                    </span>
                    <span style={{
                      fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                      background: liveUser.status === 'ACTIVE' ? 'rgba(16,185,129,0.15)' : liveUser.status === 'LOCKED' ? 'rgba(239,68,68,0.15)' : 'rgba(251,191,36,0.15)',
                      color: liveUser.status === 'ACTIVE' ? '#10b981' : liveUser.status === 'LOCKED' ? '#ef4444' : '#fbbf24',
                    }}>
                      {liveUser.status || 'ACTIVE'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                    {liveUser.email}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {liveUser.status === 'DELETED' ? (
                  <button
                    onClick={handleRestoreUser}
                    disabled={actionLoading}
                    style={restoreBtn}
                  >
                    <RotateCcw size={13} /> Restore Account
                  </button>
                ) : (
                  <>
                    <button
                      onClick={handleToggleLock}
                      disabled={actionLoading}
                      style={liveUser.status === 'LOCKED' ? unlockBtn : lockBtn}
                    >
                      {actionLoading ? (
                        <Loader2 size={13} style={{ animation: 'spin 0.8s linear infinite' }} />
                      ) : liveUser.status === 'LOCKED' ? (
                        <>
                          <Unlock size={13} /> Unlock Account
                        </>
                      ) : (
                        <>
                          <Lock size={13} /> Lock Account
                        </>
                      )}
                    </button>

                    <button
                      onClick={handleDeleteUser}
                      disabled={actionLoading}
                      style={deleteBtn}
                    >
                      <Trash2 size={13} /> Soft Delete
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* User Metadata Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <div>
                <span style={{ fontSize: 11, color: '#64748b', display: 'block' }}>User UUID</span>
                <code style={{ fontSize: 11, color: '#cbd5e1' }}>{liveUser.user_id || liveUser.userId || liveUser.id}</code>
              </div>
              <div>
                <span style={{ fontSize: 11, color: '#64748b', display: 'block' }}>Assigned Roles</span>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                  {(liveUser.roles || ['USER']).map((r) => {
                    const rName = typeof r === 'string' ? r : (r.roleName || r.role_name || r.name);
                    return (
                      <span key={rName} style={roleBadge}>
                        {rName}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: '#64748b', display: 'block' }}>Registered Date</span>
                <span style={{ fontSize: 12, color: '#cbd5e1' }}>
                  {liveUser.createdAt ? new Date(liveUser.createdAt).toLocaleDateString() : 'Active Member'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Provision New User Modal */}
      {showCreateModal && (
        <div style={modalBackdrop}>
          <div style={modalContent}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserPlus size={18} color="#c084fc" />
                <span style={{ fontWeight: 800, fontSize: 16, color: '#f1f5f9' }}>
                  Provision Enterprise User
                </span>
              </div>
              <button onClick={() => setShowCreateModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={label}>Username</label>
                <input
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. analyst_sarah"
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={label}>Email Address</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="e.g. sarah@enterprise.local"
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={label}>Initial Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={label}>Assign System Role</label>
                <select
                  value={newRoleId}
                  onChange={(e) => setNewRoleId(e.target.value)}
                  style={selectStyle}
                >
                  {ROLES.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={ghostBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createLoading}
                  style={primaryBtn}
                >
                  {createLoading ? 'Provisioning...' : 'Provision Account'}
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
const seededCard = { padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', cursor: 'pointer', transition: 'all 0.15s' };
const inputStyle = { flex: 1, minWidth: 260, padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#f1f5f9', fontSize: 13, outline: 'none', boxSizing: 'border-box' };
const selectStyle = { width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#0a0a14', color: '#f1f5f9', fontSize: 13, outline: 'none' };
const label = { fontSize: 12, color: '#94a3b8', fontWeight: 600, display: 'block', marginBottom: 6 };
const primaryBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { padding: '9px 16px', borderRadius: 8, background: 'none', border: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', fontSize: 12, cursor: 'pointer' };
const lockBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 7, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const unlockBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 7, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const restoreBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 7, background: 'rgba(99,102,241,0.15)', border: '1px solid rgba(99,102,241,0.3)', color: '#a5b4fc', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const deleteBtn = { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 7, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', fontSize: 12, cursor: 'pointer' };
const userResultCard = { marginTop: 18, padding: '18px', borderRadius: 12, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)' };
const roleBadge = { fontSize: 10, padding: '2px 8px', borderRadius: 6, background: 'rgba(124,58,237,0.15)', color: '#c084fc', fontWeight: 600 };
const modalBackdrop = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 };
const modalContent = { width: '100%', maxWidth: 440, background: '#0a0a14', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16, padding: '24px', boxShadow: '0 16px 40px rgba(0,0,0,0.5)' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
