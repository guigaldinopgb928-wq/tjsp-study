import { TutorWorkspace } from "@/components/tutor-workspace";

export default async function TutorPage({ searchParams }: { searchParams: Promise<{ threadId?: string; question?: string }> }) {
  const { threadId, question } = await searchParams;
  return <main className="content"><div className="eyebrow">Aprender · conversa</div><h1 className="page-title">Tutor IA</h1><p className="page-lead">Tire dúvidas, peça exemplos e continue perguntando até entender.</p><TutorWorkspace initialThreadId={threadId} initialQuestion={question} /></main>;
}
