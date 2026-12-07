import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const TMP_FILE = path.join('/tmp', 'christmas-trees.json');

async function kvGet(id) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const resp = await fetch(`${url}/get/tree:${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.ok) {
      const json = await resp.json();
      if (json.result) return JSON.parse(json.result);
    }
    return null;
  }

  try {
    if (!fs.existsSync(TMP_FILE)) return null;
    const db = JSON.parse(fs.readFileSync(TMP_FILE, 'utf-8'));
    return db[id] || null;
  } catch {
    return null;
  }
}

async function kvSet(id, payload) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    await fetch(`${url}/set/tree:${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(JSON.stringify(payload)),
    });
    return;
  }

  let db = {};
  try {
    if (fs.existsSync(TMP_FILE)) {
      db = JSON.parse(fs.readFileSync(TMP_FILE, 'utf-8'));
    }
  } catch {
    db = {};
  }
  db[id] = payload;
  fs.writeFileSync(TMP_FILE, JSON.stringify(db), 'utf-8');
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    const { sender, recipient, message, photos, photoCaptions, theme } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: '祝福语不能为空' });
    }
    const id = crypto.randomBytes(4).toString('hex');
    const payload = {
      id,
      sender: String(sender || '神秘圣诞老人').slice(0, 32),
      recipient: String(recipient || '亲爱的你').slice(0, 32),
      message: String(message).slice(0, 300),
      photos: Array.isArray(photos) ? photos.slice(0, 8) : [],
      photoCaptions: Array.isArray(photoCaptions)
        ? photoCaptions.slice(0, 8).map((c) => String(c || '').slice(0, 28))
        : [],
      theme: ['emerald', 'gold', 'pink', 'frost'].includes(theme) ? theme : 'emerald',
      createdAt: Date.now(),
    };
    await kvSet(id, payload);
    return res.status(200).json({ id });
  }

  if (req.method === 'GET') {
    const id = String(req.query?.id || '');
    if (!id) {
      return res.status(400).json({ error: '缺少 id 参数' });
    }
    const item = await kvGet(id);
    if (!item) {
      return res.status(404).json({ error: '未找到对应的圣诞树' });
    }
    return res.status(200).json(item);
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
