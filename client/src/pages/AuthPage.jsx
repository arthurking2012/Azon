import React, { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Gamepad2, Lock, Shield, Sparkles, Upload, UserCheck, UserPlus } from 'lucide-react';
import { restoreRealmBackup } from '../api/backup.js';
import { useAuth } from '../context/AuthContext.jsx';
import { LanguageSwitch, useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ANIME_AVATARS } from '../data/avatars.js';
import { resolveAssetUrl } from '../config.js';
import AnimeAvatarSelector from '../components/AnimeAvatarSelector.jsx';

export default function AuthPage() {
  const [mode, setMode] = useState('login');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [avatarId, setAvatarId] = useState(ANIME_AVATARS[0].id);
  const [avatarUrl, setAvatarUrl] = useState(ANIME_AVATARS[0].url);
  const [showPicker, setShowPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { login, register, loginWithToken } = useAuth();
  const backupRef = useRef(null);
  const { t } = useLang();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(nickname, password);
        notify(`${t('welcome')}, ${nickname}!`, 'success');
      } else {
        await register(nickname, password, avatarId);
        notify(`${t('welcome')}, ${nickname}!`, 'success');
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      notify(err.message || 'Authentication failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '26px 16px' }}>
      <div style={{ width: '100%', maxWidth: showPicker ? 960 : 490 }}>
        {/* Language Selector at Startup */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
          <LanguageSwitch />
        </div>

        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div style={{ width: 60, height: 60, borderRadius: 16, margin: '0 auto 12px', background: 'linear-gradient(135deg, #f5b942, #b45309)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#120d04', boxShadow: '0 0 32px rgba(245,185,66,0.4)' }}>
            <Shield size={30} strokeWidth={2.4} />
          </div>
          <h1 className="font-display" style={{ margin: '0 0 6px', fontSize: '2.25rem', letterSpacing: '0.14em' }}>AZONS</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.94rem' }}>{t('appSubtitle')}</p>
        </div>

        <div className="arcane-panel" style={{ padding: 26 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 20 }}>
            <button type="button" className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setMode('login'); setShowPicker(false); }}>
              <UserCheck size={16} /> {t('login')}
            </button>
            <button type="button" className={`btn ${mode === 'register' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('register')}>
              <UserPlus size={16} /> {t('createAccount')}
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            <div>
              <label className="label">{t('nickname')}</label>
              <input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} required minLength={2} maxLength={24} autoFocus />
            </div>
            <div>
              <label className="label">{t('password')}</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={4} />
            </div>

            {mode === 'register' && (
              <div>
                <div className="arcane-card" style={{ padding: 11, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img className="avatar-circle" style={{ width: 48, height: 48 }} src={resolveAssetUrl(avatarUrl)} alt="Avatar" />
                    <strong>{ANIME_AVATARS.find((a) => a.id === avatarId)?.name || 'Champion'}</strong>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowPicker((v) => !v)}>
                    <Sparkles size={14} /> {showPicker ? t('hidePortraits') : t('choosePortrait')}
                  </button>
                </div>
                {showPicker && (
                  <div style={{ marginTop: 14 }}>
                    <AnimeAvatarSelector compact selectedAvatarId={avatarId} selectedAvatarUrl={avatarUrl} onSelect={(av) => { setAvatarId(av.avatarId); setAvatarUrl(av.avatarUrl); }} />
                  </div>
                )}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              <Lock size={17} /> {submitting ? t('entering') : mode === 'login' ? t('enterCitadel') : t('forgeAccount')}
            </button>
          </form>

          <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid rgba(148,163,184,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{t('havePin')}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                ref={backupRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const res = await restoreRealmBackup(f, password);
                    loginWithToken(res.token, res.user);
                    notify(t('backupLoaded'), 'success');
                    navigate(redirectTo, { replace: true });
                  } catch (err) {
                    notify(err.message || 'Restore failed', 'error');
                  } finally {
                    e.target.value = '';
                  }
                }}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => backupRef.current?.click()}>
                <Upload size={14} /> {t('loadBackup')}
              </button>
              <button type="button" className="btn btn-cyan btn-sm" onClick={() => navigate('/join')}>
                <Gamepad2 size={15} /> {t('joinId')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
