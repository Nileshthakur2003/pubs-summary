import { fetchPublicationsMultiSource } from "@/lib/scholarlyApi";

const SAFE_PID_REGEX = /^[a-zA-Z0-9/:._\s-]+$/;

export default async function fetchPublicationsByPid(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: `Method '${req.method}' not allowed.` });
  }

  const pid = String(req.query.pid || "").trim();
  const query = String(req.query.query || "").trim();
  const provider = String(req.query.provider || "auto").trim();
  const sources = req.query.sources ? String(req.query.sources) : "";
  const stream = req.query.stream === "1" || req.query.stream === "true";

  if (!pid && !query) {
    return res.status(400).json({ error: "Either 'pid' or 'query' parameter is required." });
  }

  if (pid && !SAFE_PID_REGEX.test(pid)) {
    return res.status(400).json({ error: "Invalid author 'pid' format." });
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
      const data = await fetchPublicationsMultiSource({
        pid,
        query,
        provider,
        sources,
        onProgress: (event) => writeLine(event),
      });

      const payload =
        !data.results || data.results.length === 0
          ? {
              status: "NODATA",
              provider: data.provider,
              sources: data.sources,
              sourceStatuses: data.sourceStatuses,
              rawCount: 0,
              totalCount: 0,
              message: "No publications found across the selected sources.",
              results: [],
            }
          : {
              provider: data.provider,
              sources: data.sources,
              sourceStatuses: data.sourceStatuses,
              rawCount: data.rawCount,
              totalCount: data.totalCount,
              results: data.results,
            };

      writeLine({ type: "done", percent: 100, data: payload });
      return res.end();
    } catch (error) {
      console.error("Error streaming publications:", error.message);
      writeLine({
        type: "error",
        error: "An error occurred while fetching publications. Please try again.",
      });
      return res.end();
    }
  }

  try {
    const data = await fetchPublicationsMultiSource({
      pid,
      query,
      provider,
      sources,
    });

    if (!data.results || data.results.length === 0) {
      return res.status(200).json({
        status: "NODATA",
        provider: data.provider,
        sources: data.sources,
        sourceStatuses: data.sourceStatuses,
        rawCount: 0,
        totalCount: 0,
        message: "No publications found across the selected sources.",
        results: [],
      });
    }

    return res.status(200).json({
      provider: data.provider,
      sources: data.sources,
      sourceStatuses: data.sourceStatuses,
      rawCount: data.rawCount,
      totalCount: data.totalCount,
      results: data.results,
    });
  } catch (error) {
    console.error("Error fetching publications:", error.message);
    return res.status(502).json({
      error: "An error occurred while fetching publications. Please try again.",
    });
  }
}
