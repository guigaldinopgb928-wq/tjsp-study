import type { RowDataPacket } from "mysql2";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try {
    const [rows] = await access.db.query<RowDataPacket[]>("SELECT image_data, mime_type FROM profile_avatars WHERE user_id = ? LIMIT 1", [access.userId]);
    const avatar = rows[0];
    if (!avatar || avatar.mime_type !== "image/webp") return apiError("Foto não encontrada.", 404);
    return new Response(new Uint8Array(avatar.image_data), { headers: {
      "Content-Type": "image/webp",
      "Content-Disposition": 'inline; filename="profile.webp"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch { return apiError("Não foi possível carregar sua foto.", 503); }
}
