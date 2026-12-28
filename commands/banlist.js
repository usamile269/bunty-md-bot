module.exports = (sock, from, msg, ctx) => require('../lib/handler')('banlist', sock, from, msg, ctx);
