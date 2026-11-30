// Shared by the API pool, the db scripts and the integration tests.
function poolConfig() {
  return {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // DB_SSL_INSECURE=true is for self-signed dev certs only.
    ssl: process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' }
      : false,
  };
}

// The operator's login (schema, imports, grants); the API's own login stays least-privileged.
function adminPoolConfig() {
  const config = poolConfig();
  if (!process.env.DB_ADMIN_USER) return config;
  return { ...config, user: process.env.DB_ADMIN_USER, password: process.env.DB_ADMIN_PASSWORD };
}

export { poolConfig, adminPoolConfig };