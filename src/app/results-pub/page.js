"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Title,
  Tooltip,
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import Navbar from "@/components/navbar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PUBLICATION_CATEGORIES,
  UPLOAD_STORAGE_KEY,
  buildYearWiseSummary,
  exportToBibtex,
  exportToCsv,
  exportToExcel,
  exportToWord,
  filterPublications,
  normalizePublication,
  publicationToBibtex,
} from "@/lib/publications";
import { fetchWithProgress } from "@/lib/streamClient";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FilterX,
  Search,
} from "lucide-react";

ChartJS.register(
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
);

const CATEGORY_BADGE_STYLES = {
  [PUBLICATION_CATEGORIES.JOURNAL]: "bg-blue-50 text-blue-700 border-blue-200",
  [PUBLICATION_CATEGORIES.CONFERENCE]: "bg-emerald-50 text-emerald-700 border-emerald-200",
  [PUBLICATION_CATEGORIES.BOOK]: "bg-purple-50 text-purple-700 border-purple-200",
  [PUBLICATION_CATEGORIES.OTHER]: "bg-amber-50 text-amber-700 border-amber-200",
};

const PAGE_SIZE = 25;

function ResultsPageInner() {
  const searchParams = useSearchParams();
  const source = searchParams.get("source") || "dblp";
  const providerParam = searchParams.get("provider") || "auto";
  const sourcesParam = searchParams.get("sources") || "dblp,openalex,google_scholar,arxiv";
  const authorName = searchParams.get("author") || "";
  const authorPid = searchParams.get("pid") || "";
  const fileName = searchParams.get("fileName") || "";
  const department = searchParams.get("department") || "";
  const institution = searchParams.get("institution") || "";

  const initialFilters = useMemo(
    () => ({
      startDate: searchParams.get("startDate") || "",
      endDate: searchParams.get("endDate") || "",
      category: searchParams.get("category") || "all",
      source: "all",
      specialization: searchParams.get("specialization") || "",
      location: searchParams.get("location") || "",
      citationCount: searchParams.get("citationCount") || "",
      searchQuery: "",
    }),
    [searchParams]
  );

  const [rawPublications, setRawPublications] = useState([]);
  const [sourceStatuses, setSourceStatuses] = useState({});
  const [rawExtractedCount, setRawExtractedCount] = useState(null);
  const [filters, setFilters] = useState(initialFilters);
  const [sortBy, setSortBy] = useState("year-desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState("");
  const [extractedSoFar, setExtractedSoFar] = useState(0);
  const [error, setError] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    setFilters(initialFilters);
  }, [initialFilters]);

  useEffect(() => {
    const controller = new AbortController();

    const loadPublications = async () => {
      setLoading(true);
      setLoadingProgress(5);
      setLoadingMessage("Preparing extraction...");
      setExtractedSoFar(0);
      setSourceStatuses({});
      setError(null);

      try {
        if (source === "upload") {
          setLoadingProgress(35);
          setLoadingMessage("Reading uploaded publications...");
          const stored = sessionStorage.getItem(UPLOAD_STORAGE_KEY);
          if (!stored) {
            if (!controller.signal.aborted) {
              setError(
                "No uploaded publication data was found in this browser session. Please upload your file again."
              );
              setRawPublications([]);
            }
            return;
          }
          const parsed = JSON.parse(stored);
          setLoadingProgress(75);
          const rawList = Array.isArray(parsed?.results) ? parsed.results : [];
          setLoadingMessage(`Normalizing ${rawList.length} uploaded entries...`);
          const list = rawList.map((item) => normalizePublication(item));
          if (!controller.signal.aborted) {
            setRawPublications(list);
            setRawExtractedCount(list.length);
            setExtractedSoFar(list.length);
            setLoadingProgress(100);
          }
          return;
        }

        if (!authorName && !authorPid) {
          if (!controller.signal.aborted) {
            setError("No author selected. Please search for a faculty member or upload a file.");
            setRawPublications([]);
          }
          return;
        }

        const params = new URLSearchParams({
          query: authorName,
          pid: authorPid,
          provider: providerParam,
          sources: sourcesParam,
          stream: "1",
        });

        const data = await fetchWithProgress(`/api/dblp/fetchPublications?${params.toString()}`, {
          signal: controller.signal,
          onEvent: (evt) => {
            if (typeof evt.percent === "number") {
              setLoadingProgress(evt.percent);
            }
            if (evt.message) {
              setLoadingMessage(evt.message);
            }
            if (typeof evt.extractedSoFar === "number") {
              setExtractedSoFar(evt.extractedSoFar);
            }
            if (evt.type === "source_status" && evt.source && evt.status) {
              setSourceStatuses((prev) => ({
                ...prev,
                [evt.source]: evt.status,
              }));
            }
          },
        });

        if (controller.signal.aborted) return;

        setSourceStatuses(data?.sourceStatuses || {});
        if (typeof data?.rawCount === "number") {
          setRawExtractedCount(data.rawCount);
        }
        setLoadingProgress(100);

        if (data?.status === "NODATA" || !Array.isArray(data?.results) || data.results.length === 0) {
          setRawPublications([]);
          setError("No publications were found across the selected sources for this author.");
          return;
        }

        setRawPublications(data.results.map((item) => normalizePublication(item)));
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err?.message ||
              "Error fetching publications from the server. Please try again."
          );
          setRawPublications([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadPublications();
    return () => {
      controller.abort();
    };
  }, [source, providerParam, sourcesParam, authorName, authorPid]);

  const filteredPublications = useMemo(() => {
    const matched = filterPublications(rawPublications, filters);
    const sorted = [...matched];

    if (sortBy === "year-desc") {
      sorted.sort((a, b) => (b.year ?? -1) - (a.year ?? -1));
    } else if (sortBy === "year-asc") {
      sorted.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
    } else if (sortBy === "title-asc") {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === "citations-desc") {
      sorted.sort((a, b) => (b.citations ?? -1) - (a.citations ?? -1));
    }

    return sorted;
  }, [rawPublications, filters, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [filters, sortBy]);

  const categoryCounts = useMemo(() => {
    const counts = {
      [PUBLICATION_CATEGORIES.JOURNAL]: 0,
      [PUBLICATION_CATEGORIES.CONFERENCE]: 0,
      [PUBLICATION_CATEGORIES.BOOK]: 0,
      [PUBLICATION_CATEGORIES.OTHER]: 0,
    };
    for (const pub of filteredPublications) {
      counts[pub.category] = (counts[pub.category] || 0) + 1;
    }
    return counts;
  }, [filteredPublications]);

  const yearSummary = useMemo(
    () => buildYearWiseSummary(filteredPublications),
    [filteredPublications]
  );

  const hasCitationData = useMemo(
    () => filteredPublications.some((p) => p.citations !== null),
    [filteredPublications]
  );

  const totalCitations = useMemo(
    () =>
      filteredPublications.reduce(
        (sum, p) => sum + (p.citations !== null ? p.citations : 0),
        0
      ),
    [filteredPublications]
  );

  const yearRangeLabel = useMemo(() => {
    const years = filteredPublications.map((p) => p.year).filter(Boolean);
    if (years.length === 0) return "N/A";
    const min = Math.min(...years);
    const max = Math.max(...years);
    return min === max ? String(min) : `${min} – ${max}`;
  }, [filteredPublications]);

  const doughnutData = useMemo(
    () => ({
      labels: ["Journals", "Conferences", "Books / Theses", "Other"],
      datasets: [
        {
          label: "Publications",
          data: [
            categoryCounts[PUBLICATION_CATEGORIES.JOURNAL],
            categoryCounts[PUBLICATION_CATEGORIES.CONFERENCE],
            categoryCounts[PUBLICATION_CATEGORIES.BOOK],
            categoryCounts[PUBLICATION_CATEGORIES.OTHER],
          ],
          backgroundColor: ["#3B82F6", "#10B981", "#8B5CF6", "#F59E0B"],
          borderWidth: 1,
        },
      ],
    }),
    [categoryCounts]
  );

  const barChartData = useMemo(() => {
    const chronological = [...yearSummary]
      .filter((r) => r.year !== "Unknown")
      .sort((a, b) => Number(a.year) - Number(b.year));

    return {
      labels: chronological.map((r) => r.year),
      datasets: [
        {
          label: "Journals",
          data: chronological.map((r) => r.journal),
          backgroundColor: "#3B82F6",
        },
        {
          label: "Conferences",
          data: chronological.map((r) => r.conference),
          backgroundColor: "#10B981",
        },
        {
          label: "Books / Theses",
          data: chronological.map((r) => r.book),
          backgroundColor: "#8B5CF6",
        },
        {
          label: "Other",
          data: chronological.map((r) => r.other),
          backgroundColor: "#F59E0B",
        },
      ],
    };
  }, [yearSummary]);

  const subjectLabel =
    source === "upload" ? fileName || "Uploaded Dataset" : authorName || "Researcher";

  const exportMeta = {
    title: "Faculty Publication Summary",
    author: subjectLabel,
  };

  const totalPages = Math.max(1, Math.ceil(filteredPublications.length / PAGE_SIZE));
  const paginatedPublications = filteredPublications.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  const handleCopyBibtex = async (pub, index) => {
    try {
      const bib = publicationToBibtex(pub, index);
      await navigator.clipboard.writeText(bib);
      setCopiedId(pub.id || index);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const resetAllFilters = () => {
    setFilters({
      startDate: "",
      endDate: "",
      category: "all",
      source: "all",
      specialization: "",
      location: "",
      citationCount: "",
      searchQuery: "",
    });
  };

  const availableSources = useMemo(() => {
    const set = new Set();
    for (const p of rawPublications) {
      for (const s of p.sources || []) {
        set.add(s);
      }
    }
    return Array.from(set);
  }, [rawPublications]);

  const hasActiveFilters =
    filters.startDate ||
    filters.endDate ||
    (filters.category && filters.category !== "all") ||
    (filters.source && filters.source !== "all") ||
    filters.specialization ||
    filters.location ||
    filters.citationCount ||
    filters.searchQuery;

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col">
      <Navbar subtitle="Publication Analytics & Reports" />

      <main className="flex-1 container max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Top Header + Exports */}
        <Card className="p-5 sm:p-6 bg-white border-zinc-200">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="ghost" size="sm" className="-ml-2">
                  <Link href={source === "upload" ? "/search-pub" : "/search-pub-manual"}>
                    <ArrowLeft className="h-4 w-4 mr-1" />
                    New Search
                  </Link>
                </Button>
                {authorPid && (
                  <span className="text-xs px-2 py-0.5 rounded bg-zinc-100 text-zinc-600 font-mono">
                    ID: {authorPid}
                  </span>
                )}
                {source === "upload" && (
                  <span className="text-xs px-2 py-0.5 rounded bg-zinc-100 text-zinc-600">
                    Uploaded File
                  </span>
                )}
                {rawExtractedCount !== null && rawExtractedCount > rawPublications.length && (
                  <span className="text-xs px-2 py-0.5 rounded bg-zinc-100 text-zinc-600">
                    Merged {rawExtractedCount} raw entries into {rawPublications.length} unique papers
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900">
                {subjectLabel}
              </h1>

              {(department || institution) && (
                <p className="text-sm text-zinc-600">
                  {[department, institution].filter(Boolean).join(" • ")}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="default"
                size="sm"
                disabled={filteredPublications.length === 0}
                onClick={() => exportToExcel(filteredPublications, yearSummary, exportMeta)}
              >
                <FileSpreadsheet className="h-4 w-4 mr-1.5" />
                Export Excel (.xlsx)
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={filteredPublications.length === 0}
                onClick={() => exportToWord(filteredPublications, yearSummary, exportMeta)}
              >
                <FileText className="h-4 w-4 mr-1.5" />
                Export Word (.doc)
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={filteredPublications.length === 0}
                onClick={() => exportToCsv(filteredPublications, exportMeta)}
              >
                <Download className="h-4 w-4 mr-1.5" />
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={filteredPublications.length === 0}
                onClick={() => exportToBibtex(filteredPublications, exportMeta)}
              >
                <BookOpen className="h-4 w-4 mr-1.5" />
                BibTeX
              </Button>
            </div>
          </div>
        </Card>

        {loading && (
          <Card className="p-6 bg-white border-zinc-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-700">
              <span className="font-medium">
                {loadingMessage || "Loading and normalizing publications..."}
              </span>
              <div className="flex items-center gap-3 text-xs">
                {extractedSoFar > 0 && (
                  <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium">
                    {extractedSoFar.toLocaleString()} extracted
                  </span>
                )}
                <span className="font-mono font-semibold">{loadingProgress}%</span>
              </div>
            </div>
            <Progress value={loadingProgress} className="w-full" />
          </Card>
        )}

        {error && !loading && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <span>{error}</span>
              <div className="flex gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href="/search-pub-manual">DBLP Search</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/search-pub">Upload File</Link>
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        {Object.keys(sourceStatuses).length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Object.entries(sourceStatuses).map(([key, info]) => {
              const isOk = info.status === "ok";
              const isWarn = info.status === "blocked" || info.status === "needs_key";
              return (
                <Card key={key} className="p-3 bg-white border-zinc-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-zinc-900">
                      {info.label || key}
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

        {!loading && !error && rawPublications.length > 0 && (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <Card className="p-4 bg-white border-zinc-200">
                <p className="text-xs font-medium text-zinc-500">Matching Publications</p>
                <p className="text-2xl font-bold mt-1">{filteredPublications.length}</p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  of {rawPublications.length} total
                </p>
              </Card>
              <Card className="p-4 bg-white border-zinc-200">
                <p className="text-xs font-medium text-zinc-500">Journals</p>
                <p className="text-2xl font-bold text-blue-600 mt-1">
                  {categoryCounts[PUBLICATION_CATEGORIES.JOURNAL]}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">Journal articles</p>
              </Card>
              <Card className="p-4 bg-white border-zinc-200">
                <p className="text-xs font-medium text-zinc-500">Conferences</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1">
                  {categoryCounts[PUBLICATION_CATEGORIES.CONFERENCE]}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">Proceedings &amp; workshops</p>
              </Card>
              <Card className="p-4 bg-white border-zinc-200">
                <p className="text-xs font-medium text-zinc-500">Books / Theses</p>
                <p className="text-2xl font-bold text-purple-600 mt-1">
                  {categoryCounts[PUBLICATION_CATEGORIES.BOOK]}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  +{categoryCounts[PUBLICATION_CATEGORIES.OTHER]} other
                </p>
              </Card>
              <Card className="p-4 bg-white border-zinc-200 col-span-2 sm:col-span-1">
                <p className="text-xs font-medium text-zinc-500">
                  {hasCitationData ? "Total Citations" : "Active Year Span"}
                </p>
                <p className="text-2xl font-bold mt-1">
                  {hasCitationData ? totalCitations : yearRangeLabel}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {hasCitationData ? `Span: ${yearRangeLabel}` : "Publication years"}
                </p>
              </Card>
            </div>

            {/* Interactive Filters Bar */}
            <Card className="p-4 sm:p-5 bg-white border-zinc-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: "all", label: `All (${rawPublications.length})` },
                    { key: "journal", label: "Journals" },
                    { key: "conference", label: "Conferences" },
                    { key: "book", label: "Books / Theses" },
                    { key: "other", label: "Other" },
                  ].map((tab) => {
                    const active = (filters.category || "all").toLowerCase() === tab.key;
                    return (
                      <Button
                        key={tab.key}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        onClick={() =>
                          setFilters((prev) => ({ ...prev, category: tab.key }))
                        }
                      >
                        {tab.label}
                      </Button>
                    );
                  })}
                </div>

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetAllFilters}
                  >
                    <FilterX className="h-4 w-4 mr-1.5" />
                    Reset Filters
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-2">
                  <Label htmlFor="searchQuery" className="text-xs text-zinc-500 mb-1 block">
                    Search title, author, venue, or DOI
                  </Label>
                  <div className="relative">
                    <Search className="h-4 w-4 text-zinc-400 absolute left-2.5 top-2.5" />
                    <Input
                      id="searchQuery"
                      placeholder="Filter visible publications..."
                      value={filters.searchQuery}
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                      }
                      className="pl-8"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="filter-start" className="text-xs text-zinc-500 mb-1 block">
                    From Year / Date
                  </Label>
                  <Input
                    id="filter-start"
                    type="text"
                    placeholder="e.g., 2020"
                    value={filters.startDate}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, startDate: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <Label htmlFor="filter-end" className="text-xs text-zinc-500 mb-1 block">
                    To Year / Date
                  </Label>
                  <Input
                    id="filter-end"
                    type="text"
                    placeholder="e.g., 2025"
                    value={filters.endDate}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, endDate: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <Label htmlFor="sort-by" className="text-xs text-zinc-500 mb-1 block">
                    Sort Order
                  </Label>
                  <Select value={sortBy} onValueChange={setSortBy}>
                    <SelectTrigger id="sort-by" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="year-desc">Newest First</SelectItem>
                      <SelectItem value="year-asc">Oldest First</SelectItem>
                      <SelectItem value="title-asc">Title (A–Z)</SelectItem>
                      {hasCitationData && (
                        <SelectItem value="citations-desc">Most Cited</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {availableSources.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-100">
                  <span className="text-xs text-zinc-500">Filter by source:</span>
                  <Button
                    type="button"
                    size="sm"
                    variant={(filters.source || "all") === "all" ? "default" : "outline"}
                    onClick={() => setFilters((prev) => ({ ...prev, source: "all" }))}
                  >
                    All Sources
                  </Button>
                  {availableSources.map((srcName) => (
                    <Button
                      key={srcName}
                      type="button"
                      size="sm"
                      variant={filters.source === srcName ? "default" : "outline"}
                      onClick={() => setFilters((prev) => ({ ...prev, source: srcName }))}
                    >
                      {srcName}
                    </Button>
                  ))}
                </div>
              )}
            </Card>

            {/* Charts */}
            {filteredPublications.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="p-5 bg-white border-zinc-200 flex flex-col">
                  <h2 className="text-base font-semibold mb-4">Category Distribution</h2>
                  <div className="flex-1 flex items-center justify-center min-h-[250px]">
                    <div className="w-full max-w-[260px]">
                      <Doughnut
                        data={doughnutData}
                        options={{
                          plugins: { legend: { position: "bottom" } },
                        }}
                      />
                    </div>
                  </div>
                </Card>

                <Card className="p-5 bg-white border-zinc-200 lg:col-span-2 flex flex-col">
                  <h2 className="text-base font-semibold mb-4">Year-Wise Publications</h2>
                  <div className="flex-1 min-h-[250px]">
                    {barChartData.labels.length > 0 ? (
                      <Bar
                        data={barChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: { legend: { position: "bottom" } },
                          scales: {
                            x: { stacked: true },
                            y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
                          },
                        }}
                      />
                    ) : (
                      <p className="text-sm text-zinc-500">
                        Year metadata is unavailable for these entries.
                      </p>
                    )}
                  </div>
                </Card>
              </div>
            )}

            {/* Year-Wise Summary Table */}
            {yearSummary.length > 0 && (
              <Card className="p-5 bg-white border-zinc-200">
                <h2 className="text-base font-semibold mb-3">Year-Wise Summary Table</h2>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Year</TableHead>
                      <TableHead>Journals</TableHead>
                      <TableHead>Conferences</TableHead>
                      <TableHead>Books / Theses</TableHead>
                      <TableHead>Other</TableHead>
                      <TableHead>Total</TableHead>
                      {hasCitationData && <TableHead>Citations</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {yearSummary.map((row) => (
                      <TableRow key={row.year}>
                        <TableCell className="font-medium">{row.year}</TableCell>
                        <TableCell>{row.journal}</TableCell>
                        <TableCell>{row.conference}</TableCell>
                        <TableCell>{row.book}</TableCell>
                        <TableCell>{row.other}</TableCell>
                        <TableCell className="font-semibold">{row.total}</TableCell>
                        {hasCitationData && (
                          <TableCell>{row.hasCitations ? row.citations : "—"}</TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}

            {/* Publications List */}
            <Card className="p-5 bg-white border-zinc-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="text-base font-semibold">
                  Publications ({filteredPublications.length})
                </h2>
                {totalPages > 1 && (
                  <p className="text-xs text-zinc-500">
                    Page {page} of {totalPages}
                  </p>
                )}
              </div>

              {paginatedPublications.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-zinc-600">
                    No publications match the current filter criteria.
                  </p>
                  {hasActiveFilters && (
                    <Button variant="outline" size="sm" onClick={resetAllFilters}>
                      Clear Filters
                    </Button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-zinc-200">
                  {paginatedPublications.map((pub, idx) => {
                    const globalIndex = (page - 1) * PAGE_SIZE + idx;
                    const itemKey = pub.id || globalIndex;
                    const badgeStyle =
                      CATEGORY_BADGE_STYLES[pub.category] ||
                      CATEGORY_BADGE_STYLES[PUBLICATION_CATEGORIES.OTHER];

                    return (
                      <div
                        key={itemKey}
                        className="py-4 first:pt-1 last:pb-1 flex flex-col md:flex-row md:items-start md:justify-between gap-3"
                      >
                        <div className="space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded border ${badgeStyle}`}
                            >
                              {pub.category}
                            </span>
                            {pub.year && (
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-zinc-100 text-zinc-700">
                                {pub.year}
                              </span>
                            )}
                            {pub.citations !== null && (
                              <span className="text-xs px-2 py-0.5 rounded bg-zinc-100 text-zinc-700">
                                {pub.citations} citations
                              </span>
                            )}
                            {(pub.sources || []).map((srcLabel) => (
                              <span
                                key={srcLabel}
                                className="text-xs px-2 py-0.5 rounded bg-zinc-900/5 text-zinc-700 border border-zinc-200"
                              >
                                {srcLabel}
                              </span>
                            ))}
                          </div>

                          <h3 className="font-semibold text-zinc-900 leading-snug">
                            {pub.title}
                          </h3>

                          <p className="text-sm text-zinc-600">{pub.authorsText}</p>

                          <p className="text-xs text-zinc-500">
                            {pub.venue}
                            {pub.volume ? ` • Vol. ${pub.volume}` : ""}
                            {pub.pages ? ` • pp. ${pub.pages}` : ""}
                            {pub.doi ? ` • DOI: ${pub.doi}` : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyBibtex(pub, globalIndex)}
                          >
                            {copiedId === itemKey ? (
                              <>
                                <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 mr-1" />
                                BibTeX
                              </>
                            )}
                          </Button>

                          {pub.link && (
                            <Button asChild variant="outline" size="sm">
                              <a
                                href={pub.link}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                View
                                <ExternalLink className="h-3.5 w-3.5 ml-1" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-zinc-200">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="text-xs text-zinc-600">
                    Showing {(page - 1) * PAGE_SIZE + 1}–
                    {Math.min(page * PAGE_SIZE, filteredPublications.length)} of{" "}
                    {filteredPublications.length}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              )}
            </Card>
          </>
        )}
      </main>
    </div>
  );
}

export default function ResultsPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-zinc-600">
          Loading publication summary...
        </div>
      }
    >
      <ResultsPageInner />
    </Suspense>
  );
}
