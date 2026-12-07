import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const dbFile = path.join(dataDir, 'trees.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(dbFile)) {
  fs.writeFileSync(dbFile, '{}', 'utf-8');
}

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(dbFile, 'utf-8'));
  } catch {
    return {};
  }
}

function writeDb(data) {
  fs.writeFileSync(dbFile, JSON.stringify(data), 'utf-8');
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '12mb' }));

app.post('/api/trees', (req, res) => {
  const { sender, recipient, message, photos, photoCaptions, theme } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: '祝福语不能为空' });
  }

  const id = crypto.randomBytes(4).toString('hex');
  const db = readDb();
  db[id] = {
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
  writeDb(db);
  return res.json({ id });
});

app.get('/api/trees', (req, res) => {
  const id = String(req.query.id || '');
  if (!id) {
    return res.status(400).json({ error: '缺少 id 参数' });
  }
  const db = readDb();
  const item = db[id];
  if (!item) {
    return res.status(404).json({ error: '未找到对应的圣诞树' });
  }
  return res.json(item);
});

const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Christmas Tree server listening on http://localhost:${PORT}`);
});
