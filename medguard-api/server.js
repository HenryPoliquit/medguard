import app from './src/app.js';
import config from './src/config/index.js';

const start = async () => {
  try {
    await app.listen({ 
      port: config.server.port, 
      host: config.server.host 
    });
    app.log.info(`Server listening on ${config.server.host}:${config.server.port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

// Cloud Run sends SIGTERM on every deploy and scale-in: finish the requests in flight (a chat turn
// already paid for among them) before exiting, rather than dropping them.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    app.close().then(() => process.exit(0), () => process.exit(1));
  });
}

await start(); 