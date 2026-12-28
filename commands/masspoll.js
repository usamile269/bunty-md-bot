module.exports = (sock, from, msg, ctx) => require('../lib/handler')('masspoll', sock, from, msg, ctx);
