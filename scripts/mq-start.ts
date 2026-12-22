/**
 * Makes sure the local RabbitMQ broker is running.
 *
 * Windows: RabbitMQ is installed as the "RabbitMQ" service (choco install rabbitmq).
 * Other platforms: falls back to a Docker container named fruitbowl-rabbitmq.
 *
 * AMQP: amqp://guest:guest@127.0.0.1:5672 (local guest account, loopback only)
 * UI:   http://127.0.0.1:15672 after running scripts/mq-setup.cmd as Administrator once.
 */
import { spawnSync } from 'node:child_process';
import net from 'node:net';

const PORT = 5672;
const CONTAINER = 'fruitbowl-rabbitmq';
const VOLUME = 'fruitbowl-rabbitmq-data';
const IMAGE = 'rabbitmq:4-management-alpine';
const USER = process.env.RABBITMQ_DEFAULT_USER || 'fruitbowl';
const PASS = process.env.RABBITMQ_DEFAULT_PASS || 'fruitbowl';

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

async function waitForPort(port: number, timeoutMs = 60000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await portOpen(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function printReady() {
  console.log('[mq] RabbitMQ is running on 127.0.0.1:5672');
  console.log('[mq] AMQP URL:', process.env.RABBITMQ_URL || 'amqp://guest:guest@127.0.0.1:5672');
}

function startWindowsService(): void {
  const query = spawnSync('sc', ['query', 'RabbitMQ'], { encoding: 'utf8', windowsHide: true });
  if (query.status !== 0) {
    throw new Error('The RabbitMQ Windows service is not installed. Install it with: choco install rabbitmq -y');
  }
  console.log('[mq] Starting Windows service RabbitMQ ...');
  const start = spawnSync('sc', ['start', 'RabbitMQ'], { encoding: 'utf8', windowsHide: true });
  if (start.status !== 0 && !/1056|already/i.test(start.stdout + start.stderr)) {
    throw new Error('Could not start the RabbitMQ service. Run this from an Administrator terminal.\n' + (start.stderr || start.stdout).trim());
  }
}

function startDockerContainer(): void {
  const info = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', windowsHide: true });
  if (info.status !== 0) {
    throw new Error('Docker is not running and no local RabbitMQ was found. Start Docker Desktop or install RabbitMQ.');
  }
  const existing = spawnSync('docker', ['ps', '-a', '--filter', `name=^/${CONTAINER}$`, '--format', '{{.Names}}'], { encoding: 'utf8', windowsHide: true });
  if (existing.status === 0 && existing.stdout.trim() === CONTAINER) {
    console.log(`[mq] Starting existing container ${CONTAINER} ...`);
    const started = spawnSync('docker', ['start', CONTAINER], { encoding: 'utf8', windowsHide: true });
    if (started.status !== 0) throw new Error(started.stderr.trim() || 'docker start failed');
  } else {
    console.log(`[mq] Creating container ${CONTAINER} (${IMAGE}) ...`);
    const run = spawnSync('docker', [
      'run', '-d',
      '--name', CONTAINER,
      '--restart', 'unless-stopped',
      '-p', '127.0.0.1:5672:5672',
      '-p', '127.0.0.1:15672:15672',
      '-e', `RABBITMQ_DEFAULT_USER=${USER}`,
      '-e', `RABBITMQ_DEFAULT_PASS=${PASS}`,
      '-v', `${VOLUME}:/var/lib/rabbitmq`,
      IMAGE,
    ], { encoding: 'utf8', windowsHide: true });
    if (run.status !== 0) throw new Error(run.stderr.trim() || 'docker run failed');
  }
}

async function main() {
  if (await portOpen(PORT)) {
    printReady();
    return;
  }

  if (process.platform === 'win32') startWindowsService();
  else startDockerContainer();

  if (!(await waitForPort(PORT))) {
    throw new Error('RabbitMQ did not open port 5672 in time.');
  }
  printReady();
  console.log('[mq] Stop it with: npm run mq:stop');
}

main().catch((error) => {
  console.error('[mq]', error instanceof Error ? error.message : error);
  process.exit(1);
});
