module.exports = (sock, from, msg, ctx) => require('../lib/handler')('sendto', sock, from, msg, ctx);
