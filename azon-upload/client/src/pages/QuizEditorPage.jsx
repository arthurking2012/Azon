import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowUp, Check, Copy, Eye, Image as ImageIcon,
  Play, Plus, Save, Share2, Trash2, Upload, Users, X,
} from 'lucide-react';
import { apiRequest, uploadImage } from '../api/http.js';
import { emitAck, getSocket } from '../api/socket.js';
import { resolveAssetUrl } from '../config.js';
import { useToast } from '../context/ToastContext.jsx';
import ShareModal from '../components/ShareModal.jsx';

const Q_TYPES = [
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'true_false', label: 'True or False' },
  { value: 'correct_incorrect', label: 'Correct or Incorrect' },
  { value: 'type_answer', label: 'Type Your Answer' },
  { value: 'image_choice', label: 'Image-Based Question' },
];

function newQuestion(type = 'multiple_choice') {
  const id = crypto.randomUUID ? crypto.randomUUID() : `q-${Date.now()}-${Math.random()}`;
  if (type === 'true_false' || type === 'correct_incorrect') {
    const labels = type === 'true_false' ? ['True', 'False'] : ['Correct', 'Incorrect'];
    return { id, type, text: `Sample ${labels[0]}/${labels[1]} question`, imageUrl: '', options: [{ id: `o1-${Date.now()}`, text: labels[0], isCorrect: true }, { id: `o2-${Date.now()}`, text: labels[1], isCorrect: false }], acceptedAnswers: [], timeLimit: 20, points: 1000 };
  }
  if (type === 'type_answer') {
    return { id, type, text: 'Type the exact answer:', imageUrl: '', options: [], acceptedAnswers: ['Azons'], timeLimit: 25, points: 1200 };
  }
  return {
    id, type, text: 'Enter your question...', imageUrl: '',
    options: [
      { id: `o1-${Date.now()}`, text: 'Option A', isCorrect: true },
      { id: `o2-${Date.now()}`, text: 'Option B', isCorrect: false },
      { id: `o3-${Date.now()}`, text: 'Option C', isCorrect: false },
      { id: `o4-${Date.now()}`, text: 'Option D', isCorrect: false },
    ],
    acceptedAnswers: [], timeLimit: 20, points: 1000,
  };
}

