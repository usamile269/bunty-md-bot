'use strict';
/* ALI KING MD — .play/.video FAST direct:
   1) local yt-dlp agar server par available ho (YT_DLP_PATH / ./bin/yt-dlp /
      PATH) — sirf direct media URL nikalta hai (-g), download nahi karta.
   2) warna race: Asitha + SaveTube + apiziaul, pehla valid URL jeeta.
   Media WhatsApp ko BY URL ({url}) jata hai — server par double-download
   nahi, is liye fast. Video 360p cap. Keys sirf env se. */
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { createDecipheriv } = require('crypto');
const { withFooter } = require('./footer');

const ASITHA_BASE = 'https://back.asitha.top/api';
const TIMEOUT_MS = 20000;
const APIZIAUL_TIMEOUT_MS = 35000;
const YT_URL_RE = /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[\w\-?=&%/.]+/i;
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/133 Mobile Safari/537.36';

function extractText(msg) {
  const m = (msg && msg.message) || {};
  const inner = (m.ephemeralMessage && m.ephemeralMessage.message)
    || (m.viewOnceMessage && m.viewOnceMessage.message)
    || (m.viewOnceMessageV2 && m.viewOnceMessageV2.message) || m;
  return String(inner.conversation
    || (inner.extendedTextMessage && inner.extendedTextMessage.text)
    || (inner.imageMessage && inner.imageMessage.caption)
    || (inner.videoMessage && inner.videoMessage.caption) || '').trim();
}

async function resolveQuery(query) {
  const url = (String(query).match(YT_URL_RE) || [])[0];
  if (url) return { url, title: 'YouTube', timestamp: '' };
  try {
    const yts = require('yt-search');
    const r = await Promise.race([yts(query),
      new Promise((_, rej) => setTimeout(() => rej(new Error('yt-search timeout')), 10000))]);
    const v = r && r.videos && r.videos[0];
    if (v) return { url: v.url, title: v.title || query, timestamp: v.timestamp || '', thumbnail: v.thumbnail || '' };
  } catch (e) { console.error('[DL] yt-search fail:', e.message, '— direct query providers try'); }
  // Search fail/nahi mila: phir bhi providers ko query de do (apiziaul naam se dhundta hai)
  return { url: 'https://youtube.com/results?search_query=' + encodeURIComponent(query), title: query, timestamp: '' };
}

function pickUrl(data) {
  const u = (data && data.downloadData && data.downloadData.url)
    || (data && data.result && (data.result.downloadUrl || data.result.url))
    || (data && data.downloadUrl) || (data && data.url);
  return u && /^https?:\/\//i.test(u) ? u : null;
}

/* fo=2 audio MP3, fo=1 video MP4 qu=360 */
async function asithaMediaUrl(videoUrl, fo) {
  const key = process.env.ASITHA_API_KEY || '';
  if (!key) { const e = new Error('ASITHA_API_KEY not set'); e.code = 'ASITHA_KEY_MISSING'; throw e; }
  const { data } = await axios.get(`${ASITHA_BASE}/ytapi`, {
    timeout: TIMEOUT_MS,
    headers: { Authorization: `Bearer ${key}` },
    params: { url: videoUrl, fo, qu: 360 },
  });
  const mediaUrl = pickUrl(data);
  if (!mediaUrl) throw new Error((data && data.message) || 'Asitha: no download link');
  return mediaUrl;
}

/* SaveTube direct (same route as Ahmad MD): random CDN -> info -> download.
   audio quality 128, video quality 360. */
async function savetubeOnce(videoUrl, isAudio) {
  const headers = { 'User-Agent': UA, Referer: 'https://save-tube.com/', 'Content-Type': 'application/json' };
  const cdn = (await axios.get('https://media.savetube.vip/api/random-cdn', { timeout: TIMEOUT_MS })).data.cdn;
  if (!cdn) throw new Error('SaveTube: no cdn');
  const infoResp = (await axios.post('https://' + cdn + '/v2/info', { url: videoUrl }, { headers, timeout: TIMEOUT_MS })).data;
  const raw = Buffer.from(infoResp.data, 'base64');
  const dec = createDecipheriv('aes-128-cbc', Buffer.from('C5D58EF67A7584E4A29F6C35BBC4EB12', 'hex'), raw.slice(0, 16));
  const info = JSON.parse(Buffer.concat([dec.update(raw.slice(16)), dec.final()]).toString());
  const dl = (await axios.post('https://' + cdn + '/download',
    { downloadType: isAudio ? 'audio' : 'video', quality: isAudio ? '128' : '360', key: info.key },
    { headers, timeout: TIMEOUT_MS })).data;
  const mediaUrl = dl && dl.data && dl.data.downloadUrl;
  if (!mediaUrl) throw new Error('SaveTube: no url');
  return mediaUrl;
}

