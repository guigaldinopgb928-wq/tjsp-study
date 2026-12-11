"""Validate original PDF question/page and answer-key correspondence.

Question content is displayed using original pages, never the unreviewed OCR
candidate segments. Version selection uses reviewed anchor answers and matching
exam dates/codes; every answer is independently checked against its source PDF.
"""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = ROOT / "data/private/materials"
SCANNED_2021_SHA = "2844a28bcd50412d54f4bdba8fab664e2a67606a32b5d1465e413f0060f98289"
# Independently transcribed from page 1, Version 1, of supplied scanned key.
SCANNED_2021_ROWS = ["DACBEADCDE", "BACABEDCAC", "DEBDAECBDA", "DEBCBAEDAB", "ECEDBACACD",
                     "EBABBCEDEC", "BACDEDEBAC", "EEBDDACBED", "ACBDAECDBE", "CDABCEDACE"]
EXAMS = {
    2013: {"version": None, "code": "TJSP1206", "date": "2013-04-07", "count": 80},
    2014: {"version": 4, "code": "TJSP1402", "date": "2014-12-07", "count": 100, "anchors": {1: "C", 2: "B", 3: "A"}},
    2015: {"version": 1, "code": "TJSP1503", "date": "2015-04-26", "count": 100, "anchors": {1: "E", 2: "A", 3: "C", 4: "B"}},
    2017: {"version": 2, "code": "TJSP1701", "date": "2017-07-02", "count": 100, "anchors": {1: "C", 2: "C", 3: "A", 4: "D", 5: "E", 6: "C", 7: "B", 8: "E", 9: "A", 10: "A"}},
    2018: {"version": 2, "code": "TJSP1704", "date": "2018-03-25", "count": 100, "anchors": {1: "B", 2: "E", 3: "A", 4: "C"}},
    2021: {"version": 1, "code": "TJSP2101", "date": "2021-10-31", "count": 100, "anchors": {1: "D", 2: "A"}},
}


def parse_key_versions(text):
    normalized = re.sub(r"V\s+ERS[ÃA]O", "VERSÃO", text, flags=re.I)
    headers = list(re.finditer(r"VERS[ÃA]O\s*(\d+)", normalized, flags=re.I))
    result = {}
    for index, header in enumerate(headers):
        segment = normalized[header.end(): headers[index + 1].start() if index + 1 < len(headers) else len(normalized)]
        pairs = re.findall(r"(?<!\d)(\d{1,3})\s*[-–]\s*([A-E])\b", segment)
        answers = {int(number): letter for number, letter in pairs}
        if len(answers) != len(pairs):
            raise ValueError("Duplicate question number in official key")
        result[int(header.group(1))] = answers
    return result


def locate_questions(document, count):
    locations = {}
    passages = []
    for page in document["pages"]:
        if page["page_number"] == 1:
            continue  # cover contains "001. PROVA OBJETIVA", not question 1
        for match in re.finditer(r"(?im)(?:^\s*|rascun\s*ho)(\d{2,3})\.\s", page["body_text"]):
            number = int(match.group(1))
            if 1 <= number <= count:
                locations.setdefault(number, []).append(page["page_number"])
        flat = re.sub(r"\s+", " ", page["body_text"])
        for match in re.finditer(r"quest[õo]es.{0,50}?n[úu]meros?\s+(\d{1,3})\s+(a|e)\s+(\d{1,3})", flat, re.I):
            start, end = int(match.group(1)), int(match.group(3))
            if 1 <= start <= end <= count:
                passages.append((start, end, page["page_number"]))
    for number in range(1, count + 1):
        if len(locations.get(number, [])) != 1:
            raise ValueError(f"Ambiguous/missing question {document['source_filename']} #{number}: {locations.get(number)}")
    result = []
    first_question_page = min(loc[0] for loc in locations.values())
    last_question_page = max(loc[0] for loc in locations.values())
    for number in range(1, count + 1):
        page_number = locations[number][0]
        # Adjacent originals preserve continuations; shared passage starts may be
        # farther back. Images show the exact content, including charts and tables.
        source_numbers = set(range(max(first_question_page, page_number - 1), min(document["page_count"], page_number + 1, last_question_page + 1) + 1))
        for start, end, passage_page in passages:
            if start <= number <= end:
                source_numbers.update(range(passage_page, page_number + 1))
        source_pages = [document["pages"][page - 1] for page in sorted(source_numbers)]
        for page in source_pages:
            if not page["rendered_path"] or not (ROOT / page["rendered_path"]).is_file():
                raise ValueError(f"Missing original page image: {number}/{page['page_number']}")
        result.append({"question_number": number, "source_page_number": page_number,
                       "source_page_ids": [page["id"] for page in source_pages]})
    return result


