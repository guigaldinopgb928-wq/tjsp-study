"use client";

import { createContext, useContext } from "react";
import Image from "next/image";
import { profileInitials, type UserProfile } from "@/lib/profile";

export const ProfileContext = createContext<{ profile: UserProfile; setProfile: (profile: UserProfile) => void } | null>(null);

export function useProfile() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error("ProfileContext ausente");
  return context;
}

export function ProfileAvatar({ name, src, size = 40 }: { name: string; src: string | null; size?: number }) {
  return <div className="avatar" title={name} style={{ width: size, height: size, flexShrink: 0, overflow: "hidden" }}>
    {src ? <Image src={src} alt={`Foto de ${name || "perfil"}`} width={size} height={size} unoptimized style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span aria-label={`Perfil de ${name || "usuário"}`}>{profileInitials(name)}</span>}
  </div>;
}
