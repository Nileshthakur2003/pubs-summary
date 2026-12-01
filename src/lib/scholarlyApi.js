import axios from "axios";
import { parseBibtexContent } from "./parsePublications.js";
import { deduplicatePublications, normalizePublication } from "./publications.js";

export const ALL_SCHOLARLY_SOURCES = ["dblp", "openalex", "google_scholar", "arxiv"];

export const SOURCE_LABELS = {
  dblp: "DBLP",
  openalex: "OpenAlex",
  google_scholar: "Google Scholar",
  arxiv: "arXiv",
};

const OPENALEX_BASE = "https://api.openalex.org";
const ARXIV_BASE = "https://export.arxiv.org/api/query";
const SERPAPI_BASE = "https://serpapi.com/search.json";
const DBLP_ANUBIS_CACHE_MS = 5 * 60 * 1000;

let dblpBlockedUntil = 0;

export function parseSourcesParam(sourcesParam) {
  if (!sourcesParam) return [...ALL_SCHOLARLY_SOURCES];
  const requested = String(sourcesParam)
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => ALL_SCHOLARLY_SOURCES.includes(s));
  return requested.length > 0 ? Array.from(new Set(requested)) : [...ALL_SCHOLARLY_SOURCES];
}

function isAntiBotHtml(payload) {
  if (typeof payload !== "string") return false;
  const sample = payload.slice(0, 1200).toLowerCase();
  return (
    sample.includes("<html") &&
    (sample.includes("anubis") ||
      sample.includes("making sure you're not a bot") ||
      sample.includes("making sure you&#39;re not a bot"))
  );
}

function buildOpenAlexParams(extra = {}) {
  const params = { ...extra };
  if (process.env.OPENALEX_API_KEY) {
    params.api_key = process.env.OPENALEX_API_KEY;
  }
  return params;
}

