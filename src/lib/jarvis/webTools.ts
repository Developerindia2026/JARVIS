import { tavily } from '@tavily/core';
import { tool } from 'ai';
import { z } from 'zod';
import { cache } from '@/lib/cache';

const FETCH_TIMEOUT_MS = 4_000;

// Created once, reused across requests
const tvly = tavily({ apiKey: process.env.WEBSEARCH });

const fetchJson = async (url: string) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
};

type GeoLocation = {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
};

export const webTools = {
  getCurrentWeather: tool({
    description: 'Get current weather of a city.',
    inputSchema: z.object({
      city: z.string().describe('City name'),
    }),
    execute: async ({ city }) => {
      try {
        const name = city.trim().toLowerCase();
        const cacheKey = `weather_${name}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        // City coordinates don't change, so cache them for a day
        const geoKey = `geo_${name}`;
        let location = cache.get<GeoLocation>(geoKey);

        if (!location) {
          const geoData = await fetchJson(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1`
          );
          location = geoData.results?.[0] as GeoLocation | undefined;
          if (!location) return { error: 'City not found' };
          cache.set(geoKey, location, 86400);
        }

        const { current } = await fetchJson(
          `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m`
        );

        const result = {
          city: location.name,
          country: location.country,
          temperature: current.temperature_2m + '°C',
          feelsLike: current.apparent_temperature + '°C',
          humidity: current.relative_humidity_2m + '%',
          windSpeed: current.wind_speed_10m + ' km/h',
          weatherCode: current.weather_code,
          time: current.time,
        };

        // 10 minutes, so "current" weather stays current
        cache.set(cacheKey, result, 600);
        return result;
      } catch {
        return { error: 'Unable to fetch weather' };
      }
    },
  }),

  getWebSearch: tool({
    description: 'Search the web for fresh information.',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
    }),
    execute: async ({ query }) => {
      try {
        const cacheKey = `search_${query.trim().toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        const response = await tvly.search(query, {
          searchDepth: 'basic',
          maxResults: 3,
          timeout: 5, // seconds
        });

        // Send the model only what it needs
        const result = response.results.map((r) => ({
          title: r.title,
          content: r.content.slice(0, 500),
          url: r.url,
        }));

        cache.set(cacheKey, result, 600);
        return result;
      } catch {
        return { error: 'Unable to search the web' };
      }
    },
  }),
};
