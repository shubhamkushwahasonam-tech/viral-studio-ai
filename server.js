require('dotenv').config();

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { google } = require('googleapis');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = express();
const upload = multer({ dest: path.join(__dirname, 'uploads') });
fs.mkdirSync(path.join(__dirname, 'uploads'), { recursive: true });

app.use(cors());
app.use(express.json({ limit: '2mb' }));

let youtubeTokens = null;

function oauthClient() {
  return new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET,
    process.env.YOUTUBE_REDIRECT_URI || 'http://localhost:8082/api/youtube/callback'
  );
}

app.get('/api/status', (_req, res) => {
  res.json({
    openRouter: Boolean(process.env.OPENROUTER_API_KEY),
    youtube: Boolean(process.env.YOUTUBE_CLIENT_ID && process.env.YOUTUBE_CLIENT_SECRET),
    youtubeConnected: Boolean(youtubeTokens),
    instagram: Boolean(process.env.META_ACCESS_TOKEN && process.env.IG_USER_ID),
  });
});

app.post('/api/generate', async (req, res) => {
  const { mood, topic } = req.body || {};
  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(503).json({ error: 'OPENROUTER_API_KEY is missing in .env' });
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:8081',
        'X-Title': 'Viral Studio',
      },
      body: JSON.stringify({
        model: 'openrouter/free',
        messages: [
          {
            role: 'system',
            content:
              'You create high-retention YouTube Shorts metadata. Return valid JSON only with keys title, description, tags. Title under 70 chars. Description 2-4 short paragraphs. Tags 8-12 relevant strings without #.',
          },
          {
            role: 'user',
            content: `Create a ${mood || 'viral'} video package for topic: ${topic || 'an original short video'}.`,
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenRouter returned ${response.status}`);
    }
    const data = await response.json();
    const text = data.choices?.[0]?.message?.content || '{}';
    const json = JSON.parse(text.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim());
    res.json({
      title: String(json.title || '').slice(0, 100),
      description: String(json.description || ''),
      tags: Array.isArray(json.tags) ? json.tags.slice(0, 12).map(String) : [],
    });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

app.post('/api/render', upload.single('video'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Video is required' });

  const mood = String(req.body.mood || 'viral');
  const filter = String(req.body.filter || 'cinematic');
  const input = req.file.path;
  const output = `${input}-render.mp4`;

  const filterMap = {
    cinematic: 'eq=contrast=1.12:brightness=0.01:saturation=1.12,vignette=PI/5',
    warm: 'eq=saturation=1.18:contrast=1.06:brightness=0.02,colorbalance=rs=.10:gs=.04',
    cool: 'eq=saturation=1.08:contrast=1.08,colorbalance=bs=.12:gs=.03',
    sad: 'eq=saturation=0.70:contrast=1.06:brightness=-0.04',
    punchy: 'eq=contrast=1.22:saturation=1.28:brightness=0.02',
  };
  const videoFilter = filterMap[filter] || filterMap.cinematic;
  const args = [
    '-y',
    '-i', input,
    '-vf', `${videoFilter},scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`,
    '-r', '30',
    '-an',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-movflags', '+faststart',
    output,
  ];

  const process = spawn('ffmpeg', args);
  let errors = '';
  process.stderr.on('data', chunk => { errors += chunk.toString(); });
  process.on('close', code => {
    fs.unlink(input, () => {});
    if (code !== 0) {
      fs.unlink(output, () => {});
      return res.status(500).json({ error: 'Render failed', details: errors.slice(-2000) });
    }
    res.download(output, `viral-${mood}.mp4`, () => {
      fs.unlink(output, () => {});
    });
  });
});

app.get('/api/youtube/auth', (_req, res) => {
  if (!process.env.YOUTUBE_CLIENT_ID || !process.env.YOUTUBE_CLIENT_SECRET) {
    return res.status(503).send('YOUTUBE_CLIENT_ID/YOUTUBE_CLIENT_SECRET missing');
  }
  const client = oauthClient();
  const url = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube',
    ],
  });
  res.redirect(url);
});

app.get('/api/youtube/callback', async (req, res) => {
  try {
    const client = oauthClient();
    const code = String(req.query.code || '');
    const { tokens } = await client.getToken(code);
    youtubeTokens = tokens;
    res.send('<h2>YouTube connected successfully.</h2><p>You can close this tab and return to Viral Studio.</p>');
  } catch (error) {
    res.status(500).send(`YouTube connection failed: ${error.message}`);
  }
});

app.post('/api/youtube/upload', upload.single('video'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Video is required' });
  if (!youtubeTokens) {
    fs.unlink(req.file.path, () => {});
    return res.status(401).json({ error: 'Connect YouTube first' });
  }

  try {
    const client = oauthClient();
    client.setCredentials(youtubeTokens);
    const youtube = google.youtube({ version: 'v3', auth: client });
    const response = await youtube.videos.insert({
      part: ['snippet', 'status'],
      requestBody: {
        snippet: {
          title: req.body.title,
          description: req.body.description,
          tags: req.body.tags ? JSON.parse(req.body.tags) : [],
          categoryId: '24',
        },
        status: {
          privacyStatus: req.body.privacyStatus || 'private',
          selfDeclaredMadeForKids: false,
        },
      },
      media: { body: fs.createReadStream(req.file.path) },
    });
    fs.unlink(req.file.path, () => {});
    res.json({ videoId: response.data.id, url: `https://youtube.com/watch?v=${response.data.id}` });
  } catch (error) {
    fs.unlink(req.file.path, () => {});
    res.status(502).json({ error: error.message });
  }
});

app.post('/api/instagram/upload', express.json(), async (req, res) => {
  const { videoUrl, caption } = req.body || {};
  if (!process.env.META_ACCESS_TOKEN || !process.env.IG_USER_ID) {
    return res.status(503).json({ error: 'META_ACCESS_TOKEN/IG_USER_ID missing' });
  }
  if (!videoUrl) return res.status(400).json({ error: 'A public video URL is required for Instagram Reels' });

  try {
    const base = 'https://graph.facebook.com/v22.0';
    const container = await fetch(`${base}/${process.env.IG_USER_ID}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'REELS',
        video_url: videoUrl,
        caption,
        access_token: process.env.META_ACCESS_TOKEN,
      }),
    });
    const containerData = await container.json();
    if (!containerData.id) throw new Error(containerData.error?.message || 'Instagram container creation failed');

    const publish = await fetch(`${base}/${process.env.IG_USER_ID}/media_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creation_id: containerData.id,
        access_token: process.env.META_ACCESS_TOKEN,
      }),
    });
    const publishData = await publish.json();
    if (!publishData.id) throw new Error(publishData.error?.message || 'Instagram publish failed');
    res.json({ mediaId: publishData.id });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

const port = Number(process.env.BACKEND_PORT || 8082);
app.listen(port, '0.0.0.0', () => {
  console.log(`Viral Studio backend listening on http://0.0.0.0:${port}`);
});
