import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, Crown, Flame, Send, Shield, Users, XCircle } from 'lucide-react';
import { emitAck, getSocket } from '../api/socket.js';
import { resolveAssetUrl } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { LeaderboardList } from '../components/UiShared.jsx';

export default function PlayGamePage() {
  const { pin } = useParams();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [lobby, setLobby] = useState(null);
  const [player, setPlayer] = useState(null);
  const [question, setQuestion] = useState(null);
  const [selectedChoice, setSelectedChoice] = useState(null);
  const [textAnswer, setTextAnswer] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [reveal, setReveal] = useState(null);
  const [finished, setFinished] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const playerToken = sessionStorage.getItem(`azons_player_${pin}`) || '';

  useEffect(() => {
    if (!playerToken) { navigate(`/join?pin=${pin}`, { replace: true }); return; }
    const sock = getSocket();
    let mounted = true;

    const rejoin = () => emitAck('game:rejoin', { pin, playerToken })
      .then((res) => {
        if (!mounted) return;
        setLobby(res.lobby);
        setPlayer(res.player);
        if (res.currentQuestion) { setQuestion(res.currentQuestion); setSubmitted(Boolean(res.alreadyAnswered)); }
      })
      .catch((err) => { if (mounted) { notify(err.message || 'Session ended', 'error'); navigate(`/join?pin=${pin}`, { replace: true }); } });

    rejoin();

    const onLobby = ({ lobby: l }) => setLobby(l);
    const onQ = ({ question: q, lobby: l }) => { setQuestion(q); setLobby(l); setSelectedChoice(null); setTextAnswer(''); setSubmitted(false); setReveal(null); };
    const onRev = (d) => { setReveal(d); setLobby((p) => (p ? { ...p, phase: 'reveal' } : p)); if (d?.yourResult) setPlayer((p) => (p ? { ...p, score: d.yourResult.totalScore } : p)); };
    const onFin = (d) => { setFinished(d); setLobby((p) => (p ? { ...p, phase: 'finished' } : p)); if (user) refreshUser(); };

    sock.on('connect', rejoin);
    sock.on('game:lobby:update', onLobby);
    sock.on('game:question', onQ);
    sock.on('game:reveal', onRev);
    sock.on('game:finished', onFin);
    return () => {
      mounted = false;
      sock.off('connect', rejoin);
      sock.off('game:lobby:update', onLobby);
      sock.off('game:question', onQ);
      sock.off('game:reveal', onRev);
      sock.off('game:finished', onFin);
    };
  }, [pin, playerToken, navigate, notify, user, refreshUser]);

  useEffect(() => {
    if (!question?.endsAt || lobby?.phase !== 'question') return setSecondsLeft(0);
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((question.endsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [question, lobby?.phase]);

  if (!lobby || !player) return <div className="arcane-panel" style={{ padding: 44, textAlign: 'center', maxWidth: 640, margin: '40px auto' }}>Connecting...</div>;
  const myUnlock = user?.id ? finished?.dungeonUnlocksByUser?.[user.id] : null;

  return (
    <div className="animate-fade-in" style={{ maxWidth: 880, margin: '0 auto', padding: '12px 10px 36px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="arcane-panel" style={{ padding: '12px 18px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img className="avatar-circle" src={resolveAssetUrl(player.avatarUrl)} alt={player.nickname} />
          <div>
            <strong>{player.nickname}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{lobby.quizTitle} · PIN {lobby.pin}</div>
          </div>
        </div>
        <span className="badge badge-gold" style={{ fontSize: '0.9rem', padding: '5px 12px' }}>{Number(player.score || 0).toLocaleString()} pts</span>
      </div>

      {lobby.phase === 'lobby' && (
        <div className="arcane-panel" style={{ padding: 26, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <img className="avatar-circle" style={{ width: 90, height: 90, marginBottom: 10 }} src={resolveAssetUrl(player.avatarUrl)} alt={player.nickname} />
            <h2 style={{ margin: '0 0 6px' }}>Waiting for {lobby.hostNickname}...</h2>
          </div>
          <div>
            <button
              className={`btn btn-lg ${player.ready ? 'btn-primary' : 'btn-cyan'}`}
              onClick={() => emitAck('game:ready', { pin, playerToken, ready: !player.ready }).then((r) => setPlayer((p) => ({ ...p, ready: r.ready })))}
            >
              <CheckCircle2 size={18} /> {player.ready ? 'READY' : 'Mark Ready'}
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            <span className="badge badge-cyan"><Users size={13} /> {lobby.playerCount} Players</span>
            {lobby.players.map((p) => <span key={p.playerToken} className="badge">{p.nickname}</span>)}
          </div>
        </div>
      )}

      {lobby.phase === 'question' && question && (
        <div className="arcane-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="badge badge-gold">Q{question.index + 1} / {question.total}</span>
            <span className={`badge ${secondsLeft <= 5 ? 'badge-crimson' : 'badge-cyan'}`}><Clock size={14} /> {secondsLeft}s</span>
          </div>
          <div style={{ height: 7, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, (secondsLeft / Math.max(1, question.timeLimit)) * 100)}%`, background: secondsLeft <= 5 ? 'var(--crimson)' : 'linear-gradient(90deg, var(--cyan), var(--gold))' }} />
          </div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', textAlign: 'center' }}>{question.text}</h2>
          {question.imageUrl && <img src={resolveAssetUrl(question.imageUrl)} alt="Question" style={{ maxHeight: 220, objectFit: 'contain', borderRadius: 12 }} />}

          {submitted ? (
            <div className="arcane-card" style={{ padding: 26, textAlign: 'center' }}>
              <Shield size={32} color="var(--cyan)" />
              <h3 style={{ margin: '8px 0 4px' }}>Answer Locked In!</h3>
            </div>
          ) : question.type === 'type_answer' ? (
            <form onSubmit={(e) => { e.preventDefault(); if (!textAnswer.trim()) return; setSubmitted(true); emitAck('game:answer', { pin, playerToken, textAnswer: textAnswer.trim() }).catch((err) => { setSubmitted(false); notify(err.message, 'error'); }); }} style={{ display: 'flex', gap: 10 }}>
              <input className="input" value={textAnswer} onChange={(e) => setTextAnswer(e.target.value)} placeholder="Type your answer..." autoFocus required />
              <button type="submit" className="btn btn-primary btn-lg"><Send size={16} /> Submit</button>
            </form>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {(question.options || []).map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => { setSelectedChoice(opt.id); setSubmitted(true); emitAck('game:answer', { pin, playerToken, choiceId: opt.id }).catch((err) => { setSubmitted(false); notify(err.message, 'error'); }); }}
                  className={`answer-tile answer-tile-${idx % 6} ${selectedChoice === opt.id ? 'selected' : ''}`}
                >
                  {opt.text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {lobby.phase === 'reveal' && reveal && (
        <div className="arcane-panel" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="arcane-card" style={{ padding: 18, textAlign: 'center', borderColor: reveal.yourResult?.isCorrect ? '#10b981' : '#ef4444' }}>
            {reveal.yourResult?.isCorrect ? <CheckCircle2 size={38} color="#34d399" /> : <XCircle size={38} color="#f87171" />}
            <h2 style={{ margin: '6px 0' }}>{reveal.yourResult?.isCorrect ? 'Correct!' : 'Missed!'}</h2>
            <div style={{ color: 'var(--gold)', fontWeight: 700 }}>+{reveal.yourResult?.pointsEarned || 0} pts · Rank #{reveal.yourResult?.rank || '-'}</div>
            {reveal.yourResult?.streak >= 2 && <div style={{ color: '#fb923c', marginTop: 4 }}><Flame size={14} /> {reveal.yourResult.streak} Streak</div>}
          </div>
          <LeaderboardList entries={reveal.leaderboard || []} highlightToken={playerToken} />
        </div>
      )}

      {lobby.phase === 'finished' && finished && (
        <div className="arcane-panel" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ textAlign: 'center' }}><Crown size={42} color="var(--gold)" /><h2 style={{ margin: '6px 0' }}>Final Leaderboard</h2></div>
          {myUnlock && (
            <div className="arcane-card" style={{ padding: 14, borderColor: 'rgba(16,185,129,0.5)', background: 'rgba(16,185,129,0.14)' }}>
              <strong style={{ color: '#6ee7b7' }}>Floor Cleared: {finished.nodeLabel}!</strong> ({myUnlock.completedFloors}/{myUnlock.totalFloors} · {myUnlock.completionPct}%)
            </div>
          )}
          <LeaderboardList entries={finished.leaderboard || []} highlightToken={playerToken} showAccuracy />
          <button className="btn btn-primary" style={{ alignSelf: 'center' }} onClick={() => navigate(user ? '/' : '/join')}>
            {user ? 'Return to Main Sanctum' : 'Join Another Game'}
          </button>
        </div>
      )}
    </div>
  );
}
