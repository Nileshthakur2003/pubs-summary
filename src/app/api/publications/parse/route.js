import { NextResponse } from "next/server";
import { parseBibtexContent, parseSpreadsheetBuffer } from "@/lib/parsePublications";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export async function POST(req) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Please select a valid .bib, .xlsx, .xls, or .csv file to upload." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File exceeds the 10 MB limit." },
        { status: 400 }
      );
    }

    const fileName = file.name || "uploaded-file";
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let results = [];
    if (ext === "bib" || ext === "bibtex") {
      results = parseBibtexContent(buffer.toString("utf8"));
    } else if (ext === "xlsx" || ext === "xls" || ext === "csv") {
      results = parseSpreadsheetBuffer(buffer);
    } else {
      return NextResponse.json(
        { error: "Unsupported file format. Please upload a .bib, .xlsx, .xls, or .csv file." },
        { status: 400 }
      );
    }

    if (results.length === 0) {
      return NextResponse.json(
        {
          error:
            "No publication entries were found in the uploaded file. Check the file format and column headers.",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      fileName,
      fileType: ext,
      count: results.length,
      results,
    });
  } catch (error) {
    console.error("Error parsing uploaded publication file:", error);
    return NextResponse.json(
      { error: "Failed to parse the uploaded file. Please verify its contents and try again." },
      { status: 500 }
    );
  }
}
