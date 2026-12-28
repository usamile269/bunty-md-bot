module.exports = (sock, from, msg, ctx) => require('../lib/handler')('chstatbulk', sock, from, msg, ctx);
