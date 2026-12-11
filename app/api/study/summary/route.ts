import { NextResponse } from "next/server";
import { getPrivateAccess } from "@/lib/auth";
import { getDashboardSnapshot } from "@/lib/study-data";

export async function GET() {
  const access = await getPrivateAccess();
  if (access.status === "not_configured") return NextResponse.json({ error: "private_environment_not_configured" }, { status: 503 });
  if (access.status !== "authenticated") return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const snapshot = await getDashboardSnapshot();
  return NextResponse.json({ data: snapshot });
}
