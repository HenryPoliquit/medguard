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

// Finish requests in flight (a paid chat turn among them) on Cloud Run's SIGTERM.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    app.close().then(() => process.exit(0), () => process.exit(1));
  });
}

await start(); 