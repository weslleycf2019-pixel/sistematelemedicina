/**
 * Mapa de rotas — exatamente as mesmas URLs do protótipo original.
 * Cada portal fica protegido por <RequireAuth> e usa o <PortalLayout>.
 */
import {
  BarChart3, Building, Building2, Calendar, CalendarPlus, CircleDollarSign, Clock, FileCheck, FolderOpen, LayoutDashboard, ScrollText,
  Send, Settings, Shield, Stethoscope, TriangleAlert, User, Users, Video,
} from "lucide-react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { LoginPage } from "./components/LoginPage";
import { PortalLayout } from "./components/PortalLayout";
import { Badge, fs } from "./components/ui";
import { RequireAuth, useUser } from "./lib/auth";
import { ToastProvider } from "./lib/hooks";
import { Home, NotFound } from "./pages/Home";
import { ResetPassword } from "./pages/ResetPassword";
import * as A from "./pages/admin";
import * as C from "./pages/company";
import * as D from "./pages/doctor";
import * as E from "./pages/employee";
import * as T from "./pages/consultation";

function CompanyHeader() {
  const u = useUser();
  return (
    <>
      <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
        <span style={{ ...fs("xs", "semibold"), color: "var(--primary-foreground)" }}>{u.company_initials}</span>
      </div>
      <span style={fs("sm", "medium")}>{u.company_name}</span>
    </>
  );
}

const adminNav = [
  { to: "/admin/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/admin/companies", icon: Building2, label: "Empresas" },
  { to: "/admin/doctors", icon: Stethoscope, label: "Médicos" },
  { to: "/admin/employees", icon: Users, label: "Funcionários" },
  { to: "/admin/consultations", icon: Video, label: "Consultas" },
  { to: "/admin/esocial", icon: Send, label: "eSocial" },
  { to: "/admin/sst-documents", icon: FolderOpen, label: "Documentos SST" },
  { to: "/admin/cats", icon: TriangleAlert, label: "CAT" },
  { to: "/admin/financeiro", icon: CircleDollarSign, label: "Financeiro" },
  { to: "/admin/reports", icon: BarChart3, label: "Relatórios" },
  { to: "/admin/activity-log", icon: ScrollText, label: "Log de Atividades" },
  { to: "/admin/settings", icon: Settings, label: "Configurações" },
];
const companyNav = [
  { to: "/company/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/company/employees", icon: Users, label: "Funcionários" },
  { to: "/company/schedule", icon: CalendarPlus, label: "Agendar Exame" },
  { to: "/company/consultations", icon: Video, label: "Consultas" },
  { to: "/company/asos", icon: FileCheck, label: "ASOs" },
  { to: "/company/departments", icon: Building2, label: "Departamentos" },
  { to: "/company/cats", icon: TriangleAlert, label: "CAT" },
  { to: "/company/company", icon: Building, label: "Ficha da Empresa" },
  { to: "/company/reports", icon: BarChart3, label: "Relatórios" },
  { to: "/company/profile", icon: User, label: "Meu Perfil" },
];
const doctorNav = [
  { to: "/doctor/dashboard", icon: Calendar, label: "Agenda do Dia" },
  { to: "/doctor/consultations", icon: Video, label: "Consultas" },
  { to: "/doctor/schedule", icon: Clock, label: "Minha Agenda" },
  { to: "/doctor/profile", icon: User, label: "Perfil" },
];

