import React, { useState } from "react";
import Modal from "react-modal";
import * as XLSX from "xlsx";
import Tesseract from "tesseract.js";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf";
import mammoth from "mammoth";
import "./App.css";

Modal.setAppElement("#root");

GlobalWorkerOptions.workerSrc =
  "https://unpkg.com/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js";

const formats = ["image", "pdf", "word"];

export default function App() {
  const [open, setOpen] = useState(false);
  const [fromType, setFromType] = useState("");
  const [toType, setToType] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);

  // NEW — language state
  const [language, setLanguage] = useState("auto");

  // detect best OCR language automatically
  async function detectLanguage(canvas) {
    const eng = await Tesseract.recognize(canvas, "eng");
    const tam = await Tesseract.recognize(canvas, "tam");

    return eng.data.confidence > tam.data.confidence ? "eng" : "tam";
  }

  const handleConvert = async () => {
    if (!file || !fromType || !toType) {
      alert("Select all fields");
      return;
    }

    setLoading(true);
    setProgress(0);

    try {
      // IMAGE → EXCEL
      if (fromType === "image" && toType === "excel") {
        const img = await loadImageToCanvas(file);
        preprocess(img.canvas);

        let langToUse = language === "auto" ? await detectLanguage(img.canvas) : language;

        const result = await Tesseract.recognize(img.canvas, langToUse, {
          logger: (m) => {
            if (m.status === "recognizing text") setProgress(m.progress);
          },
        });

        exportToExcel(result.data.text);
      }

      // PDF → EXCEL
      if (fromType === "pdf" && toType === "excel") {
        const buffer = await file.arrayBuffer();
        const pdf = await getDocument({ data: buffer }).promise;

        let fullText = "";

        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 3 });

          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");

          canvas.width = viewport.width;
          canvas.height = viewport.height;

          await page.render({ canvasContext: ctx, viewport }).promise;

          preprocess(canvas);

          let langToUse = language === "auto" ? await detectLanguage(canvas) : language;

          const result = await Tesseract.recognize(canvas, langToUse, {
            logger: (m) => {
              if (m.status === "recognizing text")
                setProgress((i - 1 + m.progress) / pdf.numPages);
            },
          });

          fullText += result.data.text + "\n";
        }

        exportToExcel(fullText);
      }

      // WORD → EXCEL
      if (fromType === "word" && toType === "excel") {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        exportToExcel(result.value);
      }
    } catch (err) {
      console.error(err);
      alert("Conversion failed");
    }

    setLoading(false);
    setProgress(0);
  };

  return (
    <div className="d-flex justify-content-center align-items-center vh-100 bg-light">
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="btn btn-success fw-bold fs-5 px-4 py-2 rounded-3 shadow"
        >
          Open Converter
        </button>
      )}

      <Modal
        isOpen={open}
        onRequestClose={() => setOpen(false)}
        className="modal-dialog modal-dialog-centered"
        overlayClassName="modal-backdrop fade show"
      >
        <div className="modal-content p-4 rounded-4 shadow-lg">
          <h3 className="text-center fw-bold mb-4">Extractor</h3>

          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <label className="form-label fw-semibold">From</label>
              <select
                value={fromType}
                className="form-select"
                onChange={(e) => setFromType(e.target.value)}
              >
                <option value="">Select format</option>
                {formats.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-4">
              <label className="form-label fw-semibold">To</label>
              <select
                value={toType}
                className="form-select"
                onChange={(e) => setToType(e.target.value)}
              >
                <option value="">Select format</option>
                <option value="excel">Excel</option>
              </select>
            </div>

            {/* NEW LANGUAGE DROPDOWN */}
            <div className="col-md-4">
              <label className="form-label fw-semibold">Language</label>
              <select
                value={language}
                className="form-select"
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="auto">Auto Detect</option>
                <option value="tam">Tamil</option>
                <option value="eng">English</option>
                <option value="tam+eng">Tamil + English</option>
              </select>
            </div>

            <div className="col-12">
              <label className="form-label fw-semibold">Upload File</label>
              <input
                type="file"
                className="form-control"
                onChange={(e) => setFile(e.target.files[0])}
              />
            </div>
          </div>

          {loading && (
            <div className="mb-3">
              <div className="progress">
                <div
                  className="progress-bar progress-bar-striped progress-bar-animated"
                  role="progressbar"
                  style={{ width: `${progress * 100}%` }}
                >
                  {(progress * 100).toFixed(1)}%
                </div>
              </div>
            </div>
          )}

          <div className="d-flex justify-content-between mt-4">
            <button
              onClick={handleConvert}
              disabled={loading}
              className="btn btn-primary px-4 fw-semibold"
            >
              {loading ? "Processing..." : "Convert"}
            </button>

            <button
              onClick={() => setOpen(false)}
              className="btn btn-outline-danger px-4 fw-semibold"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// load image into canvas
function loadImageToCanvas(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onload = () => (img.src = reader.result);
    reader.readAsDataURL(file);

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);

      resolve({ canvas });
    };
  });
}

// improved preprocessing
function preprocess(canvas) {
  const ctx = canvas.getContext("2d");
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;

  for (let i = 0; i < d.length; i += 4) {
    const gray = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;

    const v = gray > 130 ? 255 : 0;

    d[i] = d[i + 1] = d[i + 2] = v;
  }

  ctx.putImageData(img, 0, 0);
}

// cleaned text → excel
function exportToExcel(text) {
  const clean = text
    .replace(/\r/g, "")
    .replace(/\t/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();

  const rows = clean
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => [line.trim()]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "OCR_Data");

  XLSX.writeFile(wb, "ocr_output.xlsx");
}
