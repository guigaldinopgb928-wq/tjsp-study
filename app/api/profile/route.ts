import { NextResponse } from "next/server";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { loadProfile, saveProfile } from "@/lib/server/profile";
import { parseProfileUpdate, ProfileInputError } from "@/lib/server/profile-input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try {
    const profile = await loadProfile(access.db, access.userId);
    if (!profile) return apiError("Perfil não encontrado.", 404);
    return NextResponse.json({ profile }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return apiError("Não foi possível carregar seu perfil.", 503); }
}

export async function PATCH(request: Request) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try {
    const input = await parseProfileUpdate(request);
    const profile = await saveProfile(access.db, access.userId, input);
    return NextResponse.json({ profile }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof ProfileInputError) return apiError(error.message, error.status, "invalid_profile");
    return apiError("Não foi possível salvar seu perfil. Tente novamente.", 503);
  }
}
