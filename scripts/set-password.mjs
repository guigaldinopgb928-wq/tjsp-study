import { randomBytes, scryptSync } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
// Hide password input; store only a salted scrypt hash.
let muted = false;
const output = new Writable({ write(chunk, encoding, callback) { if (!muted) process.stdout.write(chunk, encoding); callback(); } });
const input = createInterface({ input: process.stdin, output, terminal: true });
try {
  process.stdout.write('Nova senha privada (mínimo 12 caracteres): '); muted = true;
  const password = await input.question('');
  muted = false; process.stdout.write('\n');
  if(password.length < 12 || password.length > 256) throw new Error('Use uma senha de 12 a 256 caracteres.');
  const salt = randomBytes(16).toString('hex');
  const value = `scrypt:${salt}:${scryptSync(password,salt,64).toString('hex')}`;
  const file = '.env.local';
  let env = await readFile(file,'utf8').catch(()=>'');
  env = /^TJSP_PASSWORD_HASH=.*$/m.test(env) ? env.replace(/^TJSP_PASSWORD_HASH=.*$/m, `TJSP_PASSWORD_HASH=${value}`) : `${env.trimEnd()}\nTJSP_PASSWORD_HASH=${value}\n`;
  await writeFile(file, env, { mode: 0o600 });
  console.log('Senha configurada. Reinicie o servidor; o hash foi salvo em .env.local.');
} finally { input.close(); }
