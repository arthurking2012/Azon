import React, { useRef, useState } from 'react';
import { Download, Lock, Save, Settings, Sparkles, Upload } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { downloadRealmBackup, restoreRealmBackup } from '../api/backup.js';
import { useAuth } from '../context/AuthContext.jsx';
import { LanguageSwitch, useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { PageHeader } from '../components/UiShared.jsx';
import AnimeAvatarSelector from '../components/AnimeAvatarSelector.jsx';

export default function SettingsPage() {
  const { user, updateProfile, loginWithToken } = useAuth();
  const { t } = useLang();
  const { notify } = useToast();
  const restoreRef = useRef(null);

  const [nickname, setNickname] = useState(user.nickname || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarId, setAvatarId] = useState(user.avatarId);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [settings, setSettings] = useState(user.settings || { sound: true, animations: true });
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ nickname, bio, avatarId, avatarUrl, settings });
      notify('Profile & avatar saved!', 'success');
    } catch (err) {
      notify(err.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePw = async (e) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await apiRequest('/api/auth/password', { method: 'PUT', body: { currentPassword, newPassword } });
      setCurrentPassword(''); setNewPassword('');
      notify('Password updated!', 'success');
    } catch (err) {
      notify(err.message || 'Password change failed', 'error');
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        icon={Settings}
        title={t('settings')}
        subtitle={t('settingsDesc')}
        action={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              ref={restoreRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const res = await restoreRealmBackup(f);
                  loginWithToken(res.token, res.user);
                  setNickname(res.user.nickname);
                  setAvatarId(res.user.avatarId);
                  setAvatarUrl(res.user.avatarUrl);
                  notify(t('backupLoaded'), 'success');
                } catch (err) {
                  notify(err.message || 'Restore failed', 'error');
                } finally {
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => downloadRealmBackup(user.nickname).then(() => notify(t('backupSaved'), 'success')).catch((e) => notify(e.message, 'error'))}
            >
              <Download size={14} /> {t('saveBackup')}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => restoreRef.current?.click()}>
              <Upload size={14} /> {t('loadBackup')}
            </button>
            <LanguageSwitch />
          </div>
        }
      />

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="arcane-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <div>
              <label className="label">{t('nickname')}</label>
              <input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} required minLength={2} maxLength={24} />
            </div>
            <div>
              <label className="label">Bio</label>
              <input className="input" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(settings.sound)} onChange={(e) => setSettings((s) => ({ ...s, sound: e.target.checked }))} /> Sound Effects
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(settings.animations)} onChange={(e) => setSettings((s) => ({ ...s, animations: e.target.checked }))} /> Animations
            </label>
          </div>
        </div>

        <div className="arcane-panel" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={17} color="var(--gold)" /> {t('chooseChampion')}</h2>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> {saving ? '...' : t('save')}</button>
          </div>
          <AnimeAvatarSelector selectedAvatarId={avatarId} selectedAvatarUrl={avatarUrl} allowUpload onSelect={(av) => { setAvatarId(av.avatarId); setAvatarUrl(av.avatarUrl); }} />
        </div>
      </form>

      <form onSubmit={handlePw} className="arcane-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}><Lock size={17} color="var(--cyan)" /> Change Password</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <input type="password" className="input" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
          <input type="password" className="input" placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={4} />
        </div>
        <button type="submit" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }} disabled={changingPw}>Update Password</button>
      </form>
    </div>
  );
}
