import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Castle, Lock, Map, Plus, Search, Share2, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, PageHeader } from '../components/UiShared.jsx';
import ShareModal from '../components/ShareModal.jsx';

const THEME_ACCENTS = { 'obsidian-spire': '#f5b942', 'crimson-abyss': '#ef4444', 'astral-sanctum': '#a855f7', 'emerald-ruins': '#10b981', 'frost-citadel': '#38bdf8' };

export default function DungeonsListPage() {
  const [dungeons, setDungeons] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [shareTarget, setShareTarget] = useState(null);
  const navigate = useNavigate();
  const { t } = useLang();
  const { notify, confirm } = useToast();

  const loadDungeons = useCallback(async () => {
    setLoading(true);
    try {
      const q = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const data = await apiRequest(`/api/dungeons${q}`);
      setDungeons(data.dungeons || []);
    } catch (err) {
      notify(err.message || 'Failed to load dungeons', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, notify]);

  useEffect(() => {
    const timer = setTimeout(loadDungeons, 160);
    return () => clearTimeout(timer);
  }, [loadDungeons]);

  const handleDelete = async (dungeon) => {
    const ok = await confirm({ title: 'Delete Dungeon Tower', message: `Destroy "${dungeon.name}"? Quizzes remain safe in My Quizzes.`, confirmText: t('delete') });
    if (!ok) return;
    try {
      await apiRequest(`/api/dungeons/${dungeon.id}`, { method: 'DELETE' });
      setDungeons((prev) => prev.filter((d) => d.id !== dungeon.id));
      notify('Dungeon deleted', 'info');
    } catch (err) {
      notify(err.message || 'Delete failed', 'error');
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        icon={Castle}
        title={t('myDungeons')}
        subtitle={t('dungeonsDesc')}
        action={<button className="btn btn-primary" onClick={() => navigate('/dungeons/new')}><Plus size={17} /> {t('createNewDungeon')}</button>}
      />

      <div style={{ position: 'relative', maxWidth: 380 }}>
        <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input className="input" style={{ paddingLeft: 38 }} placeholder={t('searchDungeons')} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="arcane-panel" style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading...</div>
      ) : dungeons.length === 0 ? (
        <EmptyState
          icon={Castle}
          title="No Dungeon Towers Yet"
          message="Forge your first fantasy tower, place circular floors, and assign quizzes."
          action={<button className="btn btn-primary" onClick={() => navigate('/dungeons/new')}><Plus size={16} /> {t('createNewDungeon')}</button>}
        />
      ) : (
        <div className="grid-cards">
          {dungeons.map((d) => {
            const accent = THEME_ACCENTS[d.theme] || '#f5b942';
            return (
              <div key={d.id} className="arcane-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="badge" style={{ borderColor: `${accent}55`, color: accent }}>{d.totalFloors} Floors</span>
                    <span className="badge badge-gold"><Lock size={11} /> {d.role === 'owner' ? 'Private' : d.role}</span>
                  </div>
                  <h3 onClick={() => navigate(`/dungeons/${d.id}`)} style={{ margin: '0 0 6px', fontSize: '1.15rem', cursor: 'pointer' }}>{d.name}</h3>
                  <p style={{ margin: '0 0 12px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{d.description || 'Custom progression tower.'}</p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.77rem', marginBottom: 5 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Progress</span>
                    <strong style={{ color: accent }}>{d.completedFloors}/{d.totalFloors} ({d.completionPct}%)</strong>
                  </div>
                  <div style={{ height: 7, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${d.completionPct}%`, background: `linear-gradient(90deg, ${accent}, #38bdf8)` }} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => navigate(`/dungeons/${d.id}`)}><Map size={14} /> Open Tower</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setShareTarget(d)}><Share2 size={14} /></button>
                  {d.role === 'owner' && <button className="btn btn-danger btn-sm" onClick={() => handleDelete(d)}><Trash2 size={14} /></button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {shareTarget && <ShareModal projectType="dungeon" projectId={shareTarget.id} projectTitle={shareTarget.name} onClose={() => setShareTarget(null)} />}
    </div>
  );
}
