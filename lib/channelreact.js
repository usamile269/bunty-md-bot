'use strict';
/* ALI KING MD — owner-only ALI KING MD channel auto follow + auto react.
   Sirf owner number (OWNER_NUMBER) connected ho to follow/react hota hai.
   Doosre numbers par kuch nahi hota — forced all-numbers kabhi nahi. */
const CHANNEL_NAME = 'ALI KING MD';
const CHANNEL_INVITE_CODE = '0029VbAEVZrKAwEeuzLiwx05';
const CHANNEL_LINK = 'https://whatsapp.com/channel/' + CHANNEL_INVITE_CODE;
const EMOJIS = ['❤️', '🔥', '👑', '🚩', '🫀'];
const reacted = new Set();
let resolvedJid = null; // runtime par resolve hua channel JID cache
let resolvingJid = null; // parallel resolve calls ek hi request share karein

// CHANNEL_JID env override har format mein aa sakta hai: pura JID, sirf
// number, channel invite link, ya spaces/quotes ke saath. Sab normalize
// karo; env na ho ya ghalat ho to CHANNEL_LINK ke invite code se runtime
// par JID resolve hota hai — koi purana hardcoded JID fallback nahi hai.
function normalizeChannelJid(raw) {
  const value = String(raw == null ? '' : raw).trim().replace(/^["']|["']$/g, '').trim();
  if (!value) return {};
  const link = value.match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)/);
  if (link) return { invite: link[1] };
  const local = value.split('@')[0].replace(/\D/g, '');
  // Channel IDs lambe hote hain (120363...). Chhota number = ghalat env.
  if (local.length >= 15) return { jid: local + '@newsletter' };
  return { invalid: value };
}

const envChannel = normalizeChannelJid(process.env.CHANNEL_JID);
if (envChannel.invalid) {
  console.error('[CHANNEL] CHANNEL_JID env ghalat hai ("' + envChannel.invalid + '"), ' + CHANNEL_LINK + ' se JID resolve hoga');
}
// Sirf env se mila JID; warna null (runtime resolve lazmi hai).
const CHANNEL_JID = envChannel.jid || null;

async function resolveChannelJid(sock) {
  if (resolvedJid) return resolvedJid;
  if (envChannel.jid) { resolvedJid = envChannel.jid; return resolvedJid; }
  if (resolvingJid) return resolvingJid;
  if (!sock || typeof sock.newsletterMetadata !== 'function') return null;
  const invite = envChannel.invite || CHANNEL_INVITE_CODE;
  resolvingJid = (async () => {
    try {
      const md = await sock.newsletterMetadata('invite', invite);
      const norm = normalizeChannelJid(md && md.id);
      if (norm.jid) {
        resolvedJid = norm.jid;
        console.log('[CHANNEL] channel invite link se JID resolve hua:', resolvedJid);
        return resolvedJid;
      }
      console.error('[CHANNEL] channel invite resolve: metadata mein JID nahi mila');
      return null;
    } catch (e) {
      // Failure cache nahi hoti — agli call par dobara try hoga.
      console.error('[CHANNEL] channel invite resolve fail:', e && e.message);
      return null;
    } finally {
      resolvingJid = null;
    }
  })();
  return resolvingJid;
}

// Menu / forwarded-post style messages ke liye View Channel contextInfo.
// JID resolve na ho to forwardedNewsletterMessageInfo lagta hi nahi,
// taake ghalat/purana channel kabhi show na ho.
async function channelContextInfo(sock, mentionedJid) {
  const contextInfo = { forwardingScore: 999, isForwarded: true };
  if (mentionedJid && mentionedJid.length) contextInfo.mentionedJid = mentionedJid;
  const newsletterJid = await resolveChannelJid(sock).catch(() => null);
  if (newsletterJid) {
    contextInfo.forwardedNewsletterMessageInfo = {
      newsletterJid,
      newsletterName: CHANNEL_NAME,
      serverMessageId: 2,
    };
  }
  return contextInfo;
}

function ownerNumbers() {
  const raw = process.env.OWNER_NUMBER || '923065564342';
  const list = String(raw).split(/[,\s]+/).map(s => s.replace(/\D/g, '')).filter(Boolean);
  return list.length ? list : ['923065564342'];
}

// Connected number ke saare possible sources. sock.user connection-open
// par kabhi ready nahi hota, aur naye Baileys mein id @lid bhi ho sakti
// hai — is liye creds.me / phoneNumber bhi check karo.
function sockNumbers(sock) {
  const candidates = [];
  try {
    const me = (sock && sock.authState && sock.authState.creds && sock.authState.creds.me) || {};
    const user = (sock && sock.user) || {};
    for (const v of [user.id, user.phoneNumber, me.id, me.phoneNumber]) {
      if (!v) continue;
      const s = String(v);
      if (s.endsWith('@lid')) continue; // LID phone number nahi hai
      const n = s.split('@')[0].split(':')[0].replace(/\D/g, '');
      if (n) candidates.push(n);
    }
  } catch (e) {}
  return candidates;
}

function isOwner(sock) {
  const owners = ownerNumbers();
  return sockNumbers(sock).some(n => owners.includes(n));
}

// Per-socket state: parallel retry loops aur duplicate follow roko.
const followState = new WeakMap();
function stateFor(sock) {
  let st = followState.get(sock);
  if (!st) { st = { attempts: 0, done: false, busy: false, timer: null, skipLogged: false }; followState.set(sock, st); }
  return st;
}
const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

async function followOnce(sock, opts) {
  opts = opts || {};
  if (!sock || typeof sock.newsletterFollow !== 'function') {
    console.error('[CHANNEL] autofollow: newsletterFollow available nahi hai is socket par');
    return false;
  }
  const st = stateFor(sock);
  if (st.done) return true;
  if (st.busy) return false;
  st.busy = true;
  const maxAttempts = opts.maxAttempts || 5;
  const retryDelays = opts.retryDelays || [15000, 30000, 60000, 120000];
  try {
    const initialDelay = opts.initialDelayMs == null ? 3000 : opts.initialDelayMs;
    if (initialDelay > 0 && st.attempts === 0) await sleep(initialDelay);

    const numbers = sockNumbers(sock);
    if (!numbers.length) {
      // sock.user abhi ready nahi — permanent skip mat karo, retry karo.
      st.attempts++;
      console.log('[CHANNEL] autofollow wait: connected number abhi ready nahi (try ' + st.attempts + '/' + maxAttempts + ')');
      scheduleRetry(sock, st, opts, maxAttempts, retryDelays);
      return false;
    }
    if (!isOwner(sock)) {
      if (!st.skipLogged) {
        st.skipLogged = true;
        console.log('[CHANNEL] autofollow skip: connected number owner nahi hai (owner-only hai, doosre number se follow nahi hoga)');
      }
      return false;
    }

    const jid = await resolveChannelJid(sock);
    if (!jid) throw new Error('channel JID resolve nahi hua (' + CHANNEL_LINK + ')');
    st.attempts++;
    console.log('[CHANNEL] autofollow try ' + st.attempts + '/' + maxAttempts + ' -> ' + jid);
    await sock.newsletterFollow(jid);
    st.done = true;
    console.log('[CHANNEL] owner followed ALI KING MD channel ✅', jid);
    return true;
  } catch (e) {
    console.error('[CHANNEL] follow failed (try ' + st.attempts + '/' + maxAttempts + '):', e && e.message);
    scheduleRetry(sock, st, opts, maxAttempts, retryDelays);
    return false;
  } finally {
    st.busy = false;
  }
}

function scheduleRetry(sock, st, opts, maxAttempts, retryDelays) {
  if (st.done || st.attempts >= maxAttempts || st.timer) {
    if (!st.done && st.attempts >= maxAttempts) console.error('[CHANNEL] autofollow give up after ' + maxAttempts + ' tries — Railway logs / CHANNEL_JID check karo');
    return;
  }
  const delay = retryDelays[Math.min(st.attempts - 1, retryDelays.length - 1)] || 15000;
  console.log('[CHANNEL] autofollow retry in ' + Math.round(delay / 1000) + 's');
  st.timer = setTimeout(() => {
    st.timer = null;
    followOnce(sock, Object.assign({}, opts, { initialDelayMs: 0 }));
  }, delay);
  if (st.timer.unref) st.timer.unref();
}

async function onMessage(sock, msg) {
  try {
    if (!msg || !msg.key || !String(msg.key.remoteJid || '').endsWith('@newsletter')) return;
    if (!isOwner(sock)) return;
    const jid = await resolveChannelJid(sock);
    if (msg.key.remoteJid !== jid) return;
    const serverId = msg.key.server_id || msg.key.serverId || msg.server_id;
    if (!serverId || reacted.has(String(serverId))) return;
    reacted.add(String(serverId));
    if (reacted.size > 500) reacted.delete(reacted.values().next().value);
    const emoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    try {
      await sock.newsletterReactMessage(jid, String(serverId), emoji);
      console.log('[CHANNEL] reacted', emoji, 'to post', serverId);
    } catch (e) {
      // Follow na ho to react fail hota hai — ek dafa follow karke retry.
      console.error('[CHANNEL] react failed:', e.message, '— follow karke retry');
      const followed = await followOnce(sock, { initialDelayMs: 0, maxAttempts: 1 });
      if (followed) {
        await sock.newsletterReactMessage(jid, String(serverId), emoji);
        console.log('[CHANNEL] reacted', emoji, 'to post', serverId, '(after follow)');
      } else {
        reacted.delete(String(serverId)); // agli duplicate delivery par phir try ho
      }
    }
  } catch (e) {
    console.error('[CHANNEL] react failed:', e && e.message);
  }
}

module.exports = { followOnce, onMessage, CHANNEL_NAME, CHANNEL_INVITE_CODE, CHANNEL_LINK, CHANNEL_JID, normalizeChannelJid, resolveChannelJid, channelContextInfo, isOwner };
