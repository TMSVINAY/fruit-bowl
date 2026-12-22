/**
 * Next.js startup hook. Starts the RabbitMQ notification worker once when the
 * Node.js server boots. Skipped for the edge runtime and during static builds.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { ensureWorkers } = await import('@/lib/queue/workers');
    ensureWorkers();
  } catch (error) {
    console.error('[queue] Could not start the notification worker:', error);
  }
}
