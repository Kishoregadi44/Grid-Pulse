import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

const NEWS_FEEDS: ReadonlyArray<{ publisher: string; url: string }> = [
  { publisher: "Autosport", url: "https://www.autosport.com/rss/f1/news/" },
  { publisher: "Motorsport.com", url: "https://www.motorsport.com/rss/f1/news/" },
  { publisher: "The Race", url: "https://www.the-race.com/feed/" },
];

interface NewsArticle {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string;
  image: string | null;
}

function decodeEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeEntities(m[1]) : "";
}

function extractImage(block: string): string | null {
  const mediaMatch = block.match(/<(?:media:content|media:thumbnail|enclosure)[^>]+url=["'](https:\/\/[^"']+)["']/i);
  if (mediaMatch) return mediaMatch[1];
  const imgMatch = block.match(/<img[^>]+src=["'](https:\/\/[^"']+)["']/i);
  return imgMatch ? imgMatch[1] : null;
}

async function handleNewsApi(request: Request): Promise<Response> {
  const cacheUrl = new URL(request.url);
  cacheUrl.search = "";
  const cacheKey = new Request(cacheUrl.toString());
  const edgeCache = (globalThis as { caches?: { default?: Cache } }).caches?.default;

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) return cached;
  }

  const articles: (NewsArticle & { ts: number })[] = [];
  const seen = new Set<string>();
  const sources: Array<{ publisher: string; count: number; error?: string }> = [];

  await Promise.all(
    NEWS_FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, {
          headers: { "User-Agent": "GridPulse-News/1.0" },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) {
          sources.push({ publisher: feed.publisher, count: 0, error: `HTTP ${res.status}` });
          return;
        }
        const xml = await res.text();
        const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
        let count = 0;
        for (const item of items) {
          const title = extractTag(item, "title");
          const link = extractTag(item, "link");
          const pub = extractTag(item, "pubDate");
          if (!title || !link) continue;
          const key = title.toLowerCase();
          if (seen.has(key)) continue;
          const ts = Date.parse(pub);
          if (!Number.isFinite(ts)) continue;
          seen.add(key);
          articles.push({
            title,
            url: link,
            publisher: feed.publisher,
            publishedAt: new Date(ts).toISOString(),
            image: extractImage(item),
            ts,
          });
          count++;
        }
        sources.push({ publisher: feed.publisher, count });
      } catch (err) {
        sources.push({ publisher: feed.publisher, count: 0, error: String(err).slice(0, 80) });
      }
    }),
  );

  articles.sort((a, b) => b.ts - a.ts);
  const cleaned: NewsArticle[] = articles.slice(0, 80).map(({ ts: _ts, ...rest }) => rest);

  if (cleaned.length === 0) {
    return new Response(JSON.stringify({ sources, articles: [] }), {
      status: 503,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }

  const response = new Response(
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      sources,
      articles: cleaned,
    }),
    {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=1800, s-maxage=1800, stale-while-revalidate=86400",
      },
    },
  );

  if (edgeCache) {
    await edgeCache.put(cacheKey, response.clone());
  }
  return response;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const url = new URL(request.url);
    if (url.pathname === "/api/news" && request.method === "GET") {
      return handleNewsApi(request);
    }

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
