import React from 'react';
import { resolveAssetUrl } from '../config.js';

export function PageHeader({ icon: Icon, iconColor = 'var(--gold)', title, subtitle, action }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
      <div>
        <h1 style={{ margin: '0 0 4px', fontSize: '1.8rem', display: 'flex', alignItems: 'center', gap: 10 }}>
          {Icon && <Icon size={25} color={iconColor} />} {title}
        </h1>
        {subtitle && <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon, iconColor = 'var(--gold)', title, message, action }) {
  return (
    <div className="empty-state">
      {Icon && <Icon size={40} color={iconColor} style={{ marginBottom: 12 }} />}
      <h3 style={{ margin: '0 0 8px' }}>{title}</h3>
      <p style={{ margin: '0 0 16px', color: 'var(--text-secondary)' }}>{message}</p>
      {action}
    </div>
  );
}

export function LeaderboardList({ entries = [], highlightToken, showAccuracy = false }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {entries.map((entry, idx) => (
        <div
          key={`${entry.playerToken || entry.nickname}-${idx}`}
          className="arcane-card"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            borderColor:
              entry.playerToken && entry.playerToken === highlightToken
                ? 'var(--cyan)'
                : entry.rank === 1
                ? 'var(--gold)'
                : undefined,
          }}
        >
          <span
            className="font-display"
            style={{
              width: 32,
              fontSize: '1.1rem',
              fontWeight: 800,
              color: entry.rank === 1 ? 'var(--gold)' : entry.rank === 2 ? '#e2e8f0' : 'var(--cyan)',
            }}
          >
            #{entry.rank}
          </span>
          <img
            className="avatar-circle"
            style={{ width: 40, height: 40 }}
            src={resolveAssetUrl(entry.avatarUrl)}
            alt={entry.nickname}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {entry.nickname}
            </div>
            {showAccuracy && entry.totalQuestions !== undefined && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {entry.correctCount}/{entry.totalQuestions} correct ({entry.accuracy}%)
              </div>
            )}
          </div>
          <strong className="font-heading" style={{ color: 'var(--gold)', fontSize: '1.05rem' }}>
            {Number(entry.score || 0).toLocaleString()} pts
          </strong>
        </div>
      ))}
    </div>
  );
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="arcane-panel" style={{ maxWidth: 500, padding: 28, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 10px', color: '#fca5a5' }}>AZONS Recovery</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 18 }}>
              {this.state.error?.message || 'An unexpected UI error occurred.'}
            </p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload Citadel
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
