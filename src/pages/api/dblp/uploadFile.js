import fs from "fs";
import path from "path";
import multer from "multer";
import { createRouter } from "next-connect";

const uploadDir = path.join(process.cwd(), "public", "uploads");
const ALLOWED_EXTENSIONS = new Set([".xlsx", ".xls", ".csv", ".bib", ".bibtex", ".txt", ".json"]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(uploadDir, { recursive: true });
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const safeOriginal = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `${Date.now()}-${safeOriginal}`);
    },
  }),
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error("Only .bib, .xlsx, .xls, .csv, .txt, or .json files are allowed."));
    }
    cb(null, true);
  },
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

const router = createRouter();

router.use(upload.single("file"));

router.post((req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }
  return res.status(200).json({
    message: "File uploaded successfully",
    file: {
      filename: req.file.filename,
      path: `/uploads/${req.file.filename}`,
    },
  });
});

export default router.handler({
  onError(error, req, res) {
    res.status(400).json({ error: error.message || "File upload failed" });
  },
  onNoMatch(req, res) {
    res.status(405).json({ error: `Method '${req.method}' Not Allowed` });
  },
});

export const config = {
  api: {
    bodyParser: false,
  },
};
