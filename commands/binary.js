module.exports = (sock, from, msg, ctx) => require('../lib/handler')('binary', sock, from, msg, ctx);
