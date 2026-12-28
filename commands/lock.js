module.exports = (sock, from, msg, ctx) => require('../lib/handler')('lock', sock, from, msg, ctx);
