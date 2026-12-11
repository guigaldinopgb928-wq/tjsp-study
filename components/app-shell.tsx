"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, BookOpen, BrainCircuit, CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, FileText, GraduationCap, LayoutDashboard, ListChecks, LogOut, Menu, Moon, Search, Settings, Sun } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { ProfileAvatar, ProfileContext } from "@/components/profile-context";
import { StudyActivityTracker } from "@/components/study-activity-tracker";
import type { UserProfile } from "@/lib/profile";

const navGroups = [
  { label: "Aprender", items: [{ href: "/biblioteca", label: "Biblioteca", icon: BookOpen }, { href: "/aulas", label: "Aulas gratuitas", icon: GraduationCap }, { href: "/mapas", label: "Mapas mentais", icon: BrainCircuit }, { href: "/flashcards", label: "Flashcards", icon: ListChecks }, { href: "/jogos", label: "Jogos de memória", icon: BrainCircuit }] },
  { label: "Praticar", items: [{ href: "/banco-de-questoes", label: "Banco de questões", icon: Search }, { href: "/simulados", label: "Simulados e provas", icon: ClipboardCheck }, { href: "/redacao", label: "Redação", icon: FileText }] },
  { label: "Evoluir", items: [{ href: "/caderno-de-erros", label: "Caderno de erros", icon: ClipboardCheck }, { href: "/radar", label: "Radar Vunesp", icon: BarChart3 }, { href: "/desempenho", label: "Meu desempenho", icon: BarChart3 }] },
  { label: "Organizar", items: [{ href: "/plano", label: "Meu plano", icon: CalendarDays }, { href: "/tutor", label: "Tutor IA", icon: BrainCircuit }, { href: "/configuracoes", label: "Configurações", icon: Settings }] },
];

const mobileItems = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/banco-de-questoes", label: "Questões", icon: Search },
  { href: "/caderno-de-erros", label: "Revisar", icon: ClipboardCheck },
  { href: "/plano", label: "Plano", icon: CalendarDays },
  { href: "/configuracoes", label: "Mais", icon: Settings },
];

export function AppShell({ children, initialProfile }: { children: React.ReactNode; initialProfile: UserProfile }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [dark, setDark] = useState(false);
  const [profile, setProfile] = useState(initialProfile);

  useEffect(() => {
    setCollapsed(localStorage.getItem("tjsp.sidebar.collapsed") === "true");
    const storedTheme = localStorage.getItem("tjsp.theme");
    setDark(storedTheme === "dark");
    document.documentElement.classList.toggle("dark", storedTheme === "dark");
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setCommandOpen(true); }
      if (event.key === "/" && !["INPUT", "TEXTAREA"].includes((event.target as HTMLElement)?.tagName)) { event.preventDefault(); setCommandOpen(true); }
      if (event.key === "Escape") { setCommandOpen(false); setMobileOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const breadcrumb = useMemo(() => pathname.split("/").filter(Boolean).map((part) => part.replaceAll("-", " ")).join(" / ") || "visão geral", [pathname]);

  function toggleCollapsed() { const next = !collapsed; setCollapsed(next); localStorage.setItem("tjsp.sidebar.collapsed", String(next)); }
  function toggleTheme() { const next = !dark; setDark(next); document.documentElement.classList.toggle("dark", next); localStorage.setItem("tjsp.theme", next ? "dark" : "light"); }
  function navigate(href: string) { setMobileOpen(false); router.push(href); }
  async function signOut() { await fetch("/api/session/logout", { method: "POST", credentials: "include" }); router.replace("/login"); router.refresh(); }

  return (
    <ProfileContext.Provider value={{ profile, setProfile }}><div className="page-shell">
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      {mobileOpen && <button className="command-backdrop" style={{ padding: 0, background: "rgba(16,17,21,.28)", zIndex: 18 }} aria-label="Fechar menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`} aria-label="Navegação principal">
        <a className="brand" href="/dashboard" onClick={() => setMobileOpen(false)}>
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-copy"><span className="brand-name">TJ-SP Study</span><span className="brand-caption">mesa privada</span></span>
        </a>
        <nav>
          <div className="nav-group" style={{ marginBottom: 15 }}><NavLink href="/dashboard" label="Início" icon={LayoutDashboard} pathname={pathname} onNavigate={navigate} /></div>
          {navGroups.map((group) => <div className="nav-group" key={group.label} style={{ marginBottom: 17 }}><div className="nav-heading">{group.label}</div>{group.items.map((item) => <NavLink key={item.href} {...item} pathname={pathname} onNavigate={navigate} />)}</div>)}
        </nav>
        <div className="sidebar-footer">Ambiente privado de estudo. Não é produto oficial do TJSP ou da Vunesp.</div>
        <button className="icon-button" type="button" onClick={toggleCollapsed} aria-label={collapsed ? "Expandir menu" : "Recolher menu"} title={collapsed ? "Expandir menu" : "Recolher menu"}>{collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}><button className="icon-button mobile-menu-button" type="button" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu size={18} /></button><span className="breadcrumb">TJ-SP Study / {breadcrumb}</span></div>
          <div className="topbar-note"><span>foco atual:</span> <strong>construir consistência</strong></div>
          <div className="topbar-actions">
            <button className="icon-button" type="button" aria-label="Buscar no catálogo" onClick={() => setCommandOpen(true)}><Search size={17} /></button>
            <button className="icon-button" type="button" aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={toggleTheme}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
            <button className="icon-button" type="button" aria-label="Abrir revisões" onClick={() => navigate("/caderno-de-erros")}><BrainCircuit size={17} /></button>
            <span className="topbar-note" title={profile.displayName} style={{ maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis" }}>{profile.displayName}</span>
            <a href="/configuracoes" aria-label={`Editar perfil de ${profile.displayName}`}><ProfileAvatar name={profile.displayName} src={profile.avatarUrl} /></a>
            <button className="icon-button" type="button" aria-label="Sair" onClick={signOut}><LogOut size={17} /></button>
          </div>
        </header>
        <StudyActivityTracker />
        <div id="main-content">{children}</div>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Navegação rápida">{mobileItems.map((item) => <NavLink key={item.href} {...item} pathname={pathname} onNavigate={navigate} mobile />)}</nav>
      {commandOpen && <div className="command-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCommandOpen(false); }}><div className="command-dialog" role="dialog" aria-modal="true" aria-label="Busca global"><input autoFocus className="command-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar em assuntos, questões e materiais..." />{query ? <div className="command-empty">A busca será ligada ao catálogo interno após a validação editorial. Nenhum resultado foi inventado para “{query}”.</div> : <div className="command-empty">Digite um termo para pesquisar. Atalho: Ctrl/Cmd + K ou /.</div>}</div></div>}
    </div></ProfileContext.Provider>
  );
}

function NavLink({ href, label, icon: Icon, pathname, onNavigate, mobile = false }: { href: string; label: string; icon: typeof Search; pathname: string; onNavigate: (href: string) => void; mobile?: boolean }) {
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return <a className={`nav-link ${active ? "active" : ""}`} href={href} onClick={(event) => { event.preventDefault(); onNavigate(href); }} aria-current={active ? "page" : undefined} title={label}><Icon size={mobile ? 17 : 16} /><span>{label}</span></a>;
}
