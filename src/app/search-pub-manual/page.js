"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Navbar from "@/components/navbar";
import { AlertCircle, Check, Search } from "lucide-react";

const SAMPLE_AUTHORS = ["Yoshua Bengio", "Fei-Fei Li", "Donald E. Knuth"];

const DATA_SOURCES = [
  { id: "dblp", label: "DBLP", note: "CS Bibliography" },
  { id: "openalex", label: "OpenAlex", note: "Works & Citations" },
  { id: "google_scholar", label: "Google Scholar", note: "Requires SERPAPI_API_KEY" },
  { id: "arxiv", label: "arXiv", note: "Preprints" },
];

export default function ManualInputPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  const [facultyDetails, setFacultyDetails] = useState({
    name: "",
    department: "",
    institution: "",
  });

  const [selectedSources, setSelectedSources] = useState([
    "dblp",
    "openalex",
    "google_scholar",
    "arxiv",
  ]);

  const [filters, setFilters] = useState({
    startDate: "",
    endDate: "",
    category: "all",
    specialization: "",
    location: "",
    citationCount: "",
  });

  const handleInputChange = (e) => {
    setError("");
    const { name, value } = e.target;
    setFacultyDetails((prev) => ({ ...prev, [name]: value }));
  };

  const handleFilterChange = (e) => {
    setError("");
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const toggleSource = (sourceId) => {
    setError("");
    setSelectedSources((prev) =>
      prev.includes(sourceId)
        ? prev.filter((id) => id !== sourceId)
        : [...prev, sourceId]
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");

    const trimmedName = facultyDetails.name.trim();
    if (!trimmedName) {
      setError("Please enter a faculty or author name to search.");
      return;
    }

    if (selectedSources.length === 0) {
      setError("Please select at least one research source.");
      return;
    }

    if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
      setError("Start date cannot be later than End date.");
      return;
    }

    const params = new URLSearchParams();
    params.set("name", trimmedName);
    params.set("sources", selectedSources.join(","));

    if (facultyDetails.department.trim()) {
      params.set("department", facultyDetails.department.trim());
    }
    if (facultyDetails.institution.trim()) {
      params.set("institution", facultyDetails.institution.trim());
    }

    Object.entries(filters).forEach(([key, value]) => {
      const val = String(value || "").trim();
      if (val && val !== "all") {
        params.set(key, val);
      }
    });

    router.push(`/authors-filter?${params.toString()}`);
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col">
      <Navbar subtitle="Multi-Source Author Search" />

      <div className="flex-grow flex items-center justify-center p-6">
        <Card className="w-full max-w-4xl p-6 sm:p-8 bg-white border-zinc-200 shadow-sm">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-zinc-900">
              Faculty Research Search &amp; Filters
            </h1>
            <p className="text-sm text-zinc-600 mt-1">
              Extract and merge publications across DBLP, OpenAlex, Google Scholar, and
              arXiv with automatic deduplication.
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="text-xs text-zinc-500">Quick examples:</span>
              {SAMPLE_AUTHORS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setError("");
                    setFacultyDetails((prev) => ({ ...prev, name: sample }));
                  }}
                  className="text-xs px-2.5 py-1 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition-colors cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <Alert variant="destructive" className="mb-6">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Source Selection */}
            <div>
              <Label className="block mb-2 font-medium">
                Extraction Sources
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {DATA_SOURCES.map((src) => {
                  const active = selectedSources.includes(src.id);
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => toggleSource(src.id)}
                      className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? "border-zinc-900 bg-zinc-900/5"
                          : "border-zinc-200 bg-white hover:bg-zinc-50 opacity-75"
                      }`}
                    >
                      <span
                        className={`mt-0.5 h-4 w-4 rounded flex items-center justify-center border shrink-0 ${
                          active
                            ? "bg-zinc-900 border-zinc-900 text-white"
                            : "border-zinc-300 bg-white"
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-zinc-900">
                          {src.label}
                        </span>
                        <span className="block text-xs text-zinc-500">{src.note}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <Label htmlFor="name" className="block mb-2">
                  Faculty / Author Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="name"
                  name="name"
                  type="text"
                  placeholder="e.g., Yoshua Bengio"
                  value={facultyDetails.name}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div>
                <Label htmlFor="department" className="block mb-2">
                  Department (Optional)
                </Label>
                <Input
                  id="department"
                  name="department"
                  type="text"
                  placeholder="e.g., Computer Science"
                  value={facultyDetails.department}
                  onChange={handleInputChange}
                />
              </div>

              <div>
                <Label htmlFor="institution" className="block mb-2">
                  Institution (Optional)
                </Label>
                <Input
                  id="institution"
                  name="institution"
                  type="text"
                  placeholder="e.g., Stanford University"
                  value={facultyDetails.institution}
                  onChange={handleInputChange}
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
                <Label htmlFor="specialization" className="block mb-2">
                  Specialization / Keyword
                </Label>
                <Input
                  id="specialization"
                  name="specialization"
                  type="text"
                  placeholder="e.g., Neural Networks, Compilers"
                  value={filters.specialization}
                  onChange={handleFilterChange}
                />
              </div>

              <div>
                <Label htmlFor="location" className="block mb-2">
                  Venue / Location Keyword
                </Label>
                <Input
                  id="location"
                  name="location"
                  type="text"
                  placeholder="e.g., NeurIPS, IEEE"
                  value={filters.location}
                  onChange={handleFilterChange}
                />
              </div>

              <div className="md:col-span-2">
                <Label htmlFor="citationCount" className="block mb-2">
                  Minimum Citations (Optional)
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

            <Button type="submit" className="w-full">
              <Search className="h-4 w-4 mr-2" />
              Search Authors Across Selected Sources
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
