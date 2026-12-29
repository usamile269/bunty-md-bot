'use strict';
/* ALI KING MD view-once: capture + auto-recover + .vv/.vv2
   Own-sent fix (2026-12-29): Ahmad sends view-once from the paired number's
   own phone in the same (self) chat, replies .vv, got "nahi mila" and NO
   [VV] log at all. Causes covered here:
   1. Capture was silent on every skip/miss, so logs could not tell whether
      the own message never arrived, was not recognised as view-once, or was
      cached under a different chat id than the .vv reply. Every capture
      candidate and every .vv lookup now logs one clear [VV] line (booleans
      and JID domains only — never media keys, urls or message content).
   2. Own-sent messages arrive wrapped in deviceSentMessage (destinationJid
      = real chat) and, on Baileys 7, the same chat can be addressed as
      @lid in one event and @s.whatsapp.net in another (remoteJidAlt /
      participantAlt). Capture now stores the entry under ALL alias chats
      (remoteJid, remoteJidAlt, deviceSent destinationJid, participant
      alts) plus the bare stanza id, and .vv lookup tries every alias, so
      a lid/phone flip between capture and reply still hits.
   3. isViewOnce/mediaOf now search recursively through wrappers (never
      into contextInfo/quotedMessage, so a .vv reply quoting a view-once is
      not itself captured), instead of only unwrapping a fixed chain.
   4. A quoted node that still carries ANY of url/directPath/mediaKey is
      attempted (reupload can recover a partial node); previously all of
      url/directPath AND mediaKey were required before even trying.
   5. Empty / no-message upserts (common for view-once on linked devices,
      especially @lid) are now stored as key-only entries so .vv can still
      force a reupload via updateMediaMessage using only the stanza id.
   6. .vv now always attempts a pure key-based reupload when the quoted
      node has zero media refs (quotedAnyRef=false). This recovers many
      cases where WhatsApp stripped the keys after the notify.
   Capture still clones the full original at receive time and downloads
   immediately to a buffer; .vv/.vv2 send the cached buffer. */
const cache = new Map();    // key -> {buffer,kind,mimetype,caption,from,chats,sender,ts}
const rawCache = new Map(); // key -> {msg,media:{kind,node},chats,ts} full original
const pending = new Map();  // key -> Promise<entry|null> in-flight capture
const keyOnly = new Map();  // key -> {key,chats,ts,fromMe} for empty upserts
const sent = new Set();
const TTL = 60 * 60 * 1000;
const { FOOTER, withFooter } = require('./footer');
let downloaderOverride = null; // test hook only

const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension',
  'ephemeralMessage', 'deviceSentMessage', 'documentWithCaptionMessage', 'editedMessage',
  'botInvokeMessage', 'futureProofMessage'];
