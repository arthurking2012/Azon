import { apiRequest } from './http.js';

export async function downloadRealmBackup(nickname = 'azons') {
  const data = await apiRequest('/api/backup/export');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = String(nickname || 'azons').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.href = url;
  a.download = `azons-backup-${safeName}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return data;
}

export async function restoreRealmBackup(file, password = '') {
  const text = await file.text();
  const backup = JSON.parse(text);
  return apiRequest('/api/backup/import', {
    method: 'POST',
    body: { backup, password },
  });
}
