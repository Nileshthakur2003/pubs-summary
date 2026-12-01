import * as XLSX from "xlsx";
import { BibtexParser } from "bibtex-js-parser";
import { normalizePublication } from "./publications.js";

/**
 * Fallback BibTeX parser for entries that trip strict ANTLR grammar rules
 * (such as @string/@comment blocks, unusual braces, or missing trailing commas).
 */
function fallbackParseBibtex(content) {
  const entries = [];
  const clean = content.replace(/^\s*%.*$/gm, "");
  let i = 0;

  while (i < clean.length) {
    const atIndex = clean.indexOf("@", i);
    if (atIndex === -1) break;

    const headerMatch = clean.slice(atIndex).match(/^@([a-zA-Z]+)\s*([({])/);
    if (!headerMatch) {
      i = atIndex + 1;
      continue;
    }

    const entryType = headerMatch[1].toLowerCase();
    const openChar = headerMatch[2];
    const closeChar = openChar === "{" ? "}" : ")";
    let depth = 1;
    let pos = atIndex + headerMatch[0].length;

    while (pos < clean.length && depth > 0) {
      const ch = clean[pos];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      else if (openChar === "(" && ch === ")" && depth === 1) depth = 0;
      pos += 1;
    }

    const body = clean.slice(atIndex + headerMatch[0].length, pos - 1).trim();
    i = pos;

    if (["comment", "preamble", "string"].includes(entryType)) {
      continue;
    }

    const firstComma = body.indexOf(",");
    if (firstComma === -1) continue;

    const id = body.slice(0, firstComma).trim();
    const fieldsStr = body.slice(firstComma + 1);
    const entry = { id, type: entryType };

    let cursor = 0;
    while (cursor < fieldsStr.length) {
      while (cursor < fieldsStr.length && /[\s,]/.test(fieldsStr[cursor])) cursor += 1;
      if (cursor >= fieldsStr.length) break;

      const eqIndex = fieldsStr.indexOf("=", cursor);
      if (eqIndex === -1) break;

      const key = fieldsStr.slice(cursor, eqIndex).trim().toLowerCase();
      cursor = eqIndex + 1;
      while (cursor < fieldsStr.length && /\s/.test(fieldsStr[cursor])) cursor += 1;

      let value = "";
      if (fieldsStr[cursor] === "{") {
        let braceDepth = 1;
        cursor += 1;
        const startVal = cursor;
        while (cursor < fieldsStr.length && braceDepth > 0) {
          if (fieldsStr[cursor] === "{") braceDepth += 1;
          else if (fieldsStr[cursor] === "}") braceDepth -= 1;
          cursor += 1;
        }
        value = fieldsStr.slice(startVal, cursor - 1);
      } else if (fieldsStr[cursor] === '"') {
        cursor += 1;
        const startVal = cursor;
        while (cursor < fieldsStr.length) {
          if (fieldsStr[cursor] === '"' && fieldsStr[cursor - 1] !== "\\") {
            cursor += 1;
            break;
          }
          cursor += 1;
        }
        value = fieldsStr.slice(startVal, cursor - 1);
      } else {
        const startVal = cursor;
        while (cursor < fieldsStr.length && fieldsStr[cursor] !== ",") cursor += 1;
        value = fieldsStr.slice(startVal, cursor).trim();
      }

      if (key) {
        entry[key] = value.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
      }
    }

    entries.push(entry);
  }

  return entries;
}

/**
 * Parse a BibTeX text string into normalized publication objects.
 */
export function parseBibtexContent(bibtexContent) {
  if (!bibtexContent || !bibtexContent.trim()) {
    return [];
  }

  let rawEntries = [];
  try {
    // Strip % line comments and @comment/@string directives that can trip bibtex-js-parser
    const sanitized = bibtexContent
      .replace(/^\s*%.*$/gm, "")
      .replace(/@(comment|string|preamble)\s*\{[\s\S]*?\}\s*(?=@|$)/gi, "");
    rawEntries = BibtexParser.parseToJSON(sanitized);
  } catch {
    rawEntries = fallbackParseBibtex(bibtexContent);
  }

  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    rawEntries = fallbackParseBibtex(bibtexContent);
  }

  return rawEntries.map((entry) =>
    normalizePublication({
      id: entry.id,
      title: entry.title,
      author: entry.author || entry.editor,
      year: entry.year,
      venue: entry.journal || entry.booktitle || entry.publisher || entry.school || "",
      rawType: entry.type,
      doi: entry.doi,
      url: entry.url,
      pages: entry.pages,
      volume: entry.volume,
      location: entry.address || entry.location,
      citations: entry.citations || entry.note?.match(/citations?:\s*(\d+)/i)?.[1],
    })
  );
}

/**
 * Lookup a column value from an Excel/CSV row using case-insensitive candidate headers.
 */
function pickRowValue(row, candidates) {
  const entries = Object.entries(row);
  for (const candidate of candidates) {
    const exact = entries.find(([k]) => k.trim().toLowerCase() === candidate);
    if (exact && exact[1] !== undefined && exact[1] !== null && String(exact[1]).trim() !== "") {
      return exact[1];
    }
  }
  for (const candidate of candidates) {
    const partial = entries.find(([k]) => k.trim().toLowerCase().includes(candidate));
    if (partial && partial[1] !== undefined && partial[1] !== null && String(partial[1]).trim() !== "") {
      return partial[1];
    }
  }
  return undefined;
}

/**
 * Parse an Excel (.xlsx/.xls) or CSV buffer into normalized publication objects.
 */
export function parseSpreadsheetBuffer(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const publications = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });

    for (let idx = 0; idx < rows.length; idx += 1) {
      const row = rows[idx];
      const title = pickRowValue(row, ["title", "paper title", "publication", "article", "paper"]);
      const authors = pickRowValue(row, ["authors", "author", "faculty", "researcher"]);
      const year = pickRowValue(row, ["year", "pub year", "publication year", "date"]);
      const venue = pickRowValue(row, [
        "venue",
        "journal",
        "conference",
        "booktitle",
        "publisher",
        "source",
      ]);
      const rawType = pickRowValue(row, ["category", "type", "publication type"]);
      const doi = pickRowValue(row, ["doi"]);
      const link = pickRowValue(row, ["link", "url", "ee", "href"]);
      const citations = pickRowValue(row, ["citations", "citation count", "cited by", "cites"]);
      const location = pickRowValue(row, ["location", "area", "country", "affiliation"]);

      if (!title && !authors && !venue) {
        continue;
      }

      publications.push(
        normalizePublication({
          id: `${sheetName}-${idx + 1}`,
          title: title || `Publication ${idx + 1}`,
          authors: authors || "",
          year,
          venue: venue || "",
          rawType: rawType || "",
          doi: doi || "",
          url: link || "",
          citations,
          location: location || "",
        })
      );
    }
  }

  return publications;
}
