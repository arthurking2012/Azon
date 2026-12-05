import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, GitBranch, Lock, Maximize2, Move, Play, Plus,
  RotateCcw, Save, ScrollText, Share2, Sparkles, Trash2, Unlock, Users, ZoomIn, ZoomOut,
} from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { emitAck, getSocket } from '../api/socket.js';
import { resolveAssetUrl } from '../config.js';
import { useToast } from '../context/ToastContext.jsx';
import ShareModal from '../components/ShareModal.jsx';

const THEMES = {
  'obsidian-spire': { accent: '#f5b942', bg: '#090b14', grid: 'rgba(245,185,66,0.08)' },
  'crimson-abyss': { accent: '#ef4444', bg: '#12080c', grid: 'rgba(239,68,68,0.08)' },
  'astral-sanctum': { accent: '#a855f7', bg: '#0c0918', grid: 'rgba(168,85,247,0.09)' },
  'emerald-ruins': { accent: '#10b981', bg: '#07120e', grid: 'rgba(16,185,129,0.08)' },
  'frost-citadel': { accent: '#38bdf8', bg: '#071019', grid: 'rgba(56,189,248,0.09)' },
};

export default function DungeonEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify, confirm } = useToast();

  const [dungeon, setDungeon] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [mode, setMode] = useState('edit');
  const [tool, setTool] = useState('select');
  const [connectFrom, setConnectFrom] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [saveState, setSaveState] = useState('saved');
  const [showShare, setShowShare] = useState(false);
  const [liveMembers, setLiveMembers] = useState([]);
  const [viewport, setViewport] = useState({ x: 40, y: 40, zoom: 1 });

  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const timerRef = useRef(null);
  const latestRef = useRef(null);

  const canEdit = dungeon?.role === 'owner' || dungeon?.role === 'editor';

  const loadAll = useCallback(async () => {
    try {
      const [dRes, qRes] = await Promise.all([apiRequest(`/api/dungeons/${id}`), apiRequest('/api/quizzes')]);
      setDungeon(dRes.dungeon);
      latestRef.current = dRes.dungeon;
      setQuizzes(qRes.quizzes || []);
      if (dRes.dungeon.viewport) setViewport({ x: Number(dRes.dungeon.viewport.x || 0), y: Number(dRes.dungeon.viewport.y || 0), zoom: Number(dRes.dungeon.viewport.zoom || 1) });
      if (dRes.dungeon.nodes?.[0]) setSelectedId(dRes.dungeon.nodes[0].id);
      if (dRes.dungeon.role === 'viewer') setMode('play');
      setSaveState('saved');
    } catch (err) {
      notify(err.message || 'Cannot open dungeon', 'error');
      navigate('/dungeons');
    }
  }, [id, navigate, notify]);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    if (!id) return;
    const sock = getSocket();
    sock.emit('collab:join', { projectType: 'dungeon', projectId: id }, () => {});
    const mergeNodes = (prev, incomingNodes) => {
      const progMap = new Map((prev.nodes || []).map((n) => [n.id, n.progress]));
      return (incomingNodes || []).map((n) => ({ ...n, progress: progMap.get(n.id) || n.progress }));
    };
    const onPresence = ({ members }) => setLiveMembers(members || []);
    const onPatch = ({ patch }) => {
      if (!patch) return;
      setDungeon((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch, nodes: patch.nodes ? mergeNodes(prev, patch.nodes) : prev.nodes };
        latestRef.current = next;
        return next;
      });
      setSaveState('synced');
    };
    const onSynced = ({ dungeon: synced }) => {
      if (!synced) return;
      setDungeon((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...synced, nodes: mergeNodes(prev, synced.nodes), role: prev.role };
        latestRef.current = next;
        return next;
      });
      setSaveState('saved');
    };
    const onRemoved = () => { notify('Access revoked by owner.', 'error'); navigate('/shared'); };

    sock.on('collab:presence', onPresence);
    sock.on('collab:patch:applied', onPatch);
    sock.on('collab:dungeon:synced', onSynced);
    sock.on('collab:member:removed', onRemoved);
    return () => {
      sock.emit('collab:leave', { projectType: 'dungeon', projectId: id });
      sock.off('collab:presence', onPresence);
      sock.off('collab:patch:applied', onPatch);
      sock.off('collab:dungeon:synced', onSynced);
      sock.off('collab:member:removed', onRemoved);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [id, navigate, notify]);

  const saveNow = useCallback(async (override) => {
    const t = override || latestRef.current;
    if (!t || (t.role !== 'owner' && t.role !== 'editor')) return;
    setSaveState('saving');
    try {
      const res = await apiRequest(`/api/dungeons/${t.id}`, {
        method: 'PUT',
        body: { name: t.name, description: t.description, theme: t.theme, nodes: t.nodes, edges: t.edges, viewport },
      });
      setDungeon((prev) => { const n = { ...res.dungeon, role: prev?.role || res.dungeon.role }; latestRef.current = n; return n; });
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      notify(err.message || 'Save failed', 'error');
    }
  }, [notify, viewport]);

  const mutate = (updater, activity = 'Editing Tower') => {
    if (!canEdit) return;
    setDungeon((prev) => {
      if (!prev) return prev;
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      latestRef.current = next;
      const sock = getSocket();
      sock.emit('collab:patch', { projectType: 'dungeon', projectId: next.id, patch: { name: next.name, description: next.description, theme: next.theme, nodes: next.nodes, edges: next.edges } });
      sock.emit('collab:activity', { projectType: 'dungeon', projectId: next.id, activity });
      return next;
    });
    setSaveState('dirty');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => saveNow(), 800);
  };

  const quizLookup = useMemo(() => new Map(quizzes.map((q) => [q.id, q])), [quizzes]);
  const nodes = dungeon?.nodes || [];
  const edges = dungeon?.edges || [];
  const selected = nodes.find((n) => n.id === selectedId) || null;
  const themeStyle = THEMES[dungeon?.theme] || THEMES['obsidian-spire'];

  const openLobby = async (node) => {
    if (!node) return;
    if (!node.quizId) { notify('Assign a saved quiz to this floor circle first!', 'info'); if (canEdit) { setMode('edit'); setSelectedId(node.id); } return; }
    if (node.progress?.isUnlocked === false) {
      if (!canEdit) return notify('Floor locked! Complete prerequisite floors first.', 'error');
      if (!(await confirm({ title: 'Locked Floor', message: `Open "${node.label}" lobby anyway as tower owner?`, confirmText: 'Open Lobby', danger: false }))) return;
    }
    try {
      await saveNow();
      const res = await emitAck('game:host:create', { quizId: node.quizId, dungeonId: dungeon.id, nodeId: node.id });
      navigate(`/host/${res.pin}`);
    } catch (err) {
      notify(err.message || 'Could not open lobby', 'error');
    }
  };

  const addFloor = (x = 320, y = 240) => {
    if (!canEdit) return;
    const order = nodes.length > 0 ? Math.max(...nodes.map((n) => Number(n.order || 0))) + 1 : 1;
    const node = { id: crypto.randomUUID ? crypto.randomUUID() : `f-${Date.now()}`, label: `Floor ${order}`, x: Math.round(x), y: Math.round(y), radius: 46, order, quizId: '', rewardPoints: 500, timeLimitOverride: 0, passPercentage: 0, progress: { status: 'unlocked', isUnlocked: true, isCompleted: false, bestScore: 0, bestAccuracy: 0 } };
    mutate((p) => ({ ...p, nodes: [...p.nodes, node] }), `Added ${node.label}`);
    setSelectedId(node.id);
    setMode('edit');
  };

  const toggleEdge = (fromId, toId) => {
    if (!canEdit || fromId === toId) return;
    const exists = edges.some((e) => e.fromId === fromId && e.toId === toId);
    mutate((p) => ({
      ...p,
      edges: exists ? p.edges.filter((e) => !(e.fromId === fromId && e.toId === toId)) : [...p.edges, { id: `e-${Date.now()}`, fromId, toId }],
    }), exists ? 'Unlinked Floors' : 'Connected Floors');
  };

  const toWorld = (cx, cy) => {
    const r = svgRef.current.getBoundingClientRect();
    return { x: (cx - r.left - viewport.x) / viewport.zoom, y: (cy - r.top - viewport.y) / viewport.zoom };
  };

  const onNodeDown = (e, node) => {
    e.stopPropagation();
    setSelectedId(node.id);
    if (mode === 'play') return openLobby(node);
    if (!canEdit) return;
    if (tool === 'connect') {
      if (!connectFrom) { setConnectFrom(node.id); notify(`Click destination floor from "${node.label}"`, 'info', 2200); }
      else { toggleEdge(connectFrom, node.id); setConnectFrom(null); }
      return;
    }
    const pt = toWorld(e.clientX, e.clientY);
    dragRef.current = { kind: 'move', id: node.id, ox: pt.x - node.x, oy: pt.y - node.y, moved: false };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'pan') return setViewport((v) => ({ ...v, x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy }));
    const pt = toWorld(e.clientX, e.clientY);
    if (d.kind === 'move') {
      d.moved = true;
      setDungeon((p) => { const n = { ...p, nodes: p.nodes.map((x) => (x.id === d.id ? { ...x, x: Math.round(pt.x - d.ox), y: Math.round(pt.y - d.oy) } : x)) }; latestRef.current = n; return n; });
    } else if (d.kind === 'resize') {
      const dist = Math.hypot(pt.x - d.cx, pt.y - d.cy);
      const r = Math.max(30, Math.min(110, Math.round(d.r0 + dist - d.d0)));
      setDungeon((p) => { const n = { ...p, nodes: p.nodes.map((x) => (x.id === d.id ? { ...x, radius: r } : x)) }; latestRef.current = n; return n; });
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && ((d.kind === 'move' && d.moved) || d.kind === 'resize')) mutate((p) => p, 'Updated Floor Map');
  };

  if (!dungeon) return <div className="arcane-panel" style={{ padding: 44, textAlign: 'center' }}>Loading Tower Map...</div>;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="arcane-panel" style={{ padding: '12px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/dungeons')}><ArrowLeft size={14} /> Towers</button>
          <input className="input" style={{ width: 'auto', minWidth: 190, fontWeight: 700 }} disabled={!canEdit} value={dungeon.name} onChange={(e) => mutate({ name: e.target.value }, 'Renaming')} />
          <span className={`badge ${saveState === 'saved' ? 'badge-emerald' : 'badge-gold'}`}>{!canEdit ? 'View Only' : saveState === 'saved' ? 'Saved' : 'Saving...'}</span>
          <span className="badge badge-gold">{dungeon.completedFloors}/{dungeon.totalFloors} ({dungeon.completionPct}%)</span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
          {liveMembers.length > 0 && <span className="badge badge-violet"><Users size={12} /> {liveMembers.length}</span>}
          <button className={`btn btn-sm ${mode === 'play' ? 'btn-cyan' : 'btn-secondary'}`} onClick={() => { setMode('play'); setConnectFrom(null); }}><Play size={14} /> Play / Host</button>
          {canEdit && <button className={`btn btn-sm ${mode === 'edit' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('edit')}><Move size={14} /> Edit Map</button>}
          <button className="btn btn-violet btn-sm" onClick={() => setShowShare(true)}><Share2 size={14} /> SHARE</button>
          {canEdit && <button className="btn btn-primary btn-sm" onClick={() => saveNow()}><Save size={14} /> Save</button>}
        </div>
      </div>

      {liveMembers.length > 1 && (
        <div className="arcane-card" style={{ padding: '7px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {liveMembers.map((m) => (
            <div key={m.socketId} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <img className="avatar-circle" style={{ width: 22, height: 22 }} src={resolveAssetUrl(m.avatarUrl)} alt={m.nickname} />
              <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{m.nickname}</span>
              <span className="badge badge-cyan">{m.activity}</span>
            </div>
          ))}
        </div>
      )}

      <div className="dungeon-workspace-grid" style={{ display: 'grid', gridTemplateColumns: '1fr minmax(280px, 330px)', gap: 14 }}>
        <div className="arcane-panel" style={{ position: 'relative', minHeight: 540, overflow: 'hidden', background: themeStyle.bg, borderColor: `${themeStyle.accent}44` }}>
          <div style={{ position: 'absolute', top: 10, left: 10, zIndex: 10, display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {mode === 'edit' && canEdit ? (
              <>
                <button className={`btn btn-sm ${tool === 'select' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setTool('select'); setConnectFrom(null); }}><Move size={13} /> Move / Resize</button>
                <button className={`btn btn-sm ${tool === 'connect' ? 'btn-cyan' : 'btn-secondary'}`} onClick={() => { setTool(tool === 'connect' ? 'select' : 'connect'); setConnectFrom(null); }}><GitBranch size={13} /> {connectFrom ? 'Pick Target...' : 'Connect'}</button>
                <button className="btn btn-secondary btn-sm" onClick={() => addFloor((300 - viewport.x) / viewport.zoom, (240 - viewport.y) / viewport.zoom)}><Plus size={13} /> Add Floor</button>
              </>
            ) : (
              <span className="badge badge-cyan"><Sparkles size={12} /> Click a floor circle with a quiz to open its Lobby!</span>
            )}
          </div>

          <div style={{ position: 'absolute', bottom: 10, left: 10, zIndex: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => setViewport((v) => ({ ...v, zoom: Math.min(2.2, +(v.zoom + 0.15).toFixed(2)) }))}><ZoomIn size={14} /></button>
            <span className="badge">{Math.round(viewport.zoom * 100)}%</span>
            <button className="btn btn-secondary btn-sm" onClick={() => setViewport((v) => ({ ...v, zoom: Math.max(0.4, +(v.zoom - 0.15).toFixed(2)) }))}><ZoomOut size={14} /></button>
            <button className="btn btn-secondary btn-sm" onClick={() => setViewport({ x: 40, y: 40, zoom: 1 })}><Maximize2 size={13} /></button>
          </div>

          <svg
            ref={svgRef} width="100%" height="100%"
            style={{ minHeight: 540, display: 'block', touchAction: 'none', cursor: tool === 'connect' ? 'crosshair' : 'grab' }}
            onPointerDown={(e) => { if (e.target === svgRef.current || e.target.dataset?.bg) dragRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: viewport.x, oy: viewport.y }; }}
            onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={onPointerUp}
            onWheel={(e) => { e.preventDefault(); setViewport((v) => ({ ...v, zoom: Math.max(0.4, Math.min(2.2, +(v.zoom * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(2))) })); }}
            onDoubleClick={(e) => { if (mode === 'edit' && canEdit && (e.target === svgRef.current || e.target.dataset?.bg)) { const pt = toWorld(e.clientX, e.clientY); addFloor(pt.x, pt.y); } }}
          >
            <defs>
              <pattern id="d-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke={themeStyle.grid} strokeWidth="1" /></pattern>
              <marker id="d-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3.5" orient="auto"><polygon points="0 0, 10 3.5, 0 7" fill={themeStyle.accent} /></marker>
            </defs>
            <rect data-bg="1" width="100%" height="100%" fill="url(#d-grid)" />
            <g transform={`translate(${viewport.x},${viewport.y}) scale(${viewport.zoom})`}>
              {edges.map((edge) => {
                const a = nodes.find((n) => n.id === edge.fromId);
                const b = nodes.find((n) => n.id === edge.toId);
                if (!a || !b) return null;
                const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                const ux = (b.x - a.x) / dist; const uy = (b.y - a.y) / dist;
                return (
                  <g key={edge.id} style={{ cursor: mode === 'edit' && canEdit ? 'pointer' : 'default' }} onClick={(e) => { e.stopPropagation(); if (mode === 'edit' && canEdit) toggleEdge(edge.fromId, edge.toId); }}>
                    <line x1={a.x + ux * a.radius} y1={a.y + uy * a.radius} x2={b.x - ux * (b.radius + 9)} y2={b.y - uy * (b.radius + 9)} stroke="transparent" strokeWidth={16} />
                    <line x1={a.x + ux * a.radius} y1={a.y + uy * a.radius} x2={b.x - ux * (b.radius + 9)} y2={b.y - uy * (b.radius + 9)} stroke={themeStyle.accent} strokeOpacity={0.78} strokeWidth={3} strokeDasharray="6 4" markerEnd="url(#d-arrow)" />
                  </g>
                );
              })}

              {nodes.map((node) => {
                const isSel = node.id === selectedId;
                const prog = node.progress || { isUnlocked: true, isCompleted: false };
                const qTitle = quizLookup.get(node.quizId)?.title || node.quizTitle || '';
                const stroke = node.id === connectFrom ? '#38bdf8' : prog.isCompleted ? '#10b981' : prog.isUnlocked ? themeStyle.accent : '#475569';
                return (
                  <g key={node.id} transform={`translate(${node.x},${node.y})`} onPointerDown={(e) => onNodeDown(e, node)} style={{ cursor: mode === 'play' ? 'pointer' : 'grab' }}>
                    <circle r={node.radius + (isSel ? 8 : 3)} fill="none" stroke={isSel ? '#fff' : stroke} strokeOpacity={isSel ? 0.65 : 0.3} strokeWidth={2} />
                    <circle r={node.radius} fill={prog.isCompleted ? 'rgba(16,185,129,0.22)' : prog.isUnlocked ? 'rgba(19,23,39,0.94)' : 'rgba(15,23,42,0.72)'} stroke={stroke} strokeWidth={3} />
                    <text y={-5} textAnchor="middle" fill="#fff" fontSize="13" fontWeight="700" fontFamily="Cinzel, serif">#{node.order}</text>
                    <text y={11} textAnchor="middle" fill={prog.isCompleted ? '#6ee7b7' : prog.isUnlocked ? '#fde68a' : '#94a3b8'} fontSize="10" fontWeight="600">
                      {prog.isCompleted ? 'CLEARED' : !prog.isUnlocked ? 'LOCKED' : qTitle ? 'READY' : 'EMPTY'}
                    </text>
                    <text y={node.radius + 18} textAnchor="middle" fill="#f4f6fb" fontSize="12" fontWeight="700">{node.label}</text>
                    {qTitle && <text y={node.radius + 33} textAnchor="middle" fill="#7dd3fc" fontSize="11">{qTitle.slice(0, 22)}</text>}
                    {mode === 'edit' && canEdit && isSel && (
                      <circle
                        cx={node.radius * 0.72} cy={node.radius * 0.72} r={8} fill="#f5b942" stroke="#07080e" strokeWidth={2} style={{ cursor: 'nwse-resize' }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const pt = toWorld(e.clientX, e.clientY);
                          dragRef.current = { kind: 'resize', id: node.id, cx: node.x, cy: node.y, d0: Math.hypot(pt.x - node.x, pt.y - node.y), r0: node.radius };
                        }}
                      />
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        <div className="arcane-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{selected ? selected.label : 'Inspector'}</h3>
            <button className="btn btn-secondary btn-sm" onClick={async () => {
              if (!(await confirm({ title: 'Reset Progress', message: 'Reset your floor completion status?', confirmText: 'Reset' }))) return;
              const res = await apiRequest(`/api/dungeons/${dungeon.id}/reset-progress`, { method: 'POST' });
              setDungeon((p) => ({ ...res.dungeon, role: p.role }));
            }}><RotateCcw size={13} /></button>
          </div>

          {selected && (
            <>
              <div className="arcane-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Status</span>
                  {selected.progress?.isCompleted ? <span className="badge badge-emerald"><CheckCircle2 size={12} /> Cleared</span> : selected.progress?.isUnlocked !== false ? <span className="badge badge-gold"><Unlock size={12} /> Unlocked</span> : <span className="badge badge-crimson"><Lock size={12} /> Locked</span>}
                </div>
                <button className="btn btn-cyan" style={{ width: '100%' }} onClick={() => openLobby(selected)}>
                  <Play size={15} /> {selected.quizId ? 'Open Floor Quiz Lobby' : 'Assign a Quiz First'}
                </button>
              </div>

              <div>
                <label className="label">Floor Name</label>
                <input className="input" disabled={!canEdit} value={selected.label} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, label: e.target.value } : n)) }), 'Renamed Floor')} />
              </div>

              <div>
                <label className="label">Assigned Saved Quiz</label>
                <select className="select" disabled={!canEdit} value={selected.quizId || ''} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, quizId: e.target.value } : n)) }), 'Assigned Quiz')}>
                  <option value="">— Select saved quiz —</option>
                  {quizzes.map((q) => <option key={q.id} value={q.id}>{q.title} ({q.questionCount} Qs)</option>)}
                </select>
                {quizzes.length === 0 && <button className="btn btn-secondary btn-sm" style={{ marginTop: 6, width: '100%' }} onClick={() => navigate('/quizzes')}><ScrollText size={13} /> Create Quiz</button>}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="label">Order #</label>
                  <input type="number" className="input" min={1} disabled={!canEdit} value={selected.order} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, order: +e.target.value || 1 } : n)) }))} />
                </div>
                <div>
                  <label className="label">Bonus Pts</label>
                  <input type="number" className="input" min={0} step={100} disabled={!canEdit} value={selected.rewardPoints} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, rewardPoints: +e.target.value || 0 } : n)) }))} />
                </div>
                <div>
                  <label className="label">Time (s)</label>
                  <input type="number" className="input" min={0} disabled={!canEdit} value={selected.timeLimitOverride || 0} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, timeLimitOverride: +e.target.value || 0 } : n)) }))} />
                </div>
                <div>
                  <label className="label">Min Pass %</label>
                  <input type="number" className="input" min={0} max={100} disabled={!canEdit} value={selected.passPercentage || 0} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, passPercentage: +e.target.value || 0 } : n)) }))} />
                </div>
              </div>

              <div>
                <label className="label">Radius ({selected.radius}px)</label>
                <input type="range" min={30} max={110} disabled={!canEdit} value={selected.radius} onChange={(e) => mutate((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === selected.id ? { ...n, radius: +e.target.value } : n)) }))} style={{ width: '100%', accentColor: 'var(--gold)' }} />
              </div>

              {canEdit && (
                <>
                  <select className="select" value={dungeon.theme} onChange={(e) => mutate({ theme: e.target.value }, 'Theme Changed')}>
                    {Object.keys(THEMES).map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                  <button className="btn btn-danger btn-sm" onClick={async () => {
                    if (!(await confirm({ title: 'Delete Floor', message: `Remove "${selected.label}"?`, confirmText: 'Delete' }))) return;
                    mutate((p) => ({ ...p, nodes: p.nodes.filter((n) => n.id !== selected.id), edges: p.edges.filter((e) => e.fromId !== selected.id && e.toId !== selected.id) }), 'Deleted Floor');
                    setSelectedId(null);
                  }}><Trash2 size={14} /> Delete Floor</button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {showShare && <ShareModal projectType="dungeon" projectId={dungeon.id} projectTitle={dungeon.name} liveMembers={liveMembers} onClose={() => setShowShare(false)} />}
      <style>{`@media (max-width: 980px) { .dungeon-workspace-grid { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
