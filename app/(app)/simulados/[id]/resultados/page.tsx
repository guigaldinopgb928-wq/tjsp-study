import { AttemptResults } from "@/components/attempt-results";

export const dynamic = "force-dynamic";

export default async function AttemptResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AttemptResults attemptId={id} />;
}
