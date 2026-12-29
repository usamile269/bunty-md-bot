'use strict';
/* BUNTY MD — one pro footer everywhere: exactly > *BUNTY MD* (once, at the end). */
const FOOTER = '\n\n> *BUNTY MD*';
const FOOTER_LINE = '> *BUNTY MD*';

// Trailing footer variants this bot used before — stripped so the exact
// footer is never duplicated and never left in an old style.
const TRAILING_FOOTERS = [
  /(?:\s*\n\s*)*>\s*\*?BUNTY MD(?:\s*🍸)?\*?\s*$/i,
  /(?:\s*\n\s*)*>\s*\*Downloaded by[^*\n]*\*\s*$/i,
  /(?:\s*\n\s*)*>\s*\*?DOWNLOAD BY[^*\n]*MD\*?\s*$/i,
  /(?:\s*\n\s*)*>\s*\*?Downloaded by[^*\n]*\*?\s*$/i,
];

function stripFooters(text) {
  let t = String(text == null ? '' : text).replace(/\s+$/, '');
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of TRAILING_FOOTERS) {
      if (re.test(t)) { t = t.replace(re, '').replace(/\s+$/, ''); changed = true; }
    }
  }
  return t;
}

function withFooter(text) {
  const t = stripFooters(text);
  return t ? t + FOOTER : FOOTER_LINE;
}

// Apply the footer to a Baileys payload in place (and return it).
// Text/caption payloads get it at the end; image/video/audio/document
// without a caption get the footer as their caption. Stickers, polls,
// reactions, deletes and edits cannot carry a footer and are untouched.
function applyFooter(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  if (payload.react || payload.delete || payload.edit || payload.poll || payload.sticker) return payload;
  if (typeof payload.text === 'string') {
    payload.text = withFooter(payload.text);
  } else if (payload.image || payload.video || payload.audio || payload.document) {
    payload.caption = withFooter(payload.caption || '');
  } else if (typeof payload.caption === 'string') {
    payload.caption = withFooter(payload.caption);
  }
  return payload;
}

// Wrap a socket so EVERY sendMessage carries the exact footer once —
// handler, extra, legacy and index.js sends alike, no duplicates.
function wrapSock(sock) {
  if (!sock || sock.__buntyFooterWrapped || typeof sock.sendMessage !== 'function') return sock;
  const original = sock.sendMessage.bind(sock);
  sock.sendMessage = (jid, payload, options) => original(jid, applyFooter(payload), options);
  sock.__buntyFooterWrapped = true;
  return sock;
}

module.exports = { FOOTER, FOOTER_LINE, stripFooters, withFooter, applyFooter, wrapSock };
