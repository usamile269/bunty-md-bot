module.exports = (sock, from, msg, ctx) => require('../lib/handler')('poke', sock, from, msg, ctx);
