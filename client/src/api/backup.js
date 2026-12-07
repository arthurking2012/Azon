import { API_BASE } from '../config.js';
import { apiRequest, getStoredToken } from './http.js';

export function readFileAsText(file) {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsText(file);
  });
}

export async function fetchRealmBackup() {
  return apiRequest('/api/backup/export');
}

export function getDirectBackupDownloadUrl() {
  const token = getStoredToken();
  return `${API_BASE}/api/backup/export?download=1&token=${encodeURIComponent(token)}`;
}

export async function downloadRealmBackup(nickname = 'azons') {
  const token = getStoredToken();
  const safeName = String(nickname || 'azons').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `azons-backup-${safeName}.json`;

  // Native server Content-Disposition download works reliably on Android, iOS & Desktop
  if (token) {
    const a = document.createElement('a');
    a.href = getDirectBackupDownloadUrl();
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 2000);
    return fetchRealmBackup();
  }

  const data = await fetchRealmBackup();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 15000);
  return data;
}

export async function restoreRealmBackupFromText(text, password = '') {
  let backup;
  try {
    backup = JSON.parse(String(text || '').trim());
  } catch {
    throw new Error('Invalid backup format. Please select a valid .json backup file.');
  }
  return apiRequest('/api/backup/import', {
    method: 'POST',
    body: { backup, password },
  });
}

export async function restoreRealmBackup(file, password = '') {
  const text = await readFileAsText(file);
  return restoreRealmBackupFromText(text, password);
}
