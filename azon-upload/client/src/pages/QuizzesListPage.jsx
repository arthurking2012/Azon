import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Edit3, Lock, Play, Plus, ScrollText, Search, Share2, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { emitAck } from '../api/socket.js';
import { useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, PageHeader } from '../components/UiShared.jsx';
import ShareModal from '../components/ShareModal.jsx';

export default function QuizzesListPage() {
  const [quizzes, setQuizzes] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const navigate = useNavigate();
  const { t } = useLang();
  const { notify, confirm } = useToast();

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const q = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const data = await apiRequest(`/api/quizzes${q}`);
      setQuizzes(data.quizzes || []);
    } catch (err) {
      notify(err.message || 'Failed to load quizzes', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, notify]);

  useEffect(() => {
    const timer = setTimeout(loadQuizzes, 160);
    return () => clearTimeout(timer);
  }, [loadQuizzes]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const data = await apiRequest('/api/quizzes', { method: 'POST', body: { title: 'New Arcane Trial' } });
      notify('Quiz created!', 'success');
      navigate(`/quizzes/${data.quiz.id}`);
    } catch (err) {
      notify(err.message || 'Failed to create quiz', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (quiz) => {
    try {
      const data = await apiRequest(`/api/quizzes/${quiz.id}/duplicate`, { method: 'POST' });
      setQuizzes((prev) => [data.quiz, ...prev]);
      notify(`Duplicated "${quiz.title}"`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to duplicate quiz', 'error');
    }
  };

  const handleDelete = async (quiz) => {
    const ok = await confirm({ title: 'Delete Quiz', message: `Delete "${quiz.title}" permanently?`, confirmText: t('delete') });
    if (!ok) return;
    try {
      await apiRequest(`/api/quizzes/${quiz.id}`, { method: 'DELETE' });
      setQuizzes((prev) => prev.filter((q) => q.id !== quiz.id));
      notify('Quiz deleted', 'info');
    } catch (err) {
      notify(err.message || 'Delete failed', 'error');
    }
  };

  const handleHost = async (quiz) => {
    try {
      const res = await emitAck('game:host:create', { quizId: quiz.id });
      navigate(`/host/${res.pin}`);
    } catch (err) {
      notify(err.message || 'Cannot host this quiz', 'error');
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        icon={ScrollText}
        iconColor="var(--emerald)"
        title={t('myQuizzes')}
        subtitle={t('quizzesDesc')}
        action={
          <button className="btn btn-primary" onClick={handleCreate} disabled={creating}>
            <Plus size={17} /> {creating ? '...' : t('createNewQuiz')}
          </button>
        }
      />

      <div style={{ position: 'relative', maxWidth: 380 }}>
        <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input className="input" style={{ paddingLeft: 38 }} placeholder={t('searchQuizzes')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="arcane-panel" style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading...</div>
      ) : quizzes.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          iconColor="var(--emerald)"
          title="No Quizzes Found"
          message="Create your first classic quiz to place inside dungeon circles or host live games."
          action={<button className="btn btn-primary" onClick={handleCreate}><Plus size={16} /> {t('createNewQuiz')}</button>}
        />
      ) : (
        <div className="grid-cards">
          {quizzes.map((quiz) => (
            <div key={quiz.id} className="arcane-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="badge badge-emerald">{quiz.questionCount} Qs</span>
                  <span className="badge badge-gold"><Lock size={11} /> {quiz.role === 'owner' ? 'Private' : quiz.role}</span>
                </div>
                <h3 onClick={() => navigate(`/quizzes/${quiz.id}`)} style={{ margin: '0 0 6px', fontSize: '1.12rem', cursor: 'pointer' }}>{quiz.title}</h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{quiz.description || 'Classic multiplayer quiz.'}</p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                <button className="btn btn-primary btn-sm" onClick={() => navigate(`/quizzes/${quiz.id}`)}><Edit3 size={14} /> Edit</button>
                <button className="btn btn-cyan btn-sm" onClick={() => handleHost(quiz)} disabled={quiz.questionCount === 0}><Play size={14} /> Host</button>
                <button className="btn btn-secondary btn-sm" onClick={() => handleDuplicate(quiz)} title="Duplicate"><Copy size={14} /></button>
                <button className="btn btn-secondary btn-sm" onClick={() => setShareTarget(quiz)} title={t('share')}><Share2 size={14} /></button>
                {quiz.role === 'owner' && <button className="btn btn-danger btn-sm" onClick={() => handleDelete(quiz)} title={t('delete')}><Trash2 size={14} /></button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {shareTarget && <ShareModal projectType="quiz" projectId={shareTarget.id} projectTitle={shareTarget.title} onClose={() => setShareTarget(null)} />}
    </div>
  );
}
