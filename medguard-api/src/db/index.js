const { Pool } = require('pg');
const fastifyPlugin = require('fastify-plugin');
const { poolConfig } = require('../config/db');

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

module.exports = fastifyPlugin(dbConnector); 