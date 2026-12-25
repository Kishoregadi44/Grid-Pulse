import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";

export interface NewsArticle {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string;
  image?: string | null;
}

export const Route = createFileRoute("/posts")({
  head: () => ({
    meta: [
      { title: "Posts — Grid Pulse" },
      {
        name: "description",
        content: "Latest Formula 1 news aggregated from Autosport, Motorsport.com and The Race.",
      },
    ],
  }),
  component: PostsPage,
});

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function PostsPage() {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [source, setSource] = useState<string>("All");
  const [visible, setVisible] = useState<number>(12);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/news")
      .then((r) => (r.ok ? r.json() : fetch("/static-api/news.json").then((s) => (s.ok ? s.json() : { articles: [] }))))
      .then((d: { articles?: NewsArticle[] }) => setArticles(d.articles ?? []))
      .catch(() => setArticles([]))
      .finally(() => setLoading(false));
  }, []);

  const publishers = ["All", ...Array.from(new Set(articles.map((a) => a.publisher)))];
  const filtered = source === "All" ? articles : articles.filter((a) => a.publisher === source);
  const shown = filtered.slice(0, visible);

  return (
    <PublicSiteLayout>
      <section className="min-h-screen bg-[#111216] pt-28 pb-24">
        <div className="mx-auto max-w-[1380px] px-6 sm:px-10">
          <div className="flex flex-col justify-between gap-6 border-b border-white/[0.08] pb-8 md:flex-row md:items-end">
            <div>
              <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
                Latest Posts
              </h1>
              <p className="mt-2.5 text-sm text-white/55">
                Formula 1 headlines from official publisher RSS feeds. Click any article to read
                at the original source.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {publishers.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setSource(p);
                    setVisible(12);
                  }}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                    source === p
                      ? "bg-[#e10600] text-white"
                      : "border border-white/15 text-white/65 hover:border-white/40 hover:text-white"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="aspect-[16/11] animate-pulse rounded-xl bg-white/[0.04]" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <p className="mt-16 text-center text-sm text-white/50">
              No articles available right now. Please check back later.
            </p>
          ) : (
            <>
              <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((article) => (
                  <a
                    key={article.url}
                    href={article.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group overflow-hidden rounded-xl border border-white/[0.07] bg-[#161820] transition-colors hover:border-white/20"
                  >
                    <div className="aspect-video w-full overflow-hidden bg-[#0c0e13]">
                      {article.image ? (
                        <img
                          src={article.image}
                          alt={article.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center font-mono text-xs uppercase tracking-[0.18em] text-white/25">
                          {article.publisher}
                        </div>
                      )}
                    </div>
                    <div className="p-5">
                      <h2 className="line-clamp-2 text-[17px] font-bold leading-snug text-white transition-colors group-hover:text-[#e10600]">
                        {article.title}
                      </h2>
                      <div className="mt-3 flex items-center justify-between text-xs">
                        <span className="font-medium text-[#e10600]">{article.publisher}</span>
                        <span className="text-white/45">{formatDate(article.publishedAt)}</span>
                      </div>
                    </div>
                  </a>
                ))}
              </div>

              {visible < filtered.length && (
                <div className="mt-12 text-center">
                  <button
                    type="button"
                    onClick={() => setVisible((v) => v + 12)}
                    className="rounded-full border border-white/20 px-7 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:border-white hover:bg-white/5"
                  >
                    Load More
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </PublicSiteLayout>
  );
}
