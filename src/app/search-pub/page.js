"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import NavBar from "@/components/navbar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import {
  UPLOAD_STORAGE_KEY,
  downloadSampleBibtexTemplate,
  downloadSampleExcelTemplate,
} from "@/lib/publications";
import { AlertCircle, Download, FileUp, Loader2, Upload } from "lucide-react";

export default function SearchPub() {
  const router = useRouter();
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("");
  const [error, setError] = useState("");

  const [filters, setFilters] = useState({
    startDate: "",
    endDate: "",
    category: "all",
    specialization: "",
    location: "",
    citationCount: "",
  });

  const handleFileSelection = (file) => {
    setError("");
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["bib", "bibtex", "xlsx", "xls", "csv"].includes(ext)) {
      setError("Unsupported file format. Please choose a .bib, .xlsx, .xls, or .csv file.");
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleFileChange = (e) => {
    handleFileSelection(e.target.files?.[0] || null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0] || null;
    handleFileSelection(dropped);
  };

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!selectedFile) {
      setError("Please upload a .bib, .xlsx, .xls, or .csv file first.");
      return;
    }

    if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
      setError("Start date cannot be after End date.");
      return;
    }

    try {
      setSubmitting(true);
      setUploadProgress(5);
      setUploadStatus(`Uploading ${selectedFile.name}...`);

      const formData = new FormData();
      formData.append("file", selectedFile);

      const result = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/publications/parse");

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            const ratio = event.loaded / event.total;
            const pct = Math.min(75, Math.max(5, Math.round(ratio * 75)));
            setUploadProgress(pct);
            setUploadStatus(
              pct < 75
                ? `Uploading ${(event.loaded / 1024).toFixed(1)} / ${(event.total / 1024).toFixed(1)} KB...`
                : `Parsing publications from ${selectedFile.name}...`
            );
          }
        };

        xhr.upload.onload = () => {
          setUploadProgress(82);
          setUploadStatus(`Parsing publications from ${selectedFile.name}...`);
        };

        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || "{}");
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error || "Failed to process the uploaded file."));
            }
          } catch {
            reject(new Error("Invalid server response while parsing the file."));
          }
        };

        xhr.onerror = () => reject(new Error("Network error occurred while uploading the file."));
        xhr.send(formData);
      });

      setUploadProgress(100);
      setUploadStatus(`Loaded ${result.count} publication(s). Opening summary...`);

      sessionStorage.setItem(
        UPLOAD_STORAGE_KEY,
        JSON.stringify({
          fileName: result.fileName,
          fileType: result.fileType,
          results: result.results,
        })
      );

      const params = new URLSearchParams({
        source: "upload",
        fileName: result.fileName,
      });

      Object.entries(filters).forEach(([key, value]) => {
        if (value && value !== "all") {
          params.set(key, value);
        }
      });

      router.push(`/results-pub?${params.toString()}`);
    } catch (err) {
      setError(err?.message || "An unexpected network error occurred while processing the file.");
      setUploadProgress(0);
      setUploadStatus("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col">
      <NavBar subtitle="BibTeX & Excel Import" />

      <div className="flex-grow flex items-center justify-center p-6">
        <Card className="w-full max-w-4xl p-6 sm:p-8 bg-white border-zinc-200 shadow-sm">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-zinc-900">
                Upload Publication File &amp; Filters
              </h1>
              <p className="text-sm text-zinc-600 mt-1">
                Import a BibTeX (<code>.bib</code>) or spreadsheet (<code>.xlsx</code>,{" "}
                <code>.xls</code>, <code>.csv</code>) file to generate summaries.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={downloadSampleExcelTemplate}
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Sample .xlsx
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={downloadSampleBibtexTemplate}
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Sample .bib
              </Button>
            </div>
          </div>

          {error && (
            <Alert variant="destructive" className="mb-6">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Drag & Drop File Upload */}
            <div>
              <Label htmlFor="file-upload" className="block mb-2 font-medium">
                Publication File (.bib, .xlsx, .xls, .csv)
              </Label>
              <label
                htmlFor="file-upload"
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-6 cursor-pointer transition-colors ${
                  isDragging
                    ? "border-zinc-900 bg-zinc-100"
                    : "border-zinc-300 bg-zinc-50/70 hover:bg-zinc-100/70"
                }`}
              >
                <FileUp className="h-8 w-8 text-zinc-500 mb-2" />
                {selectedFile ? (
                  <div className="text-center">
                    <p className="text-sm font-medium text-zinc-900">{selectedFile.name}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {(selectedFile.size / 1024).toFixed(1)} KB &mdash; Click or drop to replace
                    </p>
                  </div>
                ) : (
                  <div className="text-center">
                    <p className="text-sm font-medium text-zinc-800">
                      Click to choose a file or drag and drop it here
                    </p>
                    <p className="text-xs text-zinc-500 mt-1">
                      Supports .bib, .xlsx, .xls, and .csv up to 10 MB
                    </p>
                  </div>
                )}
                <Input
                  id="file-upload"
                  type="file"
                  accept=".xlsx,.xls,.csv,.bib,.bibtex"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <Label htmlFor="startDate" className="block mb-2">
                  Start Date (Optional)
                </Label>
                <Input
                  id="startDate"
                  name="startDate"
                  type="date"
                  value={filters.startDate}
                  onChange={handleFilterChange}
                />
              </div>

              <div>
                <Label htmlFor="endDate" className="block mb-2">
                  End Date (Optional)
                </Label>
                <Input
                  id="endDate"
                  name="endDate"
                  type="date"
                  value={filters.endDate}
                  onChange={handleFilterChange}
                />
              </div>

              <div>
                <Label htmlFor="category" className="block mb-2">
                  Category
                </Label>
                <Select
                  value={filters.category}
                  onValueChange={(value) =>
                    setFilters((prev) => ({ ...prev, category: value }))
                  }
                >
                  <SelectTrigger id="category" className="w-full">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    <SelectItem value="journal">Journal</SelectItem>
                    <SelectItem value="conference">Conference</SelectItem>
                    <SelectItem value="book">Book / Thesis</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="specialization" className="block mb-2">
                  Specialization / Keyword
                </Label>
                <Input
                  id="specialization"
                  name="specialization"
                  type="text"
                  placeholder="e.g., Machine Learning, Security"
                  value={filters.specialization}
                  onChange={handleFilterChange}
                />
              </div>

              <div>
                <Label htmlFor="location" className="block mb-2">
                  Area / Location
                </Label>
                <Input
                  id="location"
                  name="location"
                  type="text"
                  placeholder="e.g., Boston, IEEE"
                  value={filters.location}
                  onChange={handleFilterChange}
                />
              </div>

              <div>
                <Label htmlFor="citationCount" className="block mb-2">
                  Minimum Citations
                </Label>
                <Input
                  id="citationCount"
                  name="citationCount"
                  type="number"
                  min="0"
                  placeholder="e.g., 10"
                  value={filters.citationCount}
                  onChange={handleFilterChange}
                />
              </div>
            </div>

            {submitting && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-700">
                  <span className="font-medium">{uploadStatus || "Processing file..."}</span>
                  <span className="font-mono font-semibold">{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} className="w-full" />
              </div>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Parsing Publications...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  Process File &amp; View Summary
                </>
              )}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
