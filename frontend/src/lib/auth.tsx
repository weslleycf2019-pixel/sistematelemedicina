/**
 * Proteção das rotas: <RequireAuth portal="admin"> só renderiza a página se
 * houver token válido; caso contrário manda para a tela de login do portal.
 * Também disponibiliza o usuário logado via useUser().
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { api, clearToken, getToken, LOGIN_PATH, type Portal } from "./api";
import { Spinner } from "../components/ui";

export type Me = {
  id: number;
  name: string;
  email?: string;
  role: string;
  initials: string;
  subtitle?: string;
  company_name?: string;
  company_initials?: string;
  crm?: string;
  doctor_id?: number;
};

const UserCtx = createContext<Me | null>(null);
export const useUser = () => useContext(UserCtx)!;

export function RequireAuth({ portal, children }: { portal: Portal; children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const token = getToken(portal);

  useEffect(() => {
    if (!token) return;
    const path = portal === "employee" ? "/api/auth/employee/me" : "/api/auth/me";
    api(portal)
      .get<Me>(path)
      .then((u) => {
        if (portal !== "employee" && u.role !== portal) throw new Error("portal");
        setMe(u);
      })
      .catch(() => {
        clearToken(portal);
        setFailed(true);
      });
  }, [portal, token]);

  if (!token || failed) return <Navigate to={LOGIN_PATH[portal]} replace />;
  if (!me) return <Spinner full />;
  return <UserCtx.Provider value={me}>{children}</UserCtx.Provider>;
}

export function logout(portal: Portal) {
  clearToken(portal);
  location.href = LOGIN_PATH[portal];
}
