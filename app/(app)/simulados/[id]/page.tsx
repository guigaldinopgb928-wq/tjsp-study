import { AttemptRunner } from "@/components/attempt-runner";

export const dynamic = "force-dynamic";

export default async function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AttemptRunner attemptId={id} />;
}
