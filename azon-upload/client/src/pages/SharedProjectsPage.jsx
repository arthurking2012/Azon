import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Castle, FolderKanban, Link2, ScrollText, Shield } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { resolveAssetUrl } from '../config.js';
import { useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, PageHeader } from '../components/UiShared.jsx';

export default function SharedProjectsPage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteInput, setInviteInput] = useState('');
  const navigate = useNavigate();
  const { t } = useLang();
  const { notify } = useToast();

  const loadShared = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/api/collab/shared-with-me');
      setProjects(data.projects || []);
    } catch (err) {
      notify(err.message || 'Failed to load shared projects', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { loadShared(); }, [loadShared]);

  const handleOpenInvite = (e) => {
    e.preventDefault();
    const raw = inviteInput.trim();
    if (!raw) return;
    const match = raw.match(/\/invite\/([a-fA-F0-9]+)/);
    navigate(`/invite/${match ? match[1] : raw}`);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader icon={FolderKanban} iconColor="#f472b6" title={t('sharedProjects')} subtitle={t('sharedDesc')} />

      <form onSubmit={handleOpenInvite} className="arcane-panel" style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <Link2 size={17} color="var(--cyan)" />
        <input className="input" style={{ flex: '1 1 250px' }} value={inviteInput} onChange={(e) => setInviteInput(e.target.value)} placeholder="Paste invitation link or token..." />
        <button type="submit" className="btn btn-cyan">Accept Invitation</button>
      </form>

      {loading ? (
        <div className="arcane-panel" style={{ padding: 40, textAlign: 'center' }}>Loading...</div>
      ) : projects.length === 0 ? (
        <EmptyState icon={FolderKanban} iconColor="#f472b6" title="No Shared Projects Yet" message="When a friend shares a dungeon or quiz invitation link with you, it will appear here." />
      ) : (
        <div className="grid-cards">
          {projects.map((p) => {
            const isD = p.projectType === 'dungeon';
            return (
              <div key={`${p.projectType}-${p.id}`} className="arcane-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className={`badge ${isD ? 'badge-gold' : 'badge-emerald'}`}>{isD ? <Castle size={12} /> : <ScrollText size={12} />} {isD ? 'Dungeon' : 'Quiz'}</span>
                    <span className={`badge ${p.role === 'editor' ? 'badge-cyan' : 'badge-violet'}`}><Shield size={11} /> {p.role}</span>
                  </div>
                  <h3 style={{ margin: '0 0 6px' }}>{p.title}</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <img className="avatar-circle" style={{ width: 26, height: 26 }} src={resolveAssetUrl(p.owner_avatar)} alt={p.owner_nickname} />
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{p.owner_nickname}</span>
                  </div>
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => navigate(isD ? `/dungeons/${p.id}` : `/quizzes/${p.id}`)}>Open {isD ? 'Dungeon' : 'Quiz'}</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
