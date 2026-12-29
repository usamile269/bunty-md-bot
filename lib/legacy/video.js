'use strict';
/* .video — Asitha API engine (lib/asitha.js), footer caption included. */
module.exports = (sock, chatId, message, query) =>
  require('../asitha').playVideo('video', sock, chatId, message, query);
