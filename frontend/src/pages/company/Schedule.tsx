/** Assistente "Agendar Exame": funcionário → tipo de exame → médico e horário → confirmação. */
import { useMemo, useState } from "react";
import { ArrowRightLeft, CalendarClock, Check, ClipboardPlus, RotateCcw, Search, UserMinus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { NotifyChoice, SendNotice } from "../../components/ConsultationActions";
import { Avatar, Badge, BTN, Breadcrumb, Card, fs, INPUT, R, RC } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Employee, ScheduleResult } from "../../lib/types";

const STEPS = ["Selecionar Funcionário", "Tipo de Exame", "Médico e Horário", "Confirmação"];
const EXAMS = [
  { id: "admissional", label: "Admissional", desc: "Antes do início das atividades", icon: ClipboardPlus },
  { id: "periodico", label: "Periódico", desc: "Exame de rotina periódico", icon: CalendarClock },
  { id: "retorno", label: "Retorno ao Trabalho", desc: "Após afastamento ≥ 30 dias", icon: RotateCcw },
  { id: "mudanca", label: "Mudança de Função", desc: "Antes da mudança de cargo", icon: ArrowRightLeft },
  { id: "demissional", label: "Demissional", desc: "Até 10 dias após desligamento", icon: UserMinus },
];

function nextBusinessDay() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("sv-SE"); // AAAA-MM-DD no fuso local
}

export function Schedule() {
  const navigate = useNavigate();
  const toast = useToast();
  const preset = new URLSearchParams(location.search).get("employee");
  const [step, setStep] = useState(0);
  const [employeeId, setEmployeeId] = useState<number | null>(preset ? Number(preset) : null);
  const [exam, setExam] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<number | null>(null);
  const [day, setDay] = useState(nextBusinessDay());
  const [time, setTime] = useState<string | null>(null);
  const [notify, setNotify] = useState({ email: true, sms: false });
  const [q, setQ] = useState("");
  const [done, setDone] = useState<ScheduleResult | null>(null);
  const [busy, setBusy] = useState(false);

  const employees = useApi<Employee[]>("company", "/api/company/employees");
  const doctors = useApi<{ id: number; name: string; crm: string; coord: boolean }[]>("company", "/api/company/doctors");
  const slots = useApi<{ label: string; slots: { time: string; available: boolean }[] }>("company", doctorId ? `/api/company/slots?doctor_id=${doctorId}&day=${day}` : null);

  const activeEmployees = useMemo(() => (employees.data ?? []).filter((e) => e.status !== "Desligado"), [employees.data]);
  const emp = activeEmployees.find((e) => e.id === employeeId) ?? (employees.data ?? []).find((e) => e.id === employeeId);
  const doc = doctors.data?.find((d) => d.id === doctorId);
  const ex = EXAMS.find((e) => e.id === exam);
  const choice = (active: boolean) => `w-full p-4 border text-left flex items-center gap-4 transition-all ${RC} ${active ? "border-primary bg-primary-subtle/20" : "border-border bg-card hover:border-border-hover"}`;

  const confirm = async () => {
    setBusy(true);
    try {
      setDone(await api("company").post<ScheduleResult>("/api/company/schedule", {
        employee_id: employeeId, tipo: exam, doctor_id: doctorId, date: day, time, notify_email: notify.email, notify_sms: notify.sms,
      }));
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const reset = () => { setDone(null); setStep(0); setEmployeeId(null); setExam(null); setDoctorId(null); setTime(null); };

  if (done) {
    return (
      <div className="max-w-[480px] mx-auto text-center py-16">
        <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4"><Check className="w-8 h-8 text-success" /></div>
        <h1 className="mb-4">Exame agendado!</h1>
        <div className="mb-6"><SendNotice result={done} /></div>
        <div className="flex items-center justify-center gap-3">
          <button onClick={reset} className={BTN.outline}>Agendar outro exame</button>
          <button onClick={() => navigate("/company/consultations")} className={BTN.ghost}>Ver consultas</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Breadcrumb items={[{ label: "Consultas", to: "/company/consultations" }, { label: "Agendar Exame" }]} />
      <div className="flex items-start mb-8 max-w-[600px] mx-auto">
        {STEPS.map((s, i) => (
          <div key={s} className="contents">
            <div className="flex flex-col items-center w-24">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center ${i <= step ? "bg-primary text-primary-foreground" : "bg-muted text-text-muted"}`} style={fs("sm", "semibold")}>{i + 1}</div>
              <span className={`mt-1 text-center ${i <= step ? "text-primary" : "text-text-muted"}`} style={fs("xs", "medium")}>{s}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`flex-1 h-0.5 mt-4 ${i < step ? "bg-primary" : "bg-border"}`} />}
          </div>
        ))}
      </div>

      {step === 0 && (
        <div className="max-w-[640px] mx-auto">
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" strokeWidth={1.5} />
            <input value={q} onChange={(e) => setQ(e.target.value)} className={`${INPUT} !h-12 pl-11`} style={fs("base")} placeholder="Buscar por nome ou CPF..." />
          </div>
          <div className="space-y-3 max-h-[480px] overflow-y-auto">
            {activeEmployees.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()) || e.cpf.includes(q)).map((e) => (
              <button key={e.id} onClick={() => setEmployeeId(e.id)} className={choice(employeeId === e.id)}>
                <Avatar name={e.name} size="w-10 h-10" />
                <div className="flex-1">
                  <p style={fs("sm", "medium")}>{e.name}</p>
                  <p className="text-text-secondary" style={fs("xs", "normal")}>{e.cpf} · {e.cargo} · {e.dept}</p>
                  <p className="text-text-muted" style={fs("xs", "normal")}>Último exame: {e.ultimo}</p>
                </div>
                {employeeId === e.id && <Check className="w-5 h-5 text-primary" />}
              </button>
            ))}
          </div>
          <div className="flex justify-end mt-6"><button disabled={!employeeId} onClick={() => setStep(1)} className={`${BTN.primary} px-6`}>Próximo</button></div>
        </div>
      )}

      {step === 1 && (
        <div className="max-w-[640px] mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            {EXAMS.map((e) => (
              <button key={e.id} onClick={() => setExam(e.id)} className={`p-5 border text-left flex items-start gap-3 transition-all ${RC} ${exam === e.id ? "border-primary bg-primary-subtle/20" : "border-border bg-card hover:border-border-hover"}`}>
                <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${exam === e.id ? "bg-primary text-primary-foreground" : "bg-primary-subtle text-primary"}`}><e.icon className="w-5 h-5" strokeWidth={1.5} /></div>
                <div><p style={fs("sm", "semibold")}>{e.label}</p><p className="text-text-secondary" style={fs("xs", "normal")}>{e.desc}</p></div>
              </button>
            ))}
          </div>
          <div className="flex justify-between mt-6">
            <button onClick={() => setStep(0)} className={BTN.ghost}>Voltar</button>
            <button disabled={!exam} onClick={() => setStep(2)} className={`${BTN.primary} px-6`}>Próximo</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="max-w-[800px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h3 className="mb-3">Selecionar Médico</h3>
            <div className="space-y-3">
              {doctors.data?.length === 0 && <p className="text-text-muted" style={fs("sm")}>Nenhum médico vinculado à empresa.</p>}
              {doctors.data?.map((d) => (
                <button key={d.id} onClick={() => { setDoctorId(d.id); setTime(null); }} className={choice(doctorId === d.id)}>
                  <Avatar name={d.name} size="w-10 h-10" solid />
                  <div className="flex-1"><p style={fs("sm", "medium")}>{d.name}</p><p className="text-text-secondary" style={fs("xs", "normal")}>{d.crm}</p></div>
                  {d.coord && <Badge variant="primary">Coordenador PCMSO</Badge>}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-3">Horário</h3>
            <input type="date" value={day} min={new Date().toLocaleDateString("sv-SE")} onChange={(e) => { setDay(e.target.value); setTime(null); }} className={`${INPUT} mb-3`} />
            {!doctorId ? <p className="text-text-muted" style={fs("sm")}>Selecione um médico para ver os horários.</p> : (
              <>
                <p className="text-text-secondary mb-3" style={fs("sm")}>{slots.data?.label}</p>
                {slots.data?.slots.length === 0 && <p className="text-text-muted" style={fs("sm")}>Médico sem atendimento neste dia.</p>}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {slots.data?.slots.map((s) => (
                    <button key={s.time} disabled={!s.available} onClick={() => setTime(s.time)} style={fs("sm", "medium")}
                      className={`h-10 transition-colors ${R} ${time === s.time ? "bg-primary text-primary-foreground" : !s.available ? "bg-muted text-text-muted line-through" : "border border-primary text-primary hover:bg-primary-subtle/30"}`}>
                      {s.time}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="md:col-span-2 flex justify-between mt-4">
            <button onClick={() => setStep(1)} className={BTN.ghost}>Voltar</button>
            <button disabled={!doctorId || !time} onClick={() => setStep(3)} className={`${BTN.primary} px-6`}>Próximo</button>
          </div>
        </div>
      )}

      {step === 3 && emp && (
        <div className="max-w-[480px] mx-auto">
          <Card className="p-6">
            <h3 className="mb-4">Resumo do Agendamento</h3>
            {[{ l: "Funcionário", v: `${emp.name} · ${emp.cpf}` }, { l: "Cargo", v: emp.cargo }, { l: "Tipo de Exame", v: ex?.label },
              { l: "Médico", v: `${doc?.name} · ${doc?.crm}` }, { l: "Data/Hora", v: `${new Date(day + "T00:00").toLocaleDateString("pt-BR")} · ${time}` }].map((r) => (
              <div key={r.l} className="flex justify-between gap-4 py-2 border-b border-border last:border-0"><span className="text-text-secondary" style={fs("sm")}>{r.l}</span><span className="text-right" style={fs("sm", "medium")}>{r.v}</span></div>
            ))}
            <div className="mt-4">
              <NotifyChoice value={notify} onChange={setNotify} />
              {notify.sms && !emp.telefone && <p className="text-warning mt-2" style={fs("xs")}>Este funcionário não tem telefone cadastrado.</p>}
            </div>
          </Card>
          <div className="flex justify-between mt-6">
            <button onClick={() => setStep(2)} className={BTN.ghost}>Voltar</button>
            <button onClick={confirm} disabled={busy} className={`${BTN.primary} px-6`}>Confirmar Agendamento</button>
          </div>
        </div>
      )}
    </div>
  );
}
