import React, { useState } from 'react';
import { ImagePlus, Sparkles, Trash2, X } from 'lucide-react';
import { THEME_CONFIGS, type BlessingData, type TreeTheme } from '../types';
import { compressImageFile } from '../utils/api';

interface BlessingModalProps {
  initialData: BlessingData;
  onClose: () => void;
  onSaveAndShare: (data: BlessingData) => void;
  saving: boolean;
}

export const BlessingModal: React.FC<BlessingModalProps> = ({
  initialData,
  onClose,
  onSaveAndShare,
  saving,
}) => {
  const [sender, setSender] = useState(initialData.sender);
  const [recipient, setRecipient] = useState(initialData.recipient);
  const [message, setMessage] = useState(initialData.message);
  const [theme, setTheme] = useState<TreeTheme>(initialData.theme);
  const [photos, setPhotos] = useState<string[]>(initialData.photos);
  const [photoCaptions, setPhotoCaptions] = useState<string[]>(
    initialData.photos.map((_, i) => initialData.photoCaptions?.[i] || '')
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const MAX_PHOTOS = 8;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const remaining = MAX_PHOTOS - photos.length;
      const selected = Array.from(files).slice(0, remaining);
      const compressed = await Promise.all(selected.map((f) => compressImageFile(f, 560, 0.72)));
      setPhotos((prev) => [...prev, ...compressed].slice(0, MAX_PHOTOS));
      setPhotoCaptions((prev) => [
        ...prev,
        ...selected.map(() => ''),
      ].slice(0, MAX_PHOTOS));
    } catch {
      setError('部分图片处理失败，请重试');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((p) => p.filter((_, i) => i !== idx));
    setPhotoCaptions((c) => c.filter((_, i) => i !== idx));
  };

  const handleCaptionChange = (idx: number, val: string) => {
    setPhotoCaptions((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setError('请写下一句温暖的圣诞祝福语吧');
      return;
    }
    onSaveAndShare({
      sender: sender.trim() || '神秘圣诞老人',
      recipient: recipient.trim() || '亲爱的你',
      message: message.trim(),
      photos,
      photoCaptions: photos.map((_, i) => (photoCaptions[i] || '').trim()),
      theme,
    });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(3, 5, 12, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 460,
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: 22,
          padding: '22px 20px',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            background: 'rgba(255,255,255,0.08)',
            border: 'none',
            borderRadius: 999,
            width: 32,
            height: 32,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#f8f5ee',
            cursor: 'pointer',
          }}
        >
          <X size={17} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <Sparkles size={19} color="#f5d076" />
          <h2 style={{ fontSize: 19, fontWeight: 700, color: '#f5d076' }}>
            定制你的星愿圣诞树
          </h2>
        </div>
        <p style={{ fontSize: 12.5, color: 'rgba(248,245,238,0.68)', marginBottom: 18 }}>
          写下祝福并挂上专属照片，一键生成二维码分享给好友
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
              <span style={{ color: 'rgba(248,245,238,0.8)' }}>送给谁（收件人）</span>
              <input
                type="text"
                maxLength={24}
                placeholder="例如：最好的朋友"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
              <span style={{ color: 'rgba(248,245,238,0.8)' }}>祝福人（你的署名）</span>
              <input
                type="text"
                maxLength={24}
                placeholder="例如：你的圣诞老人"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                style={inputStyle}
              />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'rgba(248,245,238,0.8)' }}>圣诞祝福语</span>
            <textarea
              rows={3}
              maxLength={180}
              placeholder="愿这个冬天的每片雪花，都带着星光与温暖落在你肩上…"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              style={{ ...inputStyle, resize: 'vertical', minHeight: 82, lineHeight: 1.5 }}
            />
          </label>

          {/* 树体主题色 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ color: 'rgba(248,245,238,0.8)' }}>圣诞树光效主题</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {(Object.keys(THEME_CONFIGS) as TreeTheme[]).map((key) => {
                const cfg = THEME_CONFIGS[key];
                const active = theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTheme(key)}
                    className={active ? 'ghost-btn active' : 'ghost-btn'}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 10,
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: cfg.primary,
                        boxShadow: `0 0 8px ${cfg.primary}`,
                      }}
                    />
                    {cfg.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 照片挂饰上传（支持最多 8 张 + 专属手写配文） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'rgba(248,245,238,0.8)' }}>
                挂在树上的拍立得照片与配文（最多 8 张）
              </span>
              <span style={{ color: 'rgba(245,208,118,0.85)', fontSize: 11 }}>
                {photos.length}/{MAX_PHOTOS}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {photos.map((src, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: 6,
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(245,208,118,0.28)',
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      width: 48,
                      height: 48,
                      flexShrink: 0,
                      borderRadius: 8,
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={src}
                      alt={`photo-${idx}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      style={{
                        position: 'absolute',
                        top: 2,
                        right: 2,
                        background: 'rgba(0,0,0,0.72)',
                        border: 'none',
                        borderRadius: 999,
                        width: 18,
                        height: 18,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fca5a5',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={20}
                    placeholder={`照片 #${idx + 1} 配文…`}
                    value={photoCaptions[idx] || ''}
                    onChange={(e) => handleCaptionChange(idx, e.target.value)}
                    style={{
                      ...inputStyle,
                      padding: '6px 8px',
                      fontSize: 12,
                    }}
                  />
                </div>
              ))}

              {photos.length < MAX_PHOTOS && (
                <label
                  style={{
                    minHeight: 62,
                    borderRadius: 12,
                    border: '1px dashed rgba(245,208,118,0.45)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                    color: '#f5d076',
                    fontSize: 12,
                    background: 'rgba(245,208,118,0.06)',
                  }}
                >
                  <ImagePlus size={17} />
                  <span>{uploading ? '处理中…' : '添加拍立得照片'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePhotoSelect}
                    style={{ display: 'none' }}
                    disabled={uploading}
                  />
                </label>
              )}
            </div>
          </div>

          {error && (
            <div style={{ fontSize: 12, color: '#fca5a5', textAlign: 'center' }}>{error}</div>
          )}

          <button
            type="submit"
            disabled={saving || uploading}
            className="gold-btn"
            style={{
              marginTop: 4,
              padding: '12px 16px',
              borderRadius: 12,
              fontSize: 14.5,
              cursor: saving ? 'wait' : 'pointer',
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? '正在点亮并生成分享二维码…' : '保存并一键生成分享二维码 ✨'}
          </button>
        </form>
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid rgba(255, 255, 255, 0.14)',
  background: 'rgba(5, 8, 20, 0.65)',
  color: '#f8f5ee',
  fontSize: 13.5,
  outline: 'none',
  fontFamily: 'inherit',
};
