/**
 * Next.js startup hook. Starts the RabbitMQ notification worker once when the
 * Node.js server boots. Skipped for the edge runtime and during static builds.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Keep the long-running RabbitMQ worker on the persistent Docker service.
  // Vercel/serverless hosts should set RUN_NOTIFICATION_WORKER=false.
  if (process.env.VERCEL === '1' || process.env.RUN_NOTIFICATION_WORKER === 'false') return;
  try {
    const { ensureWorkers } = await import('@/lib/queue/workers');
    ensureWorkers();
  } catch (error) {
    console.error('[queue] Could not start the notification worker:', error);
  }
}
