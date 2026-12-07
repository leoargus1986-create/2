export interface Situacao {
  data: string;
  local: string;
  bairro: string;
  periodo: string;
  diaSemana: string;
  solicitante: string;
  demandas?: string;
  corretiva: boolean;
}

export interface EfetivoAgent {
  rank: number;
  nome: string;
  cargo: string;
  escala: string;
  periodo?: string;
  valor: number;
  foto?: string;
  categorias?: {
    "SERVIÇOS URBANOS": number;
    "SOCIOCULTURAL": number;
    "MOBILIDADE": number;
    "ESPAÇOS PÚBLICOS": number;
  };
  situacoes?: Situacao[];
}

export interface DashboardData {
  recordCount: number;
  solicitantes: Record<string, { count: number; pct: number }>;
  bairros: Array<{ pos: number; nome: string; valor: number }>;
  enderecos: Array<{ pos: number; local: string; valor: number; bairro?: string }>;
  efetivos: EfetivoAgent[];
  periodos: Record<string, { total: number; fixo: number; moto: number }>;
  diasSemana: Array<{ label: string; count: number }>;
  mensal: Array<{ label: string; count: number }>;
  preventivoVsCorretivo: { preventivo: number; corretivo: number };
  funcoesBreakdown?: Array<{ label: string; count: number; pct: number }>;
  perfilAcoes?: Array<{ label: string; count: number }>;
  availableFilters?: {
    bairros: string[];
    solicitantes: string[];
    diasSemana: string[];
    periodos: string[];
    modes: string[];
    caracters: string[];
    months: string[];
  };
  sourceMeta?: {
    webRecordsCount: number;
    sheetRecordsCount: number;
    detectedTabs?: string[];
    yearsCount?: Record<string, number>;
    sourceLabel?: string;
  };
}

export interface DemandaRecord {
  id_demanda: string;
  protocolo: string;
  ano_referencia: number;
  data: string; // DD/MM/YYYY
  hora: string; // HH:mm
  solicitante: string;
  bairro: string;
  endereco: string;
  complemento: string;
  local: string;
  descricao: string;
  efetivo: string;
  matricula: string;
  funcao: string;
  etapa: string;
  tipo_demanda: string;
  motociclista: boolean;
  periodo: string;
  dia_semana: string;
  mes: number;
  nome_mes: string;
  possiveis_duplicados: string;
  origem: "PLANILHA" | "WEB";
  criado_em: string;
  criado_por: string;
  atualizado_em: string;
  atualizado_por: string;
}

export interface LogradouroItem {
  local: string;
  endereco: string;
  complemento: string;
  bairro: string;
  frequencia: number;
}

export interface EfetivoDominioItem {
  nome: string;
  matricula: string;
  funcao: string;
  etapa: string;
}

export interface DemandaDominios {
  solicitantes: string[];
  bairros: string[];
  tiposDemanda: string[];
  funcoes: string[];
  etapas: string[];
  periodos: string[];
  efetivos: EfetivoDominioItem[];
  logradouros: LogradouroItem[];
  detectedTabs: string[];
}

export interface DemandaAuditEntry {
  id_auditoria: string;
  id_demanda: string;
  acao: "CRIACAO" | "EDICAO" | "SINCRONIZACAO_SHEETS";
  usuario: string;
  data_hora: string;
  resumo: string;
  campos_alterados?: string[];
}

export interface DuplicateGroup {
  chave: string;
  data: string;
  local: string;
  solicitante: string;
  descricao: string;
  quantidade: number;
  ids: string[];
}

export interface AuditoriaResponse {
  resumo: {
    totalRegistros: number;
    registrosPlanilha: number;
    registrosWeb: number;
    gruposDuplicados: number;
    linhasDuplicadas: number;
    registrosSemBairro: number;
    registrosSemEfetivo: number;
    registrosSemHora: number;
  };
  duplicidades: DuplicateGroup[];
  bairrosContagem: Array<{ bairro: string; total: number; preventivas: number; corretivas: number; planejadas: number }>;
  historicoAlteracoes: DemandaAuditEntry[];
}
