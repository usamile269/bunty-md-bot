'use strict';
/* ALI KING MD — one pro footer everywhere: exactly > *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷* (once, at the end). */
const FOOTER = '\n\n> *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷*';
const FOOTER_LINE = '> *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷*';

/* Owner .setfooter se custom footer (botData.customFooter, Mongo persisted).
   null = default ALI KING MD footer. */
let customFooterLine = null;
function setCustomFooter(text) {
  const t = String(text || '').trim().slice(0, 80);
  customFooterLine = t ? (t.startsWith('>') ? t : '> ' + t) : null;
  return customFooterLine;
}
const getFooterLine = () => customFooterLine || FOOTER_LINE;
const getFooter = () => '\n\n' + getFooterLine();

// Trailing footer variants this bot used before — stripped so the exact
// footer is never duplicated and never left in an old style.
const TRAILING_FOOTERS = [
  /(?:\s*\n\s*)*>\s*\*?(?:ALI KING MD|BUNTY MD)(?:\s*🍸)?\*?\s*$/i,
  /(?:\s*\n\s*)*>\s*\*Downloaded by[^*\n]*\*\s*$/i,
  /(?:\s*\n\s*)*>\s*\*?DOWNLOAD BY[^*\n]*MD\*?\s*$/i,
  /(?:\s*\n\s*)*>\s*\*?Downloaded by[^*\n]*\*?\s*$/i,
];

// Last line footer-like hai? Unicode fancy letters (𝐴𝐿𝐼 𝐾𝐼𝑁𝐺) NFKD se
// normal ho jate hain. Sirf footer-style lines strip hoti hain:
// "> *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷*", "> © POWERED BY 💚𝐴𝐿𝐼 𝐾𝐼𝑁𝐺🤍 MD", "© ALI KING MD" waghera.
// Normal sentence jisme ALI KING MD aaye, wo nahi urta.
function isFooterLine(line) {
  const raw = String(line || '').trim();
  if (!raw || raw.length > 70) return false;
  const norm = raw.normalize('NFKD').replace(/[^\x00-\x7F]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (/^>?\s*©?\s*powered by\b/i.test(norm)) return true;
  if (/^>\s*\*?\s*(?:bunty|ali\s*king)\s*md\b[^a-z]*$/i.test(norm)) return true;
  if (/^©\s*.*\b(?:bunty|ali\s*king)\s*md\b[^a-z]*$/i.test(norm)) return true;
  if (/^\*?\s*(?:bunty|ali\s*king)\s*md\s*\*?$/i.test(norm)) return true;
  if (/^>?\s*\*?\s*(downloaded|download) by\b/i.test(norm)) return true;
  return false;
}

function stripFooters(text) {
  let t = String(text == null ? '' : text).replace(/\s+$/, '');
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of TRAILING_FOOTERS) {
      if (re.test(t)) { t = t.replace(re, '').replace(/\s+$/, ''); changed = true; }
    }
    if (customFooterLine && t.endsWith(customFooterLine)) {
      t = t.slice(0, -customFooterLine.length).replace(/\s+$/, '');
      changed = true;
    }
    const lines = t.split('\n');
    // Aakhri non-empty line footer hai to hatao (bar bar, taake 2-3 purane
    // footer ek saath hon to sab saaf hon, phir exact ek footer lage).
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].trim()) continue;
      if (isFooterLine(lines[i])) {
        t = lines.slice(0, i).join('\n').replace(/\s+$/, '');
        changed = true;
      }
      break;
    }
  }
  return t;
}

function withFooter(text) {
  const t = stripFooters(text);
  return t ? t + getFooter() : getFooterLine();
}

// Apply the footer to a Baileys payload in place (and return it).
// Text/caption payloads get it at the end; image/video/audio/document
// without a caption get the footer as their caption. Stickers, polls,
// reactions, deletes and edits cannot carry a footer and are untouched.
function applyFooter(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  if (payload.__noFooter) { delete payload.__noFooter; return payload; }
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

module.exports = { FOOTER, FOOTER_LINE, stripFooters, withFooter, applyFooter, wrapSock, setCustomFooter, getFooterLine, getFooter };
