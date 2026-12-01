import Link from "next/link";
import Navbar from "@/components/navbar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  BarChart3,
  FileSpreadsheet,
  Filter,
  Search,
  Upload,
  FileText,
} from "lucide-react";

const FEATURES = [
  {
    icon: Search,
    title: "Multi-Source Extraction",
    description:
      "Search across DBLP, OpenAlex, Google Scholar (via SerpApi), and arXiv with automatic deduplication.",
  },
  {
    icon: Upload,
    title: "BibTeX, Excel & CSV Upload",
    description:
      "Import .bib, .xlsx, .xls, or .csv files directly in memory with automatic field normalization and sample templates.",
  },
  {
    icon: Filter,
    title: "Multi-Criteria Filtering",
    description:
      "Slice publications by year range, category (Journal, Conference, Book), keyword/specialization, location, and citations.",
  },
  {
    icon: BarChart3,
    title: "Visual Year-Wise Analytics",
    description:
      "Inspect publication trends by year and venue category with interactive charts and year-wise breakdown tables.",
  },
  {
    icon: FileSpreadsheet,
    title: "Excel & CSV Exports",
    description:
      "Generate multi-sheet Excel workbooks containing both Year-Wise Summaries and full publication metadata.",
  },
  {
    icon: FileText,
    title: "Word & BibTeX Reports",
    description:
      "Export formatted Word (.doc) institutional reports or clean .bib bibliographies in a single click.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 text-zinc-900">
      <Navbar />

      <main className="flex-1 w-full max-w-5xl mx-auto flex flex-col items-center px-6 py-12 sm:py-16 text-center">
        {/* Hero Section */}
        <section id="hero" className="flex flex-col items-center gap-5 max-w-3xl">
          <span className="inline-flex items-center rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 shadow-xs">
            Academic Research &amp; Faculty Reporting
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight text-zinc-900">
            Streamline Faculty Publication Summaries
          </h1>
          <p className="text-base sm:text-lg text-zinc-600 leading-relaxed">
            Extract and deduplicate publication records from DBLP, OpenAlex, Google
            Scholar, and arXiv—or upload BibTeX and Excel files—then filter, visualize
            year-wise trends, and export Word and Excel reports.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-2">
            <Button asChild size="lg">
              <Link href="/search-pub-manual">
                <Search className="h-4 w-4 mr-2" />
                Search by Author
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/search-pub">
                <Upload className="h-4 w-4 mr-2" />
                Upload BibTeX / Excel
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg">
              <Link href="/help">How It Works</Link>
            </Button>
          </div>
        </section>

        {/* Workflow Steps */}
        <section className="w-full mt-14 grid gap-4 sm:grid-cols-3 text-left">
          <Card className="p-5 bg-white border-zinc-200">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Step 1
            </span>
            <h2 className="font-semibold text-base mt-1 mb-1.5">Choose Data Source</h2>
            <p className="text-sm text-zinc-600">
              Look up any researcher on DBLP by name or upload your department&apos;s{" "}
              <code>.bib</code>, <code>.xlsx</code>, or <code>.csv</code> file.
            </p>
          </Card>
          <Card className="p-5 bg-white border-zinc-200">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Step 2
            </span>
            <h2 className="font-semibold text-base mt-1 mb-1.5">Filter &amp; Summarize</h2>
            <p className="text-sm text-zinc-600">
              Narrow down publications by year range, category, specialization keywords,
              or minimum citation counts.
            </p>
          </Card>
          <Card className="p-5 bg-white border-zinc-200">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Step 3
            </span>
            <h2 className="font-semibold text-base mt-1 mb-1.5">Analyze &amp; Export</h2>
            <p className="text-sm text-zinc-600">
              Review interactive year-wise charts and export structured Excel, Word, CSV,
              or BibTeX reports.
            </p>
          </Card>
        </section>

        {/* Features Section */}
        <section id="features" className="w-full flex flex-col gap-6 mt-14">
          <div className="text-center">
            <h2 className="text-2xl font-bold text-zinc-900">Key Capabilities</h2>
            <p className="text-sm text-zinc-600 mt-1">
              Everything needed to prepare institutional and individual publication dossiers.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-left">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <Card key={feature.title} className="p-5 bg-white border-zinc-200">
                  <div className="h-9 w-9 rounded-md bg-zinc-100 flex items-center justify-center mb-3">
                    <Icon className="h-5 w-5 text-zinc-800" />
                  </div>
                  <h3 className="font-semibold text-base mb-1.5 text-zinc-900">
                    {feature.title}
                  </h3>
                  <p className="text-sm text-zinc-600 leading-relaxed">
                    {feature.description}
                  </p>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer Section */}
      <footer className="w-full border-t border-zinc-200 bg-white">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 px-6 py-6 text-sm text-zinc-600">
          <p>&copy; {new Date().getFullYear()} Publication Summarizer. All rights reserved.</p>
          <div className="flex gap-4">
            <Link href="/search-pub-manual" className="hover:text-zinc-900 transition-colors">
              DBLP Search
            </Link>
            <Link href="/search-pub" className="hover:text-zinc-900 transition-colors">
              Upload File
            </Link>
            <Link href="/help" className="hover:text-zinc-900 transition-colors">
              Help &amp; Templates
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
