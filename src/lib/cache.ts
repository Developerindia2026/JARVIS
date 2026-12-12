import nodeCache from "node-cache";

export const cache = new nodeCache({
  useClones: false,
  checkperiod: 600, // Check for expired keys every 10 minutes
  stdTTL: 3600, // Default TTL of 1 hour for cached items
});
