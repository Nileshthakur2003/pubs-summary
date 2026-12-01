import { searchAuthorsMultiSource } from "@/lib/scholarlyApi";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: `Method '${req.method}' not allowed.` });
  }

  const query = String(req.query.query || "").trim();
  const sources = req.query.sources ? String(req.query.sources) : "";
  const stream = req.query.stream === "1" || req.query.stream === "true";

  if (!query) {
    return res.status(400).json({ error: "The 'query' parameter is required." });
  }

  if (stream) {
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const writeLine = (obj) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(obj)}\n`);
      }
    };

    try {
      const result = await searchAuthorsMultiSource(query, sources, (event) => {
        writeLine(event);
      });

      writeLine({
        type: "done",
        percent: 100,
        data: {
          provider: result.provider,
          sources: result.sources,
          sourceStatuses: result.sourceStatuses,
          authors: result.authors,
        },
      });
      return res.end();
    } catch (error) {
      console.error("Error streaming author search:", error.message);
      writeLine({
        type: "error",
        error: "Failed to fetch author data from scholarly directories. Please try again shortly.",
      });
      return res.end();
    }
  }

  try {
    const result = await searchAuthorsMultiSource(query, sources);

    return res.status(200).json({
      provider: result.provider,
      sources: result.sources,
      sourceStatuses: result.sourceStatuses,
      authors: result.authors,
    });
  } catch (error) {
    console.error("Error searching authors:", error.message);
    return res.status(502).json({
      error: "Failed to fetch author data from scholarly directories. Please try again shortly.",
    });
  }
}
