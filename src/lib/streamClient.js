/**
 * Read an NDJSON progress stream from a Next.js API endpoint, invoking `onEvent`
 * for each intermediate progress line and resolving with the final `done` payload.
 */
export async function fetchWithProgress(url, { signal, onEvent } = {}) {
  const response = await fetch(url, { signal });

  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    let errMessage = `Request failed with status ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.error) errMessage = errJson.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(errMessage);
  }

  // Fallback for regular JSON responses
  if (!contentType.includes("ndjson") || !response.body) {
    const data = await response.json();
    onEvent?.({ type: "done", percent: 100, data });
    return data;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalData = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const evt = JSON.parse(line);
      if (evt.type === "error") {
        throw new Error(evt.error || "Streaming request failed.");
      }
      onEvent?.(evt);
      if (evt.type === "done") {
        finalData = evt.data;
      }
    }
  }

  const trailing = buffer.trim();
  if (trailing) {
    const evt = JSON.parse(trailing);
    if (evt.type === "error") {
      throw new Error(evt.error || "Streaming request failed.");
    }
    onEvent?.(evt);
    if (evt.type === "done") {
      finalData = evt.data;
    }
  }

  return finalData;
}