function extractOpenAlexId(urlOrId) {
  if (!urlOrId) return "";
  return String(urlOrId).replace(/^https?:\/\/openalex\.org\//i, "").trim();
}

function extractDblpPid(url) {
  if (!url || typeof url !== "string") return null;
  const match = url.match(/\/pid\/([^/?#]+)/);
  return match ? match[1] : null;
}

function decodeXmlEntities(text = "") {
  return String(text)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block, tagName) {
  const escaped = tagName.replace(":", "\\:");
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
  return match ? decodeXmlEntities(match[1]) : "";
}

/**
 * Parse an arXiv Atom XML response into normalized publication entries and total count.
 */
export function parseArxivAtomXml(xmlText) {
  if (typeof xmlText !== "string" || !xmlText.includes("<feed")) {
    return { totalResults: 0, entries: [] };
  }

  const totalStr = extractXmlTag(xmlText, "opensearch:totalResults");
  const totalResults = parseInt(totalStr, 10) || 0;

  const entryBlocks = xmlText.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  const entries = entryBlocks.map((entry) => {
    const idUrl = extractXmlTag(entry, "id");
    const title = extractXmlTag(entry, "title") || "Untitled arXiv Preprint";
    const published = extractXmlTag(entry, "published");
    const yearMatch = published.match(/\d{4}/);
    const year = yearMatch ? Number(yearMatch[0]) : null;
    const doi = extractXmlTag(entry, "arxiv:doi");
    const journalRef = extractXmlTag(entry, "arxiv:journal_ref");

    const categoryMatch = entry.match(/<arxiv:primary_category[^>]*term=["']([^"']+)["']/i);
    const primaryCat = categoryMatch ? categoryMatch[1] : "";

    const authorBlocks = entry.match(/<author>[\s\S]*?<\/author>/gi) || [];
    const authors = authorBlocks
      .map((a) => extractXmlTag(a, "name"))
      .filter(Boolean);

    const altLinkMatch = entry.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i);
    const link = altLinkMatch ? altLinkMatch[1] : idUrl;

    const arxivId = idUrl.replace(/^https?:\/\/arxiv\.org\/abs\//i, "");
    const venue = journalRef || (primaryCat ? `arXiv (${primaryCat})` : "arXiv");

    return normalizePublication({
      id: `arxiv-${arxivId || title}`,
      title,
      authors,
      year,
      venue,
      rawType: journalRef ? "Journal" : "arXiv Preprint",
      doi,
      url: link,
      source: SOURCE_LABELS.arxiv,
    });
  });

  return { totalResults, entries };
}

/* -------------------------------------------------------------------------- */
/*                               Author Search                                */
/* -------------------------------------------------------------------------- */

async function searchDblpAuthors(query) {
  if (Date.now() < dblpBlockedUntil) {
    return {
      status: "blocked",
      message: "DBLP returned an anti-bot challenge (Anubis) for automated requests.",
      authors: [],
    };
  }

  try {
    const apiUrl = `https://dblp.org/search/author/api?q=${encodeURIComponent(query)}&format=json&h=20`;
    const response = await axios.get(apiUrl, {
      timeout: 5000,
      headers: { Accept: "application/json" },
    });

    if (isAntiBotHtml(response.data) || !response.data?.result) {
      dblpBlockedUntil = Date.now() + DBLP_ANUBIS_CACHE_MS;
      return {
        status: "blocked",
        message: "DBLP returned an anti-bot challenge (Anubis) for automated requests.",
        authors: [],
      };
    }

    const rawHits = response.data?.result?.hits?.hit;
    const hitList = Array.isArray(rawHits) ? rawHits : rawHits ? [rawHits] : [];

    const authors = hitList.map((item) => {
      const info = item?.info || {};
      const notesRaw = info?.notes?.note;
      const notes = Array.isArray(notesRaw)
        ? notesRaw.map((n) => (typeof n === "object" ? n.text : n)).filter(Boolean)
        : notesRaw
          ? [typeof notesRaw === "object" ? notesRaw.text : notesRaw].filter(Boolean)
          : [];
      const aliasesRaw = info?.aliases?.alias;
      const aliases = Array.isArray(aliasesRaw)
        ? aliasesRaw.filter(Boolean)
        : aliasesRaw
          ? [aliasesRaw].filter(Boolean)
          : [];

      return {
        id: item?.["@id"] || "",
        name: info.author || "Unknown Author",
        url: info.url || "",
        pid: extractDblpPid(info.url),
        provider: "dblp",
        notes,
        aliases,
        worksCount: null,
        citedByCount: null,
        hIndex: null,
        orcid: "",
      };
    });

    return {
      status: authors.length > 0 ? "ok" : "empty",
      message: authors.length > 0 ? `Found ${authors.length} profile(s)` : "No matches",
      authors,
    };
  } catch (err) {
    return {
      status: "error",
      message: `DBLP lookup failed (${err.message}).`,
      authors: [],
    };
  }
}

async function searchOpenAlexAuthors(query) {
  try {
    const response = await axios.get(`${OPENALEX_BASE}/authors`, {
      timeout: 12000,
      params: buildOpenAlexParams({
        search: query,
        "per-page": 20,
        select:
          "id,display_name,orcid,works_count,cited_by_count,summary_stats,affiliations,display_name_alternatives",
      }),
      headers: {
        Accept: "application/json",
        "User-Agent": "PublicationSummarizer/1.0 (mailto:support@example.com)",
      },
    });

    const results = Array.isArray(response.data?.results) ? response.data.results : [];
    const authors = results.map((item) => {
      const pid = extractOpenAlexId(item.id);
      const institutions = Array.isArray(item.affiliations)
        ? item.affiliations
            .map((aff) => {
              const inst = aff?.institution;
              if (!inst?.display_name) return "";
              return inst.country_code
                ? `${inst.display_name} (${inst.country_code})`
                : inst.display_name;
            })
            .filter(Boolean)
        : [];
      const aliases = Array.isArray(item.display_name_alternatives)
        ? item.display_name_alternatives.filter((a) => a && a !== item.display_name).slice(0, 4)
        : [];

      return {
        id: pid,
        name: item.display_name || "Unknown Author",
        url: item.id || `https://openalex.org/${pid}`,
        pid,
        provider: "openalex",
        notes: Array.from(new Set(institutions)).slice(0, 3),
        aliases,
        worksCount: typeof item.works_count === "number" ? item.works_count : null,
        citedByCount: typeof item.cited_by_count === "number" ? item.cited_by_count : null,
        hIndex: typeof item.summary_stats?.h_index === "number" ? item.summary_stats.h_index : null,
        orcid: item.orcid || "",
      };
    });

    return {
      status: authors.length > 0 ? "ok" : "empty",
      message: authors.length > 0 ? `Found ${authors.length} profile(s)` : "No matches",
      authors,
    };
  } catch (err) {
    return {
      status: "error",
      message: `OpenAlex lookup failed (${err.message}).`,
      authors: [],
    };
  }
}

async function searchGoogleScholarAuthors(query) {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    return {
      status: "needs_key",
      message:
        "Google Scholar gates direct automated scraping with CAPTCHAs. Add SERPAPI_API_KEY in .env.local for live Google Scholar extraction, or upload a .bib export.",
      authors: [],
    };
  }

  try {
    const response = await axios.get(SERPAPI_BASE, {
      timeout: 12000,
      params: {
        engine: "google_scholar_profiles",
        mauthors: query,
        api_key: apiKey,
      },
    });

    const profiles = Array.isArray(response.data?.profiles) ? response.data.profiles : [];
    const authors = profiles.map((p) => ({
      id: p.author_id || "",
      name: p.name || query,
      url: p.link || `https://scholar.google.com/citations?user=${p.author_id}`,
      pid: p.author_id || "",
      provider: "google_scholar",
      notes: [p.affiliations].filter(Boolean),
      aliases: [],
      worksCount: null,
      citedByCount: typeof p.cited_by === "number" ? p.cited_by : null,
      hIndex: null,
      orcid: "",
    }));

    return {
      status: authors.length > 0 ? "ok" : "empty",
      message: authors.length > 0 ? `Found ${authors.length} profile(s)` : "No matches",
      authors,
    };
  } catch (err) {
    return {
      status: "error",
      message: `Google Scholar lookup failed (${err.message}).`,
      authors: [],
    };
  }
}

async function searchArxivAuthors(query) {
  try {
    const response = await axios.get(ARXIV_BASE, {
      timeout: 12000,
      params: {
        search_query: `au:"${query}"`,
        start: 0,
        max_results: 3,
        sortBy: "submittedDate",
        sortOrder: "descending",
      },
      responseType: "text",
    });

    const parsed = parseArxivAtomXml(response.data);
    if (parsed.totalResults === 0) {
      return { status: "empty", message: "No arXiv preprints matched", authors: [] };
    }

    return {
      status: "ok",
      message: `${parsed.totalResults.toLocaleString()} preprint(s) matched`,
      authors: [
        {
          id: `arxiv-${query.toLowerCase().replace(/\s+/g, "-")}`,
          name: query,
          url: `https://arxiv.org/search/?query=${encodeURIComponent(query)}&searchtype=author`,
          pid: `arxiv:${query}`,
          provider: "arxiv",
          notes: [`arXiv author query: au:"${query}"`],
          aliases: [],
          worksCount: parsed.totalResults,
          citedByCount: null,
          hIndex: null,
          orcid: "",
        },
      ],
    };
  } catch (err) {
    return {
      status: "error",
      message: `arXiv lookup failed (${err.message}).`,
      authors: [],
    };
  }
}

/**
 * Search for authors across all requested scholarly sources in parallel.
 */
export async function searchAuthorsMultiSource(query, sourcesInput, onProgress) {
  const sources = parseSourcesParam(sourcesInput);

  const runners = {
    dblp: () => searchDblpAuthors(query),
    openalex: () => searchOpenAlexAuthors(query),
    google_scholar: () => searchGoogleScholarAuthors(query),
    arxiv: () => searchArxivAuthors(query),
  };

  const sourceStatuses = {};
  const authors = [];
  let completed = 0;

  onProgress?.({
    type: "progress",
    percent: 8,
    completed: 0,
    total: sources.length,
    message: `Querying ${sources.map((s) => SOURCE_LABELS[s]).join(", ")}...`,
  });

  await Promise.all(
    sources.map(async (src) => {
      const outcome = await runners[src]();
      completed += 1;
      const statusObj = {
        label: SOURCE_LABELS[src],
        status: outcome.status,
        message: outcome.message,
        count: outcome.authors.length,
      };
      sourceStatuses[src] = statusObj;
      authors.push(...outcome.authors);

      const percent = Math.min(95, Math.round(10 + (completed / sources.length) * 85));
      onProgress?.({
        type: "source_status",
        source: src,
        status: statusObj,
        completed,
        total: sources.length,
        percent,
        message: `${SOURCE_LABELS[src]}: ${outcome.message} (${completed}/${sources.length})`,
      });
    })
  );

  const primaryProvider =
    sources.find((s) => sourceStatuses[s]?.status === "ok" && sourceStatuses[s]?.count > 0) ||
    sources[0];

  return {
    provider: primaryProvider,
    sources,
    sourceStatuses,
    authors,
  };
}

/* -------------------------------------------------------------------------- */
/*                             Publication Fetch                              */
/* -------------------------------------------------------------------------- */

function matchesDblpPid(pubAuthors, targetPid) {
  if (!pubAuthors) return false;
  if (Array.isArray(pubAuthors)) {
    return pubAuthors.some((author) => author?.["@pid"] === targetPid);
  }
  if (typeof pubAuthors === "object") {
    return pubAuthors["@pid"] === targetPid;
  }
  return false;
}

async function fetchDblpPublications(pid, query) {
  if (Date.now() < dblpBlockedUntil) {
    return {
      status: "blocked",
      message: "DBLP returned an anti-bot challenge (Anubis) for automated requests.",
      results: [],
      totalCount: 0,
    };
  }

  try {
    const isDblpPid = pid && !/^A\d+$/i.test(pid) && !pid.startsWith("arxiv:") && pid.includes("/");

    if (isDblpPid) {
      const bibRes = await axios.get(`https://dblp.org/pid/${pid}.bib`, {
        timeout: 8000,
        responseType: "text",
      });
      if (isAntiBotHtml(bibRes.data)) {
        dblpBlockedUntil = Date.now() + DBLP_ANUBIS_CACHE_MS;
        return {
          status: "blocked",
          message: "DBLP returned an anti-bot challenge (Anubis) for automated requests.",
          results: [],
          totalCount: 0,
        };
      }
      if (typeof bibRes.data === "string" && bibRes.data.includes("@")) {
        const parsed = parseBibtexContent(bibRes.data).map((p) => ({
          ...p,
          sources: [SOURCE_LABELS.dblp],
        }));
        return {
          status: parsed.length > 0 ? "ok" : "empty",
          message: `Extracted ${parsed.length} publication(s)`,
          results: parsed,
          totalCount: parsed.length,
        };
      }
    }

    if (query) {
      const apiUrl = `https://dblp.org/search/publ/api?q=${encodeURIComponent(
        query
      )}&format=json&h=500&f=0`;
      const response = await axios.get(apiUrl, { timeout: 8000 });
      if (isAntiBotHtml(response.data) || !response.data?.result) {
        dblpBlockedUntil = Date.now() + DBLP_ANUBIS_CACHE_MS;
        return {
          status: "blocked",
          message: "DBLP returned an anti-bot challenge (Anubis) for automated requests.",
          results: [],
          totalCount: 0,
        };
      }

      const rawHits = response.data?.result?.hits?.hit;
      const publications = Array.isArray(rawHits) ? rawHits : rawHits ? [rawHits] : [];
      const filtered = isDblpPid
        ? publications.filter((pub) => matchesDblpPid(pub?.info?.authors?.author, pid))
        : publications;

      const results = filtered.map((pub) => {
        const info = pub?.info || {};
        return normalizePublication({
          id: pub?.["@id"] || info.key,
          title: info.title || "No Title Available",
          authors: info.authors?.author || [],
          year: info.year,
          venue: info.venue || "",
          rawType: info.type || "",
          doi: info.doi || "",
          ee: info.ee || "",
          url: info.url || "",
          pages: info.pages || "",
          volume: info.volume || "",
          source: SOURCE_LABELS.dblp,
        });
      });

      return {
        status: results.length > 0 ? "ok" : "empty",
        message: `Extracted ${results.length} publication(s)`,
        results,
        totalCount: results.length,
      };
    }

    return { status: "empty", message: "No query provided", results: [], totalCount: 0 };
  } catch (err) {
    return {
      status: "error",
      message: `DBLP fetch failed (${err.message}).`,
      results: [],
      totalCount: 0,
    };
  }
}

async function fetchOpenAlexPublications(pid, query, onBatch) {
  try {
    let authorId = /^A\d+$/i.test(pid) ? pid.toUpperCase() : "";

    if (!authorId && query) {
      const lookup = await searchOpenAlexAuthors(query);
      authorId = lookup.authors[0]?.pid || "";
    }

    if (!authorId) {
      return {
        status: "empty",
        message: "No matching OpenAlex author profile found",
        results: [],
        totalCount: 0,
      };
    }

    const perPage = 200;
    const select =
      "id,doi,title,publication_year,type,cited_by_count,primary_location,authorships,biblio";

    const fetchPage = async (pageNum) => {
      const res = await axios.get(`${OPENALEX_BASE}/works`, {
        timeout: 15000,
        params: buildOpenAlexParams({
          filter: `author.id:${authorId}`,
          "per-page": perPage,
          page: pageNum,
          sort: "publication_year:desc",
          select,
        }),
        headers: {
          Accept: "application/json",
          "User-Agent": "PublicationSummarizer/1.0 (mailto:support@example.com)",
        },
      });
      return res.data;
    };

    const firstPage = await fetchPage(1);
    const totalCount = firstPage?.meta?.count ?? 0;
    const allWorks = Array.isArray(firstPage?.results) ? [...firstPage.results] : [];

    onBatch?.({
      fetched: allWorks.length,
      total: totalCount,
    });

    if (totalCount > perPage) {
      try {
        const secondPage = await fetchPage(2);
        if (Array.isArray(secondPage?.results)) {
          allWorks.push(...secondPage.results);
          onBatch?.({
            fetched: allWorks.length,
            total: totalCount,
          });
        }
      } catch {
        // Keep first page if page 2 fails
      }
    }

    const results = allWorks.map((work) => {
      const authors = Array.isArray(work.authorships)
        ? work.authorships
            .map((a) => a?.author?.display_name || a?.raw_author_name)
            .filter(Boolean)
        : [];
      const institutions = Array.isArray(work.authorships)
        ? work.authorships
            .flatMap((a) =>
              Array.isArray(a?.institutions)
                ? a.institutions.map((inst) => inst?.display_name).filter(Boolean)
                : []
            )
        : [];

      const source = work.primary_location?.source;
      const rawTypeParts = [work.type, work.primary_location?.raw_type, source?.type]
        .filter(Boolean)
        .join(" ");
      const venue = source?.display_name || work.primary_location?.raw_source_name || "";
      const firstPageNum = work.biblio?.first_page;
      const lastPageNum = work.biblio?.last_page;
      const pages =
        firstPageNum && lastPageNum ? `${firstPageNum}-${lastPageNum}` : firstPageNum || "";

      return normalizePublication({
        id: extractOpenAlexId(work.id),
        title: work.title || "Untitled Publication",
        authors,
        year: work.publication_year,
        venue,
        rawType: rawTypeParts,
        doi: work.doi || "",
        url: work.primary_location?.landing_page_url || work.doi || work.id || "",
        citations: typeof work.cited_by_count === "number" ? work.cited_by_count : null,
        location: Array.from(new Set(institutions)).slice(0, 3).join(", "),
        pages,
        volume: work.biblio?.volume || "",
        source: SOURCE_LABELS.openalex,
      });
    });

    return {
      status: results.length > 0 ? "ok" : "empty",
      message:
        totalCount > results.length
          ? `Extracted ${results.length} of ${totalCount} works`
          : `Extracted ${results.length} work(s)`,
      results,
      totalCount,
    };
  } catch (err) {
    return {
      status: "error",
      message: `OpenAlex fetch failed (${err.message}).`,
      results: [],
      totalCount: 0,
    };
  }
}

async function fetchGoogleScholarPublications(pid, query, provider) {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    return {
      status: "needs_key",
      message:
        "Google Scholar gates direct automated scraping with CAPTCHAs. Add SERPAPI_API_KEY in .env.local for live Google Scholar extraction, or upload a .bib export.",
      results: [],
      totalCount: 0,
    };
  }

  try {
    const isScholarProfileId = provider === "google_scholar" && pid;
    if (isScholarProfileId) {
      const response = await axios.get(SERPAPI_BASE, {
        timeout: 15000,
        params: {
          engine: "google_scholar_author",
          author_id: pid,
          num: 100,
          api_key: apiKey,
        },
      });
      const articles = Array.isArray(response.data?.articles) ? response.data.articles : [];
      const results = articles.map((item, idx) =>
        normalizePublication({
          id: item.citation_id || `gs-${idx}`,
          title: item.title || "Untitled",
          authors: item.authors || "",
          year: item.year,
          venue: item.publication || "",
          rawType: "Article",
          url: item.link || "",
          citations: item.cited_by?.value ?? null,
          source: SOURCE_LABELS.google_scholar,
        })
      );
      return {
        status: results.length > 0 ? "ok" : "empty",
        message: `Extracted ${results.length} publication(s)`,
        results,
        totalCount: results.length,
      };
    }

    if (!query) {
      return { status: "empty", message: "No author query provided", results: [], totalCount: 0 };
    }

    const response = await axios.get(SERPAPI_BASE, {
      timeout: 15000,
      params: {
        engine: "google_scholar",
        q: `author:"${query}"`,
        num: 20,
        api_key: apiKey,
      },
    });

    const organic = Array.isArray(response.data?.organic_results)
      ? response.data.organic_results
      : [];
    const results = organic.map((item, idx) => {
      const summary = item.publication_info?.summary || "";
      const yearMatch = summary.match(/\b(19|20)\d{2}\b/);
      const authorsList = Array.isArray(item.publication_info?.authors)
        ? item.publication_info.authors.map((a) => a.name).filter(Boolean)
        : summary.split("-")[0]?.trim() || "";

      return normalizePublication({
        id: item.result_id || `gs-search-${idx}`,
        title: item.title || "Untitled",
        authors: authorsList,
        year: yearMatch ? Number(yearMatch[0]) : null,
        venue: summary,
        rawType: "Article",
        url: item.link || "",
        citations: item.inline_links?.cited_by?.total ?? null,
        source: SOURCE_LABELS.google_scholar,
      });
    });

    return {
      status: results.length > 0 ? "ok" : "empty",
      message: `Extracted ${results.length} publication(s)`,
      results,
      totalCount: results.length,
    };
  } catch (err) {
    return {
      status: "error",
      message: `Google Scholar fetch failed (${err.message}).`,
      results: [],
      totalCount: 0,
    };
  }
}

async function fetchArxivPublications(query) {
  if (!query) {
    return { status: "empty", message: "No author name provided", results: [], totalCount: 0 };
  }

  try {
    const response = await axios.get(ARXIV_BASE, {
      timeout: 15000,
      params: {
        search_query: `au:"${query}"`,
        start: 0,
        max_results: 100,
        sortBy: "submittedDate",
        sortOrder: "descending",
      },
      responseType: "text",
    });

    const parsed = parseArxivAtomXml(response.data);
    return {
      status: parsed.entries.length > 0 ? "ok" : "empty",
      message:
        parsed.totalResults > parsed.entries.length
          ? `Extracted ${parsed.entries.length} of ${parsed.totalResults} preprints`
          : `Extracted ${parsed.entries.length} preprint(s)`,
      results: parsed.entries,
      totalCount: parsed.totalResults,
    };
  } catch (err) {
    return {
      status: "error",
      message: `arXiv fetch failed (${err.message}).`,
      results: [],
      totalCount: 0,
    };
  }
}

/**
 * Extract, normalize, and deduplicate publications across DBLP, OpenAlex, Google Scholar, and arXiv.
 */
export async function fetchPublicationsMultiSource({
  pid = "",
  query = "",
  provider = "auto",
  sources: sourcesInput,
  onProgress,
}) {
  const sources = parseSourcesParam(sourcesInput);
  const sourceStatuses = {};
  const combinedRaw = [];
  let completedUnits = 0;
  // OpenAlex gets an extra sub-unit when fetching multiple pages; totalUnits includes final merge step
  const totalUnits = sources.length + 1;

  const computePercent = () =>
    Math.min(95, Math.max(5, Math.round(6 + (completedUnits / totalUnits) * 89)));

  onProgress?.({
    type: "progress",
    percent: 6,
    completed: 0,
    total: sources.length,
    extractedSoFar: 0,
    message: `Extracting publications from ${sources.map((s) => SOURCE_LABELS[s]).join(", ")}...`,
  });

  const runners = {
    dblp: () => fetchDblpPublications(pid, query),
    openalex: () =>
      fetchOpenAlexPublications(pid, query, ({ fetched, total }) => {
        if (total > 200 && fetched <= 200) {
          completedUnits += 0.4;
          onProgress?.({
            type: "progress",
            percent: computePercent(),
            completed: Math.floor(completedUnits),
            total: sources.length,
            extractedSoFar: combinedRaw.length + fetched,
            message: `OpenAlex: fetched ${fetched} of ${total.toLocaleString()} works...`,
          });
        }
      }),
    google_scholar: () => fetchGoogleScholarPublications(pid, query, provider),
    arxiv: () => fetchArxivPublications(query),
  };

  let completedSources = 0;
  await Promise.all(
    sources.map(async (src) => {
      const outcome = await runners[src]();
      completedSources += 1;
      // If OpenAlex already added 0.4 partial credit, top it up cleanly to 1 full unit
      if (src === "openalex") {
        completedUnits = Math.max(completedUnits, completedSources);
      } else {
        completedUnits += 1;
      }

      const statusObj = {
        label: SOURCE_LABELS[src],
        status: outcome.status,
        message: outcome.message,
        extractedCount: outcome.results.length,
        totalCount: outcome.totalCount,
      };
      sourceStatuses[src] = statusObj;
      combinedRaw.push(...outcome.results);

      onProgress?.({
        type: "source_status",
        source: src,
        status: statusObj,
        completed: completedSources,
        total: sources.length,
        extractedSoFar: combinedRaw.length,
        percent: computePercent(),
        message: `${SOURCE_LABELS[src]}: ${outcome.message} (${completedSources}/${sources.length} sources)`,
      });
    })
  );

  onProgress?.({
    type: "progress",
    percent: 96,
    completed: sources.length,
    total: sources.length,
    extractedSoFar: combinedRaw.length,
    message: `Deduplicating ${combinedRaw.length} extracted entries...`,
  });

  const deduplicated = deduplicatePublications(combinedRaw);

  return {
    provider: sources.find((s) => sourceStatuses[s]?.extractedCount > 0) || provider,
    sources,
    sourceStatuses,
    rawCount: combinedRaw.length,
    totalCount: deduplicated.length,
    results: deduplicated,
  };
}