export default function QuizEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify, confirm } = useToast();

  const [quiz, setQuiz] = useState(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [saveState, setSaveState] = useState('saved');
  const [showShare, setShowShare] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [liveMembers, setLiveMembers] = useState([]);
  const [uploading, setUploading] = useState(false);

  const timerRef = useRef(null);
  const latestRef = useRef(null);
  const imgRef = useRef(null);

  const canEdit = quiz?.role === 'owner' || quiz?.role === 'editor';

  const loadQuiz = useCallback(async () => {
    try {
      const data = await apiRequest(`/api/quizzes/${id}`);
      setQuiz(data.quiz);
      latestRef.current = data.quiz;
      setSaveState('saved');
    } catch (err) {
      notify(err.message || 'Cannot open quiz', 'error');
      navigate('/quizzes');
    }
  }, [id, navigate, notify]);

  useEffect(() => { loadQuiz(); }, [loadQuiz]);

  useEffect(() => {
    if (!id) return;
    const sock = getSocket();
    sock.emit('collab:join', { projectType: 'quiz', projectId: id }, () => {});
    const onPresence = ({ members }) => setLiveMembers(members || []);
    const onPatch = ({ patch }) => { if (patch) { setQuiz((p) => { const n = p ? { ...p, ...patch } : p; latestRef.current = n; return n; }); setSaveState('synced'); } };
    const onSynced = ({ quiz: q }) => { if (q) { setQuiz((p) => { const n = { ...q, role: p?.role || q.role }; latestRef.current = n; return n; }); setSaveState('saved'); } };
    const onRemoved = () => { notify('Access revoked.', 'error'); navigate('/shared'); };

    sock.on('collab:presence', onPresence);
    sock.on('collab:patch:applied', onPatch);
    sock.on('collab:quiz:synced', onSynced);
    sock.on('collab:member:removed', onRemoved);
    return () => {
      sock.emit('collab:leave', { projectType: 'quiz', projectId: id });
      sock.off('collab:presence', onPresence);
      sock.off('collab:patch:applied', onPatch);
      sock.off('collab:quiz:synced', onSynced);
      sock.off('collab:member:removed', onRemoved);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [id, navigate, notify]);

  const saveNow = useCallback(async () => {
    const q = latestRef.current;
    if (!q || (q.role !== 'owner' && q.role !== 'editor')) return;
    setSaveState('saving');
    try {
      const res = await apiRequest(`/api/quizzes/${q.id}`, { method: 'PUT', body: { title: q.title, description: q.description, theme: q.theme, questions: q.questions } });
      setQuiz((p) => ({ ...res.quiz, role: p?.role || res.quiz.role }));
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      notify(err.message || 'Save failed', 'error');
    }
  }, [notify]);

  const mutate = (updater, activity = 'Editing Quiz') => {
    if (!canEdit) return;
    setQuiz((prev) => {
      if (!prev) return prev;
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      latestRef.current = next;
      const sock = getSocket();
      sock.emit('collab:patch', { projectType: 'quiz', projectId: next.id, patch: { title: next.title, description: next.description, questions: next.questions } });
      sock.emit('collab:activity', { projectType: 'quiz', projectId: next.id, activity });
      return next;
    });
    setSaveState('dirty');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => saveNow(), 850);
  };

  if (!quiz) return <div className="arcane-panel" style={{ padding: 44, textAlign: 'center' }}>Loading Quiz...</div>;

  const questions = quiz.questions || [];
  const safeIdx = Math.min(selectedIdx, Math.max(0, questions.length - 1));
  const currentQ = questions[safeIdx];
  const updateQ = (patch) => mutate((p) => ({ ...p, questions: p.questions.map((q, i) => (i === safeIdx ? { ...q, ...patch } : q)) }), `Editing Q${safeIdx + 1}`);

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="arcane-panel" style={{ padding: '12px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 260px' }}>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/quizzes')}><ArrowLeft size={14} /> Back</button>
          <input className="input" style={{ fontWeight: 700, maxWidth: 340 }} disabled={!canEdit} value={quiz.title} onChange={(e) => mutate({ title: e.target.value }, 'Renaming')} />
          <span className={`badge ${saveState === 'saved' ? 'badge-emerald' : 'badge-gold'}`}>{!canEdit ? 'View Only' : saveState === 'saved' ? 'Saved' : 'Saving...'}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
          {liveMembers.length > 0 && <span className="badge badge-violet"><Users size={12} /> {liveMembers.length}</span>}
          <button className="btn btn-secondary btn-sm" onClick={() => { setPreviewIdx(0); setShowPreview(true); }}><Eye size={14} /> Preview</button>
          <button className="btn btn-secondary btn-sm" onClick={async () => { const r = await apiRequest(`/api/quizzes/${quiz.id}/duplicate`, { method: 'POST' }); navigate(`/quizzes/${r.quiz.id}`); }}><Copy size={14} /> Duplicate</button>
          <button className="btn btn-violet btn-sm" onClick={() => setShowShare(true)}><Share2 size={14} /> SHARE</button>
          {canEdit && <button className="btn btn-primary btn-sm" onClick={saveNow}><Save size={14} /> Save</button>}
          <button className="btn btn-cyan btn-sm" onClick={async () => { await saveNow(); const r = await emitAck('game:host:create', { quizId: quiz.id }); navigate(`/host/${r.pin}`); }}><Play size={14} /> Host</button>
        </div>
      </div>

      <div className="quiz-editor-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(230px, 280px) 1fr', gap: 16, alignItems: 'start' }}>
        <div className="arcane-panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong className="font-heading">Questions ({questions.length})</strong>
            {canEdit && <button className="btn btn-primary btn-sm" onClick={() => { const idx = questions.length; mutate((p) => ({ ...p, questions: [...p.questions, newQuestion()] }), 'Added Q'); setSelectedIdx(idx); }}><Plus size={14} /> Add</button>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: '60vh', overflowY: 'auto' }}>
            {questions.map((q, idx) => (
              <div key={q.id} onClick={() => setSelectedIdx(idx)} style={{ padding: 10, borderRadius: 11, cursor: 'pointer', background: idx === safeIdx ? 'rgba(245,185,66,0.14)' : 'rgba(10,12,22,0.7)', border: idx === safeIdx ? '1.5px solid var(--gold)' : '1px solid rgba(148,163,184,0.16)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span className="badge badge-gold">Q{idx + 1} · {q.timeLimit}s</span>
                  {canEdit && (
                    <div style={{ display: 'flex', gap: 3 }} onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-secondary btn-sm" style={{ padding: '2px 5px' }} disabled={idx === 0} onClick={() => { mutate((p) => { const a = [...p.questions]; [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; return { ...p, questions: a }; }); setSelectedIdx(idx - 1); }}><ArrowUp size={11} /></button>
                      <button className="btn btn-secondary btn-sm" style={{ padding: '2px 5px' }} disabled={idx === questions.length - 1} onClick={() => { mutate((p) => { const a = [...p.questions]; [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]]; return { ...p, questions: a }; }); setSelectedIdx(idx + 1); }}><ArrowDown size={11} /></button>
                      <button className="btn btn-danger btn-sm" style={{ padding: '2px 5px' }} onClick={async () => {
                        if (questions.length <= 1) return notify('Keep at least 1 question.', 'error');
                        if (!(await confirm({ title: 'Delete Question', message: `Remove Question ${idx + 1}?`, confirmText: 'Delete' }))) return;
                        mutate((p) => ({ ...p, questions: p.questions.filter((_, i) => i !== idx) }));
                        setSelectedIdx(Math.max(0, idx - 1));
                      }}><Trash2 size={11} /></button>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.text}</div>
              </div>
            ))}
          </div>
        </div>

        {currentQ && (
          <div className="arcane-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 15 }}>
            <input className="input" disabled={!canEdit} value={quiz.description} onChange={(e) => mutate({ description: e.target.value })} placeholder="Quiz description..." />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              <div>
                <label className="label">Type</label>
                <select className="select" disabled={!canEdit} value={currentQ.type} onChange={(e) => { const tpl = newQuestion(e.target.value); updateQ({ type: e.target.value, options: tpl.options, acceptedAnswers: tpl.acceptedAnswers }); }}>
                  {Q_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Time Limit</label>
                <select className="select" disabled={!canEdit} value={currentQ.timeLimit} onChange={(e) => updateQ({ timeLimit: +e.target.value })}>
                  {[10, 15, 20, 30, 45, 60, 90, 120].map((s) => <option key={s} value={s}>{s}s</option>)}
                </select>
              </div>
              <div>
                <label className="label">Points</label>
                <select className="select" disabled={!canEdit} value={currentQ.points} onChange={(e) => updateQ({ points: +e.target.value })}>
                  {[500, 1000, 1500, 2000, 3000, 5000].map((pts) => <option key={pts} value={pts}>{pts} pts</option>)}
                </select>
              </div>
            </div>

            <textarea className="textarea" rows={2} disabled={!canEdit} value={currentQ.text} onChange={(e) => updateQ({ text: e.target.value })} placeholder="Question prompt..." />

            <div className="arcane-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.88rem', fontWeight: 600 }}><ImageIcon size={15} color="var(--cyan)" /> Image (Optional)</span>
                {canEdit && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input ref={imgRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => {
                      const f = e.target.files?.[0]; if (!f) return; setUploading(true);
                      try { const r = await uploadImage(f); updateQ({ imageUrl: r.url }); } catch (err) { notify(err.message, 'error'); } finally { setUploading(false); e.target.value = ''; }
                    }} />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => imgRef.current?.click()} disabled={uploading}><Upload size={13} /> {uploading ? '...' : 'Upload'}</button>
                    {currentQ.imageUrl && <button type="button" className="btn btn-danger btn-sm" onClick={() => updateQ({ imageUrl: '' })}>Remove</button>}
                  </div>
                )}
              </div>
              <input className="input" disabled={!canEdit} value={currentQ.imageUrl || ''} onChange={(e) => updateQ({ imageUrl: e.target.value })} placeholder="Or paste image URL..." />
              {currentQ.imageUrl && <img src={resolveAssetUrl(currentQ.imageUrl)} alt="Visual" style={{ maxHeight: 200, objectFit: 'contain', borderRadius: 10 }} />}
            </div>

            {currentQ.type === 'type_answer' ? (
              <div className="arcane-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className="label">Accepted Answers</label>
                {(currentQ.acceptedAnswers || ['']).map((ans, aIdx) => (
                  <div key={aIdx} style={{ display: 'flex', gap: 8 }}>
                    <input className="input" disabled={!canEdit} value={ans} onChange={(e) => { const next = [...(currentQ.acceptedAnswers || [])]; next[aIdx] = e.target.value; updateQ({ acceptedAnswers: next }); }} />
                    {canEdit && currentQ.acceptedAnswers.length > 1 && <button className="btn btn-danger btn-sm" onClick={() => updateQ({ acceptedAnswers: currentQ.acceptedAnswers.filter((_, i) => i !== aIdx) })}><Trash2 size={13} /></button>}
                  </div>
                ))}
                {canEdit && <button className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => updateQ({ acceptedAnswers: [...(currentQ.acceptedAnswers || []), ''] })}><Plus size={13} /> Add Variant</button>}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="label" style={{ margin: 0 }}>Options (click circle to mark correct)</label>
                  {canEdit && (currentQ.type === 'multiple_choice' || currentQ.type === 'image_choice') && currentQ.options.length < 6 && (
                    <button className="btn btn-secondary btn-sm" onClick={() => updateQ({ options: [...currentQ.options, { id: `o-${Date.now()}`, text: 'New Option', isCorrect: false }] })}><Plus size={13} /> Add Option</button>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
                  {(currentQ.options || []).map((opt, oIdx) => (
                    <div key={opt.id} className={`answer-tile answer-tile-${oIdx % 6}`} style={{ padding: '10px 12px', cursor: 'default' }}>
                      <button
                        type="button" disabled={!canEdit}
                        onClick={() => {
                          const binary = currentQ.type === 'true_false' || currentQ.type === 'correct_incorrect';
                          updateQ({ options: currentQ.options.map((o, i) => (binary ? { ...o, isCorrect: i === oIdx } : i === oIdx ? { ...o, isCorrect: !o.isCorrect } : o)) });
                        }}
                        style={{ width: 30, height: 30, borderRadius: 99, border: '2px solid #fff', background: opt.isCorrect ? '#10b981' : 'rgba(0,0,0,0.35)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canEdit ? 'pointer' : 'default', flexShrink: 0 }}
                      >
                        {opt.isCorrect && <Check size={16} strokeWidth={3} />}
                      </button>
                      <input className="input" disabled={!canEdit || currentQ.type === 'true_false' || currentQ.type === 'correct_incorrect'} value={opt.text} onChange={(e) => updateQ({ options: currentQ.options.map((o, i) => (i === oIdx ? { ...o, text: e.target.value } : o)) })} style={{ background: 'rgba(0,0,0,0.28)', borderColor: 'rgba(255,255,255,0.2)' }} />
                      {canEdit && (currentQ.type === 'multiple_choice' || currentQ.type === 'image_choice') && currentQ.options.length > 2 && (
                        <button type="button" onClick={() => updateQ({ options: currentQ.options.filter((_, i) => i !== oIdx) })} style={{ background: 'rgba(0,0,0,0.35)', border: 'none', borderRadius: 7, color: '#fff', padding: 5, cursor: 'pointer' }}><Trash2 size={13} /></button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {showPreview && questions[previewIdx] && (
        <div className="modal-backdrop" onClick={() => setShowPreview(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <span className="badge badge-gold">Preview {previewIdx + 1}/{questions.length}</span>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowPreview(false)}><X size={15} /></button>
            </div>
            <h2 style={{ margin: '0 0 14px' }}>{questions[previewIdx].text}</h2>
            {questions[previewIdx].imageUrl && <img src={resolveAssetUrl(questions[previewIdx].imageUrl)} alt="Preview" style={{ maxHeight: 200, objectFit: 'contain', borderRadius: 10, marginBottom: 12 }} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              {(questions[previewIdx].options || []).map((o, i) => (
                <div key={o.id} className={`answer-tile answer-tile-${i % 6} ${o.isCorrect ? 'correct-reveal' : ''}`} style={{ cursor: 'default', justifyContent: 'space-between' }}>
                  <span>{o.text}</span>{o.isCorrect && <Check size={16} />}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
              <button className="btn btn-secondary" disabled={previewIdx === 0} onClick={() => setPreviewIdx((i) => i - 1)}>Prev</button>
              <button className="btn btn-primary" disabled={previewIdx >= questions.length - 1} onClick={() => setPreviewIdx((i) => i + 1)}>Next</button>
            </div>
          </div>
        </div>
      )}

      {showShare && <ShareModal projectType="quiz" projectId={quiz.id} projectTitle={quiz.title} liveMembers={liveMembers} onClose={() => setShowShare(false)} />}
      <style>{`@media (max-width: 820px) { .quiz-editor-grid { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
