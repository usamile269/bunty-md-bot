module.exports = (sock, from, msg, ctx) => require('../lib/handler')('whois', sock, from, msg, ctx);
