import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { UserProfile } from "@/lib/profile";
import type { ProfileUpdate } from "@/lib/server/profile-input";

export async function loadProfile(db: Pool | PoolConnection, userId: string): Promise<UserProfile | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT p.display_name, p.email, a.version FROM profiles p LEFT JOIN profile_avatars a ON a.user_id = p.id WHERE p.id = ? LIMIT 1", [userId],
  );
  const row = rows[0];
  return row ? {
    displayName: row.display_name ?? "",
    email: row.email,
    avatarUrl: row.version ? `/api/profile/avatar?v=${encodeURIComponent(row.version)}` : null,
  } : null;
}

export async function saveProfile(db: Pool, userId: string, input: ProfileUpdate): Promise<UserProfile> {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [owners] = await connection.query<RowDataPacket[]>("SELECT id FROM profiles WHERE id = ? FOR UPDATE", [userId]);
    if (!owners.length) throw new Error("profile_not_found");
    await connection.query("UPDATE profiles SET display_name = ? WHERE id = ?", [input.displayName, userId]);
    if (input.avatar) {
      await connection.query(
        "INSERT INTO profile_avatars (user_id, image_data, mime_type, version) VALUES (?, ?, 'image/webp', ?) ON DUPLICATE KEY UPDATE image_data = VALUES(image_data), mime_type = VALUES(mime_type), version = VALUES(version)",
        [userId, input.avatar, randomUUID()],
      );
    } else if (input.removeAvatar) {
      await connection.query("DELETE FROM profile_avatars WHERE user_id = ?", [userId]);
    }
    const profile = await loadProfile(connection, userId);
    if (!profile) throw new Error("profile_not_found");
    await connection.commit();
    return profile;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}
