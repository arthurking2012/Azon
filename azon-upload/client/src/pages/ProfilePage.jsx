import React, { useEffect, useState } from 'react';
import { Award, Castle, History, ScrollText, Trophy, User } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { resolveAssetUrl } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LangContext.jsx';

export default function ProfilePage() {
  const { user } = useAuth();
  const { t } = useLang();
  const [data, setData] = useState(null);

  useEffect(() => {
    apiRequest('/api/profile/summary').then(setData).catch(() => {});
  }, []);

  if (!data) return <div className="arcane-panel" style={{ padding: 44, textAlign: 'center' }}>Loading Profile...</div>;
  const { stats, history, personalBestMatches } = data;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="arcane-panel" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 22 }}>
        <div className="portrait-frame" style={{ width: 140, flexShrink: 0, border: '2px solid var(--gold)' }}>
          <img src={resolveAssetUrl(user.avatarUrl)} alt={user.nickname} />
        </div>
        <div style={{ flex: '1 1 260px' }}>
          <span className="badge badge-gold" style={{ marginBottom: 6 }}><User size={12} /> {t('profile')}</span>
          <h1 style={{ margin: '0 0 6px', fontSize: '1.9rem' }}>{user.nickname}</h1>
          <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)' }}>{user.bio || 'AZONS Dungeon Challenger'}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span className="badge badge-gold"><Trophy size={12} /> {stats.totalPoints.toLocaleString()} pts</span>
            <span className="badge badge-cyan"><Castle size={12} /> {stats.dungeonCount} Dungeons</span>
            <span className="badge badge-emerald"><ScrollText size={12} /> {stats.quizCount} Quizzes</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
        {[
          { label: t('floorsCleared'), value: stats.floorsCompleted, color: 'var(--cyan)' },
          { label: t('matchesPlayed'), value: stats.gamesPlayed, color: 'var(--violet)' },
          { label: t('victories'), value: stats.wins, color: 'var(--gold)' },
          { label: 'Avg Accuracy', value: `${stats.avgAccuracy}%`, color: 'var(--emerald)' },
        ].map((s) => (
          <div key={s.label} className="arcane-card" style={{ padding: 14 }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{s.label}</div>
            <div className="font-heading" style={{ fontSize: '1.5rem', fontWeight: 700, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="arcane-panel" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}><Award size={18} color="var(--gold)" /> Personal Best Scores</h2>
        {personalBestMatches.length === 0 ? <div style={{ color: 'var(--text-secondary)' }}>No matches played yet.</div> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {personalBestMatches.map((m, i) => (
              <div key={i} className="arcane-card" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div><strong>{m.quiz_title}</strong> <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>· Rank #{m.rank} ({m.correct_count}/{m.total_questions})</span></div>
                <strong style={{ color: 'var(--gold)' }}>{Number(m.score).toLocaleString()} pts</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="arcane-panel" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}><History size={18} color="var(--cyan)" /> Game History</h2>
        {history.length === 0 ? <div style={{ color: 'var(--text-secondary)' }}>No game history yet.</div> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {history.map((h) => (
              <div key={h.id} className="arcane-card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <strong>{h.quizTitle} {h.dungeonName && <span className="badge badge-violet">{h.dungeonName} · {h.nodeLabel}</span>}</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{new Date(h.playedAt).toLocaleString()} · PIN {h.pin}</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {(h.players || []).map((p, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 9px', borderRadius: 9, background: 'rgba(7,8,14,0.7)', border: '1px solid rgba(148,163,184,0.16)' }}>
                      <span style={{ color: 'var(--gold)', fontWeight: 700 }}>#{p.rank}</span>
                      <img className="avatar-circle" style={{ width: 24, height: 24 }} src={resolveAssetUrl(p.avatarUrl)} alt={p.nickname} />
                      <span style={{ fontSize: '0.84rem' }}>{p.nickname}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--cyan)' }}>{p.score}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
