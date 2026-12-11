import sharp from "sharp";
import { MAX_AVATAR_BYTES, AVATAR_TYPES } from "@/lib/profile";

export class ProfileInputError extends Error {
  constructor(message: string, public status: number = 422) { super(message); }
}

export type ProfileUpdate = { displayName: string; avatar?: Buffer; removeAvatar: boolean };

export function validateDisplayName(value: unknown): string {
  if (typeof value !== "string") throw new ProfileInputError("Informe seu nome.");
  const name = value.trim();
  if (!name || name.length > 160 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new ProfileInputError("Informe um nome de 1 a 160 caracteres, sem caracteres de controle.");
  }
  return name;
}

export async function normalizeAvatar(data: Buffer, mimeType: string): Promise<Buffer> {
  if (!data.length) throw new ProfileInputError("Selecione uma imagem válida.");
  if (data.length > MAX_AVATAR_BYTES) throw new ProfileInputError("A foto deve ter no máximo 2 MB.", 413);
  if (!AVATAR_TYPES.includes(mimeType)) throw new ProfileInputError("Use uma imagem PNG, JPEG ou WebP.", 415);
  try {
    const image = sharp(data, { limitInputPixels: 16_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    const actualMime = ({ png: "image/png", jpeg: "image/jpeg", webp: "image/webp" } as Record<string, string>)[metadata.format ?? ""];
    if (actualMime !== mimeType || (metadata.pages ?? 1) !== 1 || !metadata.width || !metadata.height) {
      throw new Error("invalid_image");
    }
    // Decode and re-encode only pixels; discard metadata and any appended payload.
    return await image.autoOrient().resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw new ProfileInputError("A foto está inválida. Use PNG, JPEG ou WebP estático com até 16 milhões de pixels.");
  }
}

export async function parseProfileUpdate(request: Request): Promise<ProfileUpdate> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data;")) throw new ProfileInputError("Envie os dados pelo formulário de perfil.", 415);
  const maxRequestBytes = MAX_AVATAR_BYTES + 16 * 1024;
  const declaredLength = Number(request.headers.get("content-length"));
  if (declaredLength > maxRequestBytes) throw new ProfileInputError("A foto deve ter no máximo 2 MB.", 413);
  if (!request.body) throw new ProfileInputError("Informe seu nome.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxRequestBytes) {
        await reader.cancel();
        throw new ProfileInputError("A foto deve ter no máximo 2 MB.", 413);
      }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  let form: FormData;
  try {
    const body = new Uint8Array(Buffer.concat(chunks));
    form = await new Response(body, { headers: { "content-type": type } }).formData();
  } catch { throw new ProfileInputError("Formulário de perfil inválido."); }
  const allowed = new Set(["displayName", "avatar", "removeAvatar"]);
  for (const key of form.keys()) {
    if (!allowed.has(key) || form.getAll(key).length !== 1) throw new ProfileInputError("Campos de perfil inválidos.");
  }
  const displayName = validateDisplayName(form.get("displayName"));
  const remove = form.get("removeAvatar");
  if (remove !== null && remove !== "true" && remove !== "false") throw new ProfileInputError("Opção de foto inválida.");
  const uploaded = form.get("avatar");
  if (uploaded !== null && typeof uploaded === "string") throw new ProfileInputError("Selecione um arquivo de imagem.");
  if (uploaded && remove === "true") throw new ProfileInputError("Escolha entre trocar ou remover a foto.");
  const avatar = uploaded ? await normalizeAvatar(Buffer.from(await uploaded.arrayBuffer()), uploaded.type) : undefined;
  return { displayName, avatar, removeAvatar: remove === "true" };
}
