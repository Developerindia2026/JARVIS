/** Called once by Next.js when the server starts. */
export async function register() {
  // Serverless hosts stop between requests, so a clock cannot run there
  if (process.env.NEXT_RUNTIME === 'nodejs' && !process.env.VERCEL) {
    const { startClock } = await import('./lib/schedule/clock');
    startClock();
  }
}
