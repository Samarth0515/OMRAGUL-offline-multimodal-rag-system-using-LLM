import { useState, useEffect, useCallback } from 'react';
import {
  Lock, Unlock, AlertCircle, CheckCircle2, Loader2,
  UserPlus, Search, RefreshCw, Users, Shield, Eye, X, ArrowUpDown
} from 'lucide-react';
import { userApi } from '../../api/services/userApi';
import { extractErrorMessage } from '../../api/client';

const ROLES = [
  { id: 'c2d615d1-7fac-4332-aaf5-e321623b74aa', name: 'USER', label: 'User (Standard RAG Querying)' },
  { id: '2edc5939-3fb1-430d-b13d-f2289093051e', name: 'CONTROLLER', label: 'Controller (Ingestion & Pipelines)' },
  { id: '5da5dbe2-6ab2-4fb7-a3bb-3c5f6b2f1ed2', name: 'ADMIN', label: 'Admin (Full System Governance)' },
];

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortField, setSortField] = useState('createdAt'); // 'username' | 'createdAt' | 'lastLoginAt'
  const [sortOrder, setSortOrder] = useState('desc'); // 'asc' | 'desc'

  // Modals
  const [viewingUser, setViewingUser] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newPassword, setNewPassword] = useState('Password@123');
  const [newRoleId, setNewRoleId] = useState(ROLES[0].id);
  const [createLoading, setCreateLoading] = useState(false);

  const fetchUsers = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      const data = await userApi.getUsers({});
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load users:', err);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers(true);
    // Polling interval for live sync (every 8 seconds)
    const timer = setInterval(() => {
      fetchUsers(false);
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchUsers]);

  const handleToggleLock = async (user) => {
    const userId = user.id || user.userId || user.user_id;
    const isLocked = Boolean(user.accountLocked || user.status === 'LOCKED');
    const actionName = isLocked ? 'unlock' : 'lock';

    if (!window.confirm(`Are you sure you want to ${actionName} user ${user.username}?`)) return;

    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      if (isLocked) {
        await userApi.unlockUser(userId);
        setSuccess(`User ${user.username} unlocked successfully.`);
      } else {
        await userApi.lockUser(userId);
        setSuccess(`User ${user.username} locked successfully.`);
      }
      await fetchUsers(false);
      setTimeout(() => setSuccess(null), 3500);
    } catch (err) {
      setError(`Failed to ${actionName} user: ${extractErrorMessage(err)}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateUser = async (e) => {
    e?.preventDefault();
    setCreateLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await userApi.createUser({
        username: newUsername.trim(),
        email: newEmail.trim(),
        password: newPassword,
        roleIds: [newRoleId],
        profile: {
          firstName: newFirstName.trim() || null,
          lastName: newLastName.trim() || null,
        },
      });

      setSuccess(`Account ${newUsername} created successfully.`);
      setShowCreateModal(false);
      setNewUsername('');
      setNewEmail('');
      setNewFirstName('');
      setNewLastName('');
      setNewPassword('Password@123');
      await fetchUsers(false);
      setTimeout(() => setSuccess(null), 4000);
    } catch (err) {
      setError(`User registration failed: ${extractErrorMessage(err)}`);
    } finally {
      setCreateLoading(false);
    }
  };

  // Filter & Sort Logic
  const filteredUsers = users
    .filter((u) => {
      const q = search.toLowerCase();
      const name = `${u.firstName || ''} ${u.lastName || ''}`.toLowerCase();
      const username = (u.username || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      const id = String(u.id || '').toLowerCase();

      const matchesSearch = name.includes(q) || username.includes(q) || email.includes(q) || id.includes(q);
      if (!matchesSearch) return false;

      // Role filter
      if (roleFilter !== 'ALL') {
        const uRoles = (u.roles || []).map((r) => String(r).toUpperCase().replace(/^ROLE_/, ''));
        if (!uRoles.includes(roleFilter)) return false;
      }

      // Status filter
      if (statusFilter !== 'ALL') {
        const isLocked = Boolean(u.accountLocked || u.status === 'LOCKED');
        if (statusFilter === 'LOCKED' && !isLocked) return false;
        if (statusFilter === 'UNLOCKED' && isLocked) return false;
      }

      return true;
    })
    .sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];
      if (valA == null) valA = '';
      if (valB == null) valB = '';
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22, color: '#f1f5f9', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={24} color="#8b5cf6" /> Enterprise User Governance
          </h2>
          <p style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>
            Direct administrative oversight of accounts, authorities, login/logout timestamps, and security locking
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button
            onClick={() => fetchUsers(true)}
            style={ghostBtn}
            disabled={loading || actionLoading}
          >
            <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            <span>{loading ? 'Syncing...' : 'Sync Directory'}</span>
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            style={primaryBtn}
          >
            <UserPlus size={14} /> Provision New User
          </button>
        </div>
      </div>

      {/* Notifications */}
      {success && (
        <div style={successBox}>
          <CheckCircle2 size={16} color="#10b981" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div style={errorBox}>
          <AlertCircle size={16} color="#ef4444" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters & Search Toolbar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={searchWrap}>
          <Search size={14} color="#64748b" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, username, email, or UUID..."
            style={searchInput}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Role Filter */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={filterSelect}
          >
            <option value="ALL">All Roles</option>
            <option value="ADMIN">ADMIN</option>
            <option value="CONTROLLER">CONTROLLER</option>
            <option value="USER">USER</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={filterSelect}
          >
            <option value="ALL">All Statuses</option>
            <option value="UNLOCKED">Unlocked (Active)</option>
            <option value="LOCKED">Locked</option>
          </select>
        </div>
      </div>

      {/* User Directory Table Card */}
      <div style={card}>
        {loading && users.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Loader2 size={16} className="spin" /> Loading user directory...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
            No user accounts found matching current search and filters.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '12px 14px' }}>User ID</th>
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('firstName')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Name <ArrowUpDown size={11} />
                    </span>
                  </th>
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('username')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Email / Username <ArrowUpDown size={11} />
                    </span>
                  </th>
                  <th style={{ padding: '12px 14px' }}>Role</th>
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('lastLoginAt')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Login Time <ArrowUpDown size={11} />
                    </span>
                  </th>
                  <th style={{ padding: '12px 14px' }}>Logout Time</th>
                  <th style={{ padding: '12px 14px' }}>Status</th>
                  <th style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => toggleSort('createdAt')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Account Created <ArrowUpDown size={11} />
                    </span>
                  </th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isLocked = Boolean(u.accountLocked || u.status === 'LOCKED');
                  const fullName = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'N/A';
                  const rolesList = (u.roles || ['USER']).map((r) =>
                    typeof r === 'string' ? r.replace(/^ROLE_/, '') : (r.roleName || r.name || 'USER')
                  );

                  const formatTimestamp = (ts) => {
                    if (!ts) return 'Never';
                    return new Date(ts).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
                  };

                  return (
                    <tr
                      key={u.id}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '12px 14px' }}>
                        <code style={{ fontSize: 11, color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '2px 6px', borderRadius: 4 }}>
                          {String(u.id).slice(0, 8)}...
                        </code>
                      </td>
                      <td style={{ padding: '12px 14px', fontWeight: 600, color: '#f8fafc' }}>
                        {fullName}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div>
                          <span style={{ color: '#f1f5f9', fontWeight: 600 }}>{u.username}</span>
                          <span style={{ display: 'block', fontSize: 11, color: '#64748b' }}>{u.email}</span>
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {rolesList.map((r) => (
                            <span
                              key={r}
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 6,
                                background: r === 'ADMIN' ? 'rgba(234, 88, 12, 0.15)' :
                                            r === 'CONTROLLER' ? 'rgba(124, 58, 237, 0.15)' : 'rgba(8, 145, 178, 0.15)',
                                color: r === 'ADMIN' ? '#fb923c' :
                                       r === 'CONTROLLER' ? '#c084fc' : '#22d3ee',
                              }}
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {formatTimestamp(u.lastLoginAt)}
                      </td>
                      <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {formatTimestamp(u.lastLogoutAt)}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: isLocked ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                          color: isLocked ? '#ef4444' : '#10b981',
                        }}>
                          {isLocked ? <Lock size={10} /> : <Unlock size={10} />}
                          {isLocked ? 'Locked' : 'Unlocked'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {formatTimestamp(u.createdAt)}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            onClick={() => setViewingUser(u)}
                            style={actionBtnView}
                            title="View user details"
                          >
                            <Eye size={13} /> View
                          </button>
                          <button
                            onClick={() => handleToggleLock(u)}
                            disabled={actionLoading}
                            style={isLocked ? actionBtnUnlock : actionBtnLock}
                            title={isLocked ? 'Unlock account' : 'Lock account'}
                          >
                            {isLocked ? <Unlock size={13} /> : <Lock size={13} />}
                            {isLocked ? 'Unlock' : 'Lock'}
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

      {/* VIEW USER DETAILS MODAL */}
      {viewingUser && (
        <div style={modalBackdrop} onClick={() => setViewingUser(null)}>
          <div style={modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 14, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={20} color="#8b5cf6" />
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
                  User Account: {viewingUser.username}
                </h3>
              </div>
              <button onClick={() => setViewingUser(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>User UUID:</span>
                <code style={{ color: '#c084fc' }}>{viewingUser.id}</code>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Full Name:</span>
                <strong style={{ color: '#f1f5f9' }}>{[viewingUser.firstName, viewingUser.lastName].filter(Boolean).join(' ') || 'N/A'}</strong>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Email:</span>
                <span style={{ color: '#f1f5f9' }}>{viewingUser.email}</span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Authorities:</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(viewingUser.roles || ['USER']).map((r) => (
                    <span key={r} style={{ fontSize: 10, fontWeight: 700, background: 'rgba(124,58,237,0.2)', color: '#c084fc', padding: '2px 7px', borderRadius: 4 }}>
                      {String(r).replace(/^ROLE_/, '')}
                    </span>
                  ))}
                </div>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Account Status:</span>
                <span style={{ color: viewingUser.accountLocked ? '#ef4444' : '#10b981', fontWeight: 700 }}>
                  {viewingUser.accountLocked ? 'Locked (Access Denied)' : 'Unlocked (Active)'}
                </span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Last Login Time:</span>
                <span style={{ color: '#cbd5e1' }}>{viewingUser.lastLoginAt ? new Date(viewingUser.lastLoginAt).toLocaleString() : 'Never'}</span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Last Logout Time:</span>
                <span style={{ color: '#cbd5e1' }}>{viewingUser.lastLogoutAt ? new Date(viewingUser.lastLogoutAt).toLocaleString() : 'Never'}</span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Account Created:</span>
                <span style={{ color: '#cbd5e1' }}>{viewingUser.createdAt ? new Date(viewingUser.createdAt).toLocaleString() : 'N/A'}</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
              <button onClick={() => setViewingUser(null)} style={ghostBtn}>
                Close
              </button>
              <button
                onClick={() => { const u = viewingUser; setViewingUser(null); handleToggleLock(u); }}
                style={viewingUser.accountLocked ? actionBtnUnlock : actionBtnLock}
              >
                {viewingUser.accountLocked ? <Unlock size={14} /> : <Lock size={14} />}
                {viewingUser.accountLocked ? 'Unlock Account' : 'Lock Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROVISION NEW USER MODAL */}
      {showCreateModal && (
        <div style={modalBackdrop} onClick={() => setShowCreateModal(false)}>
          <div style={modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserPlus size={18} color="#c084fc" />
                <h3 style={{ margin: 0, fontWeight: 800, fontSize: 16, color: '#f1f5f9' }}>
                  Provision Enterprise User
                </h3>
              </div>
              <button onClick={() => setShowCreateModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={label}>First Name</label>
                  <input
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    placeholder="e.g. Alice"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={label}>Last Name</label>
                  <input
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    placeholder="e.g. Smith"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div>
                <label style={label}>Username *</label>
                <input
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. analyst_alice"
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={label}>Email Address *</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="e.g. alice@enterprise.local"
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={label}>Initial Password *</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={label}>Assign Authority Role *</label>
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

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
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
const card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const searchWrap = { display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '8px 14px', width: 340 };
const searchInput = { flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 13, color: '#f1f5f9' };
const filterSelect = { padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#0a0a14', color: '#f1f5f9', fontSize: 12, outline: 'none' };
const primaryBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const actionBtnView = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 11, fontWeight: 600, cursor: 'pointer' };
const actionBtnLock = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const actionBtnUnlock = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#f1f5f9', fontSize: 13, outline: 'none' };
const selectStyle = { width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#0a0a14', color: '#f1f5f9', fontSize: 13, outline: 'none' };
const label = { fontSize: 12, color: '#94a3b8', fontWeight: 600, display: 'block', marginBottom: 4 };
const detailRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.02)' };
const modalBackdrop = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 };
const modalContent = { width: '100%', maxWidth: 520, background: '#0e0e17', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.6)' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
