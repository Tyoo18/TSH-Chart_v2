const UPSTREAM_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";

export default async function handler(_req: Request): Promise<Response> {
  try {
    const upstream = await fetch(UPSTREAM_URL, {
      headers: { Accept: "application/json" },
    });

    if (!upstream.ok) {
      return new Response(
        JSON.stringify({ error: `Upstream HTTP ${upstream.status}` }),
        {
          status: 502,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const body = await upstream.text();
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=300",
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Upstream unavailable" }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
}
