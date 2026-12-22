/** Stops the local embedded PostgreSQL server started by `npm run db:start`. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), '.pgdata');

function platformPackage(): string {
  if (process.platform === 'win32') return `@embedded-postgres/windows-${process.arch === 'ia32' ? 'ia32' : 'x64'}`;
  return `@embedded-postgres/${process.platform}-${process.arch}`;
}

const ext = process.platform === 'win32' ? '.exe' : '';
const pgCtl = path.resolve(process.cwd(), 'node_modules', platformPackage(), 'native', 'bin', `pg_ctl${ext}`);
const result = spawnSync(pgCtl, ['-D', dataDir, '-m', 'fast', 'stop'], { encoding: 'utf8', windowsHide: true });
if (result.status !== 0) {
  console.error(result.stderr || result.stdout || 'Could not stop PostgreSQL (it may not be running).');
  process.exit(result.status ?? 1);
}
console.log('[db] PostgreSQL stopped.');
