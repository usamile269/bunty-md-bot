'use strict';
/* BUNTY MD — .play/.video via Asitha API (back.asitha.top/api/ytapi).
   Key ONLY from process.env.ASITHA_API_KEY (set it as a Railway variable).
   fo=2 -> audio (MP3), fo=1 -> video (MP4, qu=360). */
const axios = require('axios');
const { withFooter } = require('./footer');

const ASITHA_BASE = 'https://back.asitha.top/api';
const YT_URL_RE = /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[\w\-?=&%/.]+/i;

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

// Query may be a YouTube URL or a song/video name (searched on YouTube).
async function resolveQuery(query) {
  const url = (String(query).match(YT_URL_RE) || [])[0];
  if (url) return { url, title: 'YouTube', timestamp: '' };
  const yts = require('yt-search');
  const r = await yts(query);
  const v = r && r.videos && r.videos[0];
  if (!v) return null;
  return { url: v.url, title: v.title || query, timestamp: v.timestamp || '', thumbnail: v.thumbnail || '' };
}

async function asithaMediaUrl(videoUrl, fo) {
  const key = process.env.ASITHA_API_KEY || '';
  if (!key) {
    const e = new Error('ASITHA_API_KEY not set');
    e.code = 'ASITHA_KEY_MISSING';
    throw e;
  }
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { data } = await axios.get(`${ASITHA_BASE}/ytapi`, {
        timeout: 90000,
        headers: { Authorization: `Bearer ${key}` },
        params: { url: videoUrl, fo, qu: 360 },
      });
      const mediaUrl = (data && data.downloadData && data.downloadData.url)
        || (data && data.result && (data.result.downloadUrl || data.result.url))
        || (data && data.downloadUrl) || (data && data.url);
      if (mediaUrl && /^https?:\/\//i.test(mediaUrl)) return mediaUrl;
      throw new Error((data && data.message) || 'no download link');
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise(r => setTimeout(r, 1000));
    }
  }
  throw lastError || new Error('Asitha API failed');
}

async function downloadBuffer(mediaUrl) {
  const r = await axios.get(mediaUrl, {
    responseType: 'arraybuffer',
    timeout: 180000,
    maxContentLength: 64 * 1024 * 1024,
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  const buf = Buffer.from(r.data);
  if (buf.length < 15000) throw new Error('download empty or too small');
  return buf;
}

/* kind: 'audio' (.play/.song) or 'video' (.video).
   Accepts either an explicit query or parses it from the message text. */
async function playVideo(kind, sock, from, msg, query) {
  const isAudio = kind !== 'video';
  const cmd = isAudio ? 'play' : 'video';
  let q = String(query || '').trim();
  if (!q) q = extractText(msg).replace(/^\.(?:play|song|video|ytmp3|ytmp4|ytaudio|ytvideo|ytdl|audio)\s*/i, '').trim();
  const sendText = text => sock.sendMessage(from, { text: withFooter(text) }, { quoted: msg });

  if (!q || q.toLowerCase() === '.' + cmd) {
    return sendText(isAudio ? '❌ Usage: .play <song name>' : '❌ Usage: .video <name or link>');
  }
  if (!process.env.ASITHA_API_KEY) {
    return sendText('⚙️ *Downloader setup pending*\nRailway Variables mein `ASITHA_API_KEY` set karo, phir .play/.video chalega.');
  }

  try {
    try { await sock.sendMessage(from, { react: { text: isAudio ? '🎵' : '🎬', key: msg.key } }); } catch (e) {}
    const found = await resolveQuery(q);
    if (!found) return sendText('❌ Kuch nahi mila. Doosra naam try karo.');

    const mediaUrl = await asithaMediaUrl(found.url, isAudio ? 2 : 1);
    const title = found.title || q;
    const caption = withFooter(`${isAudio ? '🎵' : '🎬'} *${title}*${found.timestamp ? `\n⏱️ ${found.timestamp}` : ''}\n🔗 ${found.url}`);
    const fileName = `${title.replace(/[^\w\s-]/g, '').trim().slice(0, 80) || 'bunty-md'}.${isAudio ? 'mp3' : 'mp4'}`;

    let media;
    try { media = await downloadBuffer(mediaUrl); }
    catch (e) { media = { url: mediaUrl }; } // let Baileys fetch it directly

    if (isAudio) {
      return sock.sendMessage(from, { audio: media, mimetype: 'audio/mpeg', fileName, ptt: false, caption }, { quoted: msg });
    }
    return sock.sendMessage(from, { video: media, mimetype: 'video/mp4', fileName, caption }, { quoted: msg });
  } catch (e) {
    if (e && e.code === 'ASITHA_KEY_MISSING') {
      return sendText('⚙️ *Downloader setup pending*\nRailway Variables mein `ASITHA_API_KEY` set karo, phir .play/.video chalega.');
    }
    console.error(`[BUNTY-MD] .${cmd} error:`, e && e.message);
    return sendText(`❌ .${cmd} fail ho gaya. Thori dair baad dobara try karo.`);
  }
}

module.exports = { playVideo, asithaMediaUrl, resolveQuery, ASITHA_BASE };
