module.exports = (sock, from, msg, ctx) => require('../lib/handler')('chpoll', sock, from, msg, ctx);
