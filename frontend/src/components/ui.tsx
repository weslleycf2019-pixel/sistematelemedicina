/**
 * Componentes visuais reutilizados em todas as telas. Reproduzem os mesmos
 * padrões do protótipo: cards com borda, tabelas com cabeçalho cinza,
 * badges em "pílula", modais centralizados etc.
 */
import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import { Activity, ChevronRight, Ellipsis, Search, X, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { useClickOutside } from "../lib/hooks";

// --------------------------------------------------------------- Classes base
export const R = "rounded-[var(--radius)]";
export const RC = "rounded-[var(--radius-card)]";
export const INPUT = `w-full h-10 px-3 bg-input-background border border-input focus:border-primary focus:ring-3 focus:ring-ring focus:outline-none transition-colors ${R}`;
export const TEXTAREA = `w-full p-3 bg-input-background border border-input focus:border-primary focus:outline-none resize-none ${R}`;
export const BTN = {
  primary: `h-10 px-4 bg-primary text-primary-foreground hover:bg-primary-light disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 ${R}`,
  outline: `h-10 px-4 border border-primary text-primary hover:bg-primary-subtle/30 transition-colors inline-flex items-center justify-center gap-2 ${R}`,
  secondary: `h-10 px-4 border border-border text-text-secondary hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-2 ${R}`,
  ghost: `h-10 px-4 text-text-secondary hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-2 ${R}`,
  danger: `h-10 px-4 bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 ${R}`,
  warning: `h-10 px-4 bg-warning text-warning-foreground hover:opacity-90 transition-colors inline-flex items-center justify-center gap-2 ${R}`,
};
export const fs = (size: "display" | "h1" | "h2" | "h3" | "base" | "sm" | "xs", weight?: "bold" | "semibold" | "medium" | "normal"): CSSProperties => ({
  fontSize: `var(--text-${size})`,
  ...(weight ? { fontWeight: `var(--font-weight-${weight})` } : {}),
});

export const initials = (name: string) =>
  name.replace(/^Dra?\.\s*/, "").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

// --------------------------------------------------------------- Logo
export function Logo({ variant = "default", className = "" }: { variant?: "default" | "white" | "compact"; className?: string }) {
  const white = variant === "white";
  const compact = variant === "compact";
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className={`flex items-center justify-center ${RC} ${compact ? "w-8 h-8" : "w-10 h-10"}`}
        style={{ background: white ? "rgba(255,255,255,0.15)" : "var(--primary)" }}
      >
        <Activity className={compact ? "w-4 h-4" : "w-5 h-5"} strokeWidth={1.5}
          style={{ color: white ? "var(--admin-sidebar-foreground)" : "var(--primary-foreground)" }} />
      </div>
      <span style={{ fontSize: compact ? "var(--text-h3)" : "var(--text-h2)", fontWeight: "var(--font-weight-bold)",
        color: white ? "var(--admin-sidebar-foreground)" : "var(--primary)" }}>
        TeleConsult
      </span>
    </div>
  );
}

// --------------------------------------------------------------- Badge
export type Variant = "success" | "warning" | "danger" | "info" | "gray" | "purple" | "primary";
const BADGE: Record<Variant, string> = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-destructive/10 text-destructive",
  info: "bg-info/10 text-info",
  gray: "bg-muted text-text-secondary",
  purple: "bg-admin-purple-light text-admin-purple",
  primary: "bg-primary-subtle text-primary",
};
const DOT: Record<Variant, string> = {
  success: "bg-success", warning: "bg-warning animate-pulse", danger: "bg-destructive", info: "bg-info",
  gray: "bg-text-muted", purple: "bg-admin-purple", primary: "bg-primary",
};

export function Badge({ children, variant = "gray", dot, className = "" }: { children: ReactNode; variant?: Variant | string; dot?: boolean; className?: string }) {
  const v = (variant in BADGE ? variant : "gray") as Variant;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full whitespace-nowrap ${BADGE[v]} ${className}`} style={fs("xs", "medium")}>
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${DOT[v]}`} />}
      {children}
    </span>
  );
}

// Mapeamentos de cores usados em várias telas (iguais ao protótipo)
export const TYPE_VARIANT: Record<string, Variant> = { Admissional: "primary", Periódico: "info", Retorno: "warning", Mudança: "purple", Demissional: "gray" };
export const RESULT_VARIANT: Record<string, Variant> = { Apto: "success", Inapto: "danger", "Apto c/ Restrições": "warning", "—": "gray" };
export const STATUS_VARIANT: Record<string, Variant> = {
  Agendada: "info", "Em espera": "warning", "Em andamento": "success", Concluída: "gray", Cancelada: "gray",
  "ASO Emitido": "success", "ASO Pendente": "warning", "No-show": "danger",
};
/**
 * Telas de Consultas: só três status. Agendada conta como "Em espera" e consulta com ASO (pendente ou emitido)
 * como "Concluída". Cancelada e No-show não têm status aqui: essas consultas não aparecem nas listas.
 */
