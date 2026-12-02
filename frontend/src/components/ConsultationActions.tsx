/**
 * Portal da Empresa: remarcar e cancelar uma consulta agendada, e o aviso de
 * como o funcionário foi notificado (e-mail / SMS) depois de agendar ou remarcar.
 */
import { useState } from "react";
import { CalendarX2, Copy } from "lucide-react";
import { api } from "../lib/api";
import { useApi, useToast } from "../lib/hooks";
import type { Consultation, ScheduleResult } from "../lib/types";
import { BTN, Field, fs, INPUT, Modal, R, TEXTAREA } from "./ui";

/** Escolha dos canais de aviso ao funcionário. */
export function NotifyChoice({ value, onChange }: { value: { email: boolean; sms: boolean }; onChange: (v: { email: boolean; sms: boolean }) => void }) {
  const box = (k: "email" | "sms", label: string) => (
    <label className="flex items-center gap-2 cursor-pointer" style={fs("sm", "normal")}>
      <input type="checkbox" checked={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.checked })} className="w-4 h-4 accent-primary" />{label}
    </label>
  );
  return <div className="space-y-2">{box("email", "Enviar o link por e-mail")}{box("sms", "Enviar o link por SMS (celular do cadastro)")}</div>;
}

/** Resultado do envio do link + botão de copiar (para mandar manualmente se algo falhou). */
export function SendNotice({ result }: { result: ScheduleResult }) {
  const toast = useToast();
  const link = `${location.origin}/consultation/${result.token}`;
  const sent = [result.email_sent && "e-mail", result.sms_sent && "SMS"].filter(Boolean).join(" e ");
  const errors = [result.email_error, result.sms_error].filter(Boolean) as string[];
  return (
    <div className="text-left">
      {sent && <p className="text-text-secondary mb-3" style={fs("base")}>O link da teleconsulta foi enviado ao funcionário por {sent}.</p>}
      {(errors.length > 0 || !sent) && (
        <div className={`mb-4 p-3 bg-warning/10 border border-warning/30 ${R}`} style={fs("sm")}>
          {errors.map((e) => <p key={e}>{e}.</p>)}
          {!sent && <p>Nenhum aviso foi enviado. Copie o link abaixo e envie ao funcionário.</p>}
        </div>
      )}
      <div className={`p-3 bg-surface-hover flex items-center gap-2 ${R}`}>
        <span className="flex-1 truncate text-text-secondary" style={fs("xs")}>{link}</span>
        <button onClick={() => { navigator.clipboard.writeText(link); toast("Link copiado"); }} className="text-primary" title="Copiar link"><Copy className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

type Doctor = { id: number; name: string; crm: string; coord: boolean };

export function RescheduleModal({ consultation, onClose, onDone }: { consultation: Consultation; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [doctorId, setDoctorId] = useState(consultation.doctor_id);
  const [day, setDay] = useState(consultation.scheduled_at.slice(0, 10));
  const [time, setTime] = useState<string | null>(null);
  const [notify, setNotify] = useState({ email: true, sms: false });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScheduleResult | null>(null);
  const doctors = useApi<Doctor[]>("company", "/api/company/doctors");
  const slots = useApi<{ label: string; slots: { time: string; available: boolean }[] }>("company", `/api/company/slots?doctor_id=${doctorId}&day=${day}`);

  const save = async () => {
    setBusy(true);
    try {
      setResult(await api("company").post<ScheduleResult>(`/api/company/consultations/${consultation.id}/reschedule`, {
        doctor_id: doctorId, date: day, time, notify_email: notify.email, notify_sms: notify.sms,
      }));
      onDone();
    } catch (e) { toast((e as Error).message, "error"); slots.reload(); } finally { setBusy(false); }
  };

  if (result) {
    return (
      <Modal title="Consulta remarcada" subtitle={`${result.func} · ${result.data}`} onClose={onClose} width={520}
        footer={<button onClick={onClose} className={BTN.primary}>Concluir</button>}>
        <p className="text-text-secondary mb-3" style={fs("sm")}>O link anterior deixou de funcionar. Este é o novo link:</p>
        <SendNotice result={result} />
      </Modal>
    );
  }

  return (
    <Modal title="Remarcar consulta" subtitle={`${consultation.func} · ${consultation.tipo} · hoje marcada para ${consultation.data}`} onClose={onClose} width={560}
      footer={<><button onClick={onClose} className={BTN.ghost}>Voltar</button>
        <button onClick={save} disabled={busy || !time} className={BTN.primary}>Remarcar</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Médico">
            <select value={doctorId} onChange={(e) => { setDoctorId(Number(e.target.value)); setTime(null); }} className={INPUT}>
              {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.crm}</option>)}
            </select>
          </Field>
          <Field label="Data">
            <input type="date" value={day} min={new Date().toLocaleDateString("sv-SE")} onChange={(e) => { setDay(e.target.value); setTime(null); }} className={INPUT} />
          </Field>
        </div>
        <div>
          <p className="text-text-secondary mb-2" style={fs("sm")}>{slots.data?.label ?? "Horários"}</p>
          {slots.data?.slots.length === 0 && <p className="text-text-muted" style={fs("sm")}>Médico sem atendimento neste dia.</p>}
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {slots.data?.slots.map((s) => (
              <button key={s.time} disabled={!s.available} onClick={() => setTime(s.time)} style={fs("sm", "medium")}
                className={`h-9 transition-colors ${R} ${time === s.time ? "bg-primary text-primary-foreground" : !s.available ? "bg-muted text-text-muted line-through" : "border border-primary text-primary hover:bg-primary-subtle/30"}`}>
                {s.time}
              </button>
            ))}
          </div>
        </div>
        <NotifyChoice value={notify} onChange={setNotify} />
        <p className="text-text-muted" style={fs("xs")}>A consulta atual fica no histórico como "Cancelada" e o funcionário recebe um link novo.</p>
      </div>
    </Modal>
  );
}

export function CancelModal({ consultation, onClose, onDone }: { consultation: Consultation; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    try {
      await api("company").post(`/api/company/consultations/${consultation.id}/cancel`, { reason: reason.trim() || null });
      toast("Consulta cancelada. O funcionário e o médico foram avisados.");
      onDone();
      onClose();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <Modal title="Cancelar consulta" onClose={onClose} width={460}
      footer={<><button onClick={onClose} className={BTN.ghost}>Voltar</button>
        <button onClick={cancel} disabled={busy} className={BTN.danger}>Cancelar consulta</button></>}>
      <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 bg-destructive/10 text-destructive"><CalendarX2 className="w-6 h-6" strokeWidth={1.5} /></div>
      <p className="text-center text-text-secondary mb-4" style={fs("sm")}>
        Cancelar o exame <strong className="text-foreground">{consultation.tipo}</strong> de <strong className="text-foreground">{consultation.func}</strong> em {consultation.data}?
      </p>
      <Field label="Motivo (opcional, vai no aviso ao funcionário)">
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={`${TEXTAREA} h-20`} placeholder="Ex: Funcionário em férias" />
      </Field>
      <p className="text-text-muted mt-2" style={fs("xs")}>O link do funcionário deixa de funcionar e o horário do médico fica livre.</p>
    </Modal>
  );
}
