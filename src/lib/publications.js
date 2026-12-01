import * as XLSX from "xlsx";

export const UPLOAD_STORAGE_KEY = "pub_summary_uploaded_payload";

/**
 * Canonical publication categories used across charts, filters, and summaries.
 */
export const PUBLICATION_CATEGORIES = {
  JOURNAL: "Journal",
  CONFERENCE: "Conference",
  BOOK: "Book",
  OTHER: "Other",
};

/**
 * Normalize an author list from DBLP (object, array, or string) into an array of display names.
 */
export function normalizeAuthors(authors) {
  if (!authors) return [];
  if (Array.isArray(authors)) {
    return authors
      .map((author) => {
        if (typeof author === "string") return author.trim();
        if (author && typeof author === "object") {
          return String(author.text || author.name || author["#text"] || "").trim();
        }
        return "";
      })
      .filter(Boolean);
  }
  if (typeof authors === "object") {
    const single = String(authors.text || authors.name || authors["#text"] || "").trim();
    return single ? [single] : [];
  }
  if (typeof authors === "string") {
    const raw = authors.trim();
    if (!raw || raw === "No Authors Available") return [];
    // Split BibTeX "and" separator or semicolons/commas carefully
    if (/\s+and\s+/i.test(raw)) {
      return raw.split(/\s+and\s+/i).map((a) => a.trim()).filter(Boolean);
    }
    if (raw.includes(";")) {
      return raw.split(";").map((a) => a.trim()).filter(Boolean);
    }
    return raw.split(",").map((a) => a.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Format an author field as a readable comma-separated string.
 */
export function formatAuthors(authors) {
  const list = normalizeAuthors(authors);
  return list.length > 0 ? list.join(", ") : "Unknown Author";
}

/**
 * Pick the first valid external URL from DBLP `ee`, `url`, or DOI.
 */
export function normalizeExternalLink(ee, doi, fallbackUrl) {
  const candidates = [];
  if (Array.isArray(ee)) {
    candidates.push(...ee);
  } else if (typeof ee === "string") {
    candidates.push(ee);
  }
  if (typeof fallbackUrl === "string") {
    candidates.push(fallbackUrl);
  }

  for (const item of candidates) {
    if (typeof item === "string" && /^https?:\/\//i.test(item.trim())) {
      return item.trim();
    }
  }

  if (typeof doi === "string" && doi.trim() && !doi.toLowerCase().includes("no doi")) {
    const cleanDoi = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    return `https://doi.org/${cleanDoi}`;
  }

  return "";
}

/**
 * Classify a publication's raw type/category into Journal, Conference, Book, or Other.
 */
export function classifyCategory(rawType = "", venue = "") {
  const typeNorm = String(rawType).trim().toLowerCase();
  const value = `${rawType} ${venue}`.toLowerCase();

  // Check conference/proceedings first so OpenAlex works with type "article" + sourceType "conference" classify accurately
  if (
    typeNorm === "inproceedings" ||
    typeNorm === "proceedings" ||
    typeNorm === "proceedings-article" ||
    value.includes("proceedings") ||
    value.includes("conference") ||
    value.includes("workshop") ||
    value.includes("symposium")
  ) {
    return PUBLICATION_CATEGORIES.CONFERENCE;
  }

  if (
    typeNorm === "book" ||
    typeNorm === "inbook" ||
    typeNorm === "incollection" ||
    typeNorm === "book-chapter" ||
    typeNorm === "phdthesis" ||
    typeNorm === "mastersthesis" ||
    typeNorm === "dissertation" ||
    typeNorm === "monograph" ||
    value.includes("book") ||
    value.includes("thesis") ||
    value.includes("dissertation") ||
    value.includes("monograph")
  ) {
    return PUBLICATION_CATEGORIES.BOOK;
  }

  if (
    typeNorm === "article" ||
    typeNorm === "journal-article" ||
    typeNorm === "review" ||
    value.includes("journal") ||
    value.includes("transactions") ||
    value.includes("magazine")
  ) {
    return PUBLICATION_CATEGORIES.JOURNAL;
  }

  return PUBLICATION_CATEGORIES.OTHER;
}

/**
 * Normalize a publication record from any source (DBLP, BibTeX, Excel) to a uniform shape.
 */
export function normalizePublication(raw = {}) {
  const title = String(raw.title || "Untitled Publication")
    .replace(/\.+$/, "")
    .trim();
  const authorsList = normalizeAuthors(raw.authors ?? raw.author);
  const yearNum = parseInt(String(raw.year ?? "").match(/\d{4}/)?.[0] || "", 10);
  const year = Number.isFinite(yearNum) ? yearNum : null;
  const venue = String(
    raw.venue || raw.journal || raw.booktitle || raw.publisher || ""
  ).trim();
  const rawType = String(raw.rawType || raw.type || raw.category || "").trim();
  const category = classifyCategory(rawType, venue);
  const doi =
    raw.doi && !String(raw.doi).toLowerCase().includes("no doi")
      ? String(raw.doi).trim()
      : "";
  const link = normalizeExternalLink(raw.ee ?? raw.link ?? raw.url, doi, raw.url);
  const rawCitations = raw.citations ?? raw.citationCount ?? raw.citedBy;
  const parsedCitations =
    rawCitations !== undefined && rawCitations !== null && rawCitations !== ""
      ? Number(rawCitations)
      : null;
  const citations = Number.isFinite(parsedCitations) ? parsedCitations : null;
  const location = String(raw.location || raw.address || raw.affiliation || "").trim();
  const rawSources = Array.isArray(raw.sources)
    ? raw.sources
    : raw.source
      ? [raw.source]
      : [];
  const sources = Array.from(new Set(rawSources.map((s) => String(s).trim()).filter(Boolean)));

  return {
    id: raw.id || raw.key || `${title}-${year || "na"}`,
    title,
    authors: authorsList,
    authorsText: authorsList.length > 0 ? authorsList.join(", ") : "Unknown Author",
    year,
    venue: venue || "Venue not specified",
    rawType: rawType || category,
    category,
    doi,
    link,
    citations,
    location,
    pages: raw.pages ? String(raw.pages).trim() : "",
    volume: raw.volume ? String(raw.volume).trim() : "",
    sources,
  };
}

function normalizeDoiKey(doi) {
  if (!doi) return "";
  return String(doi)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
}

function normalizeTitleKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const CATEGORY_PRIORITY = {
  [PUBLICATION_CATEGORIES.JOURNAL]: 4,
  [PUBLICATION_CATEGORIES.CONFERENCE]: 3,
  [PUBLICATION_CATEGORIES.BOOK]: 2,
  [PUBLICATION_CATEGORIES.OTHER]: 1,
};

/**
 * Deduplicate and merge publications extracted across multiple scholarly sources.
 */
export function deduplicatePublications(publications) {
  const merged = [];
  const doiIndex = new Map();
  const titleIndex = new Map();

  for (const pub of publications) {
    const doiKey = normalizeDoiKey(pub.doi);
    const titleKey = normalizeTitleKey(pub.title);

    let existingIdx = -1;
    if (doiKey && doiIndex.has(doiKey)) {
      existingIdx = doiIndex.get(doiKey);
    } else if (titleKey && titleIndex.has(titleKey)) {
      const candidateIdx = titleIndex.get(titleKey);
      const candidate = merged[candidateIdx];
      // Merge if either lacks a year or years are within 2 years (e.g. arXiv preprint vs published version)
      if (
        !pub.year ||
        !candidate.year ||
        Math.abs(pub.year - candidate.year) <= 2
      ) {
        existingIdx = candidateIdx;
      }
    }

    if (existingIdx === -1) {
      const idx = merged.length;
      merged.push({ ...pub, sources: [...(pub.sources || [])] });
      if (doiKey) doiIndex.set(doiKey, idx);
      if (titleKey) titleIndex.set(titleKey, idx);
    } else {
      const current = merged[existingIdx];
      const combinedSources = Array.from(
        new Set([...(current.sources || []), ...(pub.sources || [])])
      );
      const keepNewCategory =
        (CATEGORY_PRIORITY[pub.category] || 0) >
        (CATEGORY_PRIORITY[current.category] || 0);

      const betterCitations =
        current.citations === null
          ? pub.citations
          : pub.citations === null
            ? current.citations
            : Math.max(current.citations, pub.citations);

      const betterVenue =
        current.venue && current.venue !== "Venue not specified"
          ? current.venue
          : pub.venue;

      merged[existingIdx] = {
        ...current,
        sources: combinedSources,
        category: keepNewCategory ? pub.category : current.category,
        rawType: keepNewCategory ? pub.rawType : current.rawType,
        venue:
          keepNewCategory && pub.venue && pub.venue !== "Venue not specified"
            ? pub.venue
            : betterVenue,
        year: current.year ?? pub.year,
        doi: current.doi || pub.doi,
        link: current.link || pub.link,
        citations: betterCitations,
        location: current.location || pub.location,
        pages: current.pages || pub.pages,
        volume: current.volume || pub.volume,
        authors: current.authors.length >= pub.authors.length ? current.authors : pub.authors,
        authorsText:
          current.authors.length >= pub.authors.length
            ? current.authorsText
            : pub.authorsText,
      };
      if (doiKey && !doiIndex.has(doiKey)) {
        doiIndex.set(doiKey, existingIdx);
      }
    }
  }

  return merged;
}

/**
 * Extract 4-digit year from a YYYY-MM-DD or YYYY string.
 */
function parseYearFilter(dateOrYear) {
  if (!dateOrYear) return null;
  const match = String(dateOrYear).match(/\d{4}/);
  if (!match) return null;
  const yr = parseInt(match[0], 10);
  return Number.isFinite(yr) ? yr : null;
}

/**
 * Filter normalized publications using all supported criteria.
 */
export function filterPublications(publications, filters = {}) {
  const startYear = parseYearFilter(filters.startDate);
  const endYear = parseYearFilter(filters.endDate);
  const categoryFilter = String(filters.category || "").trim().toLowerCase();
  const specialization = String(filters.specialization || "").trim().toLowerCase();
  const location = String(filters.location || "").trim().toLowerCase();
  const searchQuery = String(filters.searchQuery || "").trim().toLowerCase();
  const sourceFilter = String(filters.source || "").trim().toLowerCase();
  const minCitations =
    filters.citationCount !== undefined &&
    filters.citationCount !== null &&
    String(filters.citationCount).trim() !== ""
      ? Number(filters.citationCount)
      : null;

  return publications.filter((pub) => {
    if (startYear !== null && (pub.year === null || pub.year < startYear)) {
      return false;
    }
    if (endYear !== null && (pub.year === null || pub.year > endYear)) {
      return false;
    }
    if (categoryFilter && categoryFilter !== "all") {
      if (pub.category.toLowerCase() !== categoryFilter) {
        return false;
      }
    }
    if (sourceFilter && sourceFilter !== "all") {
      const pubSources = (pub.sources || []).map((s) => s.toLowerCase());
      if (!pubSources.includes(sourceFilter)) {
        return false;
      }
    }
    if (specialization) {
      const haystack = `${pub.title} ${pub.venue} ${pub.rawType} ${pub.authorsText}`.toLowerCase();
      if (!haystack.includes(specialization)) {
        return false;
      }
    }
    if (location) {
      const locHaystack = `${pub.location} ${pub.venue}`.toLowerCase();
      if (!locHaystack.includes(location)) {
        return false;
      }
    }
    if (minCitations !== null && Number.isFinite(minCitations) && minCitations > 0) {
      if (pub.citations === null || pub.citations < minCitations) {
        return false;
      }
    }
    if (searchQuery) {
      const qHaystack = `${pub.title} ${pub.venue} ${pub.authorsText} ${pub.year || ""} ${pub.doi}`.toLowerCase();
      if (!qHaystack.includes(searchQuery)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Build year-wise summary rows sorted by year descending (plus unknown year if present).
 */
export function buildYearWiseSummary(publications) {
  const byYear = new Map();

  for (const pub of publications) {
    const key = pub.year ? String(pub.year) : "Unknown";
    if (!byYear.has(key)) {
      byYear.set(key, {
        year: key,
        journal: 0,
        conference: 0,
        book: 0,
        other: 0,
        total: 0,
        citations: 0,
        hasCitations: false,
      });
    }
    const row = byYear.get(key);
    if (pub.category === PUBLICATION_CATEGORIES.JOURNAL) row.journal += 1;
    else if (pub.category === PUBLICATION_CATEGORIES.CONFERENCE) row.conference += 1;
    else if (pub.category === PUBLICATION_CATEGORIES.BOOK) row.book += 1;
    else row.other += 1;

    row.total += 1;
    if (pub.citations !== null) {
      row.citations += pub.citations;
      row.hasCitations = true;
    }
  }

  return Array.from(byYear.values()).sort((a, b) => {
    if (a.year === "Unknown") return 1;
    if (b.year === "Unknown") return -1;
    return Number(b.year) - Number(a.year);
  });
}

/**
 * Export filtered publications and year-wise summary to an Excel (.xlsx) workbook.
 */
export function exportToExcel(publications, summaryRows, meta = {}) {
  const workbook = XLSX.utils.book_new();

  const detailRows = publications.map((pub, index) => ({
    "#": index + 1,
    Title: pub.title,
    Authors: pub.authorsText,
    Year: pub.year ?? "N/A",
    Category: pub.category,
    "Raw Type": pub.rawType,
    Venue: pub.venue,
    Sources: (pub.sources || []).join(", "),
    DOI: pub.doi || "",
    Citations: pub.citations ?? "",
    Location: pub.location || "",
    Link: pub.link || "",
  }));

  const yearRows = summaryRows.map((row) => ({
    Year: row.year,
    Journals: row.journal,
    Conferences: row.conference,
    "Books / Theses": row.book,
    Other: row.other,
    Total: row.total,
    "Total Citations": row.hasCitations ? row.citations : "",
  }));

  const infoRows = [
    { Field: "Report Title", Value: meta.title || "Faculty Publication Summary" },
    { Field: "Author / Source", Value: meta.author || "Uploaded Dataset" },
    { Field: "Generated On", Value: new Date().toLocaleString() },
    { Field: "Total Matching Publications", Value: publications.length },
  ];

  const wsSummary = XLSX.utils.json_to_sheet(yearRows.length ? yearRows : [{ Year: "No data", Total: 0 }]);
  const wsDetails = XLSX.utils.json_to_sheet(detailRows.length ? detailRows : [{ Title: "No publications" }]);
  const wsMeta = XLSX.utils.json_to_sheet(infoRows);

  XLSX.utils.book_append_sheet(workbook, wsSummary, "Year-Wise Summary");
  XLSX.utils.book_append_sheet(workbook, wsDetails, "Publications");
  XLSX.utils.book_append_sheet(workbook, wsMeta, "Report Info");

  const safeName = (meta.author || "publications")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  XLSX.writeFile(workbook, `${safeName || "publications"}-summary.xlsx`);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function triggerBlobDownload(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export a formatted Word-compatible (.doc) report containing summary tables and publications.
 */
export function exportToWord(publications, summaryRows, meta = {}) {
  const authorLabel = escapeHtml(meta.author || "Publication Dataset");
  const generated = escapeHtml(new Date().toLocaleString());

  const summaryTableRows = summaryRows
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.year)}</td>
        <td>${r.journal}</td>
        <td>${r.conference}</td>
        <td>${r.book}</td>
        <td>${r.other}</td>
        <td><strong>${r.total}</strong></td>
      </tr>`
    )
    .join("");

  const pubItems = publications
    .map(
      (p, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(p.title)}</strong>${
        p.doi ? `<br/><small>DOI: ${escapeHtml(p.doi)}</small>` : ""
      }</td>
        <td>${escapeHtml(p.authorsText)}</td>
        <td>${escapeHtml(p.venue)}</td>
        <td>${escapeHtml(p.category)}</td>
        <td>${escapeHtml(p.year ?? "N/A")}</td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>Publication Summary - ${authorLabel}</title>
  <style>
    body { font-family: Calibri, Arial, sans-serif; color: #18181b; line-height: 1.4; }
    h1 { color: #18181b; border-bottom: 2px solid #27272a; padding-bottom: 6px; }
    h2 { color: #27272a; margin-top: 24px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11pt; }
    th, td { border: 1px solid #d4d4d8; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background-color: #f4f4f5; font-weight: bold; }
    .meta { color: #52525b; font-size: 10pt; margin-bottom: 16px; }
  </style>
</head>
<body>
  <h1>Faculty Publication Summary</h1>
  <div class="meta">
    <p><strong>Subject / Author:</strong> ${authorLabel}</p>
    <p><strong>Generated On:</strong> ${generated}</p>
    <p><strong>Total Publications:</strong> ${publications.length}</p>
  </div>

  <h2>Year-Wise Publication Summary</h2>
  <table>
    <thead>
      <tr>
        <th>Year</th>
        <th>Journals</th>
        <th>Conferences</th>
        <th>Books / Theses</th>
        <th>Other</th>
        <th>Total</th>
      </tr>
    </thead>
    <tbody>
      ${summaryTableRows || '<tr><td colspan="6">No records found.</td></tr>'}
    </tbody>
  </table>

  <h2>Detailed Publications</h2>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Title</th>
        <th>Authors</th>
        <th>Venue</th>
        <th>Category</th>
        <th>Year</th>
      </tr>
    </thead>
    <tbody>
      ${pubItems || '<tr><td colspan="6">No publications found.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

  const safeName = (meta.author || "publications")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  triggerBlobDownload(html, "application/msword", `${safeName || "publications"}-summary.doc`);
}

/**
 * Convert a single normalized publication into a BibTeX entry string.
 */
export function publicationToBibtex(pub, index = 0) {
  const entryType =
    pub.category === PUBLICATION_CATEGORIES.JOURNAL
      ? "article"
      : pub.category === PUBLICATION_CATEGORIES.CONFERENCE
        ? "inproceedings"
        : pub.category === PUBLICATION_CATEGORIES.BOOK
          ? "book"
          : "misc";

  const firstAuthor = (pub.authors[0] || "author")
    .split(/\s+/)
    .pop()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const key = `${firstAuthor || "pub"}${pub.year || "nd"}_${index + 1}`;
  const venueField =
    entryType === "article"
      ? `  journal = {${pub.venue}},`
      : entryType === "inproceedings"
        ? `  booktitle = {${pub.venue}},`
        : `  publisher = {${pub.venue}},`;

  const lines = [
    `@${entryType}{${key},`,
    `  title = {${pub.title}},`,
    `  author = {${pub.authors.join(" and ") || "Unknown"}},`,
    pub.year ? `  year = {${pub.year}},` : null,
    pub.venue && pub.venue !== "Venue not specified" ? venueField : null,
    pub.volume ? `  volume = {${pub.volume}},` : null,
    pub.pages ? `  pages = {${pub.pages}},` : null,
    pub.doi ? `  doi = {${pub.doi}},` : null,
    pub.link ? `  url = {${pub.link}},` : null,
    "}",
  ].filter(Boolean);

  return lines.join("\n");
}

/**
 * Export publications as a .bib BibTeX file.
 */
export function exportToBibtex(publications, meta = {}) {
  const content = publications.map((pub, i) => publicationToBibtex(pub, i)).join("\n\n");
  const safeName = (meta.author || "publications")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  triggerBlobDownload(content, "application/x-bibtex;charset=utf-8", `${safeName || "publications"}.bib`);
}

/**
 * Export publications as CSV.
 */
export function exportToCsv(publications, meta = {}) {
  const headers = ["Title", "Authors", "Year", "Category", "Venue", "Sources", "DOI", "Citations", "Link"];
  const escapeCsv = (val) => {
    const str = String(val ?? "");
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = publications.map((p) =>
    [p.title, p.authorsText, p.year ?? "", p.category, p.venue, (p.sources || []).join("; "), p.doi, p.citations ?? "", p.link]
      .map(escapeCsv)
      .join(",")
  );
  const csv = [headers.join(","), ...rows].join("\n");
  const safeName = (meta.author || "publications")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  triggerBlobDownload(csv, "text/csv;charset=utf-8", `${safeName || "publications"}-summary.csv`);
}

/**
 * Download a sample Excel template for faculty publication uploads.
 */
export function downloadSampleExcelTemplate() {
  const sampleRows = [
    {
      Title: "Deep Learning for Academic Knowledge Graphs",
      Authors: "Jane Doe, John Smith",
      Year: 2024,
      Category: "Journal",
      Venue: "IEEE Transactions on Knowledge and Data Engineering",
      DOI: "10.1109/TKDE.2024.000001",
      Citations: 28,
      Location: "Boston, USA",
    },
    {
      Title: "Scalable Citation Analytics in Research Repositories",
      Authors: "Jane Doe, Alan Turing",
      Year: 2023,
      Category: "Conference",
      Venue: "ACM SIGIR Conference",
      DOI: "10.1145/3539618.3591001",
      Citations: 14,
      Location: "Taipei",
    },
    {
      Title: "Foundations of Scholarly Data Mining",
      Authors: "Jane Doe",
      Year: 2022,
      Category: "Book",
      Venue: "Springer",
      DOI: "10.1007/978-3-030-00000-0",
      Citations: 42,
      Location: "Berlin, Germany",
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, "Publications");
  XLSX.writeFile(wb, "sample-publications-template.xlsx");
}

/**
 * Download a sample BibTeX template for faculty publication uploads.
 */
export function downloadSampleBibtexTemplate() {
  const sampleBib = `@article{doe2024knowledge,
  title = {Deep Learning for Academic Knowledge Graphs},
  author = {Doe, Jane and Smith, John},
  journal = {IEEE Transactions on Knowledge and Data Engineering},
  year = {2024},
  volume = {36},
  pages = {101--115},
  doi = {10.1109/TKDE.2024.000001}
}

@inproceedings{doe2023scalable,
  title = {Scalable Citation Analytics in Research Repositories},
  author = {Doe, Jane and Turing, Alan},
  booktitle = {Proceedings of the 46th International ACM SIGIR Conference},
  year = {2023},
  pages = {450--459},
  doi = {10.1145/3539618.3591001}
}

@book{doe2022foundations,
  title = {Foundations of Scholarly Data Mining},
  author = {Doe, Jane},
  publisher = {Springer},
  year = {2022},
  doi = {10.1007/978-3-030-00000-0}
}
`;
  triggerBlobDownload(sampleBib, "application/x-bibtex;charset=utf-8", "sample-publications.bib");
}
