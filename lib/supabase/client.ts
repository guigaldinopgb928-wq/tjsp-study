"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getPublicSupabaseConfig } from "@/lib/env";

let browserClient: ReturnType<typeof createBrowserClient> | undefined;

export function createSupabaseBrowserClient() {
  if (browserClient) return browserClient;

  const config = getPublicSupabaseConfig();
  if (!config) return null;

  browserClient = createBrowserClient(config.url, config.anonKey, {
    cookieOptions: {
      sameSite: "none",
      secure: true,
    },
  });
  return browserClient;
}
