import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
});

export type PublicSupabaseConfig = { url: string; anonKey: string };

export function getPublicSupabaseConfig(): PublicSupabaseConfig | null {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (
    !parsed.success ||
    !parsed.data.NEXT_PUBLIC_SUPABASE_URL ||
    !parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  return {
    url: parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

export function getPrivateAccessConfig(): { email?: string; userId?: string } {
  return {
    email: process.env.TJSP_ALLOWED_USER_EMAIL?.trim().toLowerCase() || undefined,
    userId: process.env.TJSP_ALLOWED_USER_ID?.trim() || undefined,
  };
}

export function hasPrivateAccessConfig(): boolean {
  const config = getPrivateAccessConfig();
  return Boolean(config.email || config.userId);
}
