import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Castle, Sparkles } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';

const THEMES = [
  { id: 'obsidian-spire', name: 'Obsidian Spire', accent: '#f5b942', desc: 'Golden runes carved into dark basalt stone' },
  { id: 'crimson-abyss', name: 'Crimson Abyss', accent: '#ef4444', desc: 'Volcanic ember chambers and demon gates' },
  { id: 'astral-sanctum', name: 'Astral Sanctum', accent: '#a855f7', desc: 'Cosmic starlight bridges and arcane circles' },
  { id: 'emerald-ruins', name: 'Emerald Ruins', accent: '#10b981', desc: 'Overgrown ancient sanctum with jade sigils' },
  { id: 'frost-citadel', name: 'Frost Citadel', accent: '#38bdf8', desc: 'Glacial fortress of crystal spires' },
];

export default function CreateDungeonPage() {
  const [name, setName] = useState('Obsidian Spire');
  const [description, setDescription] = useState('');
  const [theme, setTheme] = useState('obsidian-spire');
  const [floorCount, setFloorCount] = useState(4);
  const [creating, setCreating] = useState(false);

  const navigate = useNavigate();
  const { notify } = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const nodes = [];
      const edges = [];
      const count = Math.max(1, Math.min(10, Number(floorCount || 3)));
      for (let i = 0; i < count; i++) {
        const nodeId = crypto.randomUUID ? crypto.randomUUID() : `floor-${Date.now()}-${i}`;
        nodes.push({
          id: nodeId,
          label: i === count - 1 && count > 1 ? `Floor ${i + 1}: Sovereign Boss` : `Floor ${i + 1}`,
          x: 160 + i * 195,
          y: 320 - (i % 2 === 0 ? 0 : 90) - i * 25,
          radius: i === count - 1 ? 56 : 46,
          order: i + 1,
          quizId: '',
          rewardPoints: (i + 1) * 500,
          timeLimitOverride: 0,
          passPercentage: 0,
        });
        if (i > 0) {
          edges.push({
            id: crypto.randomUUID ? crypto.randomUUID() : `edge-${i}`,
            fromId: nodes[i - 1].id,
            toId: nodeId,
          });
        }
      }

      const data = await apiRequest('/api/dungeons', {
        method: 'POST',
        body: { name, description, theme, nodes, edges },
      });
      notify(`Forged "${data.dungeon.name}"!`, 'success');
      navigate(`/dungeons/${data.dungeon.id}`);
    } catch (err) {
      notify(err.message || 'Failed to create dungeon', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ maxWidth: 780, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/dungeons')}>
          <ArrowLeft size={15} /> Back
        </button>
        <h1 style={{ margin: 0, fontSize: '1.75rem', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Castle size={24} color="var(--gold)" /> CREATE DUNGEON TOWER
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="arcane-panel" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <label className="label">Tower Name</label>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Citadel of Midnight"
            required
            maxLength={100}
          />
        </div>

        <div>
          <label className="label">Lore / Description</label>
          <textarea
            className="textarea"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the trials waiting inside this tower..."
            maxLength={500}
          />
        </div>

        <div>
          <label className="label">Starting Circular Floors ({floorCount})</label>
          <input
            type="range"
            min={1}
            max={10}
            value={floorCount}
            onChange={(e) => setFloorCount(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--gold)' }}
          />
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
            You can add, delete, resize, drag, and reconnect floors anytime in the Tower Map Editor.
          </div>
        </div>

        <div>
          <label className="label">Tower Appearance Theme</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
            {THEMES.map((t) => {
              const active = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className="arcane-card"
                  style={{
                    textAlign: 'left',
                    padding: 14,
                    cursor: 'pointer',
                    borderColor: active ? t.accent : 'rgba(148,163,184,0.18)',
                    boxShadow: active ? `0 0 24px ${t.accent}35` : 'none',
                    background: active ? `${t.accent}18` : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 99,
                        background: t.accent,
                        boxShadow: `0 0 10px ${t.accent}`,
                      }}
                    />
                    <strong style={{ color: '#fff' }}>{t.name}</strong>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{t.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/dungeons')}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-lg" disabled={creating}>
            <Sparkles size={18} /> {creating ? 'Forging Tower...' : 'Forge & Open Map Editor'}
          </button>
        </div>
      </form>
    </div>
  );
}
