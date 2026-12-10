const serverless = require('serverless-http');
const { app, ensureDbReady } = require('../../server');

const handler = serverless(app);

module.exports.handler = async (event, context) => {
    await ensureDbReady();
    return handler(event, context);
};

