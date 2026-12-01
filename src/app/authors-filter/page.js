"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Navbar from "@/components/navbar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { fetchWithProgress } from "@/lib/streamClient";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Layers,
  UserCheck,
  AlertTriangle,
} from "lucide-react";

const PROVIDER_BADGE = {
  openalex: "bg-blue-50 text-blue-700 border-blue-200",
  dblp: "bg-emerald-50 text-emerald-700 border-emerald-200",
  google_scholar: "bg-purple-50 text-purple-700 border-purple-200",
  arxiv: "bg-amber-50 text-amber-800 border-amber-200",
};

const PROVIDER_NAME = {
  openalex: "OpenAlex",
  dblp: "DBLP",
  google_scholar: "Google Scholar",
  arxiv: "arXiv",
};

function AuthorSearchResults() {
  const searchParams = useSearchParams();
  const name = searchParams.get("name")?.trim() || "";
  const sourcesParam = searchParams.get("sources") || "dblp,openalex,google_scholar,arxiv";
  const router = useRouter();

  const [authors, setAuthors] = useState([]);
  const [sourceStatuses, setSourceStatuses] = useState({});
  const [filterText, setFilterText] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!name) {
      setError("No author name provided. Please return to the search page.");
      setAuthors([]);
      return;
    }

    const controller = new AbortController();
    const fetchResults = async () => {
      try {
        setLoading(true);
        setLoadingProgress(5);
        setLoadingMessage("Initializing scholarly search...");
        setSourceStatuses({});
        setError(null);

        const data = await fetchWithProgress(
          `/api/dblp/searchAuthor?query=${encodeURIComponent(name)}&sources=${encodeURIComponent(
            sourcesParam
          )}&stream=1`,
          {
            signal: controller.signal,
            onEvent: (evt) => {
              if (typeof evt.percent === "number") {
                setLoadingProgress(evt.percent);
              }
              if (evt.message) {
                setLoadingMessage(evt.message);
              }
              if (evt.type === "source_status" && evt.source && evt.status) {
                setSourceStatuses((prev) => ({
                  ...prev,
                  [evt.source]: evt.status,
                }));
              }
            },
          }
        );

        if (controller.signal.aborted) return;

        setSourceStatuses(data?.sourceStatuses || {});
        setLoadingProgress(100);

        if (Array.isArray(data?.authors) && data.authors.length > 0) {
          setAuthors(data.authors);
        } else {
          setAuthors([]);
          setError("No matching author profiles were found across the enabled sources.");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err?.message || "Error fetching authors. Please try again.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchResults();
    return () => {
      controller.abort();
    };
  }, [name, sourcesParam]);

  const handleAuthorSelection = (author) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("name");
    nextParams.set("author", author?.name || name);
    if (author?.pid) {
      nextParams.set("pid", author.pid);
    }
    if (author?.provider) {
      nextParams.set("provider", author.provider);
    }
    nextParams.set("sources", sourcesParam);

    router.push(`/results-pub?${nextParams.toString()}`);
  };

  const handleExtractAllSources = () => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("name");
    nextParams.set("author", name);
    nextParams.set("sources", sourcesParam);
    router.push(`/results-pub?${nextParams.toString()}`);
  };

  const visibleAuthors = authors.filter((author) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return (
      author.name.toLowerCase().includes(q) ||
      (author.provider || "").toLowerCase().includes(q) ||
      author.notes.some((n) => n.toLowerCase().includes(q)) ||
      author.aliases.some((a) => a.toLowerCase().includes(q))
    );
  });

  const statusEntries = Object.entries(sourceStatuses);

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col">
      <Navbar subtitle="Multi-Source Author Disambiguation" />

      <div className="container max-w-6xl mx-auto py-8 px-4 flex-1 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900">
              Select Author Profile
            </h1>
            <p className="text-sm text-zinc-600 mt-1">
              {name ? (
                <>
                  Showing matches for <strong>&ldquo;{name}&rdquo;</strong>. Selecting any
                  profile extracts and merges papers from all enabled sources.
                </>
              ) : (
                "No search query specified"
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {name && (
              <Button variant="default" onClick={handleExtractAllSources}>
                <Layers className="h-4 w-4 mr-2" />
                Extract All Sources Directly
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => router.push("/search-pub-manual")}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Search
            </Button>
          </div>
        </div>

        {/* Source Status Strip */}
        {statusEntries.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {statusEntries.map(([key, info]) => {
              const isOk = info.status === "ok";
              const isWarn = info.status === "blocked" || info.status === "needs_key";
              return (
                <Card key={key} className="p-3 bg-white border-zinc-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-zinc-900">
                      {info.label || PROVIDER_NAME[key] || key}
                    </span>
                    {isOk ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : isWarn ? (
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-zinc-400" />
                    )}
                  </div>
                  <p className="text-xs text-zinc-600 leading-snug">{info.message}</p>
                </Card>
              );
            })}
          </div>
        )}

        {authors.length > 3 && (
          <div className="max-w-md">
            <Input
              type="text"
              placeholder="Filter matches by name, source, or affiliation..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="bg-white"
            />
          </div>
        )}

        {loading && (
          <Card className="p-6 bg-white border-zinc-200 space-y-3">
            <div className="flex items-center justify-between text-sm text-zinc-700">
              <span className="font-medium">
                {loadingMessage || "Querying selected scholarly sources..."}
              </span>
              <span className="font-mono text-xs font-semibold">{loadingProgress}%</span>
            </div>
            <Progress value={loadingProgress} className="w-full" />
          </Card>
        )}

        {error && !loading && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!loading && visibleAuthors.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleAuthors.map((author, index) => {
              const badgeClass =
                PROVIDER_BADGE[author.provider] || "bg-zinc-100 text-zinc-700 border-zinc-200";
              return (
                <Card
                  key={`${author.provider}-${author.pid || author.id || index}`}
                  className="p-5 bg-white border-zinc-200 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-semibold text-zinc-900">
                        {author.name}
                      </h2>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded border shrink-0 ${badgeClass}`}
                      >
                        {PROVIDER_NAME[author.provider] || author.provider}
                      </span>
                    </div>

                    {author.notes.length > 0 && (
                      <p className="text-xs text-zinc-600 leading-relaxed">
                        {author.notes.join(" • ")}
                      </p>
                    )}

                    {author.aliases.length > 0 && (
                      <p className="text-xs text-zinc-500">
                        <strong>Also known as:</strong> {author.aliases.join(", ")}
                      </p>
                    )}

                    <div className="text-xs text-zinc-500 space-y-1 pt-1">
                      {(author.worksCount !== null && author.worksCount !== undefined) && (
                        <div className="flex flex-wrap gap-1.5 pb-1">
                          <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium">
                            {author.worksCount.toLocaleString()} works
                          </span>
                          {author.citedByCount !== null && author.citedByCount !== undefined && (
                            <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium">
                              {author.citedByCount.toLocaleString()} citations
                            </span>
                          )}
                          {author.hIndex !== null && author.hIndex !== undefined && (
                            <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium">
                              h-index: {author.hIndex}
                            </span>
                          )}
                        </div>
                      )}
                      {author.pid && (
                        <p>
                          <strong>ID:</strong>{" "}
                          <code className="bg-zinc-100 px-1.5 py-0.5 rounded">
                            {author.pid}
                          </code>
                        </p>
                      )}
                      {author.url && (
                        <p className="truncate">
                          <a
                            href={author.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                          >
                            View {PROVIDER_NAME[author.provider] || "Author"} Profile
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </p>
                      )}
                    </div>
                  </div>

                  <Button
                    className="w-full"
                    onClick={() => handleAuthorSelection(author)}
                  >
                    <UserCheck className="h-4 w-4 mr-2" />
                    Extract Publications
                  </Button>
                </Card>
              );
            })}
          </div>
        )}

        {!loading && !error && authors.length > 0 && visibleAuthors.length === 0 && (
          <p className="text-center text-zinc-600 py-8">
            No authors match your filter &ldquo;{filterText}&rdquo;.
          </p>
        )}
      </div>
    </div>
  );
}

export default function SuspenseWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-zinc-600">
          Loading author results...
        </div>
      }
    >
      <AuthorSearchResults />
    </Suspense>
  );
}