function unwrap(m) {
  let cur = m;
  for (let i = 0; i < 10 && cur && typeof cur === 'object'; i++) {
    const w = WRAPPERS.find((k) => cur[k] && cur[k].message);
    if (!w) return cur;
    cur = cur[w].message;
  }
  return cur || null;
}
// Recursive search that never descends into a quoted message: the .vv reply
// itself quotes the view-once and must not be captured as one.
function walk(m, depth, fn) {
  if (!m || typeof m !== 'object' || depth > 10) return null;
  const hit = fn(m);
  if (hit) return hit;
  for (const k of Object.keys(m)) {
    if (k === 'contextInfo' || k === 'quotedMessage' || k === 'jpegThumbnail') continue;
    const v = m[k];
    if (v && typeof v === 'object' && !Buffer.isBuffer(v) && !(v instanceof Uint8Array)) {
      const r = walk(v, depth + 1, fn);
      if (r) return r;
    }
  }
  return null;
}
function hasViewOnceWrapper(m) {
  return !!walk(m, 0, (o) =>
    (o.viewOnceMessage || o.viewOnceMessageV2 || o.viewOnceMessageV2Extension) ? true : null);
}
function mediaOf(m) {
  return walk(m, 0, (o) => {
    if (o.imageMessage) return { kind: 'image', node: o.imageMessage };
    if (o.videoMessage) return { kind: 'video', node: o.videoMessage };
    if (o.audioMessage) return { kind: 'audio', node: o.audioMessage };
    if (o.documentMessage) return { kind: 'document', node: o.documentMessage };
    if (o.stickerMessage) return { kind: 'sticker', node: o.stickerMessage };
    return null;
  });
}
function isViewOnce(m) {
  if (!m) return false;
  if (hasViewOnceWrapper(m)) return true;
  const med = mediaOf(m);
  return !!(med && med.node.viewOnce);
}
// Deep clone preserving Buffer/Uint8Array (mediaKey) byte-for-byte; the old
// JSON fallback mangled Uint8Array mediaKeys into plain objects.
function clone(v, depth) {
  if (!v || typeof v !== 'object' || (depth || 0) > 30) return v;
  if (Buffer.isBuffer(v)) return Buffer.from(v);
  if (v instanceof Uint8Array) return Buffer.from(v);
  if (Array.isArray(v)) return v.map((x) => clone(x, (depth || 0) + 1));
  const out = {};
  for (const k of Object.keys(v)) {
    const val = v[k];
    if (typeof val === 'function') continue;
    out[k] = clone(val, (depth || 0) + 1);
  }
  return out;
}
function hasDownloadable(node) { return !!(node && (node.url || node.directPath) && node.mediaKey); }
function hasAnyMediaRef(node) { return !!(node && (node.url || node.directPath || node.mediaKey)); }
// Strip device suffix (123:4@s.whatsapp.net -> 123@s.whatsapp.net).
function normJid(j) {
  if (!j || typeof j !== 'string') return null;
  const [user, domain] = j.split('@');
  if (!domain) return j;
  return user.split(':')[0] + '@' + domain;
}
function jidDomain(j) { return j && j.includes('@') ? j.split('@')[1] : 'none'; }
// Every chat id this message could be known by: lid + phone forms and, for
// own-sent, the deviceSentMessage destination (the real chat).
function aliasChats(msg) {
  const chats = new Set();
  const key = (msg && msg.key) || {};
  for (const j of [key.remoteJid, key.remoteJidAlt, key.participant, key.participantAlt]) {
    const n = normJid(j);
    if (n) chats.add(n);
  }
  walk(msg && msg.message, 0, (o) => {
    if (o.deviceSentMessage && o.deviceSentMessage.destinationJid) {
      const n = normJid(o.deviceSentMessage.destinationJid);
      if (n) chats.add(n);
    }
    return null;
  });
  return [...chats];
}
function keysFor(chats, id) {
  const ks = [];
  for (const c of chats || []) if (c && id) ks.push(c + ':' + id);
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

// Pure key-based reupload: useful when we only have stanza id (empty notify
// or stripped quote). Relies on sock.updateMediaMessage asking the phone.
async function tryKeyOnlyDownload(sock, keyObj, preferredKind) {
  if (!sock || typeof sock.updateMediaMessage !== 'function') return null;
  const baileys = require('@whiskeysockets/baileys');
  try {
    const minimal = {
      key: clone(keyObj),
      message: preferredKind === 'video'
        ? { videoMessage: { viewOnce: true } }
        : preferredKind === 'audio'
          ? { audioMessage: { viewOnce: true } }
          : { imageMessage: { viewOnce: true } },
    };
    console.log('[VV] key-only reupload attempt id=' + (keyObj && keyObj.id),
      'chatDomain=' + jidDomain(keyObj && keyObj.remoteJid),
      'kindHint=' + (preferredKind || 'image'));
    const updated = await sock.updateMediaMessage(minimal);
    if (!updated || !updated.message) {
      console.log('[VV] key-only reupload returned empty');
      return null;
    }
    const med = mediaOf(updated.message);
    if (!med || !hasDownloadable(med.node)) {
      // Sometimes update returns the wrapper; try downloadMediaMessage directly.
      if (typeof baileys.downloadMediaMessage === 'function') {
        try {
          const buf = await baileys.downloadMediaMessage(
            { key: clone(updated.key || keyObj), message: clone(unwrap(updated.message) || updated.message) },
            'buffer', {}, { reuploadRequest: sock.updateMediaMessage.bind(sock) });
          if (buf && buf.length) {
            const kind = med ? med.kind : (preferredKind || 'image');
            return {
              buffer: Buffer.from(buf),
              kind,
              mimetype: (med && med.node && med.node.mimetype) || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
              caption: (med && med.node && med.node.caption) || '',
              fileName: (med && med.node && med.node.fileName) || '',
            };
          }
        } catch (e2) {
          console.log('[VV] key-only downloadMediaMessage failed:', e2.message);
        }
      }
      console.log('[VV] key-only reupload: no downloadable node after update');
      return null;
    }
    const stream = await baileys.downloadContentFromMessage(clone(med.node), med.kind);
    const buffer = await streamToBuffer(stream);
    if (!buffer || !buffer.length) return null;
    return {
      buffer: Buffer.from(buffer),
      kind: med.kind,
      mimetype: med.node.mimetype || '',
      caption: med.node.caption || '',
      fileName: med.node.fileName || '',
    };
  } catch (e) {
    console.error('[VV] key-only reupload failed:', e.message);
    return null;
  }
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
    if (med && hasDownloadable(med.node) && typeof baileys.downloadContentFromMessage === 'function') {
      attempts.push(async () => streamToBuffer(await baileys.downloadContentFromMessage(clone(med.node), med.kind)));
    }
    // 2) downloadMediaMessage on the UNWRAPPED message (wrapped viewOnce node
    //    is what produced "No url or directPath" — Baileys reads the wrapper).
    //    With reuploadRequest it can also recover a partial/stripped node.
    if (typeof baileys.downloadMediaMessage === 'function') {
      attempts.push(async () => baileys.downloadMediaMessage(
        { key: clone(msg.key), message: clone(unwrap(msg.message) || msg.message) }, 'buffer', {}, { reuploadRequest }));
    }
    // 3) Fresh node via reupload (expired/missing url), then direct download.
    //    For own-sent view-once this asks the sender's phone to re-upload.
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
        const kind = (med && med.kind) || 'image';
        const node = (med && med.node) || {};
        return {
          buffer: Buffer.from(buffer),
          kind,
          mimetype: node.mimetype || '',
          caption: node.caption || '',
          fileName: node.fileName || '',
        };
      }
      lastErr = new Error('empty download');
    } catch (e) { lastErr = e; }
  }
  if (lastErr) {
    console.error('[VV] download failed:', lastErr.message,
      '| node has url:', !!(med && med.node && med.node.url),
      'directPath:', !!(med && med.node && med.node.directPath),
      'mediaKey:', !!(med && med.node && med.node.mediaKey));
  }
  return null;
}

