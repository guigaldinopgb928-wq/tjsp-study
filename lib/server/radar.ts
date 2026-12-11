import type { Pool, RowDataPacket } from "mysql2/promise";
import type { RadarSnapshot } from "@/lib/learning-types";
import corpus from "@/data/curation/radar-corpus.json";

type CorpusQuestion = typeof corpus.questions[number];
type QuestionRow = { id: string; document_id: string; question_number: number; year: number; source_sha256: string; asset_sha256: string; content_sha256: string };
type TopicRow = { id: string; subject: string; theme: string; syllabus_ref: string; syllabus_excerpt: string; document_id: string; page_number: number };
type PerformanceRow = { question_id: string; responses: number; correct: number };
const percent = (count: number, total: number) => total ? Math.round(count / total * 1000) / 10 : null;

export function buildRadarSnapshot(questions: QuestionRow[], syllabus: TopicRow[], performance: PerformanceRow[], edital: { id: string; title: string }[], records: CorpusQuestion[] = corpus.questions): RadarSnapshot {
  const existing = new Map(questions.map(q => [`${q.document_id}:${q.question_number}`, q]));
  const personal = new Map(performance.map(row => [row.question_id, row]));
  const topicIds = new Set(syllabus.map(topic => topic.id));
  const seen = new Set<string>();
  const valid = records.flatMap(record => {
    const key = `${record.documentId}:${record.number}`, row = existing.get(key);
    if (seen.has(key) || !row || Number(row.year) !== record.year || row.source_sha256 !== record.sourceSha256 || row.asset_sha256 !== record.sourceSha256 || row.content_sha256 !== record.contentSha256) return [];
    seen.add(key);
    return [{ ...record, id: row.id, topics: record.topics.filter(topic => topicIds.has(topic.topicId)) }];
  });
  const years = [...new Set(valid.map(q => q.year))].sort((a, b) => a - b);
  const subjects = [...new Set([...syllabus.map(topic => topic.subject), ...valid.map(q => q.subject).filter(name => name !== "Atualidades e Direitos das Pessoas com Deficiência")])];
  const summarizePerformance = (selected: typeof valid) => selected.reduce((result, question) => {
    const answer = personal.get(question.id);
    result.responses += Number(answer?.responses ?? 0); result.correct += Number(answer?.correct ?? 0); return result;
  }, { responses: 0, correct: 0 });
  return {
    totalQuestions: valid.length, topicIdentifiedQuestions: valid.filter(q => q.topics.length).length, excludedQuestions: records.length - valid.length,
    totalExams: new Set(valid.map(q => q.documentId)).size,
    years: years.map(year => { const selected = valid.filter(q => q.year === year); return { year, questions: selected.length, exams: new Set(selected.map(q => q.documentId)).size }; }),
    edital,
    subjects: subjects.map(name => {
      const selected = valid.filter(q => q.subject === name || (q.subject === "Atualidades e Direitos das Pessoas com Deficiência" && ["Atualidades", "Direitos das Pessoas com Deficiência"].includes(name)));
      const stats = summarizePerformance(selected);
      return { name, questionCount: selected.length, topicIdentifiedQuestions: selected.filter(q => q.topics.length).length, combinedSection: selected.some(q => q.subject !== name), ...stats, accuracyPercent: percent(stats.correct, stats.responses),
        years: years.map(year => ({ year, questions: selected.filter(q => q.year === year).length })),
        topics: syllabus.filter(topic => topic.subject === name).map(topic => {
          const matches = selected.filter(q => q.topics.some(match => match.topicId === topic.id));
          return { id: topic.id, name: topic.theme, syllabusRef: topic.syllabus_ref, syllabusExcerpt: topic.syllabus_excerpt, syllabusHref: `/api/materials/${topic.document_id}#page=${topic.page_number}`, questionCount: matches.length, frequencyPercent: percent(matches.length, selected.length), ...summarizePerformance(matches),
            years: years.map(year => ({ year, questions: matches.filter(q => q.year === year).length })),
            examples: matches.slice(0, 5).map(q => ({ year: q.year, number: q.number, page: q.page, href: `/api/materials/${q.documentId}#page=${q.page}`, evidence: q.topics.find(match => match.topicId === topic.id)!.evidence })),
          };
        }).sort((a, b) => b.questionCount - a.questionCount || a.name.localeCompare(b.name, "pt-BR")),
      };
    }),
  };
}

export async function loadRadar(db: Pool, userId: string): Promise<RadarSnapshot> {
  const [[questions], [syllabus], [performance], [edital]] = await Promise.all([
    db.query<(RowDataPacket & QuestionRow)[]>(`SELECT q.id,q.question_number,e.year,e.source_document_id AS document_id,t.source_sha256,t.content_sha256,s.sha256 AS asset_sha256 FROM questions q JOIN exam_books e ON e.id=q.exam_id JOIN source_documents d ON d.id=e.source_document_id JOIN source_assets s ON s.document_id=d.id JOIN question_transcriptions t ON t.question_id=q.id WHERE d.source_type='prova'`),
    db.query<(RowDataPacket & TopicRow)[]>(`SELECT t.id,t.subject,t.theme,t.syllabus_ref,t.syllabus_excerpt,p.document_id,p.page_number FROM study_topics t JOIN source_pages p ON p.id=t.syllabus_page_id JOIN source_documents d ON d.id=p.document_id WHERE d.source_type='edital' ORDER BY t.display_order`),
    db.query<(RowDataPacket & PerformanceRow)[]>(`SELECT aa.question_id,COUNT(*) AS responses,SUM(aa.is_correct=1) AS correct FROM attempt_answers aa JOIN attempts a ON a.id=aa.attempt_id WHERE a.user_id=? AND (a.status='corrigido' OR aa.confirmed_at IS NOT NULL) AND aa.selected_letter IS NOT NULL AND aa.is_correct IS NOT NULL GROUP BY aa.question_id`, [userId]),
    db.query<(RowDataPacket & { id: string; title: string })[]>("SELECT id,title FROM source_documents WHERE source_type='edital' ORDER BY source_year DESC,title"),
  ]);
  return buildRadarSnapshot(questions, syllabus, performance, edital);
}
