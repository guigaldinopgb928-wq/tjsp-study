"""Content-addressed private PDF archive and full page index. No remote services.

Usage: python scripts/extract-private-materials.py --source /path/to/pdfs
Requires pypdf. Optional --pdftoppm renders original exam pages for reliable display.
Re-running skips documents with the same source hash and extraction version.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import uuid
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from pypdf import PdfReader

VERSION = "private-pdf-v1"
NAMESPACE = uuid.UUID("94656ae7-83c7-494c-97fc-5c8e3a034d36")


def stable_id(value):
    return str(uuid.uuid5(NAMESPACE, value))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def classify(filename):
    name = filename.lower()
    source_type = "gabarito_oficial" if "gabarito" in name else "apostila" if "esquematizada" in name else "prova" if "prova" in name else "material"
    match = re.search(r"(?:19|20)\d{2}", name)
    year = int(match.group()) if match and source_type != "apostila" else None
    return source_type, year


def page_has_image(page):
    resources = page.get("/Resources", {})
    if hasattr(resources, "get_object"):
        resources = resources.get_object()
    xobjects = resources.get("/XObject", {})
    if hasattr(xobjects, "get_object"):
        xobjects = xobjects.get_object()
    return any(item.get_object().get("/Subtype") == "/Image" for item in xobjects.values())


def process_pdf(args):
    source_name, root_name, renderer = args
    source, root = Path(source_name), Path(root_name)
    raw = source.read_bytes()
    sha = digest(raw)
    private = root / "data/private/materials"
    private.mkdir(parents=True, exist_ok=True)
    target = private / f"{sha}.pdf"
    if not target.exists():
        shutil.copyfile(source, target)
    if digest(target.read_bytes()) != sha:
        raise ValueError(f"Archive integrity failure: {source.name}")
    manifest_file = private / f"{sha}.json"
    if manifest_file.exists():
        cached = json.loads(manifest_file.read_text(encoding="utf-8"))
        if cached.get("extraction_version") == VERSION and (not renderer or cached.get("rendered") or cached["source_type"] != "prova"):
            return cached
    reader = PdfReader(target)
    if reader.is_encrypted:
        raise ValueError(f"Encrypted PDF cannot be indexed: {source.name}")
    source_type, year = classify(source.name)
    document_id = stable_id(sha)
    pages = []
    for number, page in enumerate(reader.pages, 1):
        text = (page.extract_text() or "").replace("\x00", "").strip()
        has_image = page_has_image(page)
        status = "extraido" if len(text) >= 60 else "revisar_ocr" if has_image else "vazio"
        pages.append({"id": stable_id(f"{sha}:{number}"), "document_id": document_id, "page_number": number,
                      "body_text": text, "text_sha256": digest(text.encode()), "text_length": len(text),
                      "extraction_status": status, "has_visual": has_image, "rendered_path": None})
    if renderer and source_type == "prova":
        image_dir = private / sha
        image_dir.mkdir(exist_ok=True)
        for page in pages:
            number = page["page_number"]
            prefix = image_dir / f"page-{number}"
            image = prefix.with_suffix(".png")
            if not image.exists():
                subprocess.run([renderer, "-f", str(number), "-l", str(number), "-r", "120", "-singlefile", "-png", str(target), str(prefix)], check=True, capture_output=True)
            if not image.exists() or image.stat().st_size < 100:
                raise ValueError(f"Invalid rendered page {source.name}:{number}")
            page["rendered_path"] = image.relative_to(root).as_posix()
    manifest = {"id": document_id, "title": source.stem, "source_filename": source.name,
                "source_type": source_type, "source_year": year, "sha256": sha,
                "private_path": target.relative_to(root).as_posix(), "size_bytes": len(raw),
                "page_count": len(pages), "extraction_version": VERSION,
                "rendered": bool(renderer and source_type == "prova"), "pages": pages}
    manifest_file.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--pdftoppm", default=shutil.which("pdftoppm"))
    parser.add_argument("--workers", type=int, default=3)
    options = parser.parse_args()
    files = sorted(options.source.glob("*.pdf"))
    if not files:
        parser.error("No source PDFs found")
    root = options.root.resolve()
    documents = []
    with ProcessPoolExecutor(max_workers=options.workers) as executor:
        for document in executor.map(process_pdf, [(str(path), str(root), options.pdftoppm) for path in files]):
            documents.append(document)
            print(json.dumps({"file": document["source_filename"], "pages": document["page_count"], "text_pages": sum(p["extraction_status"] == "extraido" for p in document["pages"])}), flush=True)
    index = {"version": VERSION, "documents": [{k: v for k, v in document.items() if k != "pages"} for document in documents]}
    (root / "data/private/materials/index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    report = {"files": len(documents), "pages": sum(d["page_count"] for d in documents),
              "text_characters": sum(p["text_length"] for d in documents for p in d["pages"]),
              "text_pages": sum(p["extraction_status"] == "extraido" for d in documents for p in d["pages"]),
              "review_ocr_pages": [{"file": d["source_filename"], "pages": [p["page_number"] for p in d["pages"] if p["extraction_status"] == "revisar_ocr" ]} for d in documents],
              "documents": index["documents"]}
    report_path = root / "data/reports/material-coverage.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k not in ("documents", "review_ocr_pages")}), flush=True)


if __name__ == "__main__":
    main()
