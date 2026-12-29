import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Database } from './lib/database.js';
import { parseEnvironment } from './config.js';
import { AuthService } from './modules/auth/service.js';
import { createMailer } from './modules/auth/mailer.js';

// Local development only: creates throwaway accounts for trying each role and
// writes their logins to a git-ignored file instead of printing them.
const outputFile = resolve(
  import.meta.dirname,
  '../../../.cache/test-accounts.local.md',
);
const database = new Database();
const password = () => `Civiq-${randomBytes(9).toString('base64url')}`;

async function main() {
  const config = parseEnvironment(process.env);
  if (config.NODE_ENV === 'production')
    throw new Error('Refusing to seed test accounts in production.');
  if (!config.MONGODB_URI?.includes('127.0.0.1'))
    throw new Error('Test accounts are only seeded into a local database.');
  await database.connect(config.MONGODB_URI);
  const auth = new AuthService(
    database.connection,
    createMailer(config),
    config.WEB_ORIGIN,
  );
  await auth.initialize();

  const admin = {
    name: 'Test Administrator',
    email: 'admin@civiq.test',
    password: password(),
  };
  const authority = {
    name: 'Test Roads Team',
    email: 'roads@civiq.test',
    password: password(),
  };
  const citizen = {
    name: 'Test Resident',
    email: 'resident@civiq.test',
    password: password(),
  };

  const adminUser = await auth.bootstrapAdmin(admin);
  await auth.createAuthority(authority, adminUser);
  await auth.register(citizen);

  const rows = [admin, authority, citizen]
    .map(
      (account, index) =>
        `| ${['Administrator', 'Authority', 'Citizen'][index]} | ${account.email} | ${account.password} |`,
    )
    .join('\n');
  await mkdir(dirname(outputFile), { recursive: true });
  await writeFile(
    outputFile,
    `# Local test accounts\n\nLocal database only. Sign in at ${config.WEB_ORIGIN}/sign-in.\n\n| Role | Email | Password |\n| --- | --- | --- |\n${rows}\n`,
    { mode: 0o600 },
  );
  console.log(`Test accounts created. Logins saved to ${outputFile}`);
}

main()
  .catch((error: unknown) => {
    console.error(
      'Seeding failed. An administrator may already exist in this database.',
      error instanceof Error ? error.message : '',
    );
    process.exitCode = 1;
  })
  .finally(() => database.disconnect());