const CONSULT_STATUS: Record<string, string> = {
  Agendada: "Em espera", "Em espera": "Em espera", "Em andamento": "Em andamento", "ASO Pendente": "Concluída", "ASO Emitido": "Concluída",
};
export const CONSULT_STATUSES = ["Em espera", "Em andamento", "Concluída"];
export const consultStatus = (status: string): string | undefined => CONSULT_STATUS[status];
export const ConsultStatusBadge = ({ status }: { status: string }) => {
  const s = consultStatus(status) ?? status;
  return <Badge variant={STATUS_VARIANT[s]} dot>{s}</Badge>;
};
export const EMP_STATUS_VARIANT: Record<string, Variant> = { Ativo: "success", Afastado: "warning", Desligado: "gray" };
export const RISK_VARIANT: Record<number, Variant> = { 1: "success", 2: "info", 3: "warning", 4: "danger" };

export const ResultBadge = ({ value }: { value: string }) =>
  value && value !== "—" ? <Badge variant={RESULT_VARIANT[value]}>{value}</Badge> : <span className="text-text-muted">—</span>;

// --------------------------------------------------------------- Estrutura de página
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
      <div>
        <h1 style={fs("display", "bold")}>{title}</h1>
        {subtitle && <p className="text-text-secondary" style={fs("sm")}>{subtitle}</p>}
      </div>
      {children && <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">{children}</div>}
    </div>
  );
}

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <div className="flex items-center gap-2 mb-6 text-text-secondary" style={fs("sm")}>
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-2">
          {i > 0 && <ChevronRight className="w-4 h-4" strokeWidth={1.5} />}
          {it.to ? <Link to={it.to} className="hover:text-primary transition-colors">{it.label}</Link> : <span className="text-foreground">{it.label}</span>}
        </span>
      ))}
    </div>
  );
}

export function Card({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <div className={`bg-card border border-border ${RC} ${className}`} style={style}>{children}</div>;
}

export function SearchInput({ value, onChange, placeholder = "Buscar...", className = "w-full sm:w-64" }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" strokeWidth={1.5} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className={`h-10 pl-9 pr-4 bg-input-background border border-input focus:border-primary focus:outline-none transition-colors ${R} ${className}`} />
    </div>
  );
}

export function StatCard({ label, value, sub, subClass = "text-text-secondary", icon: Icon, valueClass = "text-foreground" }: {
  label: string; value: ReactNode; sub?: ReactNode; subClass?: string; icon?: LucideIcon; valueClass?: string;
}) {
  return (
    <Card className="p-5 hover:border-border-hover transition-all">
      <div className="flex items-start justify-between mb-3">
        <p className="text-text-secondary" style={fs("sm")}>{label}</p>
        {Icon && <div className="w-10 h-10 rounded-full bg-primary-subtle text-primary flex items-center justify-center"><Icon className="w-5 h-5" strokeWidth={1.5} /></div>}
      </div>
      <p className={valueClass} style={fs("display", "bold")}>{value}</p>
      {sub && <p className={subClass} style={{ ...fs("sm"), marginTop: 4 }}>{sub}</p>}
    </Card>
  );
}

