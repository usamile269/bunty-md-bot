module.exports = (sock, from, msg, ctx) => require('../lib/handler')('kick', sock, from, msg, ctx);
