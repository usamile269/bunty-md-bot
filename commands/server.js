module.exports = (sock, from, msg, ctx) => require('../lib/handler')('server', sock, from, msg, ctx);