const router = createBrowserRouter([
  { path: "/", element: <Home /> },
  { path: "/reset-password", element: <ResetPassword /> },

  // ------------------------------------------------ Admin
  { path: "/admin/login", element: <LoginPage portal="admin" title="Acesso Administrativo" placeholder="admin@teleconsult.com"
      redirect="/admin/dashboard"
      badge={<div className="mt-3"><Badge variant="purple">Área Administrativa</Badge></div>} /> },
  {
    path: "/admin",
    element: <RequireAuth portal="admin"><PortalLayout portal="admin" dark nav={adminNav}
      notificationsLink={{ label: "Ver todas as atividades", to: "/admin/activity-log" }}
      menu={[{ icon: User, label: "Meu Perfil", to: "/admin/settings" }, { icon: Shield, label: "Segurança", to: "/admin/settings" },
        { icon: Settings, label: "Configurações", to: "/admin/settings" }]} /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: "dashboard", element: <A.Dashboard /> },
      { path: "companies", element: <A.Companies /> },
      { path: "companies/:id", element: <A.CompanyDetail /> },
      { path: "doctors", element: <A.Doctors /> },
      { path: "employees", element: <A.Employees /> },
      { path: "employees/:id", element: <A.EmployeeDetail /> },
      { path: "consultations", element: <A.Consultations /> },
      { path: "esocial", element: <A.Esocial /> },
      { path: "sst-documents", element: <A.SstDocuments /> },
      { path: "cats", element: <A.Cats /> },
      { path: "financeiro", element: <A.Financeiro /> },
      { path: "reports", element: <A.Reports /> },
      { path: "activity-log", element: <A.ActivityLog /> },
      { path: "settings", element: <A.SettingsPage /> },
    ],
  },

  // ------------------------------------------------ Empresa
  { path: "/company/login", element: <LoginPage portal="company" title="Acesse sua conta" placeholder="rh@empresa.com"
      redirect="/company/dashboard"
      badge={<p className="text-text-secondary mt-2" style={fs("sm")}>Portal da Empresa</p>} /> },
  {
    path: "/company",
    element: <RequireAuth portal="company"><PortalLayout portal="company" nav={companyNav} headerLeft={<CompanyHeader />}
      menu={[{ icon: User, label: "Meu Perfil", to: "/company/profile" }, { icon: Building, label: "Ficha da Empresa", to: "/company/company" }]} /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: "dashboard", element: <C.Dashboard /> },
      { path: "employees", element: <C.Employees /> },
      { path: "employees/new", element: <C.EmployeeNew /> },
      { path: "employees/import", element: <C.EmployeeImport /> },
      { path: "employees/:id", element: <C.EmployeePage /> },
      { path: "schedule", element: <C.Schedule /> },
      { path: "consultations", element: <C.Consultations /> },
      { path: "asos", element: <C.Asos /> },
      { path: "departments", element: <C.Departments /> },
      { path: "cats", element: <C.Cats /> },
      { path: "company", element: <C.CompanySheet /> },
      { path: "profile", element: <C.Profile /> },
      { path: "reports", element: <C.Reports /> },
    ],
  },

  // ------------------------------------------------ Médico
  { path: "/doctor/login", element: <LoginPage portal="doctor" title="Acesse sua conta" placeholder="medico@teleconsult.com"
      redirect="/doctor/dashboard" footer="© 2026 TeleConsult"
      badge={<p className="text-text-secondary mt-2" style={fs("sm")}>Portal do Médico</p>} /> },
  {
    path: "/doctor",
    element: <RequireAuth portal="doctor"><PortalLayout portal="doctor" nav={doctorNav} avatarSolid
      menu={[{ icon: User, label: "Meu Perfil", to: "/doctor/profile" }, { icon: Clock, label: "Minha Agenda", to: "/doctor/schedule" },
        { icon: Settings, label: "Configurações", to: "/doctor/profile" }]} /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: "dashboard", element: <D.Dashboard /> },
      { path: "consultations", element: <D.Consultations /> },
      { path: "pre-consultation/:id", element: <D.PreConsultation /> },
      { path: "post-consultation/:id", element: <D.PostConsultation /> },
      { path: "schedule", element: <D.Schedule /> },
      { path: "profile", element: <D.Profile /> },
    ],
  },
  { path: "/doctor/video/:id", element: <RequireAuth portal="doctor"><D.VideoRoom /></RequireAuth> },

  // ------------------------------------------------ Funcionário
  { path: "/employee", element: <E.Access /> },
  { path: "/employee/verify", element: <E.Verify /> },
  { path: "/employee/dashboard", element: <RequireAuth portal="employee"><E.Dashboard /></RequireAuth> },
  { path: "/employee/documents", element: <RequireAuth portal="employee"><E.Documents /></RequireAuth> },
  { path: "/employee/medical-records", element: <RequireAuth portal="employee"><E.MedicalRecords /></RequireAuth> },

  // ------------------------------------------------ Teleconsulta (magic link)
  { path: "/consultation/invalid", element: <T.Invalid /> },
  { path: "/consultation/:token", element: <T.Lobby /> },
  { path: "/consultation/:token/waiting", element: <T.Waiting /> },
  { path: "/consultation/:token/video", element: <T.PatientVideo /> },
  { path: "/consultation/:token/ended", element: <T.Ended /> },

  { path: "*", element: <NotFound /> },
]);

export function App() {
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
}
