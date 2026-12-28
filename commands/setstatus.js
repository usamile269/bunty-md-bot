module.exports = (sock, from, msg, ctx) => require('../lib/handler')('setstatus', sock, from, msg, ctx);
