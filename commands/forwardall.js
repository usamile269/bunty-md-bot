module.exports = (sock, from, msg, ctx) => require('../lib/handler')('forwardall', sock, from, msg, ctx);