def main():
    index = json.loads((PRIVATE / "index.json").read_text("utf-8"))
    docs = [json.loads((PRIVATE / f"{item['sha256']}.json").read_text("utf-8")) for item in index["documents"]]
    staged = json.loads((ROOT / "data/incoming/TJSP_MANUS_TEXTO/GABARITOS_OFICIAIS_SELECIONADOS.json").read_text("utf-8"))
    manifest = {"version": "original-pages-v1", "exams": [], "warnings": ["2013: sem gabarito correspondente; somente consulta.", "2012 e 2025: somente gabaritos; não há cadernos de prova.", "Gabaritos recebidos podem anteceder retificações; nenhuma atualização externa presumida."]}
    for year, spec in EXAMS.items():
        document = next(d for d in docs if d["source_type"] == "prova" and d["source_year"] == year)
        body = "\n".join(p["body_text"] for p in document["pages"])
        if spec["code"].lower() not in body.lower():
            raise ValueError(f"Exam code mismatch for {year}")
        questions = locate_questions(document, spec["count"])
        key = None
        evidence = {"method": "original_pdf_pages_and_official_key", "version_basis": "reviewed_question_anchors", "anchors": spec.get("anchors", {}), "code": spec["code"], "date": spec["date"], "page_locations": "every_question_number_unique_in_source_pdf", "text_candidates_used": False}
        if spec["version"]:
            key = next(d for d in docs if d["source_type"] == "gabarito_oficial" and d["source_year"] == year)
            if year == 2021:
                if key["sha256"] != SCANNED_2021_SHA:
                    raise ValueError("Scanned 2021 key changed; needs visual review")
                answers = {i + 1: letter for i, letter in enumerate("".join(SCANNED_2021_ROWS))}
                evidence["key_review"] = "all_100_letters_visually_transcribed_page_1_version_1"
            else:
                answers = parse_key_versions("\n".join(p["body_text"] for p in key["pages"]))[spec["version"]]
                evidence["key_review"] = "all_letters_reextracted_from_original_pdf_and_compared_to_staging"
            if set(answers) != set(range(1, spec["count"] + 1)):
                raise ValueError(f"Incomplete answer key: {year}")
            if any(answers[number] != letter for number, letter in spec["anchors"].items()):
                raise ValueError(f"Booklet anchor mismatch: {year}")
            if answers != {int(k): v for k, v in staged[str(year)]["gabarito"].items()}:
                raise ValueError(f"Original PDF and supplied key transcription disagree: {year}")
            for question in questions:
                question["correct_letter"] = answers[question["question_number"]]
        manifest["exams"].append({"year": year, **spec, "document_id": document["id"], "source_sha256": document["sha256"], "answer_document_id": key["id"] if key else None, "answer_sha256": key["sha256"] if key else None, "evidence": evidence, "questions": questions})
    target = PRIVATE / "exams-validated.json"
    target.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), "utf-8")
    print(json.dumps({"exams": len(manifest["exams"]), "playable": sum(len(e["questions"]) for e in manifest["exams"] if e["answer_document_id"]), "consultable": 80, "manifest_sha256": hashlib.sha256(target.read_bytes()).hexdigest()}))


if __name__ == "__main__":
    main()
