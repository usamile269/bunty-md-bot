'use strict';
/* BUNTY MD — .play/.video FAST race: Asitha + SaveTube + apiziaul.
   First provider to return a direct media URL wins (Promise.any),
   each capped at 15s. Media is sent to WhatsApp BY URL ({url}) —
   no buffer download on this server, so no slow double-download.
   Video capped 360p. Asitha key ONLY from process.env.ASITHA_API_KEY. */
const axios = require('axios');
const { createDecipheriv } = require('crypto');
const { withFooter } = require('./footer');

const ASITHA_BASE = 'https://back.asitha.top/api';
const TIMEOUT_MS = 15000;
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
async function savetubeUrl(videoUrl, isAudio) {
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

/* apiziaul public API (no key): ytplaymp3 / ytplaymp4 by query. */
async function apiziaulUrl(query, isAudio) {
  const { data } = await axios.get(
    `https://apiziaul.vercel.app/api/downloader/${isAudio ? 'ytplaymp3' : 'ytplaymp4'}`,
    { timeout: TIMEOUT_MS, params: { query } });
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

/* Race all three; first VALID URL wins. Dead URL aaye to agla provider.
   Overall cap 20s. Returns {url, source}. */
async function raceMediaUrl(videoUrl, isAudio, title) {
  const jobs = [
    asithaMediaUrl(videoUrl, isAudio ? 2 : 1).then(url => ({ url, source: 'asitha' })),
    savetubeUrl(videoUrl, isAudio).then(url => ({ url, source: 'savetube' })),
    apiziaulUrl(title && title !== 'YouTube' ? title : videoUrl, isAudio).then(url => ({ url, source: 'apiziaul' })),
  ];
  const reasons = [];
  const pending = new Map(jobs.map((p, i) => [i, p.then(v => ({ i, v }), e => ({ i, e }))]));
  const deadline = Date.now() + 20000;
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
    const fileName = `${title.replace(/[^\w\s-]/g, '').trim().slice(0, 80) || 'bunty-md'}.${isAudio ? 'mp3' : 'mp4'}`;

    /* Send BY URL directly — Baileys fetches it, no local buffer download. */
    if (isAudio) {
      return sock.sendMessage(from, { audio: { url: mediaUrl }, mimetype: 'audio/mpeg', fileName, ptt: false, caption }, { quoted: msg });
    }
    return sock.sendMessage(from, { video: { url: mediaUrl }, mimetype: 'video/mp4', fileName, caption }, { quoted: msg });
  } catch (e) {
    console.error(`[DL] .${cmd} error:`, e && e.message);
    return sendText(`❌ .${cmd} fail ho gaya. Thori dair baad dobara try karo.`);
  }
}

module.exports = { playVideo, asithaMediaUrl, savetubeUrl, apiziaulUrl, raceMediaUrl, resolveQuery, validateMediaUrl, ASITHA_BASE, TIMEOUT_MS };
