const { Pool } = require('pg');
const fastifyPlugin = require('fastify-plugin');

async function dbConnector(fastify, options) {
  const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // Validate the DB cert by default; DB_SSL_INSECURE=true is an explicit
    // escape hatch for self-signed dev certs only.
    ssl: process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' }
      : false
  });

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

module.exports = fastifyPlugin(dbConnector); 