import { useRef, useState, type FormEvent } from "react";
import { Ban, CalendarPlus, CircleAlert, CircleCheckBig, Download, Eye, FlaskConical, Info, Pencil, Plus, Upload, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { EmployeeEditModal } from "../../components/EmployeeForm";
import { ExamsPanel } from "../../components/ExamsPanel";
import {
  Badge, BTN, Breadcrumb, Card, ConfirmModal, EMP_STATUS_VARIANT, Field, fs, INPUT, Loader, Modal, PageHeader, R, RC, RowMenu,
  SearchInput, Table, Td, Tr,
} from "../../components/ui";
import { api, downloadFile } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Employee, EmployeeDetail } from "../../lib/types";
import { EmployeeDetailView } from "../admin/Employees";

type Dept = { id: number; name: string; positions: { id: number; cargo: string }[] };

export function Employees() {
  const navigate = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<Employee | null>(null);
  const [dismissing, setDismissing] = useState<Employee | null>(null);
  const [exams, setExams] = useState<Employee | null>(null);
  const state = useApi<Employee[]>("company", "/api/company/employees");
  const all = state.data ?? [];
  const list = all.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()) || e.cpf.includes(q));

  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected(selected.size === list.length ? new Set() : new Set(list.map((e) => e.id)));
  const dismiss = async () => {
    if (!dismissing) return;
    await api("company").post(`/api/company/employees/${dismissing.id}/dismiss`);
    toast("Funcionário desligado");
    setDismissing(null);
    state.reload();
  };
  const exportXlsx = () => downloadFile("/api/company/employees/export", "company", "funcionarios.xlsx").catch((e) => toast(e.message, "error"));
  const scheduleFirst = () => navigate(`/company/schedule?employee=${[...selected][0]}`);

  return (
    <div>
      <PageHeader title="Funcionários" subtitle={`${all.length} cadastrados`}>
        <SearchInput value={q} onChange={setQ} className="w-full sm:w-56" />
        <button onClick={() => navigate("/company/employees/import")} className={BTN.secondary}><Upload className="w-4 h-4" strokeWidth={1.5} /> Importar Planilha</button>
        <button onClick={() => navigate("/company/employees/new")} className={BTN.primary}><Plus className="w-4 h-4" strokeWidth={1.5} /> Novo Funcionário</button>
      </PageHeader>
      {selected.size > 0 && (
        <div className={`mb-4 p-3 bg-primary-subtle border border-primary/20 flex items-center gap-4 ${R}`}>
          <span className="text-primary" style={fs("sm", "medium")}>{selected.size} selecionados</span>
          <button onClick={scheduleFirst} className={`h-8 px-3 bg-primary text-primary-foreground ${R}`} style={fs("sm")}>Agendar Exame</button>
          <button onClick={exportXlsx} className={`h-8 px-3 text-text-secondary hover:bg-surface-hover ${R}`} style={fs("sm")}>Exportar</button>
          <button onClick={() => setSelected(new Set())} className="ml-auto text-text-muted hover:text-foreground"><X className="w-4 h-4" /></button>
        </div>
      )}
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-table-header-bg">
                  <th className="px-4 py-3 w-12"><input type="checkbox" className="w-4 h-4 accent-primary" checked={selected.size === list.length && list.length > 0} onChange={toggleAll} /></th>
                  {["Nome", "CPF", "Departamento", "Cargo", "Status", "Último Exame", "Periódico", ""].map((h) => (
                    <th key={h} className="text-left px-3 py-3 text-table-header-text uppercase tracking-wider whitespace-nowrap" style={fs("xs", "semibold")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <Tr key={e.id} onClick={() => navigate(`/company/employees/${e.id}`)}>
                    <td className="px-4" onClick={(ev) => ev.stopPropagation()}><input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} className="w-4 h-4 accent-primary" /></td>
                    <Td px="px-3" strong>{e.name}</Td><Td px="px-3" muted>{e.cpf}</Td><Td px="px-3">{e.dept}</Td><Td px="px-3">{e.cargo}</Td>
                    <Td px="px-3"><Badge variant={EMP_STATUS_VARIANT[e.status]}>{e.status}</Badge></Td>
                    <Td px="px-3" muted>{e.ultimo}</Td>
                    <Td px="px-3"><Badge variant={e.periodico_variant}>{e.periodico}</Badge></Td>
                    <Td px="px-3"><RowMenu items={[
                      { icon: Eye, label: "Ver ficha completa", action: () => navigate(`/company/employees/${e.id}`) },
                      { icon: Pencil, label: "Editar dados", action: () => setEditing(e) },
                      { icon: CalendarPlus, label: "Agendar exame", action: () => navigate(`/company/schedule?employee=${e.id}`) },
                      { icon: FlaskConical, label: "Exames complementares", action: () => setExams(e) },
                      ...(e.status !== "Desligado" ? [{ icon: Ban, label: "Desligar funcionário", action: () => setDismissing(e), danger: true }] : []),
                    ]} /></Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}</Loader>
      {editing && <EmployeeEditModal portal="company" employee={editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      {exams && (
        <Modal title="Exames complementares" subtitle={`${exams.name} · ${exams.cargo}`} onClose={() => setExams(null)} width={620}
          footer={<button onClick={() => setExams(null)} className={BTN.ghost}>Fechar</button>}>
          <ExamsPanel portal="company" employeeId={exams.id} />
        </Modal>
      )}
      {dismissing && (
        <ConfirmModal title="Confirmar Desligamento" icon={<Ban className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Confirmar Desligamento"
          message={<>Tem certeza que deseja desligar o funcionário <strong className="text-foreground">{dismissing.name}</strong>?</>}
          warning='Esta ação irá alterar o status do funcionário para "Desligado". Um exame demissional deverá ser agendado.'
          onConfirm={dismiss} onClose={() => setDismissing(null)} />
      )}
    </div>
  );
}

// ========================================================================= Novo funcionário
export function EmployeeNew() {
  const navigate = useNavigate();
  const toast = useToast();
  const depts = useApi<Dept[]>("company", "/api/company/departments");
  const [f, setF] = useState({ nome: "", cpf: "", rg: "", nascimento: "", sexo: "", email: "", telefone: "", dept: "", position_id: "", admissao: "", matricula: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const positions = depts.data?.find((d) => String(d.id) === f.dept)?.positions ?? [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("company").post("/api/company/employees", {
        nome: f.nome, cpf: f.cpf, rg: f.rg || null, nascimento: f.nascimento || null, sexo: f.sexo || null, email: f.email || null,
        telefone: f.telefone || null, position_id: f.position_id ? Number(f.position_id) : null, admissao: f.admissao || null,
        matricula: f.matricula || null,
      });
      toast("Funcionário cadastrado");
      navigate("/company/employees");
    } catch (err) { toast((err as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <div>
      <Breadcrumb items={[{ label: "Funcionários", to: "/company/employees" }, { label: "Novo Funcionário" }]} />
      <form onSubmit={submit} className="max-w-[720px]">
        <Card className="p-6 mb-6">
          <h3 className="mb-4">Dados Pessoais</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nome completo *" className="sm:col-span-2"><input required value={f.nome} onChange={(e) => set("nome", e.target.value)} className={INPUT} placeholder="Nome do funcionário" /></Field>
            <Field label="CPF *"><input required value={f.cpf} onChange={(e) => set("cpf", e.target.value)} className={INPUT} placeholder="000.000.000-00" /></Field>
            <Field label="RG"><input value={f.rg} onChange={(e) => set("rg", e.target.value)} className={INPUT} placeholder="00.000.000-0" /></Field>
            <Field label="Data de Nascimento *"><input required type="date" value={f.nascimento} onChange={(e) => set("nascimento", e.target.value)} className={INPUT} /></Field>
            <Field label="Sexo"><select value={f.sexo} onChange={(e) => set("sexo", e.target.value)} className={INPUT}><option value="">Selecionar</option><option value="M">Masculino</option><option value="F">Feminino</option></select></Field>
            <Field label="Email"><input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className={INPUT} placeholder="email@empresa.com" /></Field>
            <Field label="Telefone"><input value={f.telefone} onChange={(e) => set("telefone", e.target.value)} className={INPUT} placeholder="(11) 98765-4321" /></Field>
          </div>
        </Card>
        <Card className="p-6 mb-6">
          <h3 className="mb-4">Vínculo Profissional</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Departamento">
              <select value={f.dept} onChange={(e) => { set("dept", e.target.value); set("position_id", ""); }} className={INPUT}>
                <option value="">Selecionar</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Cargo">
              <select value={f.position_id} onChange={(e) => set("position_id", e.target.value)} className={INPUT} disabled={!f.dept}>
                <option value="">{f.dept ? "Selecionar" : "Selecionar departamento primeiro"}</option>
                {positions.map((p) => <option key={p.id} value={p.id}>{p.cargo}</option>)}
              </select>
            </Field>
            <Field label="Data de Admissão"><input type="date" value={f.admissao} onChange={(e) => set("admissao", e.target.value)} className={INPUT} /></Field>
            <Field label="Matrícula eSocial"><input value={f.matricula} onChange={(e) => set("matricula", e.target.value)} className={INPUT} placeholder="A mesma do S-2200" /></Field>
          </div>
        </Card>
        <div className={`p-4 bg-primary-subtle/50 border border-primary/20 flex items-start gap-3 mb-6 ${R}`}>
          <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" strokeWidth={1.5} />
          <p className="text-primary" style={fs("sm")}>Os riscos ocupacionais e exames complementares são definidos pelo cargo selecionado.</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button type="button" onClick={() => navigate("/company/employees")} className={`${BTN.ghost} px-6`}>Cancelar</button>
          <button type="submit" disabled={busy} className={`${BTN.primary} px-6`}>Cadastrar Funcionário</button>
        </div>
      </form>
    </div>
  );
}

// ========================================================================= Importação
type Row = { nome: string; cpf: string; nascimento: string; dept: string; cargo: string; valid: boolean; error: string | null };

export function EmployeeImport() {
  const navigate = useNavigate();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [result, setResult] = useState<{ created: number; errors: Row[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = rows.filter((r) => r.valid).length;
  const invalid = rows.length - valid;

  const upload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    try {
      setRows(await api("company").upload<Row[]>("/api/company/employees/import/preview", form));
      setStep(2);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const confirm = async () => {
    setBusy(true);
    try {
      setResult(await api("company").post("/api/company/employees/import/confirm", { rows }));
      setStep(3);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <div>
      <Breadcrumb items={[{ label: "Funcionários", to: "/company/employees" }, { label: "Importar Planilha" }]} />
      {step === 1 && (
        <div className="max-w-[600px]">
          <h1 className="mb-6" style={fs("display", "bold")}>Importar Funcionários</h1>
          <input ref={fileRef} type="file" accept=".xlsx,.csv" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <div onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]); }}
            className={`h-40 border-2 border-dashed border-border hover:border-primary transition-colors flex flex-col items-center justify-center cursor-pointer group ${RC}`}>
            <Upload className="w-8 h-8 text-text-muted group-hover:text-primary mb-2 transition-colors" strokeWidth={1.5} />
            <p style={fs("sm", "medium")}>{busy ? "Processando..." : "Arraste a planilha ou clique para selecionar"}</p>
            <p className="text-text-muted" style={fs("xs")}>XLSX ou CSV, máx. 5MB</p>
          </div>
          <button onClick={() => downloadFile("/api/company/employees/import/template", "company", "template_funcionarios.xlsx")} className="mt-4 text-primary hover:underline flex items-center gap-1.5" style={fs("sm", "normal")}>
            <Download className="w-4 h-4" strokeWidth={1.5} />Baixar template
          </button>
        </div>
      )}
      {step === 2 && (
        <div>
          <h1 className="mb-2" style={fs("display", "bold")}>Prévia da Importação</h1>
          <div className="flex items-center gap-2 mb-6">
            <Badge variant="primary">{rows.length} registros encontrados</Badge>
            {invalid > 0 && <Badge variant="danger">{invalid} com erros</Badge>}
          </div>
          <Card className="overflow-hidden mb-6">
            <Table headers={["Nome", "CPF", "Data Nasc.", "Departamento", "Cargo", "Status"]}>
              {rows.map((r, i) => (
                <tr key={i} className={`border-b border-border ${r.valid ? "hover:bg-surface-hover" : "bg-destructive/5"}`} style={{ height: "var(--table-row-height)", ...fs("sm") }}>
                  <td className="px-4">{r.nome || <span className="text-destructive italic" style={fs("xs")}>Campo vazio</span>}</td>
                  <td className="px-4"><span className={r.error?.includes("CPF") ? "text-destructive" : "text-text-secondary"}>{r.cpf}</span></td>
                  <td className="px-4 text-text-secondary">{r.nascimento}</td><td className="px-4">{r.dept}</td><td className="px-4">{r.cargo}</td>
                  <td className="px-4">{r.valid ? <CircleCheckBig className="w-4 h-4 text-success" /> : (
                    <div className="flex items-center gap-1"><CircleAlert className="w-4 h-4 text-destructive" /><span className="text-destructive" style={fs("xs")}>{r.error}</span></div>
                  )}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <div className="flex items-center gap-3">
            <button onClick={() => setStep(1)} className={BTN.ghost}>Cancelar</button>
            <button onClick={confirm} disabled={busy || valid === 0} className={`${BTN.primary} px-6`}>Importar {valid} válidos</button>
          </div>
        </div>
      )}
      {step === 3 && result && (
        <div className="max-w-[480px] mx-auto text-center py-8">
          <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4"><CircleCheckBig className="w-8 h-8 text-success" /></div>
          <h1 className="mb-2">{result.created} funcionários importados com sucesso</h1>
          {result.errors.length > 0 && (
            <Card className="mt-6 text-left p-5">
              <h3 className="mb-3 text-destructive">{result.errors.length} registros com erro</h3>
              {result.errors.map((r, i) => (
                <div key={i} className="flex justify-between py-2 border-b border-border last:border-0" style={fs("sm")}>
                  <span>Linha {rows.indexOf(rows.find((x) => x.cpf === r.cpf && x.nome === r.nome)!) + 2} — {r.nome || "Sem nome"}</span>
                  <span className="text-destructive">{r.error}</span>
                </div>
              ))}
            </Card>
          )}
          <div className="flex items-center justify-center gap-3 mt-6">
            <button onClick={() => navigate("/company/employees")} className={`${BTN.primary} px-6`}>Ver funcionários</button>
            <button onClick={() => { setStep(1); setRows([]); }} className={BTN.ghost}>Importar outra planilha</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** E12 — Ficha do funcionário no Portal da Empresa. */
export function EmployeePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const state = useApi<EmployeeDetail>("company", `/api/company/employees/${id}`);
  return (
    <Loader state={state}>{(d) => (
      <>
        <EmployeeDetailView portal="company" data={d} onEdit={() => setEditing(true)} backTo="/company/employees"
          actions={d.employee.status !== "Desligado" && (
            <button onClick={() => navigate(`/company/schedule?employee=${d.employee.id}`)} className={BTN.primary}>
              <CalendarPlus className="w-4 h-4" strokeWidth={1.5} /> Agendar exame
            </button>
          )} />
        {editing && <EmployeeEditModal portal="company" employee={d.employee} onClose={() => setEditing(false)} onSaved={state.reload} />}
      </>
    )}</Loader>
  );
}