async function savetubeUrl(videoUrl, isAudio) {
  let last;
  for (let i = 0; i < 2; i++) {
    try { return await savetubeOnce(videoUrl, isAudio); }
    catch (e) { last = e; console.error('[DL] savetube try', i + 1, 'fail:', e.message); }
  }
  throw last;
}

/* apiziaul public API (no key): ytplaymp3 / ytplaymp4 by query. */
async function apiziaulUrl(query, isAudio) {
  const { data } = await axios.get(
    `https://apiziaul.vercel.app/api/downloader/${isAudio ? 'ytplaymp3' : 'ytplaymp4'}`,
    { timeout: APIZIAUL_TIMEOUT_MS, params: { query } });
  const mediaUrl = pickUrl(data);
  if (!mediaUrl) throw new Error('apiziaul: no link');
  return mediaUrl;
}

/* Provider URL asal media hai ya dead/html page — 1 byte range check.
   Yahi 'bad song / cannot play' ki wajah thi: dead URL WhatsApp ko jata tha. */
async function validateMediaUrl(url, isAudio) {
  try {
    const r = await axios.get(url, { timeout: 8000, responseType: 'stream', maxRedirects: 5,
      headers: { Range: 'bytes=0-0', 'User-Agent': UA }, validateStatus: s => s < 400 });
    const ct = String((r.headers && r.headers['content-type']) || '').toLowerCase();
    if (r.data && r.data.destroy) r.data.destroy();
    if (/text\/html|application\/json/.test(ct)) return false;
    return true;
  } catch (e) { return false; }
}

