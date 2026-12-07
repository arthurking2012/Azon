import React, { useId, useState } from 'react';
import { Check, Copy, Download, Share2, Upload, X } from 'lucide-react';
import {
  fetchRealmBackup,
  getDirectBackupDownloadUrl,
  readFileAsText,
  restoreRealmBackupFromText,
} from '../api/backup.js';
import { useLang } from '../context/LangContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function BackupModal({ initialTab = 'restore', canSave = false, nickname = 'azons', onRestored, onClose }) {
  const { t } = useLang();
  const { notify } = useToast();
  const fileInputId = useId();

  const [tab, setTab] = useState(canSave ? initialTab : 'restore');
  const [pastedText, setPastedText] = useState('');
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeName = String(nickname || 'azons').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `azons-backup-${safeName}.json`;

  const handleCopyJson = async () => {
    setBusy(true);
    try {
      const data = await fetchRealmBackup();
      const json = JSON.stringify(data);
      await navigator.clipboard.writeText(json);
      setCopied(true);
      notify(t('backupCopied'), 'success');
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      notify(err.message || 'Could not copy backup text', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleNativeShare = async () => {
    setBusy(true);
    try {
      const data = await fetchRealmBackup();
      const file = new File([JSON.stringify(data, null, 2)], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'AZONS Backup', files: [file] });
        notify(t('backupSaved'), 'success');
      } else {
        window.location.href = getDirectBackupDownloadUrl();
      }
    } catch (err) {
      if (err?.name !== 'AbortError') notify(err.message || 'Share failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const runRestore = async (rawText) => {
    setBusy(true);
    try {
      const res = await restoreRealmBackupFromText(rawText, password);
      notify(t('backupLoaded'), 'success');
      onRestored?.(res);
      onClose();
    } catch (err) {
      if (err.status === 409) {
        setNeedsPassword(true);
        setPastedText(rawText);
      }
      notify(err.message || 'Restore failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      await runRestore(text);
    } catch (err) {
      notify(err.message || 'Could not read selected file', 'error');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: '1.3rem' }}>{t('backupTitle')}</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}><X size={16} /></button>
        </div>

        {canSave && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 18 }}>
            <button type="button" className={`btn ${tab === 'save' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('save')}>
              <Download size={15} /> {t('saveBackup')}
            </button>
            <button type="button" className={`btn ${tab === 'restore' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('restore')}>
              <Upload size={15} /> {t('loadBackup')}
            </button>
          </div>
        )}

        {tab === 'save' && canSave ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              {t('backupSaveHint')}
            </p>
            <a
              href={getDirectBackupDownloadUrl()}
              download={filename}
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              onClick={() => notify(t('backupSaved'), 'success')}
            >
              <Download size={18} /> {t('downloadFileBtn')}
            </a>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button type="button" className="btn btn-cyan" onClick={handleNativeShare} disabled={busy}>
                <Share2 size={16} /> {t('shareToPhone')}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleCopyJson} disabled={busy}>
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? t('backupCopied') : t('copyBackupText')}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              {t('backupRestoreHint')}
            </p>

            {/* Visually hidden input without restrictive accept attribute so Android/iOS pickers show .json files */}
            <input
              id={fileInputId}
              type="file"
              onChange={handleFileChange}
              style={{ position: 'fixed', left: '-9999px', width: 1, height: 1, opacity: 0 }}
            />
            <label htmlFor={fileInputId} className="btn btn-cyan btn-lg" style={{ width: '100%', cursor: 'pointer' }}>
              <Upload size={18} /> {t('chooseBackupFile')}
            </label>

            {needsPassword && (
              <div>
                <label className="label">{t('password')}</label>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('backupPasswordPlaceholder')}
                />
              </div>
            )}

            <div style={{ borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 12 }}>
              <label className="label">{t('orPasteBackup')}</label>
              <textarea
                className="textarea"
                rows={3}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder='{"format":"azons-backup-v1",...}'
              />
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 10 }}
                disabled={busy || !pastedText.trim()}
                onClick={() => runRestore(pastedText)}
              >
                <Upload size={16} /> {busy ? '...' : t('restorePastedBtn')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
