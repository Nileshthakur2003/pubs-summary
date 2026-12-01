import fs from "fs";
import path from "path";
import { parseBibtexContent, parseSpreadsheetBuffer } from "@/lib/parsePublications";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: `Method ${req.method} not allowed` });
  }

  try {
    const { fileType, fileName } = req.body || {};

    if (!fileType || !fileName) {
      return res.status(400).json({ error: "fileType and fileName are required" });
    }

    const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
    const safeName = path.basename(String(fileName));
    const filePath = path.resolve(uploadsRoot, safeName);

    if (!filePath.startsWith(uploadsRoot + path.sep) || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File not found" });
    }

    let fileData;
    if (fileType === "xlsx" || fileType === "xls" || fileType === "csv") {
      const buffer = fs.readFileSync(filePath);
      fileData = parseSpreadsheetBuffer(buffer);
    } else if (fileType === "bibtex" || fileType === "bib") {
      const bibtexContent = fs.readFileSync(filePath, "utf8");
      fileData = parseBibtexContent(bibtexContent);
    } else {
      return res.status(400).json({ error: "Unsupported file type" });
    }

    return res.status(200).json({ data: fileData });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