/* ---- local yt-dlp (direct, sab se fast) ---- */
let ytDlpCache; // undefined = unchecked, null = nahi mila, string = path
function findYtDlp() {
  if (ytDlpCache !== undefined) return ytDlpCache;
  const candidates = [
    process.env.YT_DLP_PATH, process.env.YTDLP_PATH,
    path.join(__dirname, '..', 'bin', 'yt-dlp'),
    path.join(__dirname, '..', 'bin', 'yt-dlp.exe'),
  ].filter(Boolean);
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, 'yt-dlp'), path.join(dir, 'youtube-dl'));
  }
  for (const c of candidates) {
    try { fs.accessSync(c, fs.constants.X_OK); ytDlpCache = c; return c; } catch (e) {}
  }
  ytDlpCache = null;
  return null;
}
function ytDlpUrl(videoUrl, isAudio) {
  const bin = findYtDlp();
  if (!bin) { const e = new Error('yt-dlp not available'); e.code = 'YTDLP_MISSING'; return Promise.reject(e); }
  const format = isAudio
    ? 'bestaudio[ext=m4a]/bestaudio/best'
    : 'best[height<=360][ext=mp4]/best[height<=360]/best[ext=mp4]/best';
  return new Promise((resolve, reject) => {
    execFile(bin, ['--no-playlist', '--no-warnings', '--no-progress',
      '-f', format, '-g', '--', videoUrl],
      { timeout: 12000, maxBuffer: 1024 * 1024, windowsHide: true },
      (err, stdout) => {
        if (err) return reject(new Error('yt-dlp: ' + String(err.message || err).slice(0, 160)));
        const url = String(stdout || '').split(/\r?\n/).map(s => s.trim())
          .find(s => /^https?:\/\//i.test(s));
        if (!url) return reject(new Error('yt-dlp: no direct url'));
        resolve(url);
      });
  });
}

/* Race: pehle local yt-dlp direct, fail ho to teeno providers race.
   First VALID URL wins. Overall cap 20s. Returns {url, source}. */
async function raceMediaUrl(videoUrl, isAudio, title) {
  if (findYtDlp() && /youtube\.com|youtu\.be/i.test(videoUrl)) {
    try {
      const url = await ytDlpUrl(videoUrl, isAudio);
      if (await validateMediaUrl(url, isAudio)) return { url, source: 'yt-dlp' };
      console.error('[DL] yt-dlp dead url, providers race');
    } catch (e) { console.error('[DL] yt-dlp fail:', e.message, '— providers race'); }
  }
  const t0 = Date.now();
  const logJob = (name, p) => p.then(v => { console.log('[DL]', name, 'ok', Date.now() - t0 + 'ms'); return v; },
    e => { console.error('[DL]', name, 'fail', Date.now() - t0 + 'ms:', e.message); throw e; });
  const jobs = [
    logJob('asitha', asithaMediaUrl(videoUrl, isAudio ? 2 : 1)).then(url => ({ url, source: 'asitha' })),
    logJob('savetube', savetubeUrl(videoUrl, isAudio)).then(url => ({ url, source: 'savetube' })),
    logJob('apiziaul', apiziaulUrl(title && title !== 'YouTube' ? title : videoUrl, isAudio)).then(url => ({ url, source: 'apiziaul' })),
  ];
  const reasons = [];
  const pending = new Map(jobs.map((p, i) => [i, p.then(v => ({ i, v }), e => ({ i, e }))]));
  const deadline = Date.now() + 40000;
  while (pending.size && Date.now() < deadline) {
    const left = Math.max(1, deadline - Date.now());
    const settled = await Promise.race([...pending.values(),
      new Promise(r => setTimeout(() => r(null), left))]);
    if (!settled) break;
    pending.delete(settled.i);
    if (settled.e) { reasons.push(settled.e.message || 'fail'); continue; }
    if (await validateMediaUrl(settled.v.url, isAudio)) return settled.v;
    reasons.push(settled.v.source + ': dead/invalid media url');
    console.error('[DL]', settled.v.source, 'dead url, agla provider try');
  }
  console.error('[DL] all providers failed:', reasons.join(' | '));
  throw new Error(reasons.join(' | ') || 'all downloaders failed');
}

/* kind: 'audio' (.play/.song) or 'video' (.video). Progress = reaction only. */
async function playVideo(kind, sock, from, msg, query) {
  const isAudio = kind !== 'video';
  const cmd = isAudio ? 'play' : 'video';
  let q = String(query || '').trim();
  if (!q) q = extractText(msg).replace(/^\.(?:play|song|video|ytmp3|ytmp4|ytaudio|ytvideo|ytdl|audio)\s*/i, '').trim();
  const sendText = text => sock.sendMessage(from, { text: withFooter(text) }, { quoted: msg });

  if (!q || q.toLowerCase() === '.' + cmd) {
    return sendText(isAudio ? '❌ Usage: .play <song name>' : '❌ Usage: .video <name or link>');
  }
  try {
    try { await sock.sendMessage(from, { react: { text: isAudio ? '🎵' : '🎬', key: msg.key } }); } catch (e) {}
    const found = await resolveQuery(q);
    if (!found) return sendText('❌ Kuch nahi mila. Doosra naam try karo.');

    const { url: mediaUrl, source } = await raceMediaUrl(found.url, isAudio, found.title);
    console.log(`[DL] .${cmd} via ${source}: ${found.title}`);
    const title = found.title || q;
    const caption = withFooter(`${isAudio ? '🎵' : '🎬'} *${title}*${found.timestamp ? `\n⏱️ ${found.timestamp}` : ''}\n🔗 ${found.url}`);
    const fileName = `${title.replace(/[^\w\s-]/g, '').trim().slice(0, 80) || 'ali-king-md'}.${isAudio ? 'mp3' : 'mp4'}`;

    /* Send BY URL directly — Baileys fetches it, no local buffer download. */
    if (isAudio) {
      return sock.sendMessage(from, { audio: { url: mediaUrl }, mimetype: source === 'yt-dlp' ? 'audio/mp4' : 'audio/mpeg', fileName, ptt: false, caption }, { quoted: msg });
    }
    return sock.sendMessage(from, { video: { url: mediaUrl }, mimetype: 'video/mp4', fileName, caption }, { quoted: msg });
  } catch (e) {
    console.error(`[DL] .${cmd} error:`, e && e.message);
    return sendText(`❌ .${cmd} fail ho gaya. Thori dair baad dobara try karo.`);
  }
}

module.exports = { playVideo, asithaMediaUrl, savetubeUrl, apiziaulUrl, raceMediaUrl, resolveQuery, validateMediaUrl, findYtDlp, ytDlpUrl, ASITHA_BASE, TIMEOUT_MS, _test: { resetYtDlpCache: () => { ytDlpCache = undefined; } } };
