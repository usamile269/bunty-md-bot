module.exports = (sock, from, msg, ctx) => require('../lib/handler')('wordcount', sock, from, msg, ctx);
