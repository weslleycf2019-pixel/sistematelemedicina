/** Formatos dos dados devolvidos pela API (espelham os serializers do back-end). */
export type Risk = { id: number; name: string; tipo?: string; type: string };

export type Employee = {
  id: number; name: string; cpf: string; rg: string; nascimento: string; nascimento_iso: string; idade: string; matricula?: string;
  sexo: string; email: string; telefone: string; admissao: string; admissao_iso: string; status: string;
  company_id: number; empresa: string; empresa_razao: string; dept: string; dept_id: number | null; cargo: string;
  position_id: number | null; ultimo: string; ultimo_data: string; periodico: string; periodico_variant: string;
  proximo: string; riscos: Risk[]; exames: number; asos: number;
};

export type Consultation = {
  id: number; code: string; employee_id: number; func: string; cpf: string; dept: string; cargo: string; idade: string;
  sexo: string; company_id: number; empresa: string; empresa_razao: string; empresa_cnpj: string; doctor_id: number;
  medico: string; crm: string; tipo: string; data: string; scheduled_at: string; hora: string; duracao: string;
  status: string; resultado: string; restricoes: string; obs: string; aso: boolean; aso_id: number | null; live: boolean;
  aso_signed?: boolean;
  riscos: Risk[]; token?: string; record?: Record<string, string>;
};

export type Company = {
  id: number; name: string; razao: string; fantasia: string; cnpj: string; cnae: string; risco: number; endereco: string;
  cidade: string; estado: string; telefone: string; email: string; status: string; funcionarios: number; medicos: number; desde: string;
};

export type Doctor = {
  id: number; name: string; crm: string; crm_numero: string; uf: string; esp: string; email: string; telefone: string;
  cidade: string; bio: string; status: string; empresas: number; consultas: number; desde: string; empresaList: string[];
  horarios: string; agenda: { days: number[]; start: string; end: string; uniform: boolean }; certificacoes: { name: string; issuer: string; expiry: string }[];
  user_id: number; certificado: { subject: string; valid_until: string } | null;
};

export type EmployeeDetail = {
  employee: Employee;
  history: { id: number; date: string; type: string; result: string; doctor: string; duration: string; aso: boolean; aso_id: number | null; restrictions: string | null }[];
  exams: Exam[];
  esocial: EsocialProfile;
};

/** Dados do funcionário usados nos eventos S-2210, S-2220 e S-2240. */
export type EsocialProfile = {
  situacao: string; situacao_variant: string; pendencias: string[]; matricula: string; categoria: string; cbo: string;
  s2220_transmitidos: number; s2220_pendentes: number;
};

/** CAT — Comunicação de Acidente de Trabalho (S-2210). Campos extras só no detalhe. */
export type Cat = {
  id: number; code: string; employee_id: number; func: string; cpf: string; cargo: string; empresa: string; company_id: number;
  tipo_cat: string; tipo_acidente: string; data: string; data_iso: string; parte_corpo: string; afastamento: boolean; obito: boolean;
  prazo: string; status: string; status_variant: string; esocial_sent: boolean; esocial_receipt: string; esocial_sent_at: string;
  registrada_por: string; registrada_em: string;
  horas_trabalhadas?: string; local?: string; lateralidade?: string; agente_causador?: string; descricao?: string;
  registro_policial?: boolean; atendimento_em?: string; medico_nome?: string; medico_crm?: string; cid?: string; diagnostico?: string;
};

export type SstDoc = {
  id: number; company_id: number; empresa: string; tipo: string; name: string; size: string; valid_until: string; valid_until_iso: string;
  notes: string; status: string; status_variant: string; uploaded_by: string; uploaded_at: string;
};

export type Invoice = {
  id: number; company_id: number; empresa: string; razao: string; cnpj: string; competencia: string; competencia_label: string;
  exames: number; valor: string; valor_centavos: number; vencimento: string; vencimento_iso: string; status: string;
  status_variant: string; status_raw: string; paga_em: string; paga_em_iso: string; numero_nf: string; nf_emitida_em: string;
  nf_emitida_em_iso: string; nf_file: string;
};

/** Exame complementar (audiometria, hemograma...). performed_at/valid_until em AAAA-MM-DD para os formulários. */
export type Exam = {
  id: number; name: string; date: string; result: string; valid: string; ok: boolean;
  performed_at: string; valid_until: string; result_raw: string;
};

/** Resposta do agendamento/remarcação: a consulta + como o funcionário foi avisado. */
export type ScheduleResult = Consultation & {
  email_sent?: boolean; email_error?: string | null; sms_sent?: boolean; sms_error?: string | null;
};

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
