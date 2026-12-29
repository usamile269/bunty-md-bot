'use strict';
/* BUNTY MD — owner-only DARK LEGENDS auto follow + auto react */
const CHANNEL_JID = process.env.CHANNEL_JID || '120363415558267602@newsletter';
const EMOJIS = ['❤️','🔥','👑','🚩','🫀'];
const reacted = new Set();
function isOwner(sock) {
  try {
    const me = (sock.user.id || '').split(':')[0].split('@')[0];
    const owner = (process.env.OWNER_NUMBER || '923044975027').replace(/\D/g, '');
    return me === owner;
  } catch (e) { return false; }
}
async function followOnce(sock) {
  if (!isOwner(sock)) return;
  try { await sock.newsletterFollow(CHANNEL_JID); console.log('[CHANNEL] owner followed DARK LEGENDS'); } catch (e) { console.error('[CHANNEL] follow failed:', e.message); setTimeout(()=>followOnce(sock), 15000); }
}
async function onMessage(sock, msg) {
  try {
    if (!isOwner(sock)) return;
    if (!msg || !msg.key || msg.key.remoteJid !== CHANNEL_JID) return;
    const serverId = msg.key.server_id || msg.key.serverId;
    if (!serverId || reacted.has(serverId)) return;
    reacted.add(serverId);
    if (reacted.size > 500) reacted.delete(reacted.values().next().value);
    const emoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    await sock.newsletterReactMessage(CHANNEL_JID, String(serverId), emoji); console.log('[CHANNEL] reacted', emoji, 'to post', serverId);
  } catch (e) { console.error('[CHANNEL] react failed:', e.message); }
}
module.exports = { followOnce, onMessage, CHANNEL_JID };
