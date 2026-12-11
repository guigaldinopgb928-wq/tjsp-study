"""Index the unchanged official DEJESP PDF; only edital 02/2026 pages enter retrieval.
Usage: python scripts/index-official-edital.py path/to/downloaded.pdf
"""
import hashlib
import json
import sys
from pathlib import Path
from pypdf import PdfReader

root = Path.cwd()
raw = Path(sys.argv[1]).read_bytes()
sha = hashlib.sha256(raw).hexdigest()
reader = PdfReader(sys.argv[1])
assert raw.startswith(b"%PDF-") and len(reader.pages) == 182

def stable(value):
    h = hashlib.sha256(value.encode()).hexdigest()
    return f"{h[:8]}-{h[8:12]}-4{h[13:16]}-a{h[17:20]}-{h[20:32]}"

doc_id = stable("edital:02-2026:" + sha)
folder = root / "data/private/materials"
folder.mkdir(parents=True, exist_ok=True)
private_path = f"data/private/materials/{sha}.pdf"
(root / private_path).write_bytes(raw)
pages = []
for page_number in range(125, 157):
    body = reader.pages[page_number - 1].extract_text()
    if page_number == 125:
        body = body[body.index("EDITAL DE ABERTURA N.º 02/2026"):]
    if page_number == 156:
        end = body.index("sequências.") + len("sequências.")
        body = body[:end]
    pages.append({"id": stable(f"{doc_id}:page:{page_number}"), "page_number": page_number,
                  "body_text": body, "text_sha256": hashlib.sha256(body.encode()).hexdigest(), "text_length": len(body)})
by_number = {p["page_number"]: p["body_text"] for p in pages}
assert "5 (cinco) horas" in by_number[138] and "70 (setenta)" in by_number[138]
assert "16 questões" in by_number[154] and "30 questões" in by_number[155]
assert all(value in by_number[155] for value in ["04 questões", "09 questões"])
assert "07 questões" in by_number[156]
rubric_text = by_number[143] + "\n" + by_number[144]
rubric_text = rubric_text[rubric_text.index("4. A prova discursiva"):rubric_text.index("XII – DOS PROCEDIMENTOS")]
criteria = []
labels = [("tema", "Tema", "a) Tema:", "b) Estrutura"), ("estrutura", "Estrutura e coerência", "b) Estrutura", "c) Língua"), ("lingua", "Língua: modalidade e registro", "c) Língua", "d) Coesão"), ("coesao", "Coesão", "d) Coesão", "A autenticidade")]
for key, label, begin, end in labels:
    start = rubric_text.index(begin)
    description = rubric_text[start:rubric_text.index(end, start)]
    criteria.append({"id": key, "label": label, "description": description, "max_score": None})
manifest = {
    "id": doc_id, "title": "TJSP Edital 02/2026 — Escrevente (DEJESP 4542, páginas 125–156)",
    "source_url": "https://www.tjsp.jus.br/atc/dejesp/consultaSimples.do?cdCaderno=10&cdVolume=4542&nuDiario=4542&nuSeqpagina=125",
    "download_url": "https://www.tjsp.jus.br/atcapi/dje/v1/caderno/pagina/download/site?idCaderno=10&idEdicao=4542&idVolume=4542&pagina=125",
    "sha256": sha, "private_path": private_path, "size_bytes": len(raw), "page_count": len(reader.pages),
    "index_scope": "Somente edital 02/2026, páginas 125–156; arquivo original íntegro do caderno administrativo.",
    "pages": pages,
    "rubric": {"id": stable("rubric:TJSP-02-2026-v1"), "version": "TJSP-02-2026-v1", "title": "Redação TJSP · Edital 02/2026", "source_page_start": 143, "source_page_end": 144, "source_excerpt": rubric_text, "criteria": criteria, "max_score": 40, "scoring_mode": "holistic"},
    "evidence": {"verified_date": "2026-10-26", "exam": {"page": 138, "chapter": "IX, itens 1.1 e 2", "questions": 70, "duration_seconds": 18000, "duration_includes_essay": True}, "distribution": {"pages": [154, 155, 156], "portugues": 16, "direito": 30, "atualidades": 4, "matematica": 4, "informatica": 9, "raciocinio_logico": 7, "law_subdiscipline_quotas": None}, "essay": {"pages": [143, 144], "chapter": "XI, itens 4, 7.1, 8–10", "score_range": [0, 40], "criterion_weights": None, "scoring_note": "Nota global estimada; pesos individuais não publicados no edital. Linhas digitadas não equivalem à folha manuscrita."}, "current_affairs_since": "2026-01-01"},
}
(folder / "edital-02-2026.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
report = {key: manifest[key] for key in ["id", "title", "source_url", "download_url", "sha256", "index_scope", "evidence"]}
(root / "data/reports").mkdir(exist_ok=True)
(root / "data/reports/edital-02-2026-evidence.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"document_id": doc_id, "sha256": sha, "indexed_pages": len(pages), "rubric_version": manifest["rubric"]["version"]}))
