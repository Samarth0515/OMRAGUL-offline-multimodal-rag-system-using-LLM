import React from 'react';
import { AlertCircle, RotateCcw, LogOut } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an unhandled error:', error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleLogout = () => {
    try {
      localStorage.removeItem('omragul_access_token');
      localStorage.removeItem('omragul_refresh_token');
      localStorage.removeItem('omragul_user');
      localStorage.removeItem('omragul_role');
      localStorage.removeItem('omragul_selected_role');
      localStorage.removeItem('omnirag_access_token');
      localStorage.removeItem('omnirag_refresh_token');
      localStorage.removeItem('omnirag_user');
      localStorage.removeItem('omnirag_role');
    } catch (e) {
      console.warn('Error clearing storage:', e);
    }
    window.location.href = '/login';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: '32px 24px',
          maxWidth: 800,
          margin: '40px auto',
          background: 'rgba(239, 68, 68, 0.05)',
          border: '1px solid rgba(239, 68, 68, 0.25)',
          borderRadius: 12,
          color: '#f1f5f9',
          fontFamily: 'system-ui, -apple-system, sans-serif'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <AlertCircle size={28} color="#ef4444" />
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: '#f87171' }}>
                {this.props.fallbackTitle || 'Component Rendering Error'}
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
                An unexpected error occurred while rendering this section.
              </p>
            </div>
          </div>

          <div style={{
            background: 'rgba(0, 0, 0, 0.4)',
            padding: 12,
            borderRadius: 8,
            marginBottom: 20,
            fontSize: 12,
            fontFamily: 'monospace',
            color: '#fca5a5',
            overflowX: 'auto',
            maxHeight: 160
          }}>
            {this.state.error?.message || 'Unknown runtime error'}
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <button
              onClick={this.handleReset}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 8,
                background: '#6366f1',
                color: '#fff',
                border: 'none',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer'
              }}
            >
              <RotateCcw size={14} />
              <span>Retry Component</span>
            </button>

            <button
              onClick={() => window.location.reload()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 8,
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#e2e8f0',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer'
              }}
            >
              <span>Reload Page</span>
            </button>

            <button
              onClick={this.handleLogout}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 8,
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#f87171',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                marginLeft: 'auto'
              }}
            >
              <LogOut size={14} />
              <span>Emergency Logout</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
