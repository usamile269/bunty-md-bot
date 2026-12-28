module.exports = (sock, from, msg, ctx) => require('../lib/handler')('ping', sock, from, msg, ctx);
