import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Shield, Sparkles } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { resolveAssetUrl } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function InviteAcceptPage() {
  const { token } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/auth', { state: { from: `/invite/${token}` }, replace: true });
      return;
    }

    apiRequest(`/api/collab/invite/${token}`)
      .then((d) => setInvite(d.invite))
      .catch((err) => setError(err.message || 'Invitation link is invalid or revoked.'))
      .finally(() => setLoading(false));
  }, [token, user, navigate]);

  const handleAccept = async () => {
    setAccepting(true);
    try {
      const res = await apiRequest(`/api/collab/invite/${token}/accept`, { method: 'POST' });
      notify('Joined private project!', 'success');
      navigate(res.projectType === 'dungeon' ? `/dungeons/${res.projectId}` : `/quizzes/${res.projectId}`, {
        replace: true,
      });
    } catch (err) {
      notify(err.message || 'Could not accept invitation', 'error');
    } finally {
      setAccepting(false);
    }
  };

  if (loading) {
    return (
      <div className="arcane-panel" style={{ maxWidth: 520, margin: '50px auto', padding: 36, textAlign: 'center' }}>
        Verifying Private Invitation Seal...
      </div>
    );
  }

  if (error || !invite) {
    return (
      <div className="arcane-panel" style={{ maxWidth: 520, margin: '50px auto', padding: 36, textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 10px', color: '#fca5a5' }}>Invalid Invitation</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>{error}</p>
        <button className="btn btn-primary" onClick={() => navigate('/')}>
          Return to Citadel
        </button>
      </div>
    );
  }

  return (
    <div className="arcane-panel animate-fade-in" style={{ maxWidth: 540, margin: '40px auto', padding: 30, textAlign: 'center' }}>
      <span className="badge badge-violet" style={{ marginBottom: 12 }}>
        <Shield size={12} /> Private Project Invitation
      </span>
      <h1 style={{ margin: '0 0 8px', fontSize: '1.7rem' }}>{invite.projectTitle}</h1>
      <p style={{ color: 'var(--text-secondary)', margin: '0 0 22px' }}>
        You have been invited as an <strong style={{ color: 'var(--gold)' }}>{invite.role.toUpperCase()}</strong> on this{' '}
        {invite.projectType}.
      </p>

      <div
        className="arcane-card"
        style={{ padding: 14, display: 'inline-flex', alignItems: 'center', gap: 12, marginBottom: 24 }}
      >
        <img className="avatar-circle" src={resolveAssetUrl(invite.ownerAvatarUrl)} alt={invite.ownerNickname} />
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Invited by Owner</div>
          <div style={{ fontWeight: 700 }}>{invite.ownerNickname}</div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
        <button className="btn btn-secondary" onClick={() => navigate('/shared')}>
          Cancel
        </button>
        <button className="btn btn-primary btn-lg" onClick={handleAccept} disabled={accepting}>
          <CheckCircle2 size={18} /> {accepting ? 'Joining...' : 'Join & Open Project'}
        </button>
      </div>
    </div>
  );
}
