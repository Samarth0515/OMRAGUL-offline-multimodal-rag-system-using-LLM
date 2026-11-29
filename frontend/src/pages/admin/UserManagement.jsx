import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Lock, Unlock, AlertCircle, CheckCircle2, Loader2,
  UserPlus, Search, RefreshCw, Users, Shield, Eye, X, ArrowUpDown, TrendingUp, Copy, Check
} from 'lucide-react';
import { userApi } from '../../api/services/userApi';
import { extractErrorMessage } from '../../api/client';

const ROLES = [
  { id: 'c2d615d1-7fac-4332-aaf5-e321623b74aa', name: 'USER', label: 'User (Standard RAG Querying)' },
  { id: '2edc5939-3fb1-430d-b13d-f2289093051e', name: 'CONTROLLER', label: 'Controller (Ingestion & Pipelines)' },
  { id: '5da5dbe2-6ab2-4fb7-a3bb-3c5f6b2f1ed2', name: 'ADMIN', label: 'Admin (Full System Governance)' },
];

function normalizeUser(u) {
  if (!u) return null;
  const id = u.userId || u.user_id || u.id;
  const firstName = u.profile?.firstName || u.profile?.first_name || u.firstName || u.first_name || '';
  const lastName = u.profile?.lastName || u.profile?.last_name || u.lastName || u.last_name || '';
  const fullName = [firstName, lastName].filter(Boolean).join(' ') || u.fullName || u.full_name || u.username;
  const rawRoles = u.roles || [];
  const roles = (Array.isArray(rawRoles) ? rawRoles : [rawRoles]).map((r) =>
    typeof r === 'string' ? r.replace(/^ROLE_/, '') : (r.roleName || r.role_name || r.name || 'USER')
  );
  const isLocked = Boolean(u.accountLocked || u.account_locked || u.status === 'LOCKED');
  const lastLoginAt = u.lastLoginAt || u.last_login_at || null;
  const lastLogoutAt = u.lastLogoutAt || u.last_logout_at || null;
  const createdAt = u.createdAt || u.created_at || null;

  return {
    ...u,
    id,
    userId: id,
    firstName,
    lastName,
    fullName,
    roles,
    isLocked,
    lastLoginAt,
    lastLogoutAt,
    createdAt,
  };
}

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

  // Role Promotion Modal State
  const [promoteUser, setPromoteUser] = useState(null);
  const [promoteTargetRole, setPromoteTargetRole] = useState('CONTROLLER');
  const [promoteReason, setPromoteReason] = useState('');
  const [promoteLoading, setPromoteLoading] = useState(false);
  const [promoteError, setPromoteError] = useState(null);

  // Accessible Synchronized Horizontal Scrolling
  const [copiedId, setCopiedId] = useState(null);
  const topScrollRef = useRef(null);
  const tableScrollRef = useRef(null);
  const isSyncingRef = useRef(false);
  const [tableScrollWidth, setTableScrollWidth] = useState(0);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);

  const updateScrollMetrics = useCallback(() => {
    if (tableScrollRef.current) {
      const { scrollWidth, clientWidth } = tableScrollRef.current;
      setTableScrollWidth(scrollWidth);
      setHasHorizontalOverflow(scrollWidth > clientWidth);
    }
  }, []);

  const handleTopScroll = () => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    if (tableScrollRef.current && topScrollRef.current) {
      tableScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
    requestAnimationFrame(() => {
      isSyncingRef.current = false;
    });
  };

  const handleTableScroll = () => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    if (topScrollRef.current && tableScrollRef.current) {
      topScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
    }
    requestAnimationFrame(() => {
      isSyncingRef.current = false;
    });
  };

  const copyToClipboard = (text, id) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const fetchUsers = useCallback(async (isManual = false) => {
    if (isManual) setLoading(true);
    setError(null);
    try {
      const data = await userApi.getUsers({});
      const list = Array.isArray(data) ? data.map(normalizeUser).filter(Boolean) : [];
      setUsers(list);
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

  // Recalculate horizontal scroll width on resize or user list updates
  useEffect(() => {
    updateScrollMetrics();
    const handleResize = () => updateScrollMetrics();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [updateScrollMetrics, users]);

  const handleToggleLock = async (user) => {
    const userId = user.id || user.userId;
    const isLocked = Boolean(user.isLocked);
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

  // Promotion handling
  const canPromote = (roles) => {
    if (!roles || !Array.isArray(roles)) return false;
    return !roles.includes('ADMIN');
  };

  const openPromoteModal = (u) => {
    setPromoteError(null);
    setPromoteReason('');
    const isController = u.roles.includes('CONTROLLER');
    setPromoteTargetRole(isController ? 'ADMIN' : 'CONTROLLER');
    setPromoteUser(u);
  };

  const handlePromoteSubmit = async (e) => {
    e?.preventDefault();
    if (!promoteUser) return;
    setPromoteLoading(true);
    setPromoteError(null);
    try {
      await userApi.promoteRole(promoteUser.id, {
        targetRole: promoteTargetRole,
        reason: promoteReason.trim() || 'Role promotion via User Governance',
      });
      setSuccess(`User ${promoteUser.username} successfully promoted to ${promoteTargetRole}. Stale sessions revoked.`);
      setPromoteUser(null);
      await fetchUsers(false);
      setTimeout(() => setSuccess(null), 4500);
    } catch (err) {
      setPromoteError(`Role promotion failed: ${extractErrorMessage(err)}`);
    } finally {
      setPromoteLoading(false);
    }
  };

  // Filter & Sort Logic
  const filteredUsers = users
    .filter((u) => {
      const q = search.toLowerCase();
      const name = (u.fullName || '').toLowerCase();
      const username = (u.username || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      const id = String(u.id || '').toLowerCase();

      const matchesSearch = name.includes(q) || username.includes(q) || email.includes(q) || id.includes(q);
      if (!matchesSearch) return false;

      // Role filter
      if (roleFilter !== 'ALL') {
        const uRoles = u.roles || [];
        if (!uRoles.includes(roleFilter)) return false;
      }

      // Status filter
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'LOCKED' && !u.isLocked) return false;
        if (statusFilter === 'UNLOCKED' && u.isLocked) return false;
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

  const formatTimestamp = (ts) => {
    if (!ts) return 'Never';
    try {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return 'Not recorded';
      return d.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    } catch {
      return 'Not recorded';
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
      {error && (
        <div style={errorBox}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div style={successBox}>
          <CheckCircle2 size={16} />
          <span>{success}</span>
        </div>
      )}

      {/* Filters & Table Card */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 16 }}>
          {/* Search bar */}
          <div style={searchWrap}>
            <Search size={15} color="#94a3b8" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, username, email, or user UUID..."
              style={searchInput}
            />
          </div>

          {/* Role & Status Filters */}
          <div style={{ display: 'flex', gap: 10 }}>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              style={filterSelect}
            >
              <option value="ALL">All Roles</option>
              <option value="USER">User (Standard)</option>
              <option value="CONTROLLER">Controller</option>
              <option value="ADMIN">Administrator</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={filterSelect}
            >
              <option value="ALL">All Account Statuses</option>
              <option value="UNLOCKED">Active / Unlocked</option>
              <option value="LOCKED">Locked</option>
            </select>
          </div>
        </div>

        {/* Directory Table */}
        {loading && users.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#94a3b8' }}>
            <Loader2 size={24} style={{ animation: 'spin 0.8s linear infinite', margin: '0 auto 12px' }} />
            <p>Loading enterprise user directory...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
            <p>No user accounts matched the filter criteria.</p>
          </div>
        ) : (
          <div>
            {/* Accessible Synchronized Top Horizontal Scrollbar */}
            {hasHorizontalOverflow && (
              <div
                ref={topScrollRef}
                onScroll={handleTopScroll}
                style={{
                  overflowX: 'auto',
                  overflowY: 'hidden',
                  width: '100%',
                  height: 12,
                  marginBottom: 8,
                  background: 'rgba(255, 255, 255, 0.02)',
                  borderRadius: 6,
                }}
                title="Scroll table horizontally"
              >
                <div style={{ width: tableScrollWidth, height: 1 }} />
              </div>
            )}

            <div
              ref={tableScrollRef}
              onScroll={handleTableScroll}
              style={{
                overflowX: 'auto',
                width: '100%',
                position: 'relative',
                borderRadius: 8,
              }}
            >
              <style>{`
                .um-table {
                  width: 100%;
                  min-width: 1080px;
                  border-collapse: collapse;
                  text-align: left;
                  font-size: 13px;
                }
                .um-table-header-row th {
                  background: #11111a;
                  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                  color: #94a3b8;
                  font-size: 11px;
                  text-transform: uppercase;
                  letter-spacing: 0.05em;
                }
                .um-sticky-actions-header {
                  position: sticky;
                  right: 0;
                  z-index: 2;
                  background: #11111a !important;
                  box-shadow: -4px 0 8px rgba(0, 0, 0, 0.4);
                }
                .um-table-row td {
                  background: #0d0d15;
                  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
                  transition: background 0.15s ease;
                }
                .um-table-row:hover td {
                  background: #171824 !important;
                }
                .um-sticky-actions-cell {
                  position: sticky;
                  right: 0;
                  z-index: 1;
                  background: #0d0d15;
                  box-shadow: -4px 0 8px rgba(0, 0, 0, 0.4);
                  transition: background 0.15s ease;
                }
              `}</style>
              <table className="um-table">
                <thead>
                  <tr className="um-table-header-row">
                    <th style={{ padding: '12px 14px', width: 110 }}>User ID</th>
                    <th style={{ padding: '12px 14px', width: 150, cursor: 'pointer' }} onClick={() => toggleSort('fullName')}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Name <ArrowUpDown size={11} />
                      </span>
                    </th>
                    <th style={{ padding: '12px 14px', width: 200, cursor: 'pointer' }} onClick={() => toggleSort('username')}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Email / Username <ArrowUpDown size={11} />
                      </span>
                    </th>
                    <th style={{ padding: '12px 14px', width: 120 }}>Role</th>
                    <th style={{ padding: '12px 14px', width: 120, cursor: 'pointer' }} onClick={() => toggleSort('lastLoginAt')}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Login Time <ArrowUpDown size={11} />
                      </span>
                    </th>
                    <th style={{ padding: '12px 14px', width: 120 }}>Logout Time</th>
                    <th style={{ padding: '12px 14px', width: 100 }}>Status</th>
                    <th style={{ padding: '12px 14px', width: 120, cursor: 'pointer' }} onClick={() => toggleSort('createdAt')}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Account Created <ArrowUpDown size={11} />
                      </span>
                    </th>
                    <th className="um-sticky-actions-header" style={{
                      padding: '12px 14px',
                      textAlign: 'right',
                      width: 220,
                      minWidth: 220,
                    }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const rolesList = u.roles || ['USER'];

                    return (
                      <tr
                        key={u.id}
                        className="um-table-row"
                      >
                        <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(String(u.id || ''), u.id)}
                            title={`Click to copy full UUID: ${u.id}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              fontSize: 11,
                              color: '#a78bfa',
                              background: 'rgba(167, 139, 250, 0.1)',
                              padding: '3px 8px',
                              borderRadius: 6,
                              border: '1px solid rgba(167, 139, 250, 0.25)',
                              cursor: 'pointer',
                              fontFamily: 'monospace',
                            }}
                          >
                            {copiedId === u.id ? <Check size={11} color="#34d399" /> : <Copy size={11} color="#a78bfa" />}
                            <span>{String(u.id || '').slice(0, 8)}...</span>
                          </button>
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            fontWeight: 600,
                            color: '#f8fafc',
                            maxWidth: 150,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={u.fullName}
                        >
                          {u.fullName}
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            maxWidth: 200,
                            overflow: 'hidden',
                          }}
                          title={`${u.username} (${u.email})`}
                        >
                          <div style={{ overflow: 'hidden' }}>
                            <span style={{ color: '#f1f5f9', fontWeight: 600, display: 'block', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              {u.username}
                            </span>
                            <span style={{ display: 'block', fontSize: 11, color: '#64748b', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              {u.email}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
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
                        <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatTimestamp(u.lastLoginAt)}
                        </td>
                        <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatTimestamp(u.lastLogoutAt)}
                        </td>
                        <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 99,
                            background: u.isLocked ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                            color: u.isLocked ? '#ef4444' : '#10b981',
                          }}>
                            {u.isLocked ? <Lock size={10} /> : <Unlock size={10} />}
                            {u.isLocked ? 'Locked' : 'Unlocked'}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', color: '#94a3b8', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatTimestamp(u.createdAt)}
                        </td>
                        <td className="um-sticky-actions-cell" style={{
                          padding: '12px 14px',
                          textAlign: 'right',
                          width: 220,
                          minWidth: 220,
                          whiteSpace: 'nowrap',
                        }}>
                          <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => setViewingUser(u)}
                              style={actionBtnView}
                              title="View Account Overview"
                            >
                              <Eye size={12} /> View
                            </button>
                            {canPromote(rolesList) && (
                              <button
                                onClick={() => openPromoteModal(u)}
                                style={actionBtnPromote}
                                title="Promote User Role"
                              >
                                <TrendingUp size={12} /> Promote Role
                              </button>
                            )}
                            <button
                              onClick={() => handleToggleLock(u)}
                              style={u.isLocked ? actionBtnUnlock : actionBtnLock}
                              disabled={actionLoading}
                              title={u.isLocked ? 'Unlock User Access' : 'Lock User Access'}
                            >
                              {u.isLocked ? <Unlock size={12} /> : <Lock size={12} />}
                              {u.isLocked ? 'Unlock' : 'Lock'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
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
                <strong style={{ color: '#f1f5f9' }}>{viewingUser.fullName || 'N/A'}</strong>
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
                <span style={{ color: viewingUser.isLocked ? '#ef4444' : '#10b981', fontWeight: 700 }}>
                  {viewingUser.isLocked ? 'Locked (Access Denied)' : 'Unlocked (Active)'}
                </span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Last Login Time:</span>
                <span style={{ color: '#cbd5e1' }}>{formatTimestamp(viewingUser.lastLoginAt)}</span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Last Logout Time:</span>
                <span style={{ color: '#cbd5e1' }}>{formatTimestamp(viewingUser.lastLogoutAt)}</span>
              </div>
              <div style={detailRow}>
                <span style={{ color: '#64748b' }}>Account Created:</span>
                <span style={{ color: '#cbd5e1' }}>{formatTimestamp(viewingUser.createdAt)}</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
              <button onClick={() => setViewingUser(null)} style={ghostBtn}>
                Close
              </button>
              {canPromote(viewingUser.roles) && (
                <button
                  onClick={() => { const u = viewingUser; setViewingUser(null); openPromoteModal(u); }}
                  style={actionBtnPromote}
                >
                  <TrendingUp size={13} /> Promote Role
                </button>
              )}
              <button
                onClick={() => { const u = viewingUser; setViewingUser(null); handleToggleLock(u); }}
                style={viewingUser.isLocked ? actionBtnUnlock : actionBtnLock}
              >
                {viewingUser.isLocked ? <Unlock size={14} /> : <Lock size={14} />}
                {viewingUser.isLocked ? 'Unlock Account' : 'Lock Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ROLE PROMOTION DIALOG */}
      {promoteUser && (
        <div style={modalBackdrop} onClick={() => !promoteLoading && setPromoteUser(null)}>
          <div style={modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 14, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <TrendingUp size={20} color="#38bdf8" />
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
                  Promote Role: {promoteUser.username}
                </h3>
              </div>
              <button
                onClick={() => !promoteLoading && setPromoteUser(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {promoteError && (
              <div style={{ ...errorBox, marginBottom: 14 }}>
                <AlertCircle size={15} />
                <span>{promoteError}</span>
              </div>
            )}

            <form onSubmit={handlePromoteSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* User details card */}
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div><span style={{ color: '#64748b' }}>Target User:</span> <strong style={{ color: '#f1f5f9' }}>{promoteUser.fullName} ({promoteUser.username})</strong></div>
                <div><span style={{ color: '#64748b' }}>User UUID:</span> <code style={{ color: '#c084fc' }}>{promoteUser.id}</code></div>
                <div><span style={{ color: '#64748b' }}>Current Role:</span> <strong style={{ color: '#fb923c' }}>{promoteUser.roles.join(', ')}</strong></div>
              </div>

              {/* Target Role selection */}
              <div>
                <label style={label}>Elevate To Target Authority *</label>
                <select
                  value={promoteTargetRole}
                  onChange={(e) => setPromoteTargetRole(e.target.value)}
                  style={selectStyle}
                  disabled={promoteLoading}
                >
                  {promoteUser.roles.includes('USER') && (
                    <option value="CONTROLLER">CONTROLLER (Multimodal Ingestion &amp; Pipeline Authority)</option>
                  )}
                  <option value="ADMIN">ADMIN (Full Enterprise System &amp; Identity Governance)</option>
                </select>
              </div>

              {/* Authority explanation alert */}
              <div style={{
                padding: '10px 14px',
                borderRadius: 8,
                fontSize: 12,
                lineHeight: 1.5,
                background: promoteTargetRole === 'ADMIN' ? 'rgba(234, 88, 12, 0.12)' : 'rgba(56, 189, 248, 0.1)',
                border: promoteTargetRole === 'ADMIN' ? '1px solid rgba(234, 88, 12, 0.3)' : '1px solid rgba(56, 189, 248, 0.25)',
                color: promoteTargetRole === 'ADMIN' ? '#fdba74' : '#bae6fd',
              }}>
                {promoteTargetRole === 'ADMIN' ? (
                  <>
                    <strong>Elevated Governance Notice:</strong> Promoting to Administrator grants full authority over evidence approvals, user management, role assignments, system metrics, and security. Existing user sessions will be terminated to enforce the new authority on next authentication.
                  </>
                ) : (
                  <>
                    <strong>Controller Authority:</strong> Grants access to create and manage knowledge bases, upload multimodal evidence, supervise ingestion pipelines, and conduct retrieval testing.
                  </>
                )}
              </div>

              {/* Justification reason */}
              <div>
                <label style={label}>Reason for Role Promotion *</label>
                <textarea
                  value={promoteReason}
                  onChange={(e) => setPromoteReason(e.target.value)}
                  placeholder="Enter business reason, ticket reference, or administrative justification..."
                  style={{ ...inputStyle, minHeight: 70, resize: 'vertical' }}
                  required
                  disabled={promoteLoading}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
                <button
                  type="button"
                  onClick={() => setPromoteUser(null)}
                  style={ghostBtn}
                  disabled={promoteLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={promoteLoading}
                  style={promoteTargetRole === 'ADMIN' ? primaryDangerBtn : primaryPromoteBtn}
                >
                  {promoteLoading ? (
                    <>
                      <Loader2 size={13} style={{ animation: 'spin 0.8s linear infinite' }} />
                      <span>Promoting Role...</span>
                    </>
                  ) : (
                    <>
                      <TrendingUp size={14} />
                      <span>Confirm Promotion to {promoteTargetRole}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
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
                    placeholder="e.g. Vance"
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

const wrap = { width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 };
const card = { width: '100%', minWidth: 0, boxSizing: 'border-box', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 16, padding: '20px' };
const searchWrap = { display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '8px 14px', width: 340 };
const searchInput = { flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 13, color: '#f1f5f9' };
const filterSelect = { padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#0a0a14', color: '#f1f5f9', fontSize: 12, outline: 'none' };
const primaryBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#7c3aed,#6366f1)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const primaryPromoteBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#0284c7,#38bdf8)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const primaryDangerBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, background: 'linear-gradient(135deg,#ea580c,#f97316)', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const ghostBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const actionBtnView = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', fontSize: 11, fontWeight: 600, cursor: 'pointer' };
const actionBtnPromote = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(56,189,248,0.15)', border: '1px solid rgba(56,189,248,0.3)', color: '#38bdf8', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const actionBtnLock = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const actionBtnUnlock = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', fontSize: 11, fontWeight: 700, cursor: 'pointer' };
const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#f1f5f9', fontSize: 13, outline: 'none' };
const selectStyle = { width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: '#0a0a14', color: '#f1f5f9', fontSize: 13, outline: 'none' };
const label = { fontSize: 12, color: '#94a3b8', fontWeight: 600, display: 'block', marginBottom: 4 };
const detailRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.02)' };
const modalBackdrop = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 };
const modalContent = { width: '100%', maxWidth: 540, background: '#0e0e17', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.6)' };
const errorBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 12 };
const successBox = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#6ee7b7', fontSize: 12 };
