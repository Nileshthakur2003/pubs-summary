import "./globals.css";

export const metadata = {
  title: "Publication Summarizer",
  description:
    "Fetch, filter, visualize, and export faculty publication summaries from DBLP, BibTeX, and Excel spreadsheets.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-zinc-50 text-zinc-900 font-sans">
        {children}
      </body>
    </html>
  );
}
