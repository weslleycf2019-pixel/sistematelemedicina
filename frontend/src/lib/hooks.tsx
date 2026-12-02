/**
 * Hooks reutilizáveis:
 *  - useApi: carrega dados de um endpoint (com loading/erro/recarregar).
 *  - useClickOutside: fecha menus/dropdowns ao clicar fora.
 *  - ToastProvider/useToast: mensagens rápidas de sucesso/erro.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheckBig } from "lucide-react";
import { api, type Portal } from "./api";

export function useApi<T>(portal: Portal | undefined, path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api(portal).get<T>(path));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [portal, path]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, setData, error, loading, reload: load };
}

export function useClickOutside<T extends HTMLElement>(onOutside: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onOutside]);
  return ref;
}

/** Contador de segundos (cronômetro da chamada, tempo na sala de espera). */
export function useSeconds(running = true) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setS((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  return s;
}

// ----------------------------------------------------------------- Toasts
type Toast = { id: number; text: string; kind: "success" | "error" };
const ToastCtx = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((text: string, kind: Toast["kind"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    // Mensagens longas (ex.: com senha provisória ou explicação de erro) ficam mais tempo na tela.
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), text.length > 60 ? 12000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] space-y-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2 px-4 py-3 bg-card border shadow-lg ${t.kind === "error" ? "border-destructive/30 text-destructive" : "border-success/30 text-success"}`}
            style={{ borderRadius: "var(--radius-card)", fontSize: "var(--text-sm)", fontWeight: "var(--font-weight-medium)" }}
          >
            {t.kind === "error" ? <CircleAlert className="w-4 h-4" /> : <CircleCheckBig className="w-4 h-4" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
