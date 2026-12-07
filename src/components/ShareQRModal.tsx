import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, X } from 'lucide-react';
import type { BlessingData } from '../types';

interface ShareQRModalProps {
  shareUrl: string;
  blessing: BlessingData;
  treeSnapshot?: string;
  onClose: () => void;
}

export const ShareQRModal: React.FC<ShareQRModalProps> = ({
  shareUrl,
  blessing,
  treeSnapshot,
  onClose,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#111827',
        light: '#fffdf7',
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  // 生成含实景 3D 圣诞树画面的精美贺卡二维码海报下载
  const handleDownloadPoster = () => {
    if (!qrDataUrl) return;
    const canvas = document.createElement('canvas');
    const hasSnap = Boolean(treeSnapshot);
    canvas.width = 760;
    canvas.height = hasSnap ? 1240 : 980;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawRestAndSave = () => {
      const yOffset = hasSnap ? 390 : 0;

      ctx.fillStyle = '#f5d076';
      ctx.font = 'bold 34px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText('★ 致 ' + blessing.recipient + ' ★', 380, 112 + yOffset);

      ctx.fillStyle = 'rgba(248,245,238,0.75)';
      ctx.font = '21px "Noto Serif SC", serif';
      ctx.fillText('为你点亮了一棵会听懂手势的 3D 圣诞树', 380, 158 + yOffset);

      // 祝福语自动换行
      ctx.fillStyle = '#f8f5ee';
      ctx.font = '24px "Noto Serif SC", serif';
      const text = `“${blessing.message}”`;
      const lines: string[] = [];
      let current = '';
      for (const ch of text) {
        if (ctx.measureText(current + ch).width > 590) {
          lines.push(current);
          current = ch;
        } else {
          current += ch;
        }
      }
      if (current) lines.push(current);

      lines.slice(0, 4).forEach((line, i) => {
        ctx.fillText(line, 380, 224 + yOffset + i * 38);
      });

      const qrImg = new Image();
      qrImg.onload = () => {
        const qrTop = 415 + yOffset;
        ctx.fillStyle = '#fffdf7';
        ctx.beginPath();
        ctx.roundRect(225, qrTop, 310, 310, 20);
        ctx.fill();
        ctx.drawImage(qrImg, 240, qrTop + 15, 280, 280);

        ctx.fillStyle = '#f5d076';
        ctx.font = '22px "Noto Serif SC", serif';
        ctx.fillText(`来自：${blessing.sender}`, 380, qrTop + 365);

        ctx.fillStyle = 'rgba(248,245,238,0.55)';
        ctx.font = '18px "Noto Serif SC", serif';
        ctx.fillText('扫码开启 3D 立体圣诞树 · 手势隔空互动', 380, qrTop + 408);

        const link = document.createElement('a');
        link.download = `圣诞树海报-${blessing.recipient}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
      };
      qrImg.src = qrDataUrl;
    };

    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#091624');
    grad.addColorStop(1, '#03060d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 金色双线外框
    ctx.strokeStyle = 'rgba(245, 208, 118, 0.52)';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

    if (treeSnapshot) {
      const snapImg = new Image();
      snapImg.onload = () => {
        const boxX = 68;
        const boxY = 62;
        const boxW = 624;
        const boxH = 380;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 20);
        ctx.clip();
        const scale = Math.max(boxW / snapImg.width, boxH / snapImg.height);
        const dw = snapImg.width * scale;
        const dh = snapImg.height * scale;
        ctx.drawImage(snapImg, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
        ctx.restore();

        ctx.strokeStyle = 'rgba(245, 208, 118, 0.65)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 20);
        ctx.stroke();

        drawRestAndSave();
      };
      snapImg.onerror = drawRestAndSave;
      snapImg.src = treeSnapshot;
    } else {
      drawRestAndSave();
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 55,
        background: 'rgba(3, 5, 12, 0.76)',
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
          maxWidth: 380,
          borderRadius: 22,
          padding: '24px 20px',
          position: 'relative',
          textAlign: 'center',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            position: 'absolute',
            top: 14,
            right: 14,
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

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#f5d076', marginBottom: 6 }}>
          <QrCode size={18} />
          <span style={{ fontSize: 17, fontWeight: 700 }}>专属圣诞树已点亮</span>
        </div>
        <p style={{ fontSize: 12.5, color: 'rgba(248,245,238,0.7)', marginBottom: 16 }}>
          好友扫码即可在手机或电脑查看祝福与手势互动
        </p>

        <div
          style={{
            display: 'inline-block',
            padding: 12,
            borderRadius: 18,
            background: '#fffdf7',
            boxShadow: '0 10px 30px rgba(245, 208, 118, 0.22)',
            marginBottom: 14,
          }}
        >
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="圣诞树分享二维码" style={{ width: 200, height: 200, display: 'block' }} />
          ) : (
            <div style={{ width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#333' }}>
              生成中…
            </div>
          )}
        </div>

        <div
          style={{
            fontSize: 12,
            color: 'rgba(248,245,238,0.78)',
            background: 'rgba(255,255,255,0.05)',
            borderRadius: 10,
            padding: '8px 10px',
            marginBottom: 14,
            wordBreak: 'break-all',
            maxHeight: 54,
            overflow: 'hidden',
          }}
        >
          {shareUrl}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button
            type="button"
            className="ghost-btn"
            onClick={handleCopy}
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {copied ? <Check size={15} color="#34d399" /> : <Copy size={15} />}
            <span>{copied ? '已复制链接' : '复制链接'}</span>
          </button>

          <button
            type="button"
            className="gold-btn"
            onClick={handleDownloadPoster}
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <Download size={15} />
            <span>保存贺卡图</span>
          </button>
        </div>
      </div>
    </div>
  );
};
