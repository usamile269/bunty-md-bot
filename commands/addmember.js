module.exports = (sock, from, msg, ctx) => require('../lib/handler')('addmember', sock, from, msg, ctx);
