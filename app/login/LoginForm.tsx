"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/session/login", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error?.message || "Não foi possível entrar."); }
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setLoading(false);
    }
  }

  return <div className="login-card"><LockKeyhole size={20} color="var(--brand)" aria-hidden="true" /><h1 style={{ marginTop: 15 }}>Acesso interno</h1><p>Entre na sua mesa privada de estudos.</p><form onSubmit={handleSubmit}><label className="form-field"><span className="form-label">Senha</span><input className="form-input" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} /></label><button className="action-button form-submit" type="submit" disabled={loading}>{loading ? "Validando…" : "Continuar para a mesa"}{!loading && <ArrowRight size={16} aria-hidden="true" />}</button>{error && <div className="form-error" role="alert">{error}</div>}</form><p className="form-note">Seus materiais, respostas e desempenho ficam no banco privado.</p></div>;
}
