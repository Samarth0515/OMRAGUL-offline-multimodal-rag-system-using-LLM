import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Brain, Check, Eye, EyeOff, Shield, Settings2, UserCircle,
  AlertCircle, ArrowRight, Loader2, Info
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const ROLES = [
  {
    role: 'ADMIN',
    icon: Shield,
    color: '#ea580c',
    label: 'Admin',
    desc: 'System governance, approval management & user administration',
  },
  {
    role: 'CONTROLLER',
    icon: Settings2,
    color: '#7c3aed',
    label: 'Controller',
    desc: 'Evidence upload, processing service & ingestion pipeline',
  },
  {
    role: 'USER',
    icon: UserCircle,
    color: '#0891b2',
    label: 'User',
    desc: 'Conversational multimodal RAG assistant & chat history',
  },
];

export default function AuthPage({ initialView = 'login' }) {
  const { login, signup, isAuthenticated, role, authError, setAuthError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [view, setView] = useState(initialView); // 'login' | 'signup' | 'forgot'
  const [selectedRole, setSelectedRole] = useState(null); // 'ADMIN' | 'CONTROLLER' | 'USER'
  const [showPass, setShowPass] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);

  // Form fields
  const [fields, setFields] = useState({
    identifier: '',
    username: '',
    email: '',
    password: '',
    confirm: '',
    firstName: '',
    lastName: '',
  });

  const setField = (k) => (e) => {
    setFields((p) => ({ ...p, [k]: e.target.value }));
    if (authError) setAuthError(null);
  };

  const selectRole = (roleKey) => {
    setSelectedRole(roleKey);
    if (authError) setAuthError(null);
  };

  // If already authenticated, redirect to role home
  useEffect(() => {
    if (isAuthenticated) {
      const from = location.state?.from?.pathname;
      if (from) {
        navigate(from, { replace: true });
      } else {
        const defaultRoutes = {
          admin: '/admin/dashboard',
          controller: '/controller/dashboard',
          user: '/user/chat',
        };
        navigate(defaultRoutes[role] || '/user/chat', { replace: true });
      }
    }
  }, [isAuthenticated, role, navigate, location]);

  const handleLoginSubmit = async (e) => {
    e?.preventDefault();
    if (!selectedRole) {
      setAuthError('Please select a role (Admin, Controller, or User) before signing in.');
      return;
    }
    if (!fields.identifier || !fields.password) {
      setAuthError('Please provide both username/email and password.');
      return;
    }

    setIsSubmitting(true);
    setAuthError(null);

    try {
      const result = await login({
        identifier: fields.identifier.trim(),
        password: fields.password,
        selectedRole: selectedRole,
      });

      const targetRole = result.role || selectedRole.toLowerCase();
      const defaultRoutes = {
        admin: '/admin/dashboard',
        controller: '/controller/dashboard',
        user: '/user/chat',
      };
      navigate(defaultRoutes[targetRole] || '/user/chat', { replace: true });
    } catch {
      // Error is set and handled in AuthContext
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e) => {
    e?.preventDefault();
    if (!fields.username || !fields.email || !fields.password) {
      setAuthError('Please fill in username, email, and password.');
      return;
    }
    if (fields.password !== fields.confirm) {
      setAuthError('Passwords do not match.');
      return;
    }
    if (fields.password.length < 8) {
      setAuthError('Password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    setAuthError(null);

    try {
      await signup({
        username: fields.username.trim(),
        email: fields.email.trim(),
        password: fields.password,
        profile: {
          firstName: fields.firstName?.trim() || null,
          lastName: fields.lastName?.trim() || null,
        },
      });

      setSuccessMessage('Account created successfully! Please sign in with your credentials.');
      setView('login');
      setFields((p) => ({ ...p, identifier: fields.username, password: '' }));
    } catch {
      // Error is stored in context
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'radial-gradient(ellipse at top, #1e113a 0%, #080811 50%, #030307 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px 16px',
      fontFamily: 'Inter, system-ui, sans-serif',
      color: '#f1f5f9',
    }}>
      <div style={{
        width: '100%',
        maxWidth: 460,
        background: 'rgba(15, 15, 26, 0.85)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 20,
        padding: '36px 32px',
        boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.7), 0 0 40px rgba(124, 58, 237, 0.1)',
      }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
            boxShadow: '0 8px 24px rgba(124, 58, 237, 0.4)',
          }}>
            <Brain size={28} color="#fff" />
          </div>
          <h1 style={{ fontWeight: 800, fontSize: 24, marginBottom: 6, color: '#f8fafc', letterSpacing: '-0.02em' }}>
            {view === 'login' ? 'OMRAGUL Portal' :
             view === 'signup' ? 'Create an Account' : 'Reset Credentials'}
          </h1>
          <p style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.5 }}>
            {view === 'login' ? 'Omni-Modal Retrieval-Augmented Generation with Unified Lifecycle' :
             view === 'signup' ? 'Join OMRAGUL with fine-grained access control' : 'Enterprise identity recovery'}
          </p>
        </div>

        {/* Global Error Banner */}
        {authError && (
          <div style={errorBanner}>
            <AlertCircle size={16} color="#ef4444" style={{ flexShrink: 0, marginTop: 1 }} />
            <span style={{ fontSize: 13 }}>{authError}</span>
          </div>
        )}

        {/* Global Success Banner */}
        {successMessage && (
          <div style={successBanner}>
            <Check size={16} color="#10b981" style={{ flexShrink: 0, marginTop: 1 }} />
            <span style={{ fontSize: 13 }}>{successMessage}</span>
          </div>
        )}

        {/* VIEW: FORGOT PASSWORD */}
        {view === 'forgot' ? (
          <div>
            <div style={infoBox}>
              <Info size={16} color="#38bdf8" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong style={{ color: '#e0f2fe', display: 'block', marginBottom: 4, fontSize: 13 }}>
                  Self-Service Reset Notice
                </strong>
                <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.5 }}>
                  In accordance with offline system architecture, password resets are governed by
                  administrative credential rotation. Contact your system admin to reset access.
                </p>
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <Input
                label="Registered Email Address"
                type="email"
                value={fields.email}
                onChange={setField('email')}
                placeholder="user@example.com"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setSuccessMessage('Reset request recorded. Please contact your system administrator.');
                setView('login');
              }}
              style={submitBtn}
            >
              Request Admin Assistance
            </button>

            <p style={{ textAlign: 'center', marginTop: 18 }}>
              <button
                type="button"
                onClick={() => { setView('login'); setAuthError(null); }}
                style={linkBtn}
              >
                ← Back to Sign In
              </button>
            </p>
          </div>
        ) : view === 'signup' ? (

          /* VIEW: SIGNUP */
          <form onSubmit={handleSignupSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <Input
                label="First Name"
                value={fields.firstName}
                onChange={setField('firstName')}
                placeholder="Samarth"
              />
              <Input
                label="Last Name"
                value={fields.lastName}
                onChange={setField('lastName')}
                placeholder="Navale"
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <Input
                label="Username"
                value={fields.username}
                onChange={setField('username')}
                placeholder="samarth_dev"
                required
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <Input
                label="Email Address"
                type="email"
                value={fields.email}
                onChange={setField('email')}
                placeholder="samarth@example.com"
                required
              />
            </div>

            <div style={{ position: 'relative', marginBottom: 12 }}>
              <Input
                label="Password (min 8 chars)"
                type={showPass ? 'text' : 'password'}
                value={fields.password}
                onChange={setField('password')}
                placeholder="••••••••"
                required
              />
              <button
                type="button"
                onClick={() => setShowPass((p) => !p)}
                style={eyeBtn}
              >
                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            <div style={{ marginBottom: 20 }}>
              <Input
                label="Confirm Password"
                type="password"
                value={fields.confirm}
                onChange={setField('confirm')}
                placeholder="••••••••"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{ ...submitBtn, opacity: isSubmitting ? 0.7 : 1 }}
            >
              {isSubmitting ? (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Loader2 size={16} className="spin" /> Registering...
                </span>
              ) : (
                'Create Account →'
              )}
            </button>

            <p style={{ textAlign: 'center', color: '#64748b', fontSize: 13, marginTop: 18 }}>
              Already registered?{' '}
              <button
                type="button"
                onClick={() => { setView('login'); setAuthError(null); }}
                style={linkBtn}
              >
                Sign in
              </button>
            </p>
          </form>
        ) : (

          /* VIEW: LOGIN */
          <form onSubmit={handleLoginSubmit}>
            {/* Role Selection Flow */}
            <div style={{ marginBottom: 20 }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Select Authority Role
                </span>
                <span style={{ fontSize: 10, color: '#a78bfa', fontWeight: 600 }}>
                  Backend RBAC Validated
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {ROLES.map((r) => {
                  const Icon = r.icon;
                  const isSelected = selectedRole === r.role;
                  return (
                    <button
                      key={r.role}
                      type="button"
                      onClick={() => selectRole(r.role)}
                      title={`${r.label}: ${r.desc}`}
                      style={{
                        padding: '12px 8px',
                        borderRadius: 10,
                        border: isSelected
                          ? `2px solid ${r.color}`
                          : '1px solid rgba(255, 255, 255, 0.08)',
                        background: isSelected
                          ? 'rgba(124, 58, 237, 0.2)'
                          : 'rgba(255, 255, 255, 0.02)',
                        boxShadow: isSelected ? `0 0 16px ${r.color}44` : 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <div style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        background: isSelected ? `${r.color}33` : 'rgba(255, 255, 255, 0.05)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: isSelected ? `1px solid ${r.color}66` : 'none',
                      }}>
                        <Icon size={16} color={isSelected ? r.color : '#94a3b8'} />
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: isSelected ? '#f8fafc' : '#94a3b8' }}>
                        {r.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Display Credentials Fields only after selecting a role (or display prompt) */}
            {selectedRole ? (
              <div>
                <div style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  marginBottom: 14,
                  fontSize: 12,
                  color: '#cbd5e1',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}>
                  <span style={{
                    display: 'inline-block',
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: ROLES.find((r) => r.role === selectedRole)?.color || '#8b5cf6',
                  }} />
                  Authenticating as authority: <strong style={{ color: '#f8fafc' }}>{selectedRole}</strong>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <Input
                    label="Username or Email"
                    value={fields.identifier}
                    onChange={setField('identifier')}
                    placeholder="Enter your registered username or email"
                    required
                  />
                </div>

                <div style={{ position: 'relative', marginBottom: 8 }}>
                  <Input
                    label="Password"
                    type={showPass ? 'text' : 'password'}
                    value={fields.password}
                    onChange={setField('password')}
                    placeholder="••••••••"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((p) => !p)}
                    style={eyeBtn}
                  >
                    {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
                  <button
                    type="button"
                    onClick={() => { setView('forgot'); setAuthError(null); }}
                    style={{ ...linkBtn, fontSize: 12, color: '#a78bfa' }}
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{ ...submitBtn, opacity: isSubmitting ? 0.7 : 1 }}
                >
                  {isSubmitting ? (
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <Loader2 size={16} className="spin" /> Verifying {selectedRole} Authorization...
                    </span>
                  ) : (
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      Sign In as {selectedRole} <ArrowRight size={15} />
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div style={{
                padding: '24px 16px',
                textAlign: 'center',
                borderRadius: 12,
                border: '1px dashed rgba(255, 255, 255, 0.12)',
                background: 'rgba(255, 255, 255, 0.02)',
                marginBottom: 20,
              }}>
                <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>
                  Please select an authority above (<strong>Admin</strong>, <strong>Controller</strong>, or <strong>User</strong>) to reveal credential fields.
                </p>
              </div>
            )}

            <p style={{ textAlign: 'center', color: '#64748b', fontSize: 13, marginTop: 22 }}>
              Don't have an account?{' '}
              <button
                type="button"
                onClick={() => { setView('signup'); setAuthError(null); }}
                style={linkBtn}
              >
                Create one
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

function Input({ label, type = 'text', value, onChange, placeholder, required = false }) {
  return (
    <div>
      {label && (
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
          {label} {required && <span style={{ color: '#ef4444' }}>*</span>}
        </label>
      )}
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: '11px 14px',
          background: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 10,
          color: '#f8fafc',
          fontSize: 14,
          outline: 'none',
          transition: 'all 0.15s ease',
        }}
        onFocus={(e) => {
          e.target.style.borderColor = '#8b5cf6';
          e.target.style.boxShadow = '0 0 0 3px rgba(139, 92, 246, 0.2)';
        }}
        onBlur={(e) => {
          e.target.style.borderColor = 'rgba(255, 255, 255, 0.1)';
          e.target.style.boxShadow = 'none';
        }}
      />
    </div>
  );
}

const submitBtn = {
  width: '100%',
  padding: '12px 16px',
  background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)',
  color: '#fff',
  border: 'none',
  borderRadius: 10,
  fontSize: 14,
  fontWeight: 700,
  cursor: 'pointer',
  boxShadow: '0 4px 14px rgba(124, 58, 237, 0.35)',
  transition: 'all 0.2s',
};

const linkBtn = {
  background: 'none',
  border: 'none',
  color: '#8b5cf6',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: 13,
  padding: 0,
};

const eyeBtn = {
  position: 'absolute',
  right: 12,
  top: 36,
  background: 'none',
  border: 'none',
  color: '#64748b',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  padding: 0,
};

const errorBanner = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  padding: '11px 14px',
  background: 'rgba(239, 68, 68, 0.1)',
  border: '1px solid rgba(239, 68, 68, 0.3)',
  borderRadius: 10,
  color: '#fca5a5',
  marginBottom: 16,
};

const successBanner = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  padding: '11px 14px',
  background: 'rgba(16, 185, 129, 0.1)',
  border: '1px solid rgba(16, 185, 129, 0.3)',
  borderRadius: 10,
  color: '#6ee7b7',
  marginBottom: 16,
};

const infoBox = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 12,
  padding: '14px',
  background: 'rgba(56, 189, 248, 0.08)',
  border: '1px solid rgba(56, 189, 248, 0.2)',
  borderRadius: 10,
  marginBottom: 18,
};
