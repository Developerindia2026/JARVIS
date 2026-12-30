import { connection } from 'next/server';
import { delhiWeather } from '@/lib/daily/weather';

/** GET /api/weather: Delhi now, for the widgets. Public data, so a CDN may answer for everyone. */
export async function GET() {
  // Not during the build
  await connection();
  try {
    return Response.json(await delhiWeather(), {
      headers: { 'Cache-Control': 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600' },
    });
  } catch (error) {
    console.error('[weather] Failed:', error);
    return Response.json({ message: 'Mausam abhi nahi mil raha' }, { status: 503 });
  }
}
