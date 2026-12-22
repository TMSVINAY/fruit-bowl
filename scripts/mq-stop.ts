/** Stops the local RabbitMQ broker started by `npm run mq:start`. */
import { spawnSync } from 'node:child_process';

const CONTAINER = 'fruitbowl-rabbitmq';

if (process.platform === 'win32') {
  const result = spawnSync('sc', ['stop', 'RabbitMQ'], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout || 'Could not stop the RabbitMQ service (run from an Administrator terminal).');
    process.exit(result.status ?? 1);
  }
  console.log('[mq] RabbitMQ stopped.');
} else {
  const result = spawnSync('docker', ['stop', CONTAINER], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout || 'Could not stop RabbitMQ (is the container running?).');
    process.exit(result.status ?? 1);
  }
  console.log('[mq] RabbitMQ stopped.');
}
