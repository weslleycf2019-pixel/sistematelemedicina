/**
 * Modal de edição de funcionário (usado no Admin e no Portal da Empresa).
 * Os cargos vêm dos departamentos da empresa (quando disponíveis).
 */
import { useState } from "react";
import { api, type Portal } from "../lib/api";
import { useApi, useToast } from "../lib/hooks";
import type { Employee } from "../lib/types";
import { BTN, Field, fs, INPUT, Modal } from "./ui";

type Dept = { id: number; name: string; positions: { id: number; cargo: string }[] };

export function EmployeeEditModal({ portal, employee, onClose, onSaved }: { portal: Portal; employee: Employee; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const depts = useApi<Dept[]>(portal, portal === "company" ? "/api/company/departments" : null);
  const [f, setF] = useState({
    nome: employee.name, cpf: employee.cpf, rg: employee.rg === "—" ? "" : employee.rg, nascimento: employee.nascimento_iso,
    sexo: employee.sexo === "—" ? "" : employee.sexo, email: employee.email, telefone: employee.telefone,
    position_id: employee.position_id, admissao: employee.admissao_iso, status: employee.status,
  });
  // Departamento só filtra a lista de cargos: o que é salvo é o cargo (que pertence a um departamento).
  const [deptId, setDeptId] = useState<number | null>(employee.dept_id);
  const positions = depts.data?.find((d) => d.id === deptId)?.positions ?? [];
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const base = portal === "admin" ? "/api/admin/employees" : "/api/company/employees";

  const save = async () => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { ...f, nascimento: f.nascimento || null, admissao: f.admissao || null };
      if (portal === "admin") delete body.position_id; // o admin não gerencia a estrutura de cargos da empresa
      await api(portal).put(`${base}/${employee.id}`, body);
      toast("Funcionário atualizado");
      onSaved();
      onClose();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  const section = (t: string) => <h3 className="text-text-secondary" style={{ ...fs("xs"), textTransform: "uppercase", letterSpacing: "0.05em" }}>{t}</h3>;
  return (
    <Modal title="Editar Funcionário" onClose={onClose} width={600}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button><button onClick={save} disabled={busy} className={BTN.primary}>Salvar Alterações</button></>}>
      <div className="space-y-4">
        {section("Dados Pessoais")}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Nome completo" className="col-span-2"><input value={f.nome} onChange={(e) => set("nome", e.target.value)} className={INPUT} /></Field>
          <Field label="CPF"><input value={f.cpf} onChange={(e) => set("cpf", e.target.value)} className={INPUT} /></Field>
          <Field label="RG"><input value={f.rg} onChange={(e) => set("rg", e.target.value)} className={INPUT} /></Field>
          <Field label="Data de Nascimento"><input type="date" value={f.nascimento} onChange={(e) => set("nascimento", e.target.value)} className={INPUT} /></Field>
          <Field label="Sexo"><select value={f.sexo} onChange={(e) => set("sexo", e.target.value)} className={INPUT}><option value="">Selecionar</option><option>Feminino</option><option>Masculino</option></select></Field>
          <Field label="Email"><input value={f.email} onChange={(e) => set("email", e.target.value)} className={INPUT} /></Field>
          <Field label="Telefone"><input value={f.telefone} onChange={(e) => set("telefone", e.target.value)} className={INPUT} /></Field>
        </div>
        <div className="border-t border-border pt-4 mt-4 space-y-3">
          {section("Vínculo Profissional")}
          <div className="grid grid-cols-2 gap-4">
            {portal === "company" ? (<>
              <Field label="Departamento">
                <select value={deptId ?? ""} onChange={(e) => { setDeptId(e.target.value ? Number(e.target.value) : null); set("position_id", null); }} className={INPUT}>
                  <option value="">Selecionar</option>
                  {depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label="Cargo">
                <select value={f.position_id ?? ""} onChange={(e) => set("position_id", e.target.value ? Number(e.target.value) : null)} className={INPUT} disabled={!deptId}>
                  <option value="">{deptId ? "Selecionar" : "Escolha o departamento"}</option>
                  {positions.map((p) => <option key={p.id} value={p.id}>{p.cargo}</option>)}
                </select>
              </Field>
            </>) : (<>
              <Field label="Departamento"><input disabled value={employee.dept} className={`${INPUT} opacity-60`} /></Field>
              <Field label="Cargo"><input disabled value={employee.cargo} className={`${INPUT} opacity-60`} /></Field>
            </>)}
            <Field label="Data de Admissão"><input type="date" value={f.admissao} onChange={(e) => set("admissao", e.target.value)} className={INPUT} /></Field>
            <Field label="Status"><select value={f.status} onChange={(e) => set("status", e.target.value)} className={INPUT}><option>Ativo</option><option>Afastado</option><option>Desligado</option></select></Field>
          </div>
        </div>
      </div>
    </Modal>
  );
}
