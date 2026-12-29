'use strict';
/* .song/.play — Asitha API engine (lib/asitha.js), footer caption included. */
module.exports = (sock, chatId, message, query) =>
  require('../asitha').playVideo('audio', sock, chatId, message, query);
