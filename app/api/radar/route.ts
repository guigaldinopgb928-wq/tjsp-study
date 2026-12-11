import { NextResponse } from "next/server";
import { getAuthorizedAdmin } from "@/lib/server/study-api";
import { loadRadar } from "@/lib/server/radar";
import { learningError } from "@/lib/server/learning-support";

export const dynamic = "force-dynamic";
export async function GET() {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try { return NextResponse.json(await loadRadar(access.db, access.userId)); }
  catch (error) { return learningError(error); }
}
