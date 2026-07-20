// One place that builds the node-postgres Pool options from DB_* env, including
// the SSL policy. Imported by the API pool (src/db), the enrichment script, and
// the integration test so the connection config can't drift between them.
function poolConfig() {
  return {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // Validate the DB cert by default; DB_SSL_INSECURE=true is an explicit
    // escape hatch for self-signed dev certs only.
    ssl: process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' }
      : false,
  };
}

module.exports = { poolConfig };
