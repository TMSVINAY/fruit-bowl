/**
 * Starts the local development PostgreSQL server as a detached process.
 * Data lives in ./.pgdata and survives restarts. Production uses DATABASE_URL.
 */
import { spawnSync } from 'node:child_process';
import { Client } from 'pg';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const PORT = Number(process.env.EMBEDDED_PG_PORT || 5433);
const DATABASE = 'fruitbowl';
const dataDir = path.resolve(process.cwd(), '.pgdata');
const logFile = path.resolve(process.cwd(), '.pgdata-server.log');

function platformPackage(): string {
  if (process.platform === 'win32') return `@embedded-postgres/windows-${process.arch === 'ia32' ? 'ia32' : 'x64'}`;
  return `@embedded-postgres/${process.platform}-${process.arch}`;
}

function binary(name: string): string {
  const ext = process.platform === 'win32' ? '.exe' : '';
  return path.resolve(process.cwd(), 'node_modules', platformPackage(), 'native', 'bin', `${name}${ext}`);
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const finish = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(700);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });
}

async function waitForPort(port: number, timeoutMs = 20000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await portOpen(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  return false;
}

async function main() {
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
    console.log('[db] Initialising PostgreSQL cluster in .pgdata (UTF-8) ...');
    const init = spawnSync(binary('initdb'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (init.status !== 0) {
      console.error(init.stdout);
      console.error(init.stderr);
      throw new Error('initdb could not create the local PostgreSQL cluster.');
    }
  }

  if (!(await portOpen(PORT))) {
    // A stale pid file can remain after an abrupt shutdown; Postgres rejects it if the PID is gone.
    const pidFile = path.join(dataDir, 'postmaster.pid');
    if (fs.existsSync(pidFile)) {
      const pid = Number(fs.readFileSync(pidFile, 'utf8').split('\n')[0]);
      let alive = false;
      if (Number.isFinite(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          alive = true;
        } catch {
          alive = false;
        }
      }
      if (!alive) fs.rmSync(pidFile, { force: true });
    }

    const pgCtl = binary('pg_ctl');
    const result = spawnSync(pgCtl, ['-D', dataDir, '-l', logFile, '-o', `-p ${PORT} -h 127.0.0.1`, '-w', 'start'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (result.status !== 0) {
      console.error(result.stdout);
      console.error(result.stderr);
      throw new Error('pg_ctl could not start PostgreSQL. See .pgdata/server.log');
    }
    if (!(await waitForPort(PORT))) throw new Error('PostgreSQL did not open port ' + PORT);
  }

  // Create the application database on first run (ignore "already exists").
  const client = new Client({ host: '127.0.0.1', port: PORT, user: 'postgres', database: 'postgres' });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE "${DATABASE}"`);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== '42P04') throw error;
  } finally {
    await client.end();
  }

  console.log(`[db] PostgreSQL is running on 127.0.0.1:${PORT} (database: ${DATABASE})`);
  console.log('[db] Stop it with: npm run db:stop');
}

main().catch((error) => {
  console.error('[db]', error instanceof Error ? error.message : error);
  process.exit(1);
});
