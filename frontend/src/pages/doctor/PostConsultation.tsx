/** Pós-consulta: o médico registra o resultado e emite/assina o ASO. */
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Download, Eye, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { SignAso } from "../../components/SignAso";
import { BTN, Card, fs, Loader, Modal, R, RC, TEXTAREA } from "../../components/ui";
import { api, downloadUrl } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import { EXAM_LABEL, type ConsultDetail } from "./Dashboard";

const OPTIONS = [
  { id: "apto", label: "Apto", icon: Check, border: "border-success", bg: "bg-success/10", color: "text-success", api: "Apto" },
  { id: "inapto", label: "Inapto", icon: X, border: "border-destructive", bg: "bg-destructive/10", color: "text-destructive", api: "Inapto" },
  { id: "restricoes", label: "Apto com Restrições", icon: AlertTriangle, border: "border-warning", bg: "bg-warning/10", color: "text-warning", api: "Apto c/ Restrições" },
];

export function PostConsultation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const state = useApi<ConsultDetail>("doctor", `/api/doctor/consultations/${id}`);
  const [result, setResult] = useState<string | null>(null);
  const [restricoes, setRestricoes] = useState("");
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asoId, setAsoId] = useState<number | null>(null);
  const [signed, setSigned] = useState(false);

  useEffect(() => {
    const c = state.data?.consultation;
    if (!c) return;
    const opt = OPTIONS.find((o) => o.api === c.resultado);
    if (opt) { setResult(opt.id); setRestricoes(c.restricoes); setSaved(true); }
    if (c.aso_id) setAsoId(c.aso_id);
    setSigned(Boolean(c.aso_signed));
  }, [state.data]);

  const saveResult = async () => {
    setBusy(true);
    try {
      await api("doctor").post(`/api/doctor/consultations/${id}/result`, { resultado: result, restricoes });
      setSaved(true);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const issue = async () => {
    setBusy(true);
    try {
      const r = await api("doctor").post<{ aso_id: number }>(`/api/doctor/consultations/${id}/aso`);
      setAsoId(r.aso_id);
      setPreview(false);
      toast("ASO emitido e disponibilizado à empresa e ao funcionário");
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <Loader state={state}>{(d) => {
      const c = d.consultation;
      const opt = OPTIONS.find((o) => o.id === result);
      const coord = d.coordinator ? `${d.coordinator.name} · ${d.coordinator.crm}` : `${c.medico} · ${c.crm}`;
      if (asoId) {
        return (
          <div className="max-w-[480px] mx-auto text-center py-16">
            <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4"><Check className="w-8 h-8 text-success" /></div>
            <h1 className="mb-2">ASO emitido!</h1>
            <p className="text-text-secondary mb-6" style={fs("base")}>O ASO está disponível no portal da empresa e na Área do Funcionário.</p>
            <div className="mb-6"><SignAso asoId={asoId} signed={signed} onSigned={() => setSigned(true)} /></div>
            <div className="flex items-center justify-center gap-3">
              <a href={downloadUrl(`/api/asos/${asoId}/pdf`, "doctor")} className={BTN.outline}><Download className="w-4 h-4" /> Baixar PDF</a>
              <button onClick={() => navigate("/doctor/dashboard")} className={BTN.primary}>Voltar à agenda</button>
            </div>
          </div>
        );
      }
      return (
        <div className="max-w-[720px] mx-auto">
          <div className="text-center mb-8">
            <div className="w-14 h-14 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-3"><Check className="w-7 h-7 text-success" /></div>
            <h1 style={fs("display", "bold")}>Consulta Finalizada</h1>
            <p className="text-text-secondary" style={fs("sm")}>Duração: {c.duracao} · {c.func} · {c.empresa}</p>
          </div>
          <Card className="p-6 mb-6">
            <h3 className="mb-4">Resultado</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              {OPTIONS.map((o) => (
                <button key={o.id} onClick={() => { setResult(o.id); setSaved(false); }}
                  className={`p-5 border-2 text-center transition-all ${RC} ${result === o.id ? `${o.border} ${o.bg}` : "border-border hover:border-border-hover"}`}>
                  <div className={`w-10 h-10 rounded-full mx-auto mb-2 flex items-center justify-center ${result === o.id ? o.bg : "bg-muted"}`}>
                    <o.icon className={`w-5 h-5 ${result === o.id ? o.color : "text-text-muted"}`} strokeWidth={1.5} />
                  </div>
                  <p style={fs("sm", "semibold")}>{o.label}</p>
                </button>
              ))}
            </div>
            {(result === "inapto" || result === "restricoes") && (
              <div className="space-y-3">
                <div>
                  <label className="block mb-1 text-secondary-foreground">Restrições *</label>
                  <textarea value={restricoes} onChange={(e) => { setRestricoes(e.target.value); setSaved(false); }} className={`${TEXTAREA} h-24`} placeholder="Descreva as restrições..." />
                </div>
                {result === "inapto" && (
                  <div className={`p-3 bg-warning/10 border border-warning/20 flex items-start gap-2 ${R}`}>
                    <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
                    <p className="text-warning" style={fs("sm")}>Resultado INAPTO: a empresa será notificada e o caso requer atenção especial do RH.</p>
                  </div>
                )}
              </div>
            )}
            {result && !saved && <button onClick={saveResult} disabled={busy} className={`${BTN.primary} mt-4 px-6`}>Salvar Resultado</button>}
          </Card>

          {saved && opt && (
            <Card className="p-6">
              <h3 className="mb-4">Emitir ASO</h3>
              <div className="space-y-1 mb-6">
                {[{ l: "Funcionário", v: `${c.func} · CPF: ${c.cpf}` }, { l: "Empresa", v: `${c.empresa_razao} · CNPJ: ${c.empresa_cnpj}` },
                  { l: "Médico Examinador", v: `${c.medico} · ${c.crm}` }, { l: "Coordenador PCMSO", v: coord },
                  { l: "Tipo de Exame", v: EXAM_LABEL[c.tipo] ?? c.tipo }, { l: "Resultado", v: opt.label }].map((r) => (
                  <div key={r.l} className="flex justify-between gap-4 py-2 border-b border-border"><span className="text-text-secondary" style={fs("sm")}>{r.l}</span><span className="text-right" style={fs("sm", "medium")}>{r.v}</span></div>
                ))}
                {restricoes && <div className="pt-2"><p className="text-text-secondary" style={fs("sm")}>Restrições</p><p style={fs("sm")}>{restricoes}</p></div>}
              </div>
              <div className={`bg-table-header-bg p-4 mb-4 ${R}`}>
                <p className="text-text-secondary mb-2" style={fs("xs", "semibold")}>EXAMES COMPLEMENTARES</p>
                {d.exams.length === 0 ? <p className="text-text-muted" style={fs("sm")}>Nenhum</p> : (
                  <table className="w-full">
                    <thead><tr>{["Exame", "Data", "Resultado", "Validade"].map((h) => <th key={h} className="text-left pb-1 text-table-header-text" style={fs("xs", "normal")}>{h}</th>)}</tr></thead>
                    <tbody>{d.exams.map((x) => <tr key={x.name} style={fs("sm")}><td>{x.name}</td><td>{x.date}</td><td>{x.result}</td><td>{x.valid}</td></tr>)}</tbody>
                  </table>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setPreview(true)} className={BTN.secondary}><Eye className="w-4 h-4" strokeWidth={1.5} /> Gerar Preview</button>
                <button onClick={issue} disabled={busy} className={`${BTN.primary} px-6`}>Emitir ASO</button>
              </div>
            </Card>
          )}

          {preview && opt && (
            <Modal title="Preview do ASO" onClose={() => setPreview(false)} width={600}
              footer={<><button onClick={() => setPreview(false)} className={BTN.ghost}>Fechar</button><button onClick={issue} disabled={busy} className={BTN.primary}>Emitir ASO</button></>}>
              <div className={`border border-border p-8 bg-card ${RC}`}>
                <div className="text-center mb-6"><h3>ATESTADO DE SAÚDE OCUPACIONAL</h3><p className="text-text-muted" style={fs("xs")}>Conforme NR-7 do MTE</p></div>
                <div className="space-y-2" style={fs("sm")}>
                  <p><strong>Funcionário:</strong> {c.func}</p><p><strong>CPF:</strong> {c.cpf}</p><p><strong>Empresa:</strong> {c.empresa_razao}</p>
                  <p><strong>Tipo de Exame:</strong> {EXAM_LABEL[c.tipo] ?? c.tipo}</p><p><strong>Resultado:</strong> {opt.label.toUpperCase()}</p>
                  {restricoes && <p><strong>Restrições:</strong> {restricoes}</p>}
                  <p><strong>Médico examinador:</strong> {c.medico} — {c.crm}</p>
                </div>
              </div>
              <p className="text-text-muted text-center mt-4" style={fs("xs")}>Depois de emitir, você poderá assinar digitalmente com seu certificado A1.</p>
            </Modal>
          )}
        </div>
      );
    }}</Loader>
  );
}
