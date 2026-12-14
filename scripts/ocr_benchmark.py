import argparse
import json
import time
import tracemalloc
from pathlib import Path

import cv2
import pytesseract
from PIL import Image
from pypdf import PdfReader


def normalize_text(value):
    return " ".join(str(value or "").lower().split())


def character_accuracy(expected, actual):
    expected = normalize_text(expected)
    actual = normalize_text(actual)
    if not expected:
        return 1.0 if not actual else 0.0
    distance = [[0] * (len(actual) + 1) for _ in range(len(expected) + 1)]
    for i in range(len(expected) + 1):
        distance[i][0] = i
    for j in range(len(actual) + 1):
        distance[0][j] = j
    for i in range(1, len(expected) + 1):
        for j in range(1, len(actual) + 1):
            distance[i][j] = min(
                distance[i - 1][j] + 1,
                distance[i][j - 1] + 1,
                distance[i - 1][j - 1] + (expected[i - 1] != actual[j - 1]),
            )
    return 1.0 - distance[-1][-1] / max(len(expected), len(actual))


def exact(actual, expected):
    return normalize_text(actual) == normalize_text(expected)


def list_accuracy(values, text):
    if not values:
        return 1.0
    text = normalize_text(text)
    matches = sum(normalize_text(value) in text for value in values)
    return matches / len(values)


def run_tesseract(path):
    started = time.perf_counter()
    tracemalloc.start()
    if path.suffix.lower() == ".pdf":
        image = convert_pdf_first_page(path)
    else:
        image = str(path)
    text = pytesseract.image_to_string(Image.open(image) if isinstance(image, str) else image)
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return text, time.perf_counter() - started, peak


def convert_pdf_first_page(path):
    try:
        import pymupdf

        document = pymupdf.open(path)
        page = document.load_page(0)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
        output = path.with_suffix(".benchmark.png")
        pix.save(output)
        document.close()
        return str(output)
    except ImportError:
        return str(path)


def run_pypdf(path):
    started = time.perf_counter()
    tracemalloc.start()
    reader = PdfReader(str(path))
    text = "\n".join(page.extract_text() or "" for page in reader.pages)
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return text, time.perf_counter() - started, peak


def run_paddle(path):
    try:
        from paddleocr import PaddleOCR
    except ImportError:
        return None, None, None
    started = time.perf_counter()
    tracemalloc.start()
    ocr = PaddleOCR(use_angle_cls=True, lang="en", show_log=False)
    paddle_path = convert_pdf_first_page(path) if path.suffix.lower() == ".pdf" else str(path)
    result = ocr.ocr(paddle_path, cls=True)
    text = "\n".join(line[1][0] for page in result for line in page)
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return text, time.perf_counter() - started, peak


def preprocess(path):
    if path.suffix.lower() == ".pdf":
        return path
    image = cv2.imread(str(path))
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    return cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 10)


def main():
    parser = argparse.ArgumentParser(description="Benchmark Tesseract against PaddleOCR and pypdf.")
    parser.add_argument("documents", type=Path, nargs="?", default=Path("benchmark-documents"))
    parser.add_argument("ground_truth", type=Path, nargs="?", default=Path("benchmark-documents/ground-truth.json"))
    parser.add_argument("--output", type=Path, default=Path("ocr-benchmark-results.json"))
    args = parser.parse_args()

    truth = json.loads(args.ground_truth.read_text(encoding="utf-8"))
    results = {}
    engines = {"tesseract": run_tesseract, "paddleocr": run_paddle}
    for engine, runner in engines.items():
        engine_results = []
        for document in truth:
            path = args.documents / document["file"]
            if not path.exists():
                continue
            text, elapsed, peak = runner(path)
            if text is None:
                continue
            cv_image = preprocess(path)
            metrics = {
                "file": document["file"],
                "characterAccuracy": character_accuracy(document.get("text", ""), text),
                "exactAmountAccuracy": list_accuracy(document.get("amounts", []), text),
                "dateAccuracy": list_accuracy(document.get("dates", []), text),
                "referenceNumberAccuracy": list_accuracy(document.get("references", []), text),
                "debitCreditAccuracy": list_accuracy(document.get("debitCredit", []), text),
                "exactTransactionExtractionAccuracy": list_accuracy(document.get("transactions", []), text),
                "processingTimeSeconds": elapsed,
                "peakMemoryBytes": peak,
            }
            engine_results.append(metrics)
        results[engine] = engine_results

    pdf_results = []
    for document in truth:
        path = args.documents / document["file"]
        if path.suffix.lower() != ".pdf":
            continue
        text, elapsed, peak = run_pypdf(path)
        pdf_results.append({
            "file": document["file"],
            "characterAccuracy": character_accuracy(document.get("text", ""), text),
            "processingTimeSeconds": elapsed,
            "peakMemoryBytes": peak,
        })
    results["pypdf"] = pdf_results
    args.output.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
