import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Gamepad2, Sparkles } from 'lucide-react';
import { emitAck } from '../api/socket.js';
import { useAuth } from '../context/AuthContext.jsx';
import { LanguageSwitch, useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ANIME_AVATARS } from '../data/avatars.js';
import AnimeAvatarSelector from '../components/AnimeAvatarSelector.jsx';

export default function JoinGamePage() {
  const { user } = useAuth();
  const { t } = useLang();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [step, setStep] = useState(1);
  const [pin, setPin] = useState(searchParams.get('pin') || '');
  const [lobbyInfo, setLobbyInfo] = useState(null);
  const [validating, setValidating] = useState(false);
  const [nickname, setNickname] = useState(user?.nickname || '');
  const [avatarId, setAvatarId] = useState(user?.avatarId || ANIME_AVATARS[0].id);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || ANIME_AVATARS[0].url);
  const [joining, setJoining] = useState(false);

  const handleValidate = async (e) => {
    e.preventDefault();
    setValidating(true);
    try {
      const res = await emitAck('game:validatePin', { pin: pin.trim() });
      setLobbyInfo(res);
      setStep(2);
    } catch (err) {
      notify(err.message || 'Invalid Game PIN', 'error');
    } finally {
      setValidating(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    if (nickname.trim().length < 2) return notify('Nickname must be at least 2 characters.', 'error');
    setJoining(true);
    try {
      const existingPlayerToken = sessionStorage.getItem(`azons_player_${lobbyInfo.pin}`) || undefined;
      const res = await emitAck('game:join', { pin: lobbyInfo.pin, nickname: nickname.trim(), avatarId, avatarUrl, existingPlayerToken });
      sessionStorage.setItem(`azons_player_${lobbyInfo.pin}`, res.playerToken);
      navigate(`/play/${lobbyInfo.pin}`);
    } catch (err) {
      notify(err.message || 'Could not join lobby', 'error');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ maxWidth: step === 1 ? 500 : 960, margin: '0 auto', padding: '12px 0 32px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <button className="btn btn-secondary btn-sm" onClick={() => (step === 2 ? setStep(1) : navigate(user ? '/' : '/auth'))}>
          <ArrowLeft size={15} /> {t('back')}
        </button>
        {!user && <LanguageSwitch compact />}
      </div>

      {step === 1 ? (
        <div className="arcane-panel" style={{ padding: 28, textAlign: 'center' }}>
          <Gamepad2 size={44} color="var(--cyan)" style={{ marginBottom: 12 }} />
          <h1 style={{ margin: '0 0 8px', fontSize: '1.75rem' }}>{t('joinPinTitle')}</h1>
          <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>{t('joinPinDesc')}</p>
          <form onSubmit={handleValidate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              className="input"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="482910"
              style={{ textAlign: 'center', fontSize: '1.7rem', fontWeight: 800, letterSpacing: '0.26em' }}
              autoFocus
              required
            />
            <button type="submit" className="btn btn-cyan btn-lg" disabled={validating || pin.trim().length < 4}>
              {validating ? '...' : t('enterPortal')}
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="arcane-panel" style={{ padding: '16px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 5 }}>
                <span className="badge badge-cyan">PIN: {lobbyInfo.pin}</span>
                {lobbyInfo.dungeonName && <span className="badge badge-gold">{lobbyInfo.dungeonName} · {lobbyInfo.nodeLabel}</span>}
              </div>
              <h2 style={{ margin: 0, fontSize: '1.35rem' }}>{lobbyInfo.quizTitle}</h2>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Host: {lobbyInfo.hostNickname} · {lobbyInfo.playerCount} players</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <label className="label">{t('nickname')}</label>
                <input className="input" style={{ minWidth: 200 }} value={nickname} onChange={(e) => setNickname(e.target.value)} minLength={2} maxLength={24} required />
              </div>
              <button type="submit" className="btn btn-primary btn-lg" disabled={joining}>
                <CheckCircle2 size={17} /> {joining ? '...' : t('readyBtn')}
              </button>
            </div>
          </div>

          <div className="arcane-panel" style={{ padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={17} color="var(--gold)" /> {t('chooseChampion')}</h3>
            <AnimeAvatarSelector selectedAvatarId={avatarId} selectedAvatarUrl={avatarUrl} allowUpload={Boolean(user)} onSelect={(av) => { setAvatarId(av.avatarId); setAvatarUrl(av.avatarUrl); }} />
          </div>
        </form>
      )}
    </div>
  );
}
