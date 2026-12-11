export function databaseConfig(raw = process.env.DATABASE_URL) {
  if (!raw?.trim()) throw new Error("DATABASE_URL não configurada");
  const parsed = new URL(raw.trim());
  if (!['mysql:', 'mariadb:'].includes(parsed.protocol)) throw new Error('Use uma conexão MySQL/TiDB.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  const sslParam = parsed.searchParams.get('ssl');
  let ssl = { rejectUnauthorized: true };
  if (sslParam) {
    const requested = JSON.parse(sslParam);
    if (requested === false && local) ssl = undefined;
    else if (requested && typeof requested === 'object' && requested.rejectUnauthorized !== false) ssl = requested;
    else throw new Error('TLS só pode ser desativado para um banco local.');
  }
  return {
    host: parsed.hostname, port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')), ssl,
    timezone: 'Z', charset: 'utf8mb4', connectTimeout: 10000,
  };
}
