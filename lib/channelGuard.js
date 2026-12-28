'use strict';
/* BUNTY MD — DARK LEGENDS channel guard.
   Every connected session: auto-follow on connect, re-follow check every
   2 minutes, and auto-react to every new post on the channel. */
const CHANNEL_JID = '120363415558267602@newsletter'; // DARK LEGENDS (only channel)
const CHECK_MS = 2 * 60 * 1000;
const EMOJIS = ['❤️', '🔥', '😍', '👏', '🥰', '💯', '✨', '🫶', '😘', '🤩'];

function extractServerId(msg) {
  const k = (msg && msg.key) || {};
  const cand = [k.server_id, k.serverId, msg && msg.server_id, msg && msg.serverId,
    msg && msg.newsletterServerId, k.id];
  for (const c of cand) {
    if (c !== undefined && c !== null && /^\d+$/.test(String(c))) return String(c);
  }
  return null;
}

async function ensureFollow(session) {
  if (!session || !session.isConnected || !session.sock) return false;
  try {
    await session.sock.newsletterFollow(CHANNEL_JID);
    session.sendLog('[CH-GUARD] DARK LEGENDS follow OK', 'success');
    return true;
  } catch (e) {
    session.sendLog('[CH-GUARD] follow failed: ' + (e && e.message), 'error');
    return false;
  }
}

function startChannelGuard(session) {
  stopChannelGuard(session);
  ensureFollow(session);
  session.channelGuardInterval = setInterval(() => { ensureFollow(session); }, CHECK_MS);
  if (session.channelGuardInterval.unref) session.channelGuardInterval.unref();
  return session.channelGuardInterval;
}

function stopChannelGuard(session) {
  if (session && session.channelGuardInterval) {
    clearInterval(session.channelGuardInterval);
    session.channelGuardInterval = null;
  }
}

/* Returns true if msg was a DARK LEGENDS channel post (handled here). */
async function handleChannelPost(session, msg) {
  if (!msg || !msg.key || msg.key.remoteJid !== CHANNEL_JID) return false;
  const serverId = extractServerId(msg);
  if (!serverId) {
    session.sendLog('[CH-GUARD] channel post without server id, react skipped', 'warning');
    return true;
  }
  if (!session._chReacted) session._chReacted = new Set();
  if (session._chReacted.has(serverId)) return true;
  session._chReacted.add(serverId);
  if (session._chReacted.size > 500) session._chReacted.delete(session._chReacted.values().next().value);
  const emoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
  try {
    await session.sock.newsletterReactMessage(CHANNEL_JID, serverId, emoji);
    session.sendLog(`[CH-GUARD] reacted ${emoji} to post ${serverId}`, 'success');
  } catch (e) {
    session._chReacted.delete(serverId); // allow retry on redelivery
    session.sendLog('[CH-GUARD] react failed: ' + (e && e.message), 'error');
  }
  return true;
}

module.exports = { CHANNEL_JID, CHECK_MS, EMOJIS, extractServerId, ensureFollow, startChannelGuard, stopChannelGuard, handleChannelPost };
