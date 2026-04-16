import Redis from "ioredis";

const REDIS_URL = process.env.REDIS_URL;

let redisClient: Redis | null = null;
let redisAvailable = false;

if (REDIS_URL) {
  try {
    redisClient = new Redis(REDIS_URL, {
      maxRetriesPerRequest: 2,
      connectTimeout: 5000,
      lazyConnect: true,
    });

    redisClient.on("connect", () => {
      redisAvailable = true;
      console.log("[Redis] Conectado ao Redis");
    });

    redisClient.on("error", (err) => {
      redisAvailable = false;
      console.warn("[Redis] Erro de conexão, usando fallback PostgreSQL:", err.message);
    });

    redisClient.on("close", () => {
      redisAvailable = false;
    });

    redisClient.connect().catch(() => {
      redisAvailable = false;
    });
  } catch {
    redisAvailable = false;
    redisClient = null;
  }
} else {
  console.log("[Redis] REDIS_URL não configurada — usando fallback em memória");
}

// Cache em memória como fallback quando Redis não está disponível
const memoryCache = new Map<string, { value: string; expiresAt: number }>();

function memGet(key: string): string | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

function memSet(key: string, value: string, ttlSeconds: number): void {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

function memDel(key: string): void {
  memoryCache.delete(key);
}

// Interface pública do serviço Redis
export const cache = {
  async get(key: string): Promise<string | null> {
    if (redisAvailable && redisClient) {
      try {
        return await redisClient.get(key);
      } catch {
        return memGet(key);
      }
    }
    return memGet(key);
  },

  async set(key: string, value: string, ttlSeconds = 30): Promise<void> {
    if (redisAvailable && redisClient) {
      try {
        await redisClient.set(key, value, "EX", ttlSeconds);
        return;
      } catch {}
    }
    memSet(key, value, ttlSeconds);
  },

  async del(key: string): Promise<void> {
    if (redisAvailable && redisClient) {
      try {
        await redisClient.del(key);
        return;
      } catch {}
    }
    memDel(key);
  },

  isConnected(): boolean {
    return redisAvailable;
  },
};

// ─── Funções de negócio: localização de motoristas ───────────────────────────

const DRIVER_LOC_TTL = 30; // segundos — exatamente como a Uber (30s de TTL)
const DRIVER_LOC_PREFIX = "driver:loc:";

export interface DriverLocation {
  driverId: string;
  lat: number;
  lng: number;
  updatedAt: string;
  isOnline: boolean;
}

export async function setDriverLocation(loc: DriverLocation): Promise<void> {
  const key = `${DRIVER_LOC_PREFIX}${loc.driverId}`;
  await cache.set(key, JSON.stringify(loc), DRIVER_LOC_TTL);
}

export async function getDriverLocation(driverId: string): Promise<DriverLocation | null> {
  const key = `${DRIVER_LOC_PREFIX}${driverId}`;
  const raw = await cache.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DriverLocation;
  } catch {
    return null;
  }
}

export async function removeDriverLocation(driverId: string): Promise<void> {
  const key = `${DRIVER_LOC_PREFIX}${driverId}`;
  await cache.del(key);
}

export function isRedisConnected(): boolean {
  return redisAvailable;
}
