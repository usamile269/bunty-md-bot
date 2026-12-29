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

// Last line footer-like hai? Unicode fancy letters (𝘽𝙐𝙉𝙏𝙔) NFKD se
// normal ho jate hain. Sirf footer-style lines strip hoti hain:
// "> *BUNTY MD*", "> © POWERED BY 💚𝘽𝙐𝙉𝙏𝙔🤍 MD", "© BUNTY MD" waghera.
// Normal sentence jisme BUNTY MD aaye, wo nahi urta.
function isFooterLine(line) {
  const raw = String(line || '').trim();
  if (!raw || raw.length > 70) return false;
  const norm = raw.normalize('NFKD').replace(/[^\x00-\x7F]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (/^>?\s*©?\s*powered by\b/i.test(norm)) return true;
  if (/^>\s*\*?\s*bunty\s*md\b[^a-z]*$/i.test(norm)) return true;
  if (/^©\s*.*\bbunty\s*md\b[^a-z]*$/i.test(norm)) return true;
  if (/^\*?\s*bunty\s*md\s*\*?$/i.test(norm)) return true;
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
