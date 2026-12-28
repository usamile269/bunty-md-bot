module.exports = (sock, from, msg, ctx) => require('../lib/handler')('morse', sock, from, msg, ctx);
