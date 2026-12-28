module.exports = (sock, from, msg, ctx) => require('../lib/handler')('anticall', sock, from, msg, ctx);
