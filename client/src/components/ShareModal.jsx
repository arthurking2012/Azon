import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { resolveAssetUrl } from '../config.js';
import { useToast } from '../context/ToastContext.jsx';

export default function ShareModal({ projectType, projectId, projectTitle, liveMembers = [], onClose }) {
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState('viewer');
  const [owner, setOwner] = useState(null);
  const [collaborators, setCollaborators] = useState([]);
  const [invites, setInvites] = useState([]);
  const [inviteRole, setInviteRole] = useState('editor');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const { notify, confirm } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/api/collab/${projectType}/${projectId}`);
      setRole(data.role);
      setOwner(data.owner);
      setCollaborators(data.collaborators || []);
      setInvites(data.invites || []);
    } catch (err) {
      notify(err.message || 'Failed to load sharing details', 'error');
    } finally {
      setLoading(false);
    }
  }, [projectType, projectId, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const buildInviteUrl = (token) => {
    const baseUrl = window.location.href.split('#')[0];
    return `${baseUrl}#/invite/${token}`;
  };

  const handleCreateInvite = async () => {
    setCreating(true);
    try {
      const data = await apiRequest(`/api/collab/${projectType}/${projectId}/invite`, {
        method: 'POST',
        body: { role: inviteRole },
      });
      setInvites((prev) => [data.invite, ...prev]);
      const url = buildInviteUrl(data.invite.token);
      await navigator.clipboard?.writeText(url).catch(() => {});
      setCopiedId(data.invite.id);
      notify('Private invitation link created & copied!', 'success');
    } catch (err) {
      notify(err.message || 'Could not create invite', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (invite) => {
    const url = buildInviteUrl(invite.token);
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(invite.id);
    notify('Invitation link copied to clipboard', 'success');
    setTimeout(() => setCopiedId(''), 2200);
  };

  const handleRevoke = async (inviteId) => {
    try {
      await apiRequest(`/api/collab/${projectType}/${projectId}/revoke/${inviteId}`, {
        method: 'POST',
      });
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      notify('Invitation link revoked', 'info');
    } catch (err) {
      notify(err.message || 'Failed to revoke link', 'error');
    }
  };

  const handleRoleChange = async (memberUserId, newRole) => {
    try {
      const data = await apiRequest(`/api/collab/${projectType}/${projectId}/member/${memberUserId}`, {
        method: 'PATCH',
        body: { role: newRole },
      });
      setCollaborators(data.collaborators || []);
      notify('Collaborator permissions updated', 'success');
    } catch (err) {
      notify(err.message || 'Failed to update role', 'error');
    }
  };

  const handleRemoveMember = async (member) => {
    const ok = await confirm({
      title: 'Remove Collaborator',
      message: `Remove ${member.nickname} from "${projectTitle}"? They will immediately lose private access.`,
      confirmText: 'Remove',
    });
    if (!ok) return;
    try {
      const data = await apiRequest(`/api/collab/${projectType}/${projectId}/member/${member.userId}`, {
        method: 'DELETE',
      });
      setCollaborators(data.collaborators || []);
      notify(`${member.nickname} removed`, 'info');
    } catch (err) {
      notify(err.message || 'Failed to remove collaborator', 'error');
    }
  };

  const isOwner = role === 'owner';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 18 }}>
          <div>
            <span className="badge badge-violet" style={{ marginBottom: 6 }}>
              <Shield size={12} /> Private Collaboration
            </span>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Share "{projectTitle}"</h2>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
            Loading access permissions...
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {isOwner && (
              <div className="arcane-card" style={{ padding: 16 }}>
                <div style={{ fontWeight: 600, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <UserPlus size={16} color="var(--gold)" /> Generate Private Invitation Link
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <select
                    className="select"
                    style={{ width: 'auto', minWidth: 160 }}
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                  >
                    <option value="editor">Can Edit (Editor)</option>
                    <option value="viewer">View Only (Viewer)</option>
                  </select>
                  <button className="btn btn-primary" onClick={handleCreateInvite} disabled={creating}>
                    <Link2 size={16} /> {creating ? 'Generating...' : 'Create & Copy Invite Link'}
                  </button>
                </div>

                {invites.length > 0 && (
                  <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      Active Invitation Links
                    </div>
                    {invites.map((inv) => (
                      <div
                        key={inv.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '8px 10px',
                          background: 'rgba(7, 8, 14, 0.7)',
                          borderRadius: 10,
                          border: '1px solid rgba(148,163,184,0.16)',
                        }}
                      >
                        <span className={`badge ${inv.role === 'editor' ? 'badge-gold' : 'badge-cyan'}`}>
                          {inv.role}
                        </span>
                        <input
                          readOnly
                          className="input"
                          style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          value={buildInviteUrl(inv.token)}
                          onFocus={(e) => e.target.select()}
                        />
                        <button className="btn btn-secondary btn-sm" onClick={() => handleCopy(inv)}>
                          {copiedId === inv.id ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          title="Revoke invite link"
                          onClick={() => handleRevoke(inv.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Members List */}
            <div>
              <div style={{ fontWeight: 600, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={16} color="var(--cyan)" /> Authorized Members ({1 + collaborators.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {owner && (
                  <div
                    className="arcane-card"
                    style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12 }}
                  >
                    <img className="avatar-circle" src={resolveAssetUrl(owner.avatarUrl)} alt={owner.nickname} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>{owner.nickname}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Project Creator</div>
                    </div>
                    <span className="badge badge-gold">Owner</span>
                  </div>
                )}

                {collaborators.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '10px 4px' }}>
                    No collaborators added yet. Create a private invitation link above to collaborate in real time.
                  </div>
                ) : (
                  collaborators.map((m) => {
                    const live = liveMembers.find((lm) => lm.userId === m.userId);
                    return (
                      <div
                        key={m.userId}
                        className="arcane-card"
                        style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
                      >
                        <img className="avatar-circle" src={resolveAssetUrl(m.avatarUrl)} alt={m.nickname} />
                        <div style={{ flex: 1, minWidth: 140 }}>
                          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                            {m.nickname}
                            {live && <span className="badge badge-emerald">{live.activity || 'Online'}</span>}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            Added {new Date(m.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        {isOwner ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <select
                              className="select"
                              style={{ width: 'auto', padding: '6px 10px', fontSize: '0.82rem' }}
                              value={m.role}
                              onChange={(e) => handleRoleChange(m.userId, e.target.value)}
                            >
                              <option value="editor">Editor</option>
                              <option value="viewer">Viewer</option>
                            </select>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleRemoveMember(m)}
                              title="Remove collaborator"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ) : (
                          <span className="badge">{m.role}</span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