// --------------------------------------------------------------- Tabela
export function Table({ headers, children, compact }: { headers: string[]; children: ReactNode; compact?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="bg-table-header-bg">
            {headers.map((h, i) => (
              <th key={i} className={`text-left ${compact ? "px-3" : "px-4"} py-3 text-table-header-text uppercase tracking-wider whitespace-nowrap`} style={fs("xs", "semibold")}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Tr({ children, onClick, className = "" }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <tr onClick={onClick} className={`border-b border-border hover:bg-surface-hover transition-colors ${onClick ? "cursor-pointer" : ""} ${className}`} style={{ height: "var(--table-row-height)" }}>
      {children}
    </tr>
  );
}

export function Td({ children, className = "", muted, strong, px = "px-4" }: { children?: ReactNode; className?: string; muted?: boolean; strong?: boolean; px?: string }) {
  return <td className={`${px} ${muted ? "text-text-secondary" : ""} ${className}`} style={fs("sm", strong ? "medium" : undefined)}>{children}</td>;
}

export function EmptyRow({ cols, text = "Nenhum registro encontrado" }: { cols: number; text?: string }) {
  return <tr><td colSpan={cols} className="text-center py-10 text-text-muted" style={fs("sm")}>{text}</td></tr>;
}

export function TableFooter({ shown, total, suffix = "" }: { shown: number; total: number; suffix?: string }) {
  return (
    <div className="px-4 py-3 border-t border-border flex items-center justify-between">
      <span className="text-text-muted" style={fs("sm")}>Mostrando {shown ? `1–${shown}` : 0} de {total}{suffix}</span>
    </div>
  );
}

export function Avatar({ name, size = "w-8 h-8", solid = false, rounded = "rounded-full" }: { name: string; size?: string; solid?: boolean; rounded?: string }) {
  return (
    <div className={`${size} ${rounded} flex items-center justify-center flex-shrink-0 ${solid ? "bg-primary" : "bg-primary-subtle"}`}>
      <span style={{ ...fs("xs", "semibold"), color: solid ? "var(--primary-foreground)" : "var(--primary)" }}>{initials(name)}</span>
    </div>
  );
}

// --------------------------------------------------------------- Menu "..." das linhas
export type MenuItem = { icon: LucideIcon; label: string; action: () => void; danger?: boolean };

export function RowMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(useCallback(() => setOpen(false), []));
  return (
    <div className="relative" ref={ref}>
      <button className="p-1.5 rounded hover:bg-surface-hover text-text-muted" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
        <Ellipsis className="w-4 h-4" strokeWidth={1.5} />
      </button>
      {open && (
        <div className={`absolute right-0 top-full mt-1 w-52 bg-card border border-border z-50 py-1 overflow-hidden shadow-sm ${RC}`}>
          {items.map((m) => (
            <button key={m.label} onClick={(e) => { e.stopPropagation(); m.action(); setOpen(false); }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${m.danger ? "text-destructive hover:bg-destructive/5" : "text-text-secondary hover:bg-surface-hover hover:text-foreground"}`}
              style={fs("sm", "normal")}>
              <m.icon className="w-4 h-4" strokeWidth={1.5} />{m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------- Modal
export function Modal({ title, subtitle, onClose, children, footer, width = 520, icon }: {
  title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number; icon?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-card border border-border w-full max-h-[90vh] overflow-y-auto rounded-[var(--radius-modal)]" style={{ maxWidth: width }}>
        <div className="flex items-center justify-between p-6 border-b border-border">
          <div className="flex items-center gap-3">
            {icon}
            <div>
              <h2>{title}</h2>
              {subtitle && <div className="text-text-muted mt-0.5" style={fs("xs")}>{subtitle}</div>}
            </div>
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-foreground transition-colors"><X className="w-5 h-5" strokeWidth={1.5} /></button>
        </div>
        <div className="p-6">{children}</div>
        {footer && <div className="flex items-center justify-end gap-3 p-6 border-t border-border">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({ title, icon, message, warning, confirmLabel = "Confirmar", danger = true, onConfirm, onClose, busy }: {
  title: string; icon: ReactNode; message: ReactNode; warning?: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void; busy?: boolean;
}) {
  return (
    <Modal title={title} onClose={onClose} width={420}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button>
        <button onClick={onConfirm} disabled={busy} className={danger ? BTN.danger : BTN.primary}>{confirmLabel}</button></>}>
      <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 ${danger ? "bg-destructive/10 text-destructive" : "bg-primary-subtle text-primary"}`}>{icon}</div>
      <p className="text-center text-text-secondary mb-4" style={fs("sm")}>{message}</p>
      {warning && <div className={`bg-destructive/5 border border-destructive/20 p-3 ${R}`}><p className="text-destructive" style={fs("xs")}>{warning}</p></div>}
    </Modal>
  );
}

// --------------------------------------------------------------- Formulários e listas
export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="block mb-1 text-secondary-foreground">{label}</label>
      {children}
    </div>
  );
}

export function InfoRows({ rows }: { rows: { l: string; v: ReactNode }[] }) {
  return (
    <>
      {rows.map((r) => (
        <div key={r.l} className="flex justify-between gap-4 py-1.5 border-b border-border last:border-0">
          <span className="text-text-secondary" style={fs("sm")}>{r.l}</span>
          <span className="text-right" style={fs("sm", "medium")}>{r.v}</span>
        </div>
      ))}
    </>
  );
}

export function Pills({ options, value, onChange, small }: { options: string[]; value: string; onChange: (v: string) => void; small?: boolean }) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {options.map((o) => (
        <button key={o} onClick={() => onChange(o)}
          className={`${small ? "h-8 px-3" : "h-9 px-3"} rounded-full transition-colors ${value === o ? "bg-primary text-primary-foreground" : "bg-card border border-border text-text-secondary hover:bg-surface-hover"}`}
          style={fs(small ? "xs" : "sm", "medium")}>{o}</button>
      ))}
    </div>
  );
}

export function Spinner({ full }: { full?: boolean }) {
  const s = <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />;
  return full ? <div className="min-h-[50vh] flex items-center justify-center">{s}</div> : s;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className={`p-4 bg-destructive/5 border border-destructive/20 text-destructive flex items-center justify-between ${R}`} style={fs("sm")}>
      {message}
      {onRetry && <button onClick={onRetry} className="underline">Tentar novamente</button>}
    </div>
  );
}

/** Mostra spinner/erro enquanto os dados carregam; depois renderiza o conteúdo. */
export function Loader<T>({ state, children }: { state: { data: T | null; error: string | null; loading: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  if (state.error && !state.data) return <ErrorBox message={state.error} onRetry={state.reload} />;
  if (!state.data) return <Spinner full />;
  return <>{children(state.data)}</>;
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className={`relative w-10 h-6 rounded-full transition-colors ${checked ? "bg-primary" : "bg-border"}`}>
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-card rounded-full transition-transform ${checked ? "translate-x-4" : ""}`} />
    </button>
  );
}
