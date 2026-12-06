import React, { useMemo, useRef, useState } from 'react';
import { Check, Search, Sparkles, Upload } from 'lucide-react';
import { ANIME_AVATARS, AVATAR_CATEGORIES } from '../data/avatars.js';
import { resolveAssetUrl } from '../config.js';
import { uploadImage } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';

export default function AnimeAvatarSelector({
  selectedAvatarId,
  selectedAvatarUrl,
  onSelect,
  allowUpload = false,
  compact = false,
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const { notify } = useToast();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ANIME_AVATARS.filter((av) => {
      const matchesCat = category === 'All' || av.category === category;
      const matchesQuery =
        !q ||
        av.name.toLowerCase().includes(q) ||
        av.title.toLowerCase().includes(q) ||
        av.category.toLowerCase().includes(q) ||
        av.lore.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [search, category]);

  const activeAvatar = useMemo(() => {
    if (selectedAvatarId === 'custom' && selectedAvatarUrl) {
      return {
        id: 'custom',
        name: 'Custom Champion',
        title: 'Uploaded Portrait',
        category: 'Custom',
        accent: '#f5b942',
        url: selectedAvatarUrl,
        lore: 'Your personal uploaded anime portrait.',
      };
    }
    return ANIME_AVATARS.find((a) => a.id === selectedAvatarId) || ANIME_AVATARS[0];
  }, [selectedAvatarId, selectedAvatarUrl]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadImage(file);
      onSelect({ avatarId: 'custom', avatarUrl: res.url, name: 'Custom Champion' });
      notify('Custom portrait uploaded!', 'success');
    } catch (err) {
      notify(err.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Large Selected Hero Preview */}
      <div
        className="arcane-panel"
        style={{
          padding: compact ? 16 : 22,
          display: 'grid',
          gridTemplateColumns: compact ? '130px 1fr' : '190px 1fr',
          gap: 20,
          alignItems: 'center',
          borderColor: `${activeAvatar.accent}66`,
          background: `radial-gradient(circle at 18% 50%, ${activeAvatar.accent}22, rgba(13, 16, 28, 0.94) 65%)`,
        }}
      >
        <div
          className="portrait-frame"
          style={{
            border: `2px solid ${activeAvatar.accent}`,
            boxShadow: `0 0 32px ${activeAvatar.accent}44`,
          }}
        >
          <img src={resolveAssetUrl(activeAvatar.url)} alt={activeAvatar.name} />
        </div>

        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span className="badge badge-gold">
              <Sparkles size={12} /> Selected Champion
            </span>
            <span
              className="badge"
              style={{
                borderColor: `${activeAvatar.accent}66`,
                color: activeAvatar.accent,
                background: `${activeAvatar.accent}18`,
              }}
            >
              {activeAvatar.category}
            </span>
          </div>

          <h3 style={{ margin: '0 0 4px', fontSize: compact ? '1.35rem' : '1.75rem' }}>
            {activeAvatar.name}
          </h3>
          <div
            className="font-heading"
            style={{ color: activeAvatar.accent, fontWeight: 600, fontSize: '0.95rem', marginBottom: 10 }}
          >
            {activeAvatar.title}
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.55 }}>
            {activeAvatar.lore}
          </p>

          {allowUpload && (
            <div style={{ marginTop: 14 }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={handleUpload}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
              >
                <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload Custom Portrait'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Search & Category Filter */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ position: 'relative', flex: '1 1 230px', maxWidth: 340 }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Search character, class, or title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {AVATAR_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Large High-Resolution Portrait Grid */}
      {filtered.length === 0 ? (
        <div className="empty-state" style={{ padding: '32px 18px' }}>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            No anime champions matched "{search}". Try another filter.
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: compact
              ? 'repeat(auto-fill, minmax(145px, 1fr))'
              : 'repeat(auto-fill, minmax(188px, 1fr))',
            gap: 16,
          }}
        >
          {filtered.map((av) => {
            const isSelected = selectedAvatarId === av.id;
            return (
              <button
                key={av.id}
                type="button"
                className="portrait-card"
                onClick={() => onSelect({ avatarId: av.id, avatarUrl: av.url, name: av.name })}
                style={{
                  textAlign: 'left',
                  padding: 10,
                  borderRadius: 16,
                  cursor: 'pointer',
                  background: isSelected
                    ? `linear-gradient(170deg, ${av.accent}28, rgba(16, 20, 34, 0.96))`
                    : 'linear-gradient(170deg, rgba(22, 27, 46, 0.9), rgba(10, 12, 22, 0.95))',
                  border: isSelected ? `2px solid ${av.accent}` : '1px solid rgba(148, 163, 184, 0.18)',
                  boxShadow: isSelected ? `0 0 28px ${av.accent}44` : '0 10px 26px rgba(0, 0, 0, 0.45)',
                  transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                  position: 'relative',
                }}
              >
                <div className="portrait-frame" style={{ marginBottom: 10 }}>
                  <img src={resolveAssetUrl(av.url)} alt={av.name} loading="lazy" />
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(180deg, transparent 58%, rgba(7, 8, 14, 0.92) 100%)',
                      pointerEvents: 'none',
                    }}
                  />
                  <span
                    className="badge"
                    style={{
                      position: 'absolute',
                      top: 8,
                      left: 8,
                      background: 'rgba(7, 8, 14, 0.78)',
                      borderColor: `${av.accent}66`,
                      color: av.accent,
                      fontSize: '0.7rem',
                    }}
                  >
                    {av.category}
                  </span>
                  {isSelected && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        width: 26,
                        height: 26,
                        borderRadius: '999px',
                        background: av.accent,
                        color: '#07080e',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: `0 0 14px ${av.accent}`,
                      }}
                    >
                      <Check size={15} strokeWidth={3} />
                    </span>
                  )}
                </div>

                <div style={{ padding: '0 4px 2px' }}>
                  <div
                    className="font-display"
                    style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', marginBottom: 2 }}
                  >
                    {av.name}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {av.title}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
