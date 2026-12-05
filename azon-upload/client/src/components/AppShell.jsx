import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Castle, Compass, FolderKanban, Gamepad2, LogOut, Menu, PlusSquare,
  ScrollText, Settings, Shield, User, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { LanguageSwitch, useLang } from '../context/LangContext.jsx';
import { resolveAssetUrl } from '../config.js';

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { t } = useLang();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const navItems = [
    { to: '/', label: t('mainSanctum'), icon: Compass, exact: true },
    { to: '/join', label: t('playJoin'), icon: Gamepad2, highlight: true },
    { to: '/dungeons', label: t('myDungeons'), icon: Castle },
    { to: '/dungeons/new', label: t('createDungeon'), icon: PlusSquare },
    { to: '/quizzes', label: t('myQuizzes'), icon: ScrollText },
    { to: '/shared', label: t('sharedProjects'), icon: FolderKanban },
    { to: '/profile', label: t('profile'), icon: User },
    { to: '/settings', label: t('settings'), icon: Settings },
  ];

  return (
    <div className="app-shell">
      <div className="mobile-topbar">
        <button className="btn btn-secondary btn-sm" onClick={() => setMobileOpen(true)} aria-label="Menu">
          <Menu size={18} />
        </button>
        <div className="font-display" style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--gold)', letterSpacing: '0.12em' }}>
          AZONS
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <LanguageSwitch compact />
          {user && (
            <img
              className="avatar-circle"
              style={{ width: 32, height: 32 }}
              src={resolveAssetUrl(user.avatarUrl)}
              alt={user.nickname}
              onClick={() => navigate('/profile')}
            />
          )}
        </div>
      </div>

      {mobileOpen && (
        <div onClick={() => setMobileOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 38 }} />
      )}

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 4px' }}>
          <NavLink to="/" onClick={() => setMobileOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #f5b942, #b45309)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#120d04' }}>
              <Shield size={19} strokeWidth={2.5} />
            </div>
            <div>
              <div className="font-display" style={{ fontWeight: 800, fontSize: '1.18rem', color: '#fff', letterSpacing: '0.1em' }}>AZONS</div>
              <div style={{ fontSize: '0.66rem', color: 'var(--gold)', letterSpacing: '0.06em' }}>{t('privateRealm')}</div>
            </div>
          </NavLink>
          {mobileOpen && (
            <button className="btn btn-secondary btn-sm" onClick={() => setMobileOpen(false)}>
              <X size={16} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t('langLabel')}</span>
          <LanguageSwitch compact />
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
          {navItems.map(({ to, label, icon: Icon, exact, highlight }) => (
            <NavLink
              key={to}
              to={to}
              end={exact}
              onClick={() => setMobileOpen(false)}
              style={({ isActive }) => ({
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 11,
                fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: '0.86rem',
                color: isActive ? '#120d04' : highlight ? 'var(--cyan)' : 'var(--text-secondary)',
                background: isActive ? 'linear-gradient(135deg, #f5b942, #d97706)' : highlight ? 'rgba(56,189,248,0.1)' : 'transparent',
                border: isActive ? '1px solid rgba(252,211,77,0.7)' : highlight ? '1px solid rgba(56,189,248,0.28)' : '1px solid transparent',
              })}
            >
              <Icon size={17} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {user && (
          <div className="arcane-card" style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <img className="avatar-circle" src={resolveAssetUrl(user.avatarUrl)} alt={user.nickname} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.nickname}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--gold)' }}>{Number(user.totalPoints || 0).toLocaleString()} pts</div>
              </div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => { logout(); navigate('/auth'); }} style={{ width: '100%' }}>
              <LogOut size={14} /> {t('signOut')}
            </button>
          </div>
        )}
      </aside>

      <main className="main-content">{children}</main>
    </div>
  );
}
