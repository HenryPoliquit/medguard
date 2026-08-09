// pg is CommonJS and does not expose named ESM exports — `import { Pool }` resolves
// to undefined. Default-import the namespace and destructure.
import pg from 'pg';

const { Pool } = pg;
import fastifyPlugin from 'fastify-plugin';
import { poolConfig } from '../config/db.js';

async function dbConnector(fastify, options) {
  const pool = new Pool(poolConfig());

  // Test the connection
  try {
    await pool.query('SELECT NOW()');
    fastify.log.info('Database connection established');
  } catch (err) {
    fastify.log.error('Database connection failed', err);
  }

  // Make the pool available through the fastify instance
  fastify.decorate('pg', {
    pool: pool,
    query: (text, params) => pool.query(text, params)
  });

  // Close the pool when the fastify instance is closed
  fastify.addHook('onClose', async (instance) => {
    await pool.end();
    instance.log.info('Database connection closed');
  });
}

export default fastifyPlugin(dbConnector); 