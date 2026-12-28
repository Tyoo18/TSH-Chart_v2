const UPSTREAM_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const UPSTREAM_TIMEOUT_MS = 7000;
const FRESH_TTL_MS = 15 * 60 * 1000;
const STALE_TTL_MS = 60 * 60 * 1000;
const CDN_CACHE_HEADER = "public, s-maxage=900, stale-while-revalidate=300";

interface MemoryCacheEntry {
  body: string;
  cachedAt: number;
}

let memoryCache: MemoryCacheEntry | null = null;

function isValidJson(raw: string): boolean {
  if (!raw.trim()) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object";
  } catch {
    return false;
  }
}

export async function GET(): Promise<Response> {
  const now = Date.now();
  if (memoryCache && now - memoryCache.cachedAt < FRESH_TTL_MS) {
    return new Response(memoryCache.body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": CDN_CACHE_HEADER,
      },
    });
  }

  try {
    const upstream = await fetch(UPSTREAM_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!upstream.ok) {
      if (memoryCache && now - memoryCache.cachedAt < STALE_TTL_MS) {
        return new Response(memoryCache.body, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
          },
        });
      }
      return new Response(
        JSON.stringify({ error: `Upstream HTTP ${upstream.status}` }),
        {
          status: 502,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    const body = await upstream.text();
    if (!isValidJson(body)) {
      if (memoryCache && now - memoryCache.cachedAt < STALE_TTL_MS) {
        return new Response(memoryCache.body, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
          },
        });
      }
      return new Response(
        JSON.stringify({ error: "Upstream returned invalid JSON" }),
        {
          status: 502,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    memoryCache = { body, cachedAt: now };
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": CDN_CACHE_HEADER,
      },
    });
  } catch {
    if (memoryCache && now - memoryCache.cachedAt < STALE_TTL_MS) {
      return new Response(memoryCache.body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      });
    }
    return new Response(JSON.stringify({ error: "Upstream unavailable" }), {
      status: 502,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
}
