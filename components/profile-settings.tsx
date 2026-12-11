"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ProfileAvatar, useProfile } from "@/components/profile-context";
import { AVATAR_TYPES, MAX_AVATAR_BYTES, type UserProfile } from "@/lib/profile";

export function ProfileSettings() {
  const { profile, setProfile } = useProfile();
  const router = useRouter();
  const [name, setName] = useState(profile.displayName);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function selectPhoto(file: File | undefined) {
    setNotice(""); setError("");
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type) || file.size > MAX_AVATAR_BYTES || !file.size) {
      setPhoto(null);
      setError("Selecione uma imagem PNG, JPEG ou WebP de até 2 MB.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setPhoto(file); setRemovePhoto(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    const body = new FormData();
    body.set("displayName", name);
    if (photo) body.set("avatar", photo);
    if (removePhoto) body.set("removeAvatar", "true");
    try {
      const response = await fetch("/api/profile", { method: "PATCH", body });
      const data = await response.json() as { profile?: UserProfile; error?: { message?: string } };
      if (!response.ok || !data.profile) throw new Error(data.error?.message || "Não foi possível salvar seu perfil.");
      setProfile(data.profile); setName(data.profile.displayName); setPhoto(null); setRemovePhoto(false);
      if (fileInput.current) fileInput.current.value = "";
      setNotice("Perfil salvo.");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar seu perfil."); }
    finally { setBusy(false); }
  }

  return <section className="panel" style={{ marginTop: 24, maxWidth: 700 }} aria-labelledby="profile-title">
    <div className="panel-header"><div><h2 className="panel-title" id="profile-title">Seu perfil</h2><p className="panel-kicker">Seu nome e sua foto aparecem neste ambiente privado.</p></div></div>
    <form onSubmit={save} aria-busy={busy}>
      <ProfileAvatar name={name} src={removePhoto ? null : preview || profile.avatarUrl} size={72} />
      <label className="form-field"><span className="form-label">Foto de perfil</span><input ref={fileInput} className="form-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={event => selectPhoto(event.target.files?.[0])} disabled={busy} aria-describedby="profile-photo-help" /></label>
      <p className="form-note" id="profile-photo-help">PNG, JPEG ou WebP estático, até 2 MB e 16 milhões de pixels.</p>
      {(photo || profile.avatarUrl) && <button type="button" className="action-button secondary" disabled={busy || removePhoto} onClick={() => { setPhoto(null); setRemovePhoto(true); setNotice(""); setError(""); if (fileInput.current) fileInput.current.value = ""; }}>{removePhoto ? "Foto será removida ao salvar" : "Remover foto"}</button>}
      <label className="form-field"><span className="form-label">Nome</span><input className="form-input" autoComplete="name" value={name} onChange={event => { setName(event.target.value); setNotice(""); }} required maxLength={160} disabled={busy} /></label>
      <label className="form-field"><span className="form-label">E-mail</span><input className="form-input" value={profile.email || "Não informado"} readOnly aria-describedby="profile-email-help" /></label>
      <p className="form-note" id="profile-email-help">E-mail da conta, apenas para consulta.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-note" role="status">{notice}</p>}
      <button className="action-button" type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar perfil"}</button>
    </form>
  </section>;
}
