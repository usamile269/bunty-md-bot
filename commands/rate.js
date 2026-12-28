module.exports = (sock, from, msg, ctx) => require('../lib/handler')('rate', sock, from, msg, ctx);
