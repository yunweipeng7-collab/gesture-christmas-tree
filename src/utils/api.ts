import LZString from 'lz-string';
import type { BlessingData } from '../types';

/**
 * 将用户上传的图片压缩为较小尺寸的 WebP/JPEG DataURL，兼顾清晰度与网络传输速度
 */
export async function compressImageFile(
  file: File,
  maxWidth = 640,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析图片失败'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('无法创建画布'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 将纯文本祝福压缩编码进 URL Hash（无后端或兜底时永久有效）
 */
export function encodeBlessingToHash(data: BlessingData): string {
  const payload = {
    s: data.sender,
    r: data.recipient,
    m: data.message,
    t: data.theme,
  };
  return LZString.compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeBlessingFromHash(hashValue: string): BlessingData | null {
  try {
    const raw = LZString.decompressFromEncodedURIComponent(hashValue);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      s?: string;
      r?: string;
      m?: string;
      t?: BlessingData['theme'];
    };
    return {
      sender: parsed.s || '神秘圣诞老人',
      recipient: parsed.r || '亲爱的朋友',
      message: parsed.m || '愿星光与温暖常伴你左右，圣诞快乐！',
      photos: [],
      theme: parsed.t || 'gold',
    };
  } catch {
    return null;
  }
}

/**
 * 保存圣诞树祝福到后端，返回可直接分享的完整 URL
 */
export async function saveBlessingAndGetShareUrl(
  data: BlessingData
): Promise<{ shareUrl: string; id?: string; mode: 'api' | 'hash' }> {
  const origin = window.location.origin;

  try {
    const res = await fetch('/api/trees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    if (res.ok) {
      const json = (await res.json()) as { id?: string };
      if (json.id) {
        // 如果没有照片，同时附带 hash 作为双重保险（即使无状态实例冷启动也能还原文字）
        const hashPart =
          data.photos.length === 0 ? `#d=${encodeBlessingToHash(data)}` : '';
        return {
          shareUrl: `${origin}/?id=${encodeURIComponent(json.id)}${hashPart}`,
          id: json.id,
          mode: 'api',
        };
      }
    }
  } catch {
    // 网络或本地无后端时自动降级为 URL Hash
  }

  const encoded = encodeBlessingToHash(data);
  return {
    shareUrl: `${origin}/#d=${encoded}`,
    mode: 'hash',
  };
}

/**
 * 根据 URL 参数 ?id= 或 #d= 加载圣诞树祝福
 */
export async function loadBlessingFromUrl(): Promise<BlessingData | null> {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  const hash = window.location.hash;
  const hashData = hash.startsWith('#d=')
    ? decodeBlessingFromHash(hash.slice(3))
    : null;

  if (id) {
    try {
      const res = await fetch(`/api/trees?id=${encodeURIComponent(id)}`);
      if (res.ok) {
        const json = (await res.json()) as BlessingData;
        if (json && json.message) {
          return json;
        }
      }
    } catch {
      // 忽略网络错误，尝试 hash 兜底
    }
  }

  return hashData;
}
