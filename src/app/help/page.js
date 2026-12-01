"use client";

import Link from "next/link";
import Navbar from "@/components/navbar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  downloadSampleBibtexTemplate,
  downloadSampleExcelTemplate,
} from "@/lib/publications";
import { Download, Search, Upload, FileSpreadsheet, FileText } from "lucide-react";

export default function HelpPage() {
  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 text-zinc-900">
      <Navbar subtitle="Documentation & Templates" />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-zinc-900">Help &amp; User Guide</h1>
          <p className="text-zinc-600">
            Learn how to search DBLP faculty profiles, prepare BibTeX or Excel files,
            and generate year-wise publication reports.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="p-6 bg-white border-zinc-200 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-lg">
              <Search className="h-5 w-5 text-zinc-700" />
              <h2>1. Multi-Source Author Search</h2>
            </div>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Use <strong>Author Search</strong> to extract and deduplicate publications
              across <strong>DBLP</strong>, <strong>OpenAlex</strong>,{" "}
              <strong>Google Scholar</strong>, and <strong>arXiv</strong>.
            </p>
            <ul className="text-sm text-zinc-600 list-disc pl-5 space-y-1">
              <li>
                <strong>OpenAlex &amp; arXiv:</strong> Work immediately out of the box with
                citation counts, venues, DOIs, and preprints.
              </li>
              <li>
                <strong>Google Scholar:</strong> Requires <code>SERPAPI_API_KEY</code> in{" "}
                <code>.env.local</code> for live queries (or upload a Google Scholar{" "}
                <code>.bib</code> export).
              </li>
              <li>
                <strong>DBLP:</strong> Queried automatically when unblocked; if DBLP
                returns an anti-bot challenge, the dashboard reports it and relies on the
                other sources.
              </li>
            </ul>
            <Button asChild variant="outline" size="sm" className="mt-2">
              <Link href="/search-pub-manual">Go to Author Search</Link>
            </Button>
          </Card>

          <Card className="p-6 bg-white border-zinc-200 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-lg">
              <Upload className="h-5 w-5 text-zinc-700" />
              <h2>2. BibTeX / Excel / CSV Upload</h2>
            </div>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Upload exported bibliographies (<code>.bib</code>) or spreadsheets (
              <code>.xlsx</code>, <code>.xls</code>, <code>.csv</code>) up to 10 MB.
            </p>
            <ul className="text-sm text-zinc-600 list-disc pl-5 space-y-1">
              <li>
                <strong>Excel/CSV columns recognized:</strong> Title, Authors, Year,
                Category/Type, Venue/Journal/Conference, DOI, Citations, Location, Link.
              </li>
              <li>
                <strong>BibTeX entries recognized:</strong> <code>@article</code>,{" "}
                <code>@inproceedings</code>, <code>@book</code>, <code>@incollection</code>
                , <code>@phdthesis</code>, and more.
              </li>
            </ul>
            <Button asChild variant="outline" size="sm" className="mt-2">
              <Link href="/search-pub">Go to File Upload</Link>
            </Button>
          </Card>
        </div>

        <Card className="p-6 bg-white border-zinc-200 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-lg">
            <FileSpreadsheet className="h-5 w-5 text-zinc-700" />
            <h2>Sample Input Templates</h2>
          </div>
          <p className="text-sm text-zinc-600">
            Download a ready-to-use sample file to test the upload workflow or format your
            department&apos;s publication spreadsheet.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={downloadSampleExcelTemplate}>
              <Download className="h-4 w-4 mr-2" />
              Download Sample Excel (.xlsx)
            </Button>
            <Button variant="outline" onClick={downloadSampleBibtexTemplate}>
              <Download className="h-4 w-4 mr-2" />
              Download Sample BibTeX (.bib)
            </Button>
          </div>
        </Card>

        <Card className="p-6 bg-white border-zinc-200 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-lg">
            <FileText className="h-5 w-5 text-zinc-700" />
            <h2>Exports &amp; Year-Wise Summaries</h2>
          </div>
          <p className="text-sm text-zinc-600 leading-relaxed">
            On the Results page, you can filter publications in real time and download
            reports in four formats:
          </p>
          <ul className="text-sm text-zinc-600 list-disc pl-5 space-y-1">
            <li>
              <strong>Excel (.xlsx):</strong> Includes separate <em>Year-Wise Summary</em>,{" "}
              <em>Publications</em>, and <em>Report Info</em> sheets.
            </li>
            <li>
              <strong>Word (.doc):</strong> Formatted institutional summary document with
              year-wise tables and numbered references.
            </li>
            <li>
              <strong>CSV (.csv):</strong> Flat tabular export for spreadsheets and scripts.
            </li>
            <li>
              <strong>BibTeX (.bib):</strong> Clean BibTeX entries ready for LaTeX or
              reference managers.
            </li>
          </ul>
        </Card>
      </main>
    </div>
  );
}
