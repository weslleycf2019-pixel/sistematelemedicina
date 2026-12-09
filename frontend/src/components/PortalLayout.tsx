/**
 * Layout dos portais Admin, Empresa e Médico: sidebar fixa (escura no
 * Admin, clara nos demais), cabeçalho com sino de notificações e menu do
 * usuário. As páginas são renderizadas no <Outlet />.
 */
import { useCallback, useState, type ReactNode } from "react";
import { Bell, ChevronDown, KeyRound, LogOut, Menu, type LucideIcon } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { api, type Portal } from "../lib/api";
import { logout, useUser } from "../lib/auth";
import { useApi, useClickOutside } from "../lib/hooks";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { fs, Logo, R, RC } from "./ui";

type Icon = LucideIcon;
export type NavItem = { to: string; icon: Icon; label: string };
type Notification = { id: number; text: string; time: string; read: boolean };

export function PortalLayout({ portal, nav, dark, menu, notificationsLink, headerLeft, avatarSolid }: {
  portal: Portal; nav: NavItem[]; dark?: boolean; menu: { icon: Icon; label: string; to: string }[];
  notificationsLink?: { label: string; to?: string }; headerLeft?: ReactNode; avatarSolid?: boolean;
}) {
  const user = useUser();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const notifRef = useClickOutside<HTMLDivElement>(useCallback(() => setNotifOpen(false), []));
  const userRef = useClickOutside<HTMLDivElement>(useCallback(() => setUserOpen(false), []));
  const notifications = useApi<Notification[]>(portal, "/api/notifications");
  const unread = notifications.data?.filter((n) => !n.read).length ?? 0;

  const markAll = async () => {
    await api(portal).post("/api/notifications/read-all");
    notifications.setData((n) => n?.map((x) => ({ ...x, read: true })) ?? null);
  };

  const sidebarUser = portal === "company"
    ? { initials: user.company_initials ?? "", name: user.company_name ?? "", sub: user.subtitle }
    : { initials: user.initials, name: portal === "admin" ? "Admin" : user.name, sub: user.subtitle };

  const sidebar = (
    <>
      <div className={`h-16 flex items-center px-5 border-b flex-shrink-0 ${dark ? "border-white/10" : "border-border"}`}>
        <Logo variant={dark ? "white" : "default"} />
      </div>
      <nav className="flex-1 py-3 overflow-y-auto no-scrollbar">
        {nav.map((item) => (
          <NavLink key={item.to} to={item.to} onClick={() => setMobile(false)}
            className={({ isActive }) => `flex items-center gap-3 h-11 ${dark ? "px-5" : "px-4"} mx-2 transition-colors border-l-[3px] ${R} ${
              dark
                ? isActive ? "bg-admin-sidebar-active-bg text-primary-light border-primary-light" : "text-admin-sidebar-muted hover:text-admin-sidebar-foreground hover:bg-white/5 border-transparent"
                : isActive ? "bg-primary-subtle text-primary border-primary" : "text-text-secondary hover:text-foreground hover:bg-surface-hover border-transparent"}`}
            style={fs("sm", "medium")}>
            <item.icon className="w-5 h-5" strokeWidth={1.5} />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className={`p-4 border-t ${dark ? "border-white/10" : "border-border"}`}>
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${dark ? "bg-admin-sidebar-active-bg" : avatarSolid ? "bg-primary" : "bg-primary-subtle"}`}>
            <span style={{ ...fs("xs", "semibold"), color: dark ? "var(--primary-light)" : avatarSolid ? "var(--primary-foreground)" : "var(--primary)" }}>{sidebarUser.initials}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className={`truncate ${dark ? "text-admin-sidebar-foreground" : "text-foreground"}`} style={fs("sm", "medium")}>{sidebarUser.name}</p>
            <p className={`truncate ${dark ? "text-admin-sidebar-muted" : "text-text-muted"}`} style={fs("xs")}>{sidebarUser.sub}</p>
          </div>
          <button onClick={() => logout(portal)} title="Sair"
            className={`transition-colors ${dark ? "text-admin-sidebar-muted hover:text-admin-sidebar-foreground" : "text-text-muted hover:text-foreground"}`}>
            <LogOut className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </>
  );
  const asideClass = dark ? "bg-admin-sidebar text-admin-sidebar-foreground" : "bg-card border-r border-border";

  return (
    <div className="min-h-screen flex bg-background">
      <aside className={`hidden lg:flex fixed left-0 top-0 bottom-0 flex-col z-30 ${asideClass}`} style={{ width: "var(--sidebar-width)" }}>{sidebar}</aside>
      {mobile && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobile(false)} />
          <aside className={`absolute left-0 top-0 bottom-0 w-[280px] flex flex-col ${asideClass}`}>{sidebar}</aside>
        </div>
      )}
      <div className="flex-1 min-w-0 lg:ml-[var(--sidebar-width)]">
        <header className="sticky top-0 z-20 h-16 bg-card border-b border-border flex items-center justify-between px-4 md:px-8 gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobile(true)} className="lg:hidden p-2 text-text-secondary hover:text-foreground"><Menu className="w-5 h-5" strokeWidth={1.5} /></button>
            <div className="lg:hidden"><Logo variant="compact" /></div>
            {headerLeft && <div className="hidden lg:flex items-center gap-3">{headerLeft}</div>}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative" ref={notifRef}>
              <button onClick={() => { setNotifOpen(!notifOpen); setUserOpen(false); }} className="relative p-2 text-text-secondary hover:text-foreground transition-colors">
                <Bell className="w-5 h-5" strokeWidth={1.5} />
                {unread > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] flex items-center justify-center bg-destructive text-destructive-foreground rounded-full px-1"
                    style={{ fontSize: 10, fontWeight: "var(--font-weight-semibold)" }}>{unread}</span>
                )}
              </button>
              {notifOpen && (
                <div className={`absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-[380px] bg-card border border-border overflow-hidden z-50 shadow-sm ${RC}`}>
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <h3>Notificações</h3>
                    <button onClick={markAll} className="text-primary" style={fs("xs", "normal")}>Marcar todas como lidas</button>
                  </div>
                  <div className="max-h-[360px] overflow-y-auto">
                    {notifications.data?.length === 0 && <p className="p-6 text-center text-text-muted" style={fs("sm")}>Nenhuma notificação</p>}
                    {notifications.data?.map((n) => (
                      <div key={n.id} className={`px-4 py-3 border-b border-border hover:bg-surface-hover transition-colors ${n.read ? "" : "bg-primary-subtle/20"}`}>
                        <div className="flex items-start gap-2">
                          {!n.read && <span className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-1.5" />}
                          <div className={n.read ? "pl-4" : ""}>
                            <p style={fs("sm", n.read ? "normal" : "medium")}>{n.text}</p>
                            <p className="text-text-muted mt-0.5" style={fs("xs")}>{n.time}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => { setNotifOpen(false); if (notificationsLink?.to) navigate(notificationsLink.to); }}
                    className="w-full py-3 text-center text-primary hover:bg-surface-hover transition-colors border-t border-border" style={fs("sm", "normal")}>
                    {notificationsLink?.label ?? "Ver todas as notificações"}
                  </button>
                </div>
              )}
            </div>
            <div className="relative" ref={userRef}>
              <button onClick={() => { setUserOpen(!userOpen); setNotifOpen(false); }} className={`flex items-center gap-2 hover:bg-surface-hover px-2 py-1.5 transition-colors ${R}`}>
                <div className={`w-9 h-9 rounded-full flex items-center justify-center ${avatarSolid || dark ? "bg-primary" : "bg-primary-subtle"}`}>
                  <span style={{ ...fs("xs", "semibold"), color: avatarSolid || dark ? "var(--primary-foreground)" : "var(--primary)" }}>{user.initials}</span>
                </div>
                <ChevronDown className="w-4 h-4 text-text-muted hidden sm:block" strokeWidth={1.5} />
              </button>
              {userOpen && (
                <div className={`absolute right-0 top-full mt-2 w-[220px] bg-card border border-border overflow-hidden z-50 shadow-sm ${RC}`}>
                  <div className="px-4 py-3 border-b border-border">
                    <p style={fs("sm", "medium")}>{portal === "admin" ? "Administrador" : user.name}</p>
                    <p className="text-text-muted" style={fs("xs")}>{portal === "doctor" ? user.crm : user.email}</p>
                  </div>
                  <div className="py-1">
                    {menu.map((m) => (
                      <button key={m.label} onClick={() => { navigate(m.to); setUserOpen(false); }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-text-secondary hover:bg-surface-hover hover:text-foreground transition-colors" style={fs("sm", "normal")}>
                        <m.icon className="w-4 h-4" strokeWidth={1.5} />{m.label}
                      </button>
                    ))}
                    <button onClick={() => { setChangingPassword(true); setUserOpen(false); }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-text-secondary hover:bg-surface-hover hover:text-foreground transition-colors" style={fs("sm", "normal")}>
                      <KeyRound className="w-4 h-4" strokeWidth={1.5} />Trocar senha
                    </button>
                    <div className="border-t border-border my-1" />
                    <button onClick={() => logout(portal)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-destructive hover:bg-destructive/5 transition-colors" style={fs("sm", "normal")}>
                      <LogOut className="w-4 h-4" strokeWidth={1.5} />Sair
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="p-4 md:p-6 lg:p-8" style={{ maxWidth: "var(--content-max-width)", margin: "0 auto" }}>
          <Outlet />
        </main>
      </div>
      {changingPassword && <ChangePasswordModal portal={portal} onClose={() => setChangingPassword(false)} />}
    </div>
  );
}