// Synchronous part (clone + store + register pending) runs at receive time,
// before any await, so the full node is safe even if .vv arrives instantly.
// opts.source = upsert type ('notify'/'append'/...) for the log line.
function capture(sock, msg, opts) {
  try {
    const source = (opts && opts.source) || 'direct';
    if (!msg || !msg.key || !msg.key.id) {
      console.log('[VV] media skip source=' + source,
        'reason=' + (!msg ? 'no-msg' : !msg.key ? 'no-key' : 'no-id'),
        'fromMe=' + !!(msg && msg.key && msg.key.fromMe),
        'chatDomain=' + jidDomain(msg && msg.key && msg.key.remoteJid),
        'stubType=' + (msg && msg.messageStubType != null ? msg.messageStubType : 'none'));
      return Promise.resolve(null);
    }

    // Empty / no-message upsert (very common for view-once on linked devices).
    // Store the key so .vv can later force a reupload.
    if (!msg.message) {
      const chats = aliasChats(msg);
      const ks = keysFor(chats, msg.key.id);
      const entry = {
        key: clone(msg.key),
        chats,
        ts: Date.now(),
        fromMe: !!msg.key.fromMe,
        source,
      };
      for (const k of ks) keyOnly.set(k, entry);
      prune(keyOnly);
      console.log('[VV] media skip source=' + source,
        'reason=no-message',
        'fromMe=' + !!msg.key.fromMe,
        'chatDomain=' + jidDomain(msg.key.remoteJid),
        'stubType=' + (msg.messageStubType != null ? msg.messageStubType : 'none'),
        'keyOnlyStored=true',
        'aliases=' + chats.map(jidDomain).join(','));
      return Promise.resolve(null);
    }

    const vo = isViewOnce(msg.message);
    const med0 = mediaOf(msg.message);
    const chats = aliasChats(msg);
    const chat = normJid(msg.key.remoteJid) || chats[0];
    // EVERY media is logged + captured, regardless of upsert type
    // (notify/append/history/update), fromMe, chat form (@lid/@s.whatsapp.net/
    // group) or whether the viewOnce wrapper/flag survived. Previously a
    // stripped flag meant no log and no buffer, so .vv found cacheEntries=0.
    if (med0) {
      console.log('[VV] media seen source=' + source,
        'fromMe=' + !!msg.key.fromMe,
        'chatDomain=' + jidDomain(chat),
        'aliases=' + chats.map(jidDomain).join(','),
        'kind=' + med0.kind,
        'viewOnce=' + vo,
        'downloadable=' + hasDownloadable(med0.node),
        'anyRef=' + hasAnyMediaRef(med0.node),
        'topKeys=' + Object.keys(msg.message).join(','));
    } else if (vo) {
      console.log('[VV] capture skip: view-once wrapper but no media node, topKeys=',
        Object.keys(msg.message).join(','));
      // Still store key-only so .vv can try reupload.
      const ks = keysFor(chats, msg.key.id);
      for (const k of ks) keyOnly.set(k, { key: clone(msg.key), chats, ts: Date.now(), fromMe: !!msg.key.fromMe, source });
      prune(keyOnly);
      return Promise.resolve(null);
    } else {
      return Promise.resolve(null); // plain text etc: not media, no log spam
    }
    const ks = keysFor(chats, msg.key.id);
    const fullMsg = clone(msg);                       // full original, url/directPath/mediaKey intact
    const med = mediaOf(fullMsg.message);
    for (const k of ks) if (cache.has(k)) return Promise.resolve(cache.get(k));
    if (!(opts && opts.force)) for (const k of ks) if (pending.has(k)) return pending.get(k);

    // A stripped quoted node must never overwrite a downloadable original.
    const existing = ks.map((k) => rawCache.get(k)).find(Boolean);
    const useMsg = existing && hasDownloadable(existing.media.node) && !hasDownloadable(med.node)
      ? existing.msg : fullMsg;
    const useMed = useMsg === fullMsg ? med : existing.media;
    const useVo = vo || !!(existing && existing.viewOnce);
    for (const k of ks) rawCache.set(k, { msg: useMsg, media: useMed, chats, ts: Date.now(), viewOnce: useVo, rawOnly: !useVo });
    prune(rawCache);

    // Oversized normal media: keep raw node only, .vv can still retry by id.
    const declared = Number(useMed.node.fileLength) || 0;
    if (declared > 25 * 1024 * 1024) {
      console.log('[VV] capture raw only (oversized) kind=' + useMed.kind, 'bytes=' + declared);
      return Promise.resolve(null);
    }
    const promise = (async () => {
      const got = await tryDownload(sock, useMsg, useMed); // download NOW, not at .vv time
      if (!got) { console.log('[VV] capture stored raw only (download failed), .vv will retry'); return null; }
      const entry = { ...got, from: chat, chats, sender: msg.key.participant || chat, ts: Date.now(), viewOnce: useVo };
      for (const k of ks) cache.set(k, entry);
      prune(cache);
      // Byte cap: capturing all media must not grow memory without bound.
      let total = 0; const seenE = new Set();
      for (const e of cache.values()) if (!seenE.has(e)) { seenE.add(e); total += e.buffer.length; }
      while (total > 128 * 1024 * 1024 && cache.size) {
        const k0 = cache.keys().next().value; const e0 = cache.get(k0);
        cache.delete(k0);
        if (![...cache.values()].includes(e0)) total -= e0.buffer.length;
      }
      console.log('[VV] capture stored kind=' + entry.kind, 'bytes=' + entry.buffer.length,
        'viewOnce=' + useVo, 'fromMe=' + !!msg.key.fromMe, 'chatDomain=' + jidDomain(chat),
        'cacheEntries=' + new Set(cache.values()).size);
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
  if (entry.kind === 'document') return { document: entry.buffer, caption: cap, mimetype: entry.mimetype || 'application/octet-stream', fileName: entry.fileName || 'document' };
  if (entry.kind === 'sticker') return { sticker: entry.buffer };
  return { audio: entry.buffer, mimetype: entry.mimetype || 'audio/ogg; codecs=opus', ptt: true, caption: cap };
}
async function autoRecover(sock, msg) {
  const entry = await capture(sock, msg, { source: 'notify' }); // own sent: capture only, no send-back
  // Capture now stores ALL media for .vv; auto-recover send stays view-once only.
  if (!entry || !entry.viewOnce || !msg.key || msg.key.fromMe) return;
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
    if (!v || typeof v !== 'object' || Buffer.isBuffer(v)) continue;
    if (v.contextInfo && (v.contextInfo.stanzaId || v.contextInfo.quotedMessage)) {
      return {
        id: v.contextInfo.stanzaId,
        quoted: v.contextInfo.quotedMessage,
        participant: v.contextInfo.participant,
        remoteJid: v.contextInfo.remoteJid,
      };
    }
    const inner = v.message && typeof v.message === 'object' ? findQuoted(v.message, (depth || 0) + 1) : null;
    if (inner) return inner;
  }
  return null;
}
async function lookup(sock, chats, id) {
  const ks = keysFor(chats, id);
  for (const k of ks) if (cache.has(k)) return cache.get(k);
  for (const k of ks) if (pending.has(k)) { const e = await pending.get(k); if (e) return e; }
  for (const k of ks) {
    const raw = rawCache.get(k);
    if (raw) { const e = await capture(sock, raw.msg, { force: true, source: 'lookup-retry' }); if (e) return e; }
  }
  return null;
}
function sameChat(entryChats, chats) {
  const set = new Set(chats || []);
  return (entryChats || []).some((c) => set.has(c));
}
async function handleVV(name, sock, from, msg, ctx) {
  const q = findQuoted(msg.message) || {};
  // .vv chat aliases: the chat itself, quoted remoteJid/participant, and the
  // sender alts on the .vv message key (lid <-> phone flip coverage).
  const chats = [...new Set([
    normJid(from), normJid(q.remoteJid), normJid(q.participant),
    ...aliasChats(msg),
  ].filter(Boolean))];
  const qMed = q.quoted ? mediaOf(q.quoted) : null;
  console.log('[VV] .' + name + ' lookup stanza=' + (q.id ? 'present' : 'absent'),
    'quotedKind=' + (qMed ? qMed.kind : 'none'),
    'quotedDownloadable=' + (qMed ? hasDownloadable(qMed.node) : false),
    'quotedAnyRef=' + (qMed ? hasAnyMediaRef(qMed.node) : false),
    'chatDomain=' + jidDomain(from),
    'cacheEntries=' + new Set(cache.values()).size,
    'rawEntries=' + new Set(rawCache.values()).size,
    'keyOnlyEntries=' + keyOnly.size);
  let entry = q.id ? await lookup(sock, chats, q.id) : null;

  // Path A: quoted node still has some media ref → normal capture/retry
  if (!entry && q.quoted && qMed && hasAnyMediaRef(qMed.node)) {
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : null;
    entry = await capture(sock, {
      key: {
        remoteJid: from, remoteJidAlt: q.remoteJid, id: q.id || 'vv',
        participant: q.participant, fromMe: !!me && normJid(q.participant) === me,
      },
      message: q.quoted,
    }, { force: true, source: 'quoted' });
  }

  // Path B (NEW): quoted has NO media refs at all, or we only ever saw an
  // empty notify. Try pure key-based reupload using stanza id.
  if (!entry && q.id) {
    const ks = keysFor(chats, q.id);
    let keyEntry = null;
    for (const k of ks) {
      if (keyOnly.has(k)) { keyEntry = keyOnly.get(k); break; }
    }
    // Also try constructing a key from the quote itself
    const keyObj = (keyEntry && keyEntry.key) || {
      remoteJid: from,
      id: q.id,
      participant: q.participant || undefined,
      fromMe: false,
    };
    // Prefer the kind we saw in the quote (even if refs are gone)
    const kindHint = qMed ? qMed.kind : 'image';
    const got = await tryKeyOnlyDownload(sock, keyObj, kindHint);
    if (got) {
      entry = {
        ...got,
        from: normJid(from),
        chats,
        sender: q.participant || from,
        ts: Date.now(),
        viewOnce: true,
      };
      for (const k of ks) cache.set(k, entry);
      prune(cache);
      console.log('[VV] .' + name + ' key-only hit kind=' + entry.kind, 'bytes=' + entry.buffer.length);
    } else {
      console.log('[VV] .' + name + ' key-only miss for stanza');
    }
  }

  if (!entry) {
    // Latest capture in this chat under any alias (stanza mismatch safety net,
    // never crosses into a different chat).
    let best = null;
    for (const e of cache.values()) {
      // Latest fallback is view-once only: all media is cached now, and a
      // normal photo must never be sent as the answer to a missed .vv.
      if (e.viewOnce && sameChat(e.chats, chats) && Date.now() - e.ts < TTL && (!best || e.ts > best.ts)) best = e;
    }
    entry = best;
    if (!entry) {
      let bestRaw = null;
      for (const r of rawCache.values()) {
        if (r.viewOnce && sameChat(r.chats, chats) && Date.now() - r.ts < TTL && (!bestRaw || r.ts > bestRaw.ts)) bestRaw = r;
      }
      if (bestRaw) entry = await capture(sock, bestRaw.msg, { force: true, source: 'latest-raw' });
    }
  }
  if (!entry) {
    console.log('[VV] .' + name + ' miss: no capture for this chat/stanza',
      '| cachedChats=' + ([...new Set([...cache.values()].flatMap((e) => (e.chats || []).map(jidDomain)))].join(',') || 'none'),
      '| keyOnly=' + keyOnly.size);
    return sock.sendMessage(from, { text: '❌ View-once media nahi mila. View-once photo/video par reply karke .vv likho.' + FOOTER }, { quoted: msg });
  }
  console.log('[VV] .' + name + ' hit kind=' + entry.kind, 'bytes=' + entry.buffer.length);
  if (name === 'vv2') {
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : from;
    await sock.sendMessage(me, payload(entry, '👁️ *View Once*'));
    return sock.sendMessage(from, { text: '✅ View-once tumhari chat mein bhej diya.' + FOOTER }, { quoted: msg });
  }
  return sock.sendMessage(from, payload(entry), { quoted: msg });
}
module.exports = {
  capture, autoRecover, handleVV, isViewOnce, unwrap, findQuoted, mediaOf, aliasChats,
  _test: { cache, rawCache, pending, keyOnly, setDownloader: (fn) => { downloaderOverride = fn; } },
};
