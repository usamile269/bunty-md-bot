'use strict';
/* BUNTY MD view-once: capture + auto-recover + .vv/.vv2
   Fix (2026-12-29, Railway log "[VV] download failed: No url or directPath"):
   the quoted node in a .vv reply is stripped of url/directPath/mediaKey, so
   downloading at .vv time can never work. Capture therefore, at RECEIVE time:
   1. deep-clones the FULL original message + media node (url/directPath/
      mediaKey intact) before anything can mutate/strip it,
   2. downloads IMMEDIATELY to a buffer cache (direct content download from
      the media node first, then downloadMediaMessage on the unwrapped
      message, then sock.updateMediaMessage reupload for a fresh node),
   3. tracks the in-flight capture promise so .vv awaits it instead of
      racing it, and never lets a stripped quoted node overwrite the
      original cached message.
   .vv/.vv2 then send the cached buffer. Own sent view-once (fromMe /
   deviceSentMessage) is captured the same way, without auto-recover send. */
const cache = new Map();    // key -> {buffer,kind,mimetype,caption,from,sender,ts}
const rawCache = new Map(); // key -> {msg,media:{kind,node},ts} full original
const pending = new Map();  // key -> Promise<entry|null> in-flight capture
const sent = new Set();
const TTL = 60 * 60 * 1000;
const { FOOTER, withFooter } = require('./footer');
let downloaderOverride = null; // test hook only

const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension',
  'ephemeralMessage', 'deviceSentMessage', 'documentWithCaptionMessage', 'editedMessage'];
