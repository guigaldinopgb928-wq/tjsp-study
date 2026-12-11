export type Citation = { id: string; documentId: string; title: string; page: number; excerpt: string; sha256: string; extractionStatus: string; href: string; sourceType?: string };
export type TutorMessage = { id: string; role: "user" | "assistant"; body: string; citations: Citation[]; kind: string; createdAt: string };
export type TutorThread = { id: string; title: string; updated_at: string };
export type EssaySummary = { id: string; prompt_title: string; theme: string | null; submitted_at: string; version_count: number };
export type EssayVersion = { id: string; version_number: number; essay_text: string; word_count: number; created_at: string };
export type RubricSummary = { scoring_mode?: "weighted" | "holistic"; id: string; version: string; title: string; max_score: number; source_document_id: string; source_page_start: number; source_page_end: number };
export type EssayFeedback = { id: string; version_id: string; rubric_id: string; model_id: string; score_estimate: number; generated_at: string; rubric_version: string; feedback: { summary: string; max_score?: number; scoring_mode?: string; criteria: { criterion_id: string; score: number | null; comment: string }[]; structure?: { section: "introducao" | "desenvolvimento" | "conclusao" | "coerencia"; status: string; quote: string | null; paragraph: number | null; comment: string; start_offset?: number; end_offset?: number }[]; annotations: { quote: string; comment: string; paragraph?: number; category?: string; suggestion?: string; start_offset?: number; end_offset?: number }[]; next_steps: string[]; limitations?: string[] } };
export type RadarSnapshot = {
  totalQuestions: number; topicIdentifiedQuestions: number; excludedQuestions: number; totalExams: number;
  subjects: { name: string; questionCount: number; topicIdentifiedQuestions: number; combinedSection: boolean; responses: number; correct: number; accuracyPercent: number | null; years: { year: number; questions: number }[]; topics: { id: string; name: string; syllabusRef: string; syllabusExcerpt: string; syllabusHref: string; questionCount: number; frequencyPercent: number | null; responses: number; correct: number; years: { year: number; questions: number }[]; examples: { year: number; number: number; page: number; href: string; evidence: string }[] }[] }[];
  years: { year: number; questions: number; exams: number }[];
  edital: { id: string; title: string }[];
};
