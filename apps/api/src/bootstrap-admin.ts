import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { registerSchema } from '@civiq/shared';
import { Database } from './lib/database.js';
import { parseEnvironment } from './config.js';
import { AuthService } from './modules/auth/service.js';
import { createMailer } from './modules/auth/mailer.js';

const database = new Database();
async function main() {
  if (!process.stdin.isTTY)
    throw new Error('Administrator setup requires an interactive terminal.');
  const config = parseEnvironment(process.env);
  if (!config.MONGODB_URI)
    throw new Error('Configure MONGODB_URI in the root .env first.');
  // A muted terminal prevents passwords appearing in terminal output or shell history.
  const output = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  const reader = createInterface({
    input: process.stdin,
    output,
    terminal: true,
  });
  const ask = async (label: string) => {
    process.stdout.write(label);
    const value = await reader.question('');
    process.stdout.write('\n');
    return value;
  };
  try {
    const name = await ask('Administrator name (input hidden): ');
    const email = await ask('Administrator email (input hidden): ');
    const password = await ask('Password, 12–128 characters (input hidden): ');
    const confirmation = await ask('Repeat password (input hidden): ');
    if (password !== confirmation) throw new Error('Passwords do not match.');
    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success)
      throw new Error(
        'Use a name of at least 2 characters, a valid email and a password of 12–128 characters.',
      );
    await database.connect(config.MONGODB_URI);
    const auth = new AuthService(
      database.connection,
      createMailer(config),
      config.WEB_ORIGIN,
    );
    await auth.initialize();
    await auth.bootstrapAdmin(parsed.data);
    console.log('Administrator created. Sign in through the web application.');
  } finally {
    reader.close();
    await database.disconnect();
  }
}
main().catch(() => {
  console.error(
    'Administrator setup failed. Check configuration, input and whether an administrator already exists.',
  );
  process.exitCode = 1;
});
