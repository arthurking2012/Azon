import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Award, Castle, Download, FolderKanban, Gamepad2, PlusSquare, ScrollText, Settings, Sparkles, Swords, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LangContext.jsx';
import { apiRequest } from '../api/http.js';
import { resolveAssetUrl } from '../config.js';
import BackupModal from '../components/BackupModal.jsx';

export default function MainMenuPage() {
  const { user, loginWithToken } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [showBackup, setShowBackup] = useState(false);

  useEffect(() => {
    apiRequest('/api/profile/summary').then((d) => setSummary(d.stats)).catch(() => {});
  }, []);

  const cards = [
    { title: t('playJoin'), desc: t('joinDesc'), icon: Gamepad2, accent: '#38bdf8', to: '/join' },
    { title: t('myDungeons'), desc: t('dungeonsDesc'), icon: Castle, accent: '#f5b942', to: '/dungeons', badge: summary?.dungeonCount },
    { title: t('createDungeon'), desc: t('createDungeonDesc'), icon: PlusSquare, accent: '#a855f7', to: '/dungeons/new' },
    { title: t('myQuizzes'), desc: t('quizzesDesc'), icon: ScrollText, accent: '#10b981', to: '/quizzes', badge: summary?.quizCount },
    { title: t('sharedProjects'), desc: t('sharedDesc'), icon: FolderKanban, accent: '#f472b6', to: '/shared', badge: summary?.sharedCount },
    { title: t('profile'), desc: t('profileDesc'), icon: User, accent: '#fbbf24', to: '/profile' },
    { title: t('settings'), desc: t('settingsDesc'), icon: Settings, accent: '#94a3b8', to: '/settings' },
  ];

  const stats = [
    { label: t('totalPoints'), value: (summary?.totalPoints ?? user.totalPoints ?? 0).toLocaleString(), color: 'var(--gold)' },
    { label: t('floorsCleared'), value: summary?.floorsCompleted ?? user.floorsCompleted ?? 0, color: 'var(--cyan)' },
    { label: t('matchesPlayed'), value: summary?.gamesPlayed ?? user.gamesPlayed ?? 0, color: 'var(--violet)' },
    { label: t('victories'), value: summary?.wins ?? user.wins ?? 0, color: 'var(--emerald)' },
  ];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="arcane-panel" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 20, borderColor: 'rgba(245,185,66,0.3)', background: 'radial-gradient(circle at 85% 25%, rgba(56,189,248,0.16), transparent 45%), linear-gradient(145deg, rgba(19,23,39,0.96), rgba(9,11,20,0.98))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: '1 1 300px' }}>
          <img className="avatar-circle avatar-circle-lg" src={resolveAssetUrl(user.avatarUrl)} alt={user.nickname} />
          <div>
            <span className="badge badge-gold" style={{ marginBottom: 6 }}><Sparkles size={12} /> {t('privateRealm')}</span>
            <h1 style={{ margin: '0 0 4px', fontSize: 'clamp(1.4rem, 2.5vw, 2rem)' }}>{t('welcome')}, {user.nickname}</h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>{t('heroDesc')}</p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn btn-cyan btn-lg" onClick={() => navigate('/join')}><Gamepad2 size={18} /> {t('joinId')}</button>
          <button className="btn btn-primary btn-lg" onClick={() => navigate('/dungeons/new')}><Swords size={18} /> {t('createDungeon')}</button>
          <button className="btn btn-secondary btn-lg" onClick={() => setShowBackup(true)}>
            <Download size={18} /> {t('saveBackup')}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 12 }}>
        {stats.map((s) => (
          <div key={s.label} className="arcane-card" style={{ padding: '14px 16px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{s.label}</div>
            <div className="font-heading" style={{ fontSize: '1.55rem', fontWeight: 700, color: s.color, marginTop: 4 }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Award size={19} color="var(--gold)" /> {t('commandHall')}
        </h2>
        <div className="grid-cards">
          {cards.map(({ title, desc, icon: Icon, accent, to, badge }) => (
            <button key={to} onClick={() => navigate(to)} className="arcane-card" style={{ textAlign: 'left', padding: 20, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: `${accent}22`, border: `1px solid ${accent}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: accent }}>
                  <Icon size={21} />
                </div>
                {badge !== undefined && <span className="badge" style={{ borderColor: `${accent}55`, color: accent }}>{badge}</span>}
              </div>
              <div>
                <h3 className="font-display" style={{ margin: '0 0 5px', fontSize: '1.08rem', color: '#fff' }}>{title}</h3>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>{desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {showBackup && (
        <BackupModal
          initialTab="save"
          canSave
          nickname={user.nickname}
          onRestored={(res) => {
            loginWithToken(res.token, res.user);
            apiRequest('/api/profile/summary').then((d) => setSummary(d.stats)).catch(() => {});
          }}
          onClose={() => setShowBackup(false)}
        />
      )}
    </div>
  );
}