function unwrap(m) {
  let cur = m;
  for (let i = 0; i < 10 && cur && typeof cur === 'object'; i++) {
    const w = WRAPPERS.find((k) => cur[k] && cur[k].message);
    if (!w) return cur;
    cur = cur[w].message;
  }
  return cur || null;
}
function hasViewOnceWrapper(m, depth) {
  if (!m || typeof m !== 'object' || (depth || 0) > 10) return false;
  if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return true;
  return WRAPPERS.some((k) => m[k] && hasViewOnceWrapper(m[k].message, (depth || 0) + 1));
}
function mediaOf(m) {
  const u = unwrap(m);
  if (!u) return null;
  if (u.imageMessage) return { kind: 'image', node: u.imageMessage };
  if (u.videoMessage) return { kind: 'video', node: u.videoMessage };
  if (u.audioMessage) return { kind: 'audio', node: u.audioMessage };
  return null;
}
function isViewOnce(m) {
  if (!m) return false;
  if (hasViewOnceWrapper(m)) return true;
  const med = mediaOf(m);
  return !!(med && med.node.viewOnce);
}
function clone(v) {
  try { return structuredClone(v); } catch (e) { /* fall through */ }
  return JSON.parse(JSON.stringify(v, (k, val) =>
    val && val.type === 'Buffer' && Array.isArray(val.data) ? val : val),
    (k, val) => (val && val.type === 'Buffer' && Array.isArray(val.data) ? Buffer.from(val.data) : val));
}
function hasDownloadable(node) { return !!(node && (node.url || node.directPath) && node.mediaKey); }
function keysFor(chat, id) {
  const ks = [];
  if (chat && id) ks.push(chat + ':' + id);
  if (id) ks.push(String(id));
  return ks;
}
function prune(map) {
  const now = Date.now();
  for (const [k, v] of map) if (now - v.ts > TTL) map.delete(k);
  while (map.size > 400) map.delete(map.keys().next().value);
}
async function streamToBuffer(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}
// Download from a full media node / original message. Never from a stripped quote.
async function tryDownload(sock, msg, med) {
  const baileys = require('@whiskeysockets/baileys');
  const reuploadRequest = sock && typeof sock.updateMediaMessage === 'function'
    ? sock.updateMediaMessage.bind(sock) : undefined;
  let lastErr = null;
  const attempts = [];
  if (downloaderOverride) {
    attempts.push(async () => downloaderOverride(msg, 'buffer', {}, { reuploadRequest }));
  } else {
    // 1) Direct from the media node captured at receive time (url/directPath+mediaKey).
    if (hasDownloadable(med.node) && typeof baileys.downloadContentFromMessage === 'function') {
      attempts.push(async () => streamToBuffer(await baileys.downloadContentFromMessage(clone(med.node), med.kind)));
    }
    // 2) downloadMediaMessage on the UNWRAPPED message (wrapped viewOnce node
    //    is what produced "No url or directPath" — Baileys reads the wrapper).
    if (typeof baileys.downloadMediaMessage === 'function') {
      attempts.push(async () => baileys.downloadMediaMessage(
        { key: clone(msg.key), message: clone(unwrap(msg.message)) }, 'buffer', {}, { reuploadRequest }));
    }
    // 3) Fresh node via reupload (expired/missing url), then direct download.
    if (reuploadRequest && typeof baileys.downloadContentFromMessage === 'function') {
      attempts.push(async () => {
        const updated = await reuploadRequest(clone(msg));
        const fresh = mediaOf(updated && updated.message);
        if (!fresh || !hasDownloadable(fresh.node)) throw new Error('reupload returned no downloadable media node');
        return streamToBuffer(await baileys.downloadContentFromMessage(clone(fresh.node), fresh.kind));
      });
    }
  }
  for (const attempt of attempts) {
    try {
      const buffer = await attempt();
      if (buffer && buffer.length) {
        return { buffer: Buffer.from(buffer), kind: med.kind, mimetype: med.node.mimetype, caption: med.node.caption || '' };
      }
      lastErr = new Error('empty download');
    } catch (e) { lastErr = e; }
  }
  if (lastErr) {
    console.error('[VV] download failed:', lastErr.message,
      '| node has url:', !!med.node.url, 'directPath:', !!med.node.directPath, 'mediaKey:', !!med.node.mediaKey);
  }
  return null;
}
// Synchronous part (clone + store + register pending) runs at receive time,
// before any await, so the full node is safe even if .vv arrives instantly.
function capture(sock, msg, opts) {
  try {
    if (!msg || !msg.key || !msg.key.id || !msg.message) return Promise.resolve(null);
    if (!isViewOnce(msg.message)) return Promise.resolve(null);
    const chat = msg.key.remoteJid;
    const ks = keysFor(chat, msg.key.id);
    for (const k of ks) if (cache.has(k)) return Promise.resolve(cache.get(k));
    if (!(opts && opts.force)) for (const k of ks) if (pending.has(k)) return pending.get(k);

    const fullMsg = clone(msg);                       // full original, url/directPath/mediaKey intact
    const med = mediaOf(fullMsg.message);
    if (!med) return Promise.resolve(null);
    // A stripped quoted node must never overwrite a downloadable original.
    const existing = ks.map((k) => rawCache.get(k)).find(Boolean);
    const useMsg = existing && hasDownloadable(existing.media.node) && !hasDownloadable(med.node)
      ? existing.msg : fullMsg;
    const useMed = useMsg === fullMsg ? med : existing.media;
    for (const k of ks) rawCache.set(k, { msg: useMsg, media: useMed, ts: Date.now() });
    prune(rawCache);

    const promise = (async () => {
      const got = await tryDownload(sock, useMsg, useMed); // download NOW, not at .vv time
      if (!got) return null;
      const entry = { ...got, from: chat, sender: msg.key.participant || chat, ts: Date.now() };
      for (const k of ks) cache.set(k, entry);
      prune(cache);
      return entry;
    })().catch((e) => { console.error('[VV] capture failed:', e.message); return null; })
      .finally(() => { for (const k of ks) if (pending.get(k) === promise) pending.delete(k); });
    for (const k of ks) pending.set(k, promise);
    return promise;
  } catch (e) { console.error('[VV] capture failed:', e.message); return Promise.resolve(null); }
}
function payload(entry, caption) {
  const cap = withFooter(caption || entry.caption || '');
  if (entry.kind === 'image') return { image: entry.buffer, caption: cap };
  if (entry.kind === 'video') return { video: entry.buffer, caption: cap, mimetype: entry.mimetype || 'video/mp4' };
  return { audio: entry.buffer, mimetype: entry.mimetype || 'audio/ogg; codecs=opus', ptt: true, caption: cap };
}
async function autoRecover(sock, msg) {
  const entry = await capture(sock, msg); // own sent: capture only, no send-back
  if (!entry || !msg.key || msg.key.fromMe) return;
  const key = 'auto:' + msg.key.id;
  if (sent.has(key)) return;
  sent.add(key);
  if (sent.size > 400) sent.delete(sent.values().next().value);
  const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : entry.from;
  try { await sock.sendMessage(me, payload(entry, '👁️ *View Once Recovered*')); } catch (e) {}
}
function findQuoted(m, depth) {
  if (!m || typeof m !== 'object' || (depth || 0) > 8) return null;
  for (const key of Object.keys(m)) {
    const v = m[key];
    if (!v || typeof v !== 'object') continue;
    if (v.contextInfo && (v.contextInfo.stanzaId || v.contextInfo.quotedMessage)) {
      return { id: v.contextInfo.stanzaId, quoted: v.contextInfo.quotedMessage, participant: v.contextInfo.participant };
    }
    const inner = v.message && typeof v.message === 'object' ? findQuoted(v.message, (depth || 0) + 1) : null;
    if (inner) return inner;
  }
  return null;
}
async function lookup(sock, from, id) {
  const ks = keysFor(from, id);
  for (const k of ks) if (cache.has(k)) return cache.get(k);
  for (const k of ks) if (pending.has(k)) { const e = await pending.get(k); if (e) return e; }
  for (const k of ks) {
    const raw = rawCache.get(k);
    if (raw) { const e = await capture(sock, raw.msg, { force: true }); if (e) return e; }
  }
  return null;
}
async function handleVV(name, sock, from, msg, ctx) {
  const q = findQuoted(msg.message) || {};
  let entry = q.id ? await lookup(sock, from, q.id) : null;
  if (!entry && q.quoted) {
    // Only trust the quote if it still carries a downloadable node; a stripped
    // quote (no url/directPath) is exactly the reported failure.
    const qMed = mediaOf(q.quoted);
    if (qMed && hasDownloadable(qMed.node)) {
      const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : null;
      entry = await capture(sock, {
        key: { remoteJid: from, id: q.id || 'vv', participant: q.participant, fromMe: !!me && q.participant === me },
        message: q.quoted,
      });
    }
  }
  if (!entry) {
    let best = null;
    for (const e of cache.values()) if (e.from === from && Date.now() - e.ts < TTL && (!best || e.ts > best.ts)) best = e;
    entry = best;
    if (!entry) {
      let bestRaw = null;
      for (const r of rawCache.values()) {
        if (r.msg.key.remoteJid === from && Date.now() - r.ts < TTL && (!bestRaw || r.ts > bestRaw.ts)) bestRaw = r;
      }
      if (bestRaw) entry = await capture(sock, bestRaw.msg, { force: true });
    }
  }
  if (!entry) return sock.sendMessage(from, { text: '❌ View-once media nahi mila. View-once photo/video par reply karke .vv likho.' + FOOTER }, { quoted: msg });
  if (name === 'vv2') {
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : from;
    await sock.sendMessage(me, payload(entry, '👁️ *View Once*'));
    return sock.sendMessage(from, { text: '✅ View-once tumhari chat mein bhej diya.' + FOOTER }, { quoted: msg });
  }
  return sock.sendMessage(from, payload(entry), { quoted: msg });
}
module.exports = {
  capture, autoRecover, handleVV, isViewOnce, unwrap, findQuoted, mediaOf,
  _test: { cache, rawCache, pending, setDownloader: (fn) => { downloaderOverride = fn; } },
};
