import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Copy, Crown, Eye, Play, Square, Users } from 'lucide-react';
import { emitAck, getSocket } from '../api/socket.js';
import { resolveAssetUrl } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { LeaderboardList } from '../components/UiShared.jsx';

export default function HostGamePage() {
  const { pin } = useParams();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const { notify, confirm } = useToast();

  const [lobby, setLobby] = useState(null);
  const [question, setQuestion] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [revealData, setRevealData] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [finishedData, setFinishedData] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    const sock = getSocket();
    let mounted = true;
    emitAck('game:host:rejoin', { pin })
      .then((res) => {
        if (!mounted) return;
        setLobby(res.lobby);
        setLeaderboard(res.leaderboard || []);
        if (res.currentQuestion) setQuestion(res.currentQuestion);
        if (res.submissions) setSubmissions(res.submissions);
      })
      .catch((err) => {
        if (mounted) {
          notify(err.message || 'Host session closed', 'error');
          navigate('/');
        }
      });

    const onLobby = ({ lobby: l }) => setLobby(l);
    const onQ = ({ question: q }) => { setQuestion(q); setRevealData(null); setLobby((p) => (p ? { ...p, phase: 'question', currentQuestionIndex: q.index } : p)); };
    const onProg = ({ submissions: s }) => setSubmissions(s || []);
    const onRev = (d) => { setRevealData(d); setSubmissions(d.submissions || []); setLeaderboard(d.leaderboard || []); setLobby((p) => (p ? { ...p, phase: 'reveal' } : p)); };
    const onFin = (d) => { setFinishedData(d); setLeaderboard(d.leaderboard || []); setLobby((p) => (p ? { ...p, phase: 'finished' } : p)); refreshUser(); };

    sock.on('game:lobby:update', onLobby);
    sock.on('game:host:question', onQ);
    sock.on('game:host:answerProgress', onProg);
    sock.on('game:host:reveal', onRev);
    sock.on('game:finished', onFin);
    return () => {
      mounted = false;
      sock.off('game:lobby:update', onLobby);
      sock.off('game:host:question', onQ);
      sock.off('game:host:answerProgress', onProg);
      sock.off('game:host:reveal', onRev);
      sock.off('game:finished', onFin);
    };
  }, [pin, navigate, notify, refreshUser]);

  useEffect(() => {
    if (!question?.endsAt || lobby?.phase !== 'question') return setSecondsLeft(0);
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((question.endsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [question, lobby?.phase]);

  if (!lobby) return <div className="arcane-panel" style={{ padding: 44, textAlign: 'center' }}>Opening Host Arena...</div>;
  const hostProg = finishedData?.dungeonUnlocksByUser?.[user?.id];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="arcane-panel" style={{ padding: '14px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <span className="badge badge-gold">Host Control</span>
            {lobby.dungeonName && <span className="badge badge-violet">{lobby.dungeonName} · {lobby.nodeLabel}</span>}
          </div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>{lobby.quizTitle}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            className="arcane-card"
            style={{ padding: '7px 14px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', borderColor: 'rgba(56,189,248,0.5)' }}
            onClick={() => { navigator.clipboard?.writeText(pin).catch(() => {}); notify(`PIN ${pin} copied!`, 'success'); }}
          >
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>PIN</span>
            <strong className="font-heading" style={{ fontSize: '1.35rem', color: 'var(--cyan)', letterSpacing: '0.14em' }}>{lobby.pin}</strong>
            <Copy size={14} color="var(--cyan)" />
          </button>
          {lobby.phase !== 'finished' && (
            <button
              className="btn btn-danger btn-sm"
              onClick={async () => {
                if (await confirm({ title: 'End Match', message: 'End the active game now?', confirmText: 'End Match' })) {
                  emitAck('game:host:end', { pin }).catch((e) => notify(e.message, 'error'));
                }
              }}
            >
              <Square size={14} /> End
            </button>
          )}
        </div>
      </div>

      {lobby.phase === 'lobby' && (
        <div className="arcane-panel" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}><Users size={18} color="var(--cyan)" /> {lobby.playerCount} Connected Players</h2>
              <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>Join via JOIN ID using PIN <strong>{lobby.pin}</strong></span>
            </div>
            <button className="btn btn-primary btn-lg" disabled={lobby.playerCount === 0} onClick={() => emitAck('game:host:start', { pin }).catch((e) => notify(e.message, 'error'))}>
              <Play size={18} /> START GAME
            </button>
          </div>
          {lobby.players.length === 0 ? (
            <div className="empty-state">Waiting for challengers to enter PIN {lobby.pin}...</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
              {lobby.players.map((p) => (
                <div key={p.playerToken} className="arcane-card" style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img className="avatar-circle" src={resolveAssetUrl(p.avatarUrl)} alt={p.nickname} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nickname}</div>
                    <span className={`badge ${p.ready ? 'badge-emerald' : 'badge-gold'}`}>{p.ready ? 'READY' : 'JOINED'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(lobby.phase === 'question' || lobby.phase === 'reveal') && question && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr minmax(260px, 320px)', gap: 16 }} className="host-live-grid">
          <div className="arcane-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span className="badge badge-gold">Q{question.index + 1} / {question.total}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <span className="badge badge-cyan"><Clock size={13} /> {lobby.phase === 'question' ? `${secondsLeft}s` : 'Revealed'}</span>
                <span className="badge badge-emerald">{submissions.filter((s) => s.answered).length}/{submissions.length} Answered</span>
              </div>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.45rem' }}>{question.text}</h2>
            {question.imageUrl && <img src={resolveAssetUrl(question.imageUrl)} alt="Question" style={{ maxHeight: 220, objectFit: 'contain', borderRadius: 12 }} />}
            {question.type === 'type_answer' ? (
              <div className="arcane-card" style={{ padding: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(question.acceptedAnswers || []).map((a, i) => <span key={i} className="badge badge-emerald">{a}</span>)}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                {(question.options || []).map((opt, idx) => {
                  const ok = (question.correctOptionIds || []).includes(opt.id);
                  return (
                    <div key={opt.id} className={`answer-tile answer-tile-${idx % 6} ${lobby.phase === 'reveal' ? (ok ? 'correct-reveal' : 'dimmed') : ''}`} style={{ cursor: 'default', justifyContent: 'space-between' }}>
                      <span>{opt.text}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {lobby.phase === 'reveal' && <span className="badge">{revealData?.distribution?.[opt.id] || 0}</span>}
                        {ok && <Check size={17} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              {lobby.phase === 'question' ? (
                <button className="btn btn-primary btn-lg" onClick={() => emitAck('game:host:reveal', { pin })}><Eye size={17} /> Reveal Answers</button>
              ) : (
                <button className="btn btn-cyan btn-lg" onClick={() => emitAck('game:host:next', { pin })}>
                  {question.index + 1 >= question.total ? 'Finish & Results' : 'Next Question'} <ArrowRight size={17} />
                </button>
              )}
            </div>
          </div>

          <div className="arcane-panel" style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>{lobby.phase === 'reveal' ? 'Rankings' : 'Submissions'}</h3>
            {lobby.phase === 'reveal' ? (
              <LeaderboardList entries={leaderboard} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {submissions.map((s) => (
                  <div key={s.playerToken} className="arcane-card" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img className="avatar-circle" style={{ width: 32, height: 32 }} src={resolveAssetUrl(s.avatarUrl)} alt={s.nickname} />
                    <span style={{ flex: 1, fontWeight: 600 }}>{s.nickname}</span>
                    <span className={`badge ${s.answered ? 'badge-emerald' : ''}`}>{s.answered ? 'Answered' : '...'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {lobby.phase === 'finished' && finishedData && (
        <div className="arcane-panel" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ textAlign: 'center' }}>
            <Crown size={42} color="var(--gold)" />
            <h2 style={{ margin: '6px 0' }}>Final Standings</h2>
          </div>
          {hostProg && (
            <div className="arcane-card" style={{ padding: 14, borderColor: 'rgba(16,185,129,0.5)', background: 'rgba(16,185,129,0.12)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <strong style={{ color: '#6ee7b7' }}><CheckCircle2 size={16} /> Cleared {finishedData.nodeLabel}!</strong>
                <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  Tower progress: {hostProg.completedFloors}/{hostProg.totalFloors} ({hostProg.completionPct}%).
                  {hostProg.newlyUnlocked?.length > 0 && ` Unlocked: ${hostProg.newlyUnlocked.map((u) => u.label).join(', ')}`}
                </div>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => navigate(`/dungeons/${finishedData.dungeonId}`)}><ArrowLeft size={14} /> Tower Map</button>
            </div>
          )}
          <LeaderboardList entries={finishedData.leaderboard || []} showAccuracy />
        </div>
      )}

      <style>{`@media (max-width: 880px) { .host-live-grid { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
