import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json({ limit: "25mb" }));

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const SHEETS_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vSncLt5jGyFnv8AFXn08fMzmlUJv89SykRA0kI__zAiJPor5kzOaMAOQYpBKR7ONBFnZuJSs7atn0AU/pub?output=csv";
const EFETIVO_FIXO_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vR0beFtf_BfmH6NytmANk_NensTAYZyeoa9EQIxKyal6uAOEzr50CyjDfdZwUW6NybjnG37PPwVNJHc/pub?gid=1613011165&single=true&output=csv";

// Persistent local hybrid store (Cenário A - Híbrido Seguro)
const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "demandas_store.json");
const IMPORTED_CSV_FILE = path.join(DATA_DIR, "imported_sheet.csv");
const IMPORTED_META_FILE = path.join(DATA_DIR, "imported_sheet_meta.json");

interface DemandaRecord {
  id_demanda: string;
  protocolo: string;
  ano_referencia: number;
  data: string;
  hora: string;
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

interface DemandaAuditEntry {
  id_auditoria: string;
  id_demanda: string;
  acao: "CRIACAO" | "EDICAO" | "SINCRONIZACAO_SHEETS";
  usuario: string;
  data_hora: string;
  resumo: string;
  campos_alterados?: string[];
}

interface HybridStore {
  nextSequence: number;
  webRecords: DemandaRecord[];
  editedSheetRecords: Record<string, Partial<DemandaRecord>>;
  historicoAlteracoes: DemandaAuditEntry[];
}

function loadStore(): HybridStore {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return {
        nextSequence: parsed.nextSequence || 1,
        webRecords: Array.isArray(parsed.webRecords) ? parsed.webRecords : [],
        editedSheetRecords: parsed.editedSheetRecords || {},
        historicoAlteracoes: Array.isArray(parsed.historicoAlteracoes) ? parsed.historicoAlteracoes : []
      };
    }
  } catch (err) {
    console.warn("Aviso ao ler store local de demandas:", err);
  }
  return {
    nextSequence: 1,
    webRecords: [],
    editedSheetRecords: {},
    historicoAlteracoes: []
  };
}

function saveStore(store: HybridStore) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.error("Erro ao persistir store local de demandas:", err);
  }
}

// Lazy-loaded Gemini SDK setup
let aiInstance: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiInstance) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error(
        "A chave de API do Gemini não está configurada. Por favor, adicione GEMINI_API_KEY no painel de Secrets."
      );
    }
    aiInstance = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return aiInstance;
}

// In-memory data store for CTTU dataset
interface DashboardData {
  recordCount: number;
  solicitantes: Record<string, { count: number; pct: number }>;
  bairros: Array<{ pos: number; nome: string; valor: number }>;
  enderecos: Array<{ pos: number; local: string; valor: number; bairro?: string }>;
  efetivos: Array<{
    rank: number;
    nome: string;
    cargo: string;
    escala: string;
    periodo?: string;
    valor: number;
    foto?: string;
  }>;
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

let cachedRows: string[][] | null = null;
let lastFetchTime = 0;

// Helpers for date and Portuguese calendar calculation
const MESES_NOMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro"
];

const DIAS_SEMANA_COMPLETOS = [
  "Domingo",
  "Segunda-Feira",
  "Terça-Feira",
  "Quarta-Feira",
  "Quinta-Feira",
  "Sexta-Feira",
  "Sábado"
];

function parseRowDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const cleaned = dateStr.trim();
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/");
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
        return new Date(year, month, day);
      }
    }
  }
  if (cleaned.includes("-")) {
    const parts = cleaned.split("-");
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
          return new Date(year, month, day);
        }
      } else {
        const day = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const year = parseInt(parts[2], 10);
        if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
          return new Date(year, month, day);
        }
      }
    }
  }
  const fallback = new Date(cleaned);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function formatDateBR(dateObj: Date): string {
  const d = String(dateObj.getDate()).padStart(2, "0");
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const y = dateObj.getFullYear();
  return `${d}/${m}/${y}`;
}

function derivePeriodoFromHora(hora: string, fallback = "MANHÃ"): string {
  if (!hora) return fallback;
  const match = hora.trim().match(/^(\d{1,2})/);
  if (!match) return fallback;
  const hour = parseInt(match[1], 10);
  if (isNaN(hour)) return fallback;
  if (hour >= 5 && hour < 12) return "MANHÃ";
  if (hour >= 12 && hour < 18) return "TARDE";
  return "NOITE";
}

function computeDateMetadata(dateInput: string, horaInput?: string, explicitPeriodo?: string) {
  const parsed = parseRowDate(dateInput) || new Date();
  const ano = parsed.getFullYear();
  const mes = parsed.getMonth() + 1;
  const nome_mes = MESES_NOMES[parsed.getMonth()] || "Janeiro";
  const dia_semana = DIAS_SEMANA_COMPLETOS[parsed.getDay()] || "Segunda-Feira";
  const periodo =
    explicitPeriodo && explicitPeriodo.trim()
      ? explicitPeriodo.trim().toUpperCase()
      : derivePeriodoFromHora(horaInput || "");
  return {
    data: formatDateBR(parsed),
    ano_referencia: ano,
    mes,
    nome_mes,
    dia_semana,
    periodo
  };
}

function isRowWithinRange(
  dateStr: string,
  startDateStr: string | undefined,
  endDateStr: string | undefined
): boolean {
  if (!startDateStr && !endDateStr) return true;
  const rowDate = parseRowDate(dateStr);
  if (!rowDate) return false;
  if (startDateStr) {
    const start = new Date(startDateStr);
    if (!isNaN(start.getTime()) && rowDate < start) return false;
  }
  if (endDateStr) {
    const end = new Date(endDateStr);
    if (!isNaN(end.getTime())) {
      end.setHours(23, 59, 59, 999);
      if (rowDate > end) return false;
    }
  }
  return true;
}

function normalizeTextKey(val: string): string {
  return (val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

function buildDuplicateKey(data: string, local: string, descricao: string, solicitante: string): string {
  const d = normalizeTextKey(data);
  const l = normalizeTextKey(local);
  const desc = normalizeTextKey(descricao);
  const s = normalizeTextKey(solicitante);
  return `${d}|${l}|${desc}|${s}`;
}

function generateMockRows(): string[][] {
  const headers = [
    "DATA",
    "HORA",
    "SOLICITANTE",
    "BAIRRO",
    "ENDEREÇO",
    "COMPLEMENTO",
    "DESCRIÇÃO",
    "EFETIVO",
    "FUNÇÃO",
    "ETAPA",
    "DEMANDAS",
    "MATRICULA",
    "LOCAL",
    "MOTOCICLISTA",
    "PERIODO",
    "DIA_SEMANA",
    "CORRETIVAS",
    "MES",
    "NOME_MES"
  ];
  const rows: string[][] = [headers];

  const solicitantes = [
    { type: "SERVIÇOS URBANOS", weight: 33.72 },
    { type: "CULTURA E LAZER", weight: 30.73 },
    { type: "MOBILIDADE", weight: 29.85 },
    { type: "ESPAÇOS PÚBLICOS", weight: 5.7 }
  ];

  const bairrosList = [
    { nome: "RECIFE", weight: 990 },
    { nome: "COHAB", weight: 772 },
    { nome: "IBURA", weight: 736 },
    { nome: "BOA VIAGEM", weight: 601 },
    { nome: "MADALENA", weight: 257 },
    { nome: "SAO JOSE", weight: 235 },
    { nome: "SANTO AMARO", weight: 229 },
    { nome: "CASA AMARELA", weight: 212 },
    { nome: "AREIAS", weight: 137 }
  ];

  const enderecosList = [
    { local: "AV DOIS RIOS x LADEIRA DA COHAB", end: "AV DOIS RIOS", comp: "LADEIRA DA COHAB", weight: 382 },
    { local: "AV DOIS RIOS x RUA RIO XINGU", end: "AV DOIS RIOS", comp: "RUA RIO XINGU", weight: 352 },
    { local: "AV PERNAMBUCO x LADEIRA DA COHAB", end: "AV PERNAMBUCO", comp: "LADEIRA DA COHAB", weight: 211 },
    { local: "AV PERNAMBUCO x RUA RIO CANINDE", end: "AV PERNAMBUCO", comp: "RUA RIO CANINDE", weight: 138 },
    { local: "AV BARBOSA LIMA x RUA DA GUIA", end: "AV BARBOSA LIMA", comp: "RUA DA GUIA", weight: 123 }
  ];

  const agents = [
    { nome: "PEDRO SILVA", mat: "3102", cargo: "ORIENTADOR I", escala: "3ª T", weight: 123 },
    { nome: "IVANILDO CARVALHO", mat: "2940", cargo: "ORIENTADOR", escala: "3ª M", weight: 114 },
    { nome: "LEONARDO GOMES", mat: "3055", cargo: "ORIENTADOR I", escala: "3ª T", weight: 113 },
    { nome: "LUIZ AUGUSTO", mat: "3069", cargo: "ORIENTADOR I", escala: "3ª M", weight: 103 },
    { nome: "DANILO HILÁRIO", mat: "3120", cargo: "ORIENTADOR I", escala: "T", weight: 102 }
  ];

  const periodos = [
    { name: "MANHÃ", hora: "07:00", weight: 2702, isMotoPct: 0.2 },
    { name: "TARDE", hora: "14:00", weight: 2239, isMotoPct: 0.12 },
    { name: "NOITE", hora: "19:00", weight: 528, isMotoPct: 0.2 }
  ];

  function pickWeighted<T>(list: Array<T & { weight: number }>): T {
    const totalWeight = list.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * totalWeight;
    for (const item of list) {
      r -= item.weight;
      if (r <= 0) return item;
    }
    return list[0];
  }

  const startTimestamp = new Date(2026, 0, 1).getTime();
  const endTimestamp = new Date(2026, 11, 31).getTime();

  for (let i = 0; i < 600; i++) {
    const randomTime = startTimestamp + Math.random() * (endTimestamp - startTimestamp);
    const date = new Date(randomTime);
    const dateStr = formatDateBR(date);
    const sol = pickWeighted(solicitantes);
    const b = pickWeighted(bairrosList);
    const e = pickWeighted(enderecosList);
    const a = pickWeighted(agents);
    const p = pickWeighted(periodos);
    const isMoto = Math.random() < p.isMotoPct ? "1" : "";
    const isCorretiva = Math.random() < 0.084 ? "1" : "";
    const tipo = isCorretiva ? "CORRETIVAS" : "PREVENTIVAS";

    rows.push([
      dateStr,
      p.hora,
      sol.type,
      b.nome,
      e.end,
      e.comp,
      "MONITORAMENTO DE FLUXO VIÁRIO",
      a.nome,
      a.cargo,
      a.escala,
      tipo,
      a.mat,
      e.local,
      isMoto,
      p.name,
      DIAS_SEMANA_COMPLETOS[date.getDay()],
      isCorretiva,
      String(date.getMonth() + 1),
      MESES_NOMES[date.getMonth()]
    ]);
  }

  return rows;
}

function parseCSV(csvText: string): string[][] {
  const lines = csvText.split(/\r?\n/);
  const rows: string[][] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const row: string[] = [];
    let cur = "";
    let insideQuote = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (char === '"') {
        insideQuote = !insideQuote;
      } else if (char === "," && !insideQuote) {
        row.push(cur.trim());
        cur = "";
      } else {
        cur += char;
      }
    }
    row.push(cur.trim());
    if (row.length > 0 && row.some((cell) => cell !== "")) {
      rows.push(row);
    }
  }
  return rows;
}

function getColumnsMapping(headers: string[] | undefined) {
  const normalized = (headers || []).map((h) => (h || "").toUpperCase().trim());
  const findIndex = (names: string[], fallback: number) => {
    for (const name of names) {
      const idx = normalized.indexOf(name);
      if (idx !== -1) return idx;
    }
    return fallback;
  };

  return {
    data: findIndex(["DATA"], 0),
    hora: findIndex(["HORA"], 1),
    solicitante: findIndex(["SOLICITANTE"], 2),
    bairro: findIndex(["BAIRRO"], 3),
    endereco: findIndex(["ENDEREÇO", "ENDERECO"], 4),
    complemento: findIndex(["COMPLEMENTO"], 5),
    descricao: findIndex(["DESCRIÇÃO", "DESCRICAO"], 6),
    efetivo: findIndex(["EFETIVO"], 7),
    funcao: findIndex(["FUNÇÃO", "FUNCAO"], 8),
    etapa: findIndex(["ETAPA"], 9),
    demandas: findIndex(["DEMANDAS", "DEMANDA", "TIPO_DEMANDA"], 10),
    matricula: findIndex(["MATRICULA", "MATRÍCULA"], 11),
    preventivas: findIndex(["PREVENTIVAS"], 18),
    corretivas: findIndex(["CORRETIVAS"], 23),
    local: findIndex(["LOCAL"], 25),
    motociclista: findIndex(["MOTOCICLISTA"], 26),
    periodo: findIndex(["PERIODO", "PERÍODO"], 39),
    diaSemana: findIndex(["DIA_SEMANA", "DIA DA SEMANA"], 40),
    mes: findIndex(["MES", "MÊS"], 50),
    nomeMes: findIndex(["NOME_MES", "NOME MÊS"], 51),
    possiveisDuplicados: findIndex(["POSSIVEIS_DUPLICADOS", "POSSÍVEIS DUPLICADOS"], -1),
    idDemanda: findIndex(["ID_DEMANDA", "ID"], -1),
    criadoEm: findIndex(["CRIADO_EM"], -1),
    criadoPor: findIndex(["CRIADO_POR"], -1),
    atualizadoEm: findIndex(["ATUALIZADO_EM"], -1),
    atualizadoPor: findIndex(["ATUALIZADO_POR"], -1)
  };
}

function normalizeDiaSemanaLabel(raw: string, fallbackDateStr?: string): string {
  const up = normalizeTextKey(raw || "");
  if (up.includes("DOM")) return "DOM.";
  if (up.includes("SEG")) return "SEG.";
  if (up.includes("TER")) return "TER.";
  if (up.includes("QUA")) return "QUA.";
  if (up.includes("QUI")) return "QUI.";
  if (up.includes("SEX")) return "SEX.";
  if (up.includes("SAB")) return "SÁB.";

  if (fallbackDateStr) {
    const dt = parseRowDate(fallbackDateStr);
    if (dt) {
      const idx = dt.getDay();
      return ["DOM.", "SEG.", "TER.", "QUA.", "QUI.", "SEX.", "SÁB."][idx] || "OUTRO";
    }
  }
  return "OUTRO";
}

function normalizeDiaSemanaFull(raw: string, fallbackDateStr?: string): string {
  const short = normalizeDiaSemanaLabel(raw, fallbackDateStr);
  const map: Record<string, string> = {
    "DOM.": "Domingo",
    "SEG.": "Segunda-Feira",
    "TER.": "Terça-Feira",
    "QUA.": "Quarta-Feira",
    "QUI.": "Quinta-Feira",
    "SEX.": "Sexta-Feira",
    "SÁB.": "Sábado"
  };
  return map[short] || raw || "Segunda-Feira";
}

function normalizeBairroLabel(raw: string): string {
  const b = (raw || "OUTRO").trim().toUpperCase();
  if (b === "RECEITA" || b === "RECEITA DA PENHA" || b === "BAIRRO DO RECIFE") {
    return "RECIFE";
  }
  return b;
}

function normalizeSolicitanteLabel(raw: string): string {
  const up = (raw || "").trim().toUpperCase();
  if (up.includes("SERVIÇOS") || up.includes("SERVICOS")) return "SERVIÇOS URBANOS";
  if (
    up.includes("APOIO A EVENTO") ||
    up.includes("EVENTO") ||
    up.includes("CULTURA E LAZER") ||
    up.includes("CULTURA") ||
    up.includes("SOCIOCULTURAL")
  )
    return "CULTURA E LAZER";
  if (up.includes("ESPAÇOS PÚBLICOS") || up.includes("ESPACOS")) return "ESPAÇOS PÚBLICOS";
  if (
    up.includes("MOBILIDADE") ||
    up.includes("PLANEJAD") ||
    up.includes("EDUCATIV") ||
    up.includes("PRESENÇA") ||
    up.includes("PRESENCA") ||
    up.includes("ESTRATEGIC") ||
    up.includes("ESTRATÉGIC")
  ) {
    return "MOBILIDADE";
  }
  return "";
}

function normalizeFuncaoLabel(raw: string): string {
  const up = (raw || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!up || up === "FUNÇÃO" || up === "FUNCAO") return "";
  if (up === "ORIENTADOR L" || up === "ORIENTADOR I" || up === "ORIENTADOR 1" || up === "OR1") return "ORIENTADOR I";
  if (up === "ORIENTADOR II" || up === "ORIENTADOR 2" || up === "MOTOCICLISTA" || up === "OR2") return "ORIENTADOR II";
  return up;
}

function normalizePerfilAcaoLabel(raw: string, solicitante: string, isCorretiva: boolean): string {
  const up = (raw || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (up.includes("PRESEN") && (up.includes("ESTRAT") || up.includes("ESTR"))) return "PRESENÇA ESTRATÉGICA";
  if (up.includes("CONTROLE DE FLUXO") || up.includes("FLUXO")) return "CONTROLE DE FLUXO";
  if (up.includes("OBRA")) return "OBRAS";
  if (up.includes("APOIO A EVENTO") || up.includes("EVENTO")) return "APOIO A EVENTO";
  if (up.includes("PREVENTIV")) return "PREVENTIVAS";
  if (up.includes("CORRETIV")) return "CORRETIVAS";
  if (up.includes("PLANEJAD")) return "PLANEJADAS";
  if (up.includes("EDUCATIV")) return "EDUCATIVAS";
  if (up.includes("PROATIV")) return "PROATIVAS";
  if (up && up !== "DEMANDAS" && up !== "TIPO_DEMANDA") return up;
  if (isCorretiva) return "CORRETIVAS";
  if (solicitante === "CULTURA E LAZER") return "APOIO A EVENTO";
  return "PREVENTIVAS";
}

interface BaseFetchResult {
  rows: string[][];
  detectedTabs: string[];
  extraLogradouros: Array<{ local: string; endereco: string; complemento: string; bairro: string }>;
  extraDominios: {
    solicitantes: string[];
    tiposDemanda: string[];
    funcoes: string[];
    etapas: string[];
    periodos: string[];
  };
}

async function fetchBaseSheetRows(
  customSpreadsheetId?: string,
  authHeader?: string,
  forceReload = false
): Promise<BaseFetchResult> {
  const now = Date.now();
  const detectedTabs: string[] = [];
  const extraLogradouros: Array<{ local: string; endereco: string; complemento: string; bairro: string }> = [];
  const extraDominios = {
    solicitantes: [] as string[],
    tiposDemanda: [] as string[],
    funcoes: [] as string[],
    etapas: [] as string[],
    periodos: [] as string[]
  };

  if (customSpreadsheetId && authHeader && !customSpreadsheetId.startsWith("http")) {
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${customSpreadsheetId}`;
    const metaResponse = await fetch(metaUrl, {
      headers: { Authorization: authHeader }
    });
    if (!metaResponse.ok) {
      const errorText = await metaResponse.text();
      throw new Error(`Google Sheets Metadata API error: ${metaResponse.status} ${errorText}`);
    }
    const metaData = (await metaResponse.json()) as any;
    const sheetTitles: string[] = (metaData.sheets || []).map((s: any) => s?.properties?.title).filter(Boolean);
    detectedTabs.push(...sheetTitles);

    // Prioritize consolidated 2025/2026 tab, or DEMANDAS_2027, DEMANDAS_2026, or merge 2025 + 2026 tabs
    const consolidatedTab = sheetTitles.find((t) => {
      const u = t.toUpperCase();
      return u === "DEMANDAS_CONSOLIDADAS_2025_2026" || u.includes("CONSOLIDAD");
    });

    const primaryTab =
      consolidatedTab ||
      sheetTitles.find((t) => t.toUpperCase() === "DEMANDAS_2027") ||
      sheetTitles.find((t) => t.toUpperCase() === "DEMANDAS_2026") ||
      sheetTitles.find((t) => t.toUpperCase().startsWith("DEMANDAS_20")) ||
      sheetTitles[0] ||
      "Sheet1";

    const readSheetTab = async (tabName: string): Promise<string[][]> => {
      const range = `${tabName}!A1:AZ50000`;
      const sheetsUrl = `https://sheets.googleapis.com/v4/spreadsheets/${customSpreadsheetId}/values/${encodeURIComponent(
        range
      )}`;
      const sheetsResponse = await fetch(sheetsUrl, {
        headers: { Authorization: authHeader }
      });
      if (!sheetsResponse.ok) {
        const errorText = await sheetsResponse.text();
        throw new Error(`Google Sheets Values API error (${tabName}): ${sheetsResponse.status} ${errorText}`);
      }
      const sheetsData = (await sheetsResponse.json()) as any;
      return sheetsData.values || [];
    };

    let mergedValues = await readSheetTab(primaryTab);
    if (!mergedValues || mergedValues.length === 0) {
      throw new Error("A planilha retornou vazia ou sem valores.");
    }

    // If no consolidated tab exists, check if there is also a 2025 tab to consolidate automatically
    if (!consolidatedTab) {
      const tab2025 = sheetTitles.find((t) => {
        const u = t.toUpperCase();
        return u !== primaryTab.toUpperCase() && (u === "DEMANDAS_2025" || u === "2025");
      });
      if (tab2025) {
        try {
          const vals2025 = await readSheetTab(tab2025);
          if (vals2025.length > 1) {
            mergedValues = [...mergedValues, ...vals2025.slice(1)];
          }
        } catch {
          // non-blocking
        }
      }
    }

    // Optionally read DEMANDAS_LOGRADOURO and DEMANDAS_DADOS if present
    const logradouroTab = sheetTitles.find((t) => t.toUpperCase() === "DEMANDAS_LOGRADOURO");
    if (logradouroTab) {
      try {
        const logUrl = `https://sheets.googleapis.com/v4/spreadsheets/${customSpreadsheetId}/values/${encodeURIComponent(
          `${logradouroTab}!A1:F5000`
        )}`;
        const logRes = await fetch(logUrl, { headers: { Authorization: authHeader } });
        if (logRes.ok) {
          const logJson = (await logRes.json()) as any;
          const logRows: string[][] = logJson.values || [];
          const logHeaders = (logRows[0] || []).map((h) => h.toUpperCase().trim());
          const bIdx = Math.max(0, logHeaders.findIndex((h) => h.includes("BAIRRO")));
          const eIdx = Math.max(1, logHeaders.findIndex((h) => h.includes("ENDERE")));
          const cIdx = logHeaders.findIndex((h) => h.includes("COMPLEMENTO"));
          const lIdx = logHeaders.findIndex((h) => h.includes("LOCAL"));
          for (const r of logRows.slice(1)) {
            const bairro = (r[bIdx] || "").trim().toUpperCase();
            const endereco = (r[eIdx] || "").trim().toUpperCase();
            const complemento = cIdx >= 0 ? (r[cIdx] || "").trim().toUpperCase() : "";
            const local = lIdx >= 0 && r[lIdx] ? r[lIdx].trim().toUpperCase() : complemento ? `${endereco} x ${complemento}` : endereco;
            if (local || endereco) {
              extraLogradouros.push({ local, endereco, complemento, bairro });
            }
          }
        }
      } catch {
        // non-blocking
      }
    }

    const dadosTab = sheetTitles.find((t) => t.toUpperCase() === "DEMANDAS_DADOS");
    if (dadosTab) {
      try {
        const dadosUrl = `https://sheets.googleapis.com/v4/spreadsheets/${customSpreadsheetId}/values/${encodeURIComponent(
          `${dadosTab}!A1:Z500`
        )}`;
        const dadosRes = await fetch(dadosUrl, { headers: { Authorization: authHeader } });
        if (dadosRes.ok) {
          const dadosJson = (await dadosRes.json()) as any;
          const dRows: string[][] = dadosJson.values || [];
          const dHeaders = (dRows[0] || []).map((h) => h.toUpperCase().trim());
          dHeaders.forEach((h, idx) => {
            const vals = dRows
              .slice(1)
              .map((r) => (r[idx] || "").trim().toUpperCase())
              .filter(Boolean);
            if (h.includes("SOLICITANTE")) extraDominios.solicitantes.push(...vals);
            else if (h.includes("DEMANDA") || h.includes("CLASSIFIC")) extraDominios.tiposDemanda.push(...vals);
            else if (h.includes("FUNC") || h.includes("FUNÇ")) extraDominios.funcoes.push(...vals);
            else if (h.includes("ETAPA")) extraDominios.etapas.push(...vals);
            else if (h.includes("PERIOD") || h.includes("PERÍOD")) extraDominios.periodos.push(...vals);
          });
        }
      } catch {
        // non-blocking
      }
    }

    return { rows: mergedValues, detectedTabs, extraLogradouros, extraDominios };
  }

  if (customSpreadsheetId && customSpreadsheetId.startsWith("http")) {
    let targetUrl = customSpreadsheetId;
    if (targetUrl.includes("/pubhtml")) {
      targetUrl = targetUrl.replace("/pubhtml", "/pub");
      targetUrl += targetUrl.includes("?") ? "&output=csv" : "?output=csv";
    } else if (targetUrl.includes("/pub") && !targetUrl.includes("output=csv")) {
      targetUrl += targetUrl.includes("?") ? "&output=csv" : "?output=csv";
    }
    const fetchResponse = await fetch(targetUrl);
    if (!fetchResponse.ok) {
      throw new Error(`Falha ao buscar CSV customizado: ${fetchResponse.statusText}`);
    }
    const csvText = await fetchResponse.text();
    const parsed = parseCSV(csvText);
    if (parsed.length <= 1) {
      throw new Error("A URL informada não retornou linhas CSV válidas.");
    }
    return {
      rows: parsed,
      detectedTabs: ["Planilha Publicada (CSV)"],
      extraLogradouros,
      extraDominios
    };
  }

  // Check if user imported a local consolidated CSV (e.g. demandas_consolidadas_2025_2026.csv)
  if (fs.existsSync(IMPORTED_CSV_FILE)) {
    try {
      const importedText = fs.readFileSync(IMPORTED_CSV_FILE, "utf-8");
      const importedParsed = parseCSV(importedText);
      if (importedParsed.length > 1) {
        let label = "Arquivo CSV Importado";
        if (fs.existsSync(IMPORTED_META_FILE)) {
          const meta = JSON.parse(fs.readFileSync(IMPORTED_META_FILE, "utf-8"));
          if (meta?.fileName) label = meta.fileName;
        }
        return {
          rows: importedParsed,
          detectedTabs: [label],
          extraLogradouros,
          extraDominios
        };
      }
    } catch (err) {
      console.warn("Aviso ao ler CSV importado:", err);
    }
  }

  if (cachedRows && !forceReload && now - lastFetchTime < 30000) {
    return {
      rows: cachedRows,
      detectedTabs: ["DEMANDAS_2026 (Oficial CTTU)"],
      extraLogradouros,
      extraDominios
    };
  }

  try {
    const cacheBustUrl = `${SHEETS_CSV_URL}&t=${now}`;
    const fetchResponse = await fetch(cacheBustUrl);
    if (!fetchResponse.ok) {
      throw new Error(`Falha ao obter CSV: ${fetchResponse.statusText}`);
    }
    const csvText = await fetchResponse.text();
    const parsed = parseCSV(csvText);
    if (parsed.length <= 1) {
      throw new Error("CSV retornado está vazio ou contém apenas o cabeçalho.");
    }
    cachedRows = parsed;
    lastFetchTime = now;
    return {
      rows: parsed,
      detectedTabs: ["DEMANDAS_2026 (Oficial CTTU)"],
      extraLogradouros,
      extraDominios
    };
  } catch (error: any) {
    console.error("Erro carregando planilha real. Carregando fallback para estabilidade:", error.message);
    const mock = generateMockRows();
    cachedRows = mock;
    lastFetchTime = now;
    return {
      rows: mock,
      detectedTabs: ["DEMANDAS_2026 (Fallback Local)"],
      extraLogradouros,
      extraDominios
    };
  }
}

// Convert base rows + HybridStore into both normalized DemandaRecord[] and raw string[][] rows for analytics
function buildUnifiedDataset(baseRows: string[][]) {
  const store = loadStore();
  const headers = [...(baseRows[0] || [])];
  const mapping = getColumnsMapping(headers);

  // Ensure audit columns exist in unified header array
  const ensureCol = (name: string, existingIdx: number): number => {
    if (existingIdx !== -1) return existingIdx;
    headers.push(name);
    return headers.length - 1;
  };

  const colIdx = {
    ...mapping,
    idDemanda: ensureCol("id_demanda", mapping.idDemanda),
    criadoEm: ensureCol("criado_em", mapping.criadoEm),
    criadoPor: ensureCol("criado_por", mapping.criadoPor),
    atualizadoEm: ensureCol("atualizado_em", mapping.atualizadoEm),
    atualizadoPor: ensureCol("atualizado_por", mapping.atualizadoPor),
    possiveisDuplicados: ensureCol("possiveis_duplicados", mapping.possiveisDuplicados)
  };

  const records: DemandaRecord[] = [];
  const unifiedRows: string[][] = [headers];

  // First pass: map existing sheet rows
  const sheetDataRows = baseRows.slice(1);
  for (let i = 0; i < sheetDataRows.length; i++) {
    const rawRow = [...sheetDataRows[i]];
    const rawDataStr = (rawRow[colIdx.data] || "").trim();
    const rawHoraStr = colIdx.hora !== -1 ? (rawRow[colIdx.hora] || "").trim() : "";
    const parsedDate = parseRowDate(rawDataStr);
    const ano = parsedDate ? parsedDate.getFullYear() : 2026;
    const mes = parsedDate ? parsedDate.getMonth() + 1 : 1;
    const nomeMes = parsedDate ? MESES_NOMES[parsedDate.getMonth()] : "Janeiro";

    const rawId = colIdx.idDemanda !== -1 && rawRow[colIdx.idDemanda] ? rawRow[colIdx.idDemanda].trim() : "";
    const deterministicId = rawId || `DEM-${ano}-${String(i + 1).padStart(5, "0")}`;

    const endereco = (rawRow[colIdx.endereco] || "").trim();
    const complemento = (rawRow[colIdx.complemento] || "").trim();
    const localVal =
      colIdx.local !== -1 && rawRow[colIdx.local]
        ? rawRow[colIdx.local].trim()
        : complemento
        ? `${endereco} x ${complemento}`
        : endereco;

    const periodoRaw = colIdx.periodo !== -1 ? (rawRow[colIdx.periodo] || "").trim().toUpperCase() : "";
    const periodoNorm = periodoRaw.includes("TARDE")
      ? "TARDE"
      : periodoRaw.includes("NOITE")
      ? "NOITE"
      : periodoRaw.includes("MANH")
      ? "MANHÃ"
      : derivePeriodoFromHora(rawHoraStr);

    const diaRaw = colIdx.diaSemana !== -1 ? (rawRow[colIdx.diaSemana] || "").trim() : "";
    const diaFull = normalizeDiaSemanaFull(diaRaw, rawDataStr);

    const corretivaFlag =
      (colIdx.corretivas !== -1 && Boolean(rawRow[colIdx.corretivas]?.trim())) ||
      (colIdx.demandas !== -1 && (rawRow[colIdx.demandas] || "").toUpperCase().includes("CORRETIV"));

    const tipoDemanda =
      colIdx.demandas !== -1 && rawRow[colIdx.demandas]?.trim()
        ? rawRow[colIdx.demandas].trim().toUpperCase()
        : corretivaFlag
        ? "CORRETIVAS"
        : "PREVENTIVAS";

    const motoFlag = colIdx.motociclista !== -1 && Boolean(rawRow[colIdx.motociclista]?.trim());

    let rec: DemandaRecord = {
      id_demanda: deterministicId,
      protocolo: deterministicId,
      ano_referencia: ano,
      data: rawDataStr,
      hora: rawHoraStr,
      solicitante: (rawRow[colIdx.solicitante] || "").trim().toUpperCase(),
      bairro: normalizeBairroLabel(rawRow[colIdx.bairro] || ""),
      endereco,
      complemento,
      local: localVal,
      descricao: colIdx.descricao !== -1 ? (rawRow[colIdx.descricao] || "").trim() : "",
      efetivo: (rawRow[colIdx.efetivo] || "").trim().toUpperCase(),
      matricula: colIdx.matricula !== -1 ? (rawRow[colIdx.matricula] || "").trim() : "",
      funcao: (rawRow[colIdx.funcao] || "ORIENTADOR").trim().toUpperCase(),
      etapa: (rawRow[colIdx.etapa] || "").trim(),
      tipo_demanda: tipoDemanda,
      motociclista: motoFlag,
      periodo: periodoNorm,
      dia_semana: diaFull,
      mes,
      nome_mes: nomeMes,
      possiveis_duplicados:
        colIdx.possiveisDuplicados !== -1 ? (rawRow[colIdx.possiveisDuplicados] || "").trim() : "",
      origem: "PLANILHA",
      criado_em: colIdx.criadoEm !== -1 && rawRow[colIdx.criadoEm] ? rawRow[colIdx.criadoEm] : "",
      criado_por: colIdx.criadoPor !== -1 && rawRow[colIdx.criadoPor] ? rawRow[colIdx.criadoPor] : "Planilha CTTU",
      atualizado_em: colIdx.atualizadoEm !== -1 && rawRow[colIdx.atualizadoEm] ? rawRow[colIdx.atualizadoEm] : "",
      atualizado_por: colIdx.atualizadoPor !== -1 && rawRow[colIdx.atualizadoPor] ? rawRow[colIdx.atualizadoPor] : ""
    };

    // Apply any web edits made to this sheet record
    const editOverride = store.editedSheetRecords[deterministicId];
    if (editOverride) {
      rec = { ...rec, ...editOverride, id_demanda: deterministicId };
    }

    records.push(rec);

    // Sync modified row values back into unifiedRows for analytics
    while (rawRow.length < headers.length) rawRow.push("");
    rawRow[colIdx.data] = rec.data;
    if (colIdx.hora !== -1) rawRow[colIdx.hora] = rec.hora;
    rawRow[colIdx.solicitante] = rec.solicitante;
    rawRow[colIdx.bairro] = rec.bairro;
    rawRow[colIdx.endereco] = rec.endereco;
    rawRow[colIdx.complemento] = rec.complemento;
    if (colIdx.descricao !== -1) rawRow[colIdx.descricao] = rec.descricao;
    rawRow[colIdx.efetivo] = rec.efetivo;
    rawRow[colIdx.funcao] = rec.funcao;
    rawRow[colIdx.etapa] = rec.etapa;
    if (colIdx.demandas !== -1) rawRow[colIdx.demandas] = rec.tipo_demanda;
    if (colIdx.matricula !== -1) rawRow[colIdx.matricula] = rec.matricula;
    if (colIdx.local !== -1) rawRow[colIdx.local] = rec.local;
    if (colIdx.motociclista !== -1) rawRow[colIdx.motociclista] = rec.motociclista ? "1" : "";
    if (colIdx.periodo !== -1) rawRow[colIdx.periodo] = rec.periodo;
    if (colIdx.diaSemana !== -1) rawRow[colIdx.diaSemana] = rec.dia_semana;
    if (colIdx.corretivas !== -1) rawRow[colIdx.corretivas] = rec.tipo_demanda.includes("CORRETIV") ? "1" : "";
    rawRow[colIdx.idDemanda] = rec.id_demanda;
    rawRow[colIdx.criadoEm] = rec.criado_em;
    rawRow[colIdx.criadoPor] = rec.criado_por;
    rawRow[colIdx.atualizadoEm] = rec.atualizado_em;
    rawRow[colIdx.atualizadoPor] = rec.atualizado_por;
    unifiedRows.push(rawRow);
  }

  // Second pass: append web-created records
  for (const webRec of store.webRecords) {
    records.push(webRec);
    const row = Array(headers.length).fill("");
    row[colIdx.data] = webRec.data;
    if (colIdx.hora !== -1) row[colIdx.hora] = webRec.hora;
    row[colIdx.solicitante] = webRec.solicitante;
    row[colIdx.bairro] = webRec.bairro;
    row[colIdx.endereco] = webRec.endereco;
    row[colIdx.complemento] = webRec.complemento;
    if (colIdx.descricao !== -1) row[colIdx.descricao] = webRec.descricao;
    row[colIdx.efetivo] = webRec.efetivo;
    row[colIdx.funcao] = webRec.funcao;
    row[colIdx.etapa] = webRec.etapa;
    if (colIdx.demandas !== -1) row[colIdx.demandas] = webRec.tipo_demanda;
    if (colIdx.matricula !== -1) row[colIdx.matricula] = webRec.matricula;
    if (colIdx.local !== -1) row[colIdx.local] = webRec.local;
    if (colIdx.motociclista !== -1) row[colIdx.motociclista] = webRec.motociclista ? "1" : "";
    if (colIdx.periodo !== -1) row[colIdx.periodo] = webRec.periodo;
    if (colIdx.diaSemana !== -1) row[colIdx.diaSemana] = webRec.dia_semana;
    if (colIdx.corretivas !== -1) row[colIdx.corretivas] = webRec.tipo_demanda.includes("CORRETIV") ? "1" : "";
    if (colIdx.mes !== -1) row[colIdx.mes] = String(webRec.mes);
    if (colIdx.nomeMes !== -1) row[colIdx.nomeMes] = webRec.nome_mes;
    row[colIdx.idDemanda] = webRec.id_demanda;
    row[colIdx.criadoEm] = webRec.criado_em;
    row[colIdx.criadoPor] = webRec.criado_por;
    row[colIdx.atualizadoEm] = webRec.atualizado_em;
    row[colIdx.atualizadoPor] = webRec.atualizado_por;
    row[colIdx.possiveisDuplicados] = webRec.possiveis_duplicados;
    unifiedRows.push(row);
  }

  // Compute duplicate key map across all records
  const keyCounts = new Map<string, string[]>();
  for (const r of records) {
    if (!r.data || (!r.local && !r.endereco)) continue;
    const key = buildDuplicateKey(r.data, r.local || r.endereco, r.descricao, r.solicitante);
    const list = keyCounts.get(key) || [];
    list.push(r.id_demanda);
    keyCounts.set(key, list);
  }
  for (const r of records) {
    if (!r.data || (!r.local && !r.endereco)) continue;
    const key = buildDuplicateKey(r.data, r.local || r.endereco, r.descricao, r.solicitante);
    const ids = keyCounts.get(key) || [];
    if (ids.length > 1) {
      r.possiveis_duplicados = `POSSÍVEL DUPLICIDADE (${ids.length}x)`;
    }
  }

  return {
    records,
    unifiedRows,
    webRecordsCount: store.webRecords.length,
    sheetRecordsCount: sheetDataRows.length,
    historicoAlteracoes: store.historicoAlteracoes
  };
}

// Aggregation logic that processes raw Rows into refined Analytics
function processAnalytics(rows: string[][]): DashboardData {
  if (!rows || rows.length === 0) {
    throw new Error("Não há dados para processar.");
  }
  const headers = rows[0];
  const dataRows = rows.slice(1);
  const mapping = getColumnsMapping(headers);

  let photoColIndex = -1;
  if (headers) {
    for (let i = 0; i < headers.length; i++) {
      const h = (headers[i] || "").toLowerCase().trim();
      if (
        h.includes("foto") ||
        h.includes("imagem") ||
        h.includes("photo") ||
        h.includes("img") ||
        h.includes("link") ||
        h.includes("url") ||
        h.includes("avatar")
      ) {
        photoColIndex = i;
        break;
      }
    }
  }

  const solicitantes: Record<string, number> = {};
  const bairros: Record<string, number> = {};
  const enderecos: Record<string, number> = {};
  const addressToBairro: Record<string, string> = {};
  const efetivos: Record<
    string,
    {
      count: number;
      cargo: string;
      escala: string;
      foto?: string;
      categorias: {
        "SERVIÇOS URBANOS": number;
        SOCIOCULTURAL: number;
        MOBILIDADE: number;
        "ESPAÇOS PÚBLICOS": number;
      };
      situacoes: Array<{
        data: string;
        local: string;
        bairro: string;
        periodo: string;
        diaSemana: string;
        solicitante: string;
        demandas?: string;
        corretiva: boolean;
      }>;
    }
  > = {};

  const periodos: Record<string, { total: number; fixo: number; moto: number }> = {
    MANHÃ: { total: 0, fixo: 0, moto: 0 },
    TARDE: { total: 0, fixo: 0, moto: 0 },
    NOITE: { total: 0, fixo: 0, moto: 0 }
  };

  const diasSemanaMap: Record<string, number> = {
    "DOM.": 0,
    "SEG.": 0,
    "TER.": 0,
    "QUA.": 0,
    "QUI.": 0,
    "SEX.": 0,
    "SÁB.": 0
  };

  const mesesMap: Record<string, number> = {
    "01": 0,
    "02": 0,
    "03": 0,
    "04": 0,
    "05": 0,
    "06": 0,
    "07": 0,
    "08": 0,
    "09": 0,
    "10": 0,
    "11": 0,
    "12": 0
  };

  let numPreventivas = 0;
  let numCorretivas = 0;
  const funcoesCounts: Record<string, number> = {};
  const perfilAcoesCounts: Record<string, number> = {};

  for (const row of dataRows) {
    const dataStr = row[mapping.data] || "";
    const solicitanteCol = (row[mapping.solicitante] || "OUTRO").trim().toUpperCase();
    const bairroCol = normalizeBairroLabel(row[mapping.bairro] || "OUTRO");
    const localColVal = mapping.local !== -1 ? (row[mapping.local] || "").trim() : "";
    const enderecoCol = (row[mapping.endereco] || "OUTRO").trim();
    const complementCol = row[mapping.complemento] || "";
    const efetivoCol = (row[mapping.efetivo] || "").trim().toUpperCase();
    const funcaoCol = (row[mapping.funcao] || "ORIENTADOR").trim();
    const etapaCol = (row[mapping.etapa] || "").trim();
    const motociclistaCol = mapping.motociclista !== -1 ? row[mapping.motociclista] || "" : "";
    const periodoCol = (row[mapping.periodo] || "OUTRO").trim().toUpperCase();
    const diaSemanaCol = (row[mapping.diaSemana] || "").trim().toUpperCase();
    const demandasCol = mapping.demandas !== -1 ? (row[mapping.demandas] || "").trim().toUpperCase() : "";

    const normalizedSolicitante = normalizeSolicitanteLabel(solicitanteCol);
    if (!normalizedSolicitante) {
      continue;
    }

    solicitantes[normalizedSolicitante] = (solicitantes[normalizedSolicitante] || 0) + 1;

    if (bairroCol && bairroCol !== "BAIRRO") {
      bairros[bairroCol] = (bairros[bairroCol] || 0) + 1;
    }

    let fullEnd = "";
    if (localColVal && localColVal !== "LOCAL") {
      fullEnd = localColVal;
    } else if (enderecoCol && enderecoCol !== "ENDEREÇO") {
      fullEnd = complementCol ? `${enderecoCol} - ${complementCol}` : enderecoCol;
    }

    if (fullEnd) {
      enderecos[fullEnd] = (enderecos[fullEnd] || 0) + 1;
      if (bairroCol && bairroCol !== "BAIRRO") {
        addressToBairro[fullEnd] = bairroCol;
      }
    }

    const isCorretiva =
      (mapping.corretivas !== -1 && Boolean(row[mapping.corretivas]?.trim())) ||
      demandasCol.includes("CORRETIV");

    if (efetivoCol && efetivoCol !== "EFETIVO" && efetivoCol !== "TOTAL") {
      const record = efetivos[efetivoCol] || {
        count: 0,
        cargo: funcaoCol,
        escala: etapaCol || "Escala",
        categorias: {
          "SERVIÇOS URBANOS": 0,
          SOCIOCULTURAL: 0,
          MOBILIDADE: 0,
          "ESPAÇOS PÚBLICOS": 0
        },
        situacoes: []
      };
      record.count++;

      let rowPhoto = "";
      if (photoColIndex !== -1 && row[photoColIndex]) {
        const cellVal = row[photoColIndex].trim();
        if (cellVal.startsWith("http://") || cellVal.startsWith("https://")) {
          rowPhoto = cellVal;
        }
      }
      if (!rowPhoto) {
        for (const cell of row) {
          if (cell && (cell.startsWith("http://") || cell.startsWith("https://"))) {
            rowPhoto = cell.trim();
            break;
          }
        }
      }
      if (rowPhoto && !record.foto) {
        record.foto = rowPhoto;
      }

      if (normalizedSolicitante === "SERVIÇOS URBANOS") record.categorias["SERVIÇOS URBANOS"]++;
      else if (normalizedSolicitante === "CULTURA E LAZER") record.categorias.SOCIOCULTURAL++;
      else if (normalizedSolicitante === "MOBILIDADE") record.categorias.MOBILIDADE++;
      else if (normalizedSolicitante === "ESPAÇOS PÚBLICOS") record.categorias["ESPAÇOS PÚBLICOS"]++;

      let opPeriodo = "MANHÃ";
      if (periodoCol.includes("TARDE")) opPeriodo = "TARDE";
      else if (periodoCol.includes("NOITE")) opPeriodo = "NOITE";

      const opDia = normalizeDiaSemanaLabel(diaSemanaCol, dataStr);

      record.situacoes.push({
        data: dataStr || "S/D",
        local: fullEnd || "Cruzamento sob Demanda",
        bairro: bairroCol || "CTTU",
        periodo: opPeriodo,
        diaSemana: opDia || "DIÁRIA",
        solicitante: solicitanteCol,
        demandas: demandasCol,
        corretiva: !!isCorretiva
      });

      efetivos[efetivoCol] = record;
    }

    let normPeriodo = "MANHÃ";
    if (periodoCol.includes("TARDE")) normPeriodo = "TARDE";
    else if (periodoCol.includes("NOITE")) normPeriodo = "NOITE";

    if (!periodos[normPeriodo]) {
      periodos[normPeriodo] = { total: 0, fixo: 0, moto: 0 };
    }

    periodos[normPeriodo].total++;
    if (motociclistaCol && motociclistaCol.trim() !== "") {
      periodos[normPeriodo].moto++;
    } else {
      periodos[normPeriodo].fixo++;
    }

    const normDia = normalizeDiaSemanaLabel(diaSemanaCol, dataStr);
    if (normDia in diasSemanaMap) {
      diasSemanaMap[normDia]++;
    }

    const parsedDate = parseRowDate(dataStr);
    if (parsedDate) {
      const mNum = parsedDate.getMonth() + 1;
      const mKey = String(mNum).padStart(2, "0");
      if (mKey in mesesMap) {
        mesesMap[mKey]++;
      }
    }

    if (isCorretiva) {
      numCorretivas++;
    } else {
      numPreventivas++;
    }

    const normFunc = normalizeFuncaoLabel(funcaoCol);
    if (normFunc) {
      funcoesCounts[normFunc] = (funcoesCounts[normFunc] || 0) + 1;
    }

    const perfilLabel = normalizePerfilAcaoLabel(demandasCol, normalizedSolicitante, isCorretiva);
    if (perfilLabel) {
      perfilAcoesCounts[perfilLabel] = (perfilAcoesCounts[perfilLabel] || 0) + 1;
    }
  }

  const totalRecs = Object.values(solicitantes).reduce((sum, val) => sum + val, 0);
  const formattedSolicitantes: Record<string, { count: number; pct: number }> = {};
  for (const [key, val] of Object.entries(solicitantes)) {
    formattedSolicitantes[key] = {
      count: val,
      pct: totalRecs > 0 ? parseFloat(((val / totalRecs) * 100).toFixed(2)) : 0
    };
  }

  const listBairros = Object.entries(bairros)
    .sort((a, b) => b[1] - a[1])
    .map(([nome, valor], index) => ({
      pos: index + 1,
      nome,
      valor
    }));

  const listEnderecos = Object.entries(enderecos)
    .sort((a, b) => b[1] - a[1])
    .map(([local, valor], index) => ({
      pos: index + 1,
      local,
      valor,
      bairro: addressToBairro[local] || ""
    }));

  const listEfetivos = Object.entries(efetivos)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([nome, info], index) => {
      const periodCounts: Record<string, number> = {};
      info.situacoes.forEach((s) => {
        periodCounts[s.periodo] = (periodCounts[s.periodo] || 0) + 1;
      });
      let topPeriodo = "MANHÃ";
      let maxCount = 0;
      Object.entries(periodCounts).forEach(([p, c]) => {
        if (c > maxCount) {
          maxCount = c;
          topPeriodo = p;
        }
      });

      let finalCargo = info.cargo;
      if (finalCargo.toUpperCase().includes("ETAPA")) {
        finalCargo = topPeriodo;
      }

      let finalEscala = info.escala;
      if (finalEscala.toUpperCase().includes("ETAPA")) {
        finalEscala = topPeriodo;
      }

      return {
        rank: index + 1,
        nome: nome.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
        cargo: finalCargo,
        escala: finalEscala,
        periodo: topPeriodo,
        valor: info.count,
        foto: info.foto,
        categorias: info.categorias,
        situacoes: info.situacoes
      };
    });

  const diasOrdenados = [
    { label: "Dom", count: diasSemanaMap["DOM."] },
    { label: "Seg", count: diasSemanaMap["SEG."] },
    { label: "Ter", count: diasSemanaMap["TER."] },
    { label: "Qua", count: diasSemanaMap["QUA."] },
    { label: "Qui", count: diasSemanaMap["QUI."] },
    { label: "Sex", count: diasSemanaMap["SEX."] },
    { label: "Sáb", count: diasSemanaMap["SÁB."] }
  ];

  const mesesOrdenados = [
    { label: "jan.", count: mesesMap["01"] },
    { label: "fev.", count: mesesMap["02"] },
    { label: "mar.", count: mesesMap["03"] },
    { label: "abr.", count: mesesMap["04"] },
    { label: "mai.", count: mesesMap["05"] },
    { label: "jun.", count: mesesMap["06"] },
    { label: "jul.", count: mesesMap["07"] },
    { label: "ago.", count: mesesMap["08"] },
    { label: "set.", count: mesesMap["09"] },
    { label: "out.", count: mesesMap["10"] },
    { label: "nov.", count: mesesMap["11"] },
    { label: "dez.", count: mesesMap["12"] }
  ];

  const pctPreventivo = totalRecs > 0 ? parseFloat(((numPreventivas / totalRecs) * 100).toFixed(1)) : 91.6;
  const pctCorretivo = parseFloat((100 - pctPreventivo).toFixed(1));

  const funcoesBreakdown = Object.entries(funcoesCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, count]) => ({
      label,
      count,
      pct: totalRecs > 0 ? Math.round((count / totalRecs) * 100) : 0
    }));

  const perfilAcoes = Object.entries(perfilAcoesCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([label, count]) => ({ label, count }));

  return {
    recordCount: totalRecs,
    solicitantes: formattedSolicitantes,
    bairros: listBairros,
    enderecos: listEnderecos,
    efetivos: listEfetivos,
    periodos,
    diasSemana: diasOrdenados,
    mensal: mesesOrdenados,
    preventivoVsCorretivo: {
      preventivo: pctPreventivo,
      corretivo: pctCorretivo
    },
    funcoesBreakdown,
    perfilAcoes
  };
}

// Endpoint to fetch dashboard analytics
app.get("/api/data", async (req, res) => {
  const forceReload = req.query.reload === "true";
  const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
  const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
  const customSpreadsheetId = req.query.spreadsheetId ? String(req.query.spreadsheetId).trim() : undefined;
  const authHeader = req.headers.authorization;

  let baseResult: BaseFetchResult;
  try {
    baseResult = await fetchBaseSheetRows(customSpreadsheetId, authHeader, forceReload);
  } catch (error: any) {
    console.error("Erro ao carregar planilha:", error.message);
    return res.status(400).json({ error: error.message });
  }

  try {
    const unified = buildUnifiedDataset(baseResult.rows);
    const rows = unified.unifiedRows;
    if (!rows || rows.length <= 1) {
      throw new Error("Dados indisponíveis.");
    }

    const headerRow = rows[0];
    const dataRows = rows.slice(1);
    const mapping = getColumnsMapping(headerRow);

    const reqDiaSemana = req.query.diaSemana ? String(req.query.diaSemana).trim() : undefined;
    const reqBairro = req.query.bairro ? String(req.query.bairro).trim() : undefined;
    const reqSolicitante = req.query.solicitante ? String(req.query.solicitante).trim() : undefined;
    const reqPeriodo = req.query.periodo ? String(req.query.periodo).trim() : undefined;
    const reqMode = req.query.mode ? String(req.query.mode).trim() : undefined;
    const reqCaracter = req.query.caracter ? String(req.query.caracter).trim() : undefined;
    const reqMonth = req.query.month ? String(req.query.month).trim() : undefined;

    const getNormalizedSolicitante = (solicitanteCol: string): string =>
      normalizeSolicitanteLabel(solicitanteCol) || "OUTRO";

    const getNormalizedPeriodo = (periodoCol: string): string => {
      const p = periodoCol.trim().toUpperCase();
      if (p.includes("TARDE")) return "TARDE";
      if (p.includes("NOITE")) return "NOITE";
      return "MANHÃ";
    };

    const getNormalizedMode = (row: string[]): string => {
      const motociclistaCol = mapping.motociclista !== -1 ? row[mapping.motociclista] || "" : "";
      return motociclistaCol.trim() !== "" ? "MOTO" : "FIXO";
    };

    const getNormalizedCaracter = (row: string[]): string => {
      const demandasVal = mapping.demandas !== -1 ? (row[mapping.demandas] || "").toUpperCase() : "";
      const isCorretiva =
        (mapping.corretivas !== -1 && Boolean(row[mapping.corretivas]?.trim())) ||
        demandasVal.includes("CORRETIV");
      return isCorretiva ? "CORRETIVO" : "PREVENTIVO";
    };

    const matchRow = (row: string[], exceptFilter?: string): boolean => {
      const dateStr = row[mapping.data] || "";
      if (!isRowWithinRange(dateStr, startDate, endDate)) {
        return false;
      }

      if (reqSolicitante && exceptFilter !== "solicitante") {
        const rawSol = mapping.solicitante !== -1 ? row[mapping.solicitante] || "OUTRO" : "OUTRO";
        const normSol = getNormalizedSolicitante(rawSol);
        let targetFilter = reqSolicitante.toUpperCase();
        if (targetFilter === "SOCIOCULTURAL" || targetFilter === "APOIO A EVENTO") {
          targetFilter = "CULTURA E LAZER";
        } else if (targetFilter === "SERVIÇOS" || targetFilter === "SERVICOS") {
          targetFilter = "SERVIÇOS URBANOS";
        }
        if (normSol !== targetFilter) {
          return false;
        }
      }

      if (reqBairro && exceptFilter !== "bairro") {
        const rawB = mapping.bairro !== -1 ? row[mapping.bairro] || "OUTRO" : "OUTRO";
        const normBairro = normalizeBairroLabel(rawB);
        if (normBairro !== reqBairro.toUpperCase()) {
          return false;
        }
      }

      if (reqDiaSemana && exceptFilter !== "diaSemana") {
        const rawDia = mapping.diaSemana !== -1 ? row[mapping.diaSemana] || "" : "";
        const normDia = normalizeDiaSemanaLabel(rawDia, dateStr);
        const cleanReq = normalizeDiaSemanaLabel(reqDiaSemana);
        if (normDia !== cleanReq) {
          return false;
        }
      }

      if (reqPeriodo && exceptFilter !== "periodo") {
        const rawP = mapping.periodo !== -1 ? row[mapping.periodo] || "OUTRO" : "OUTRO";
        const normPeriodo = getNormalizedPeriodo(rawP);
        if (normPeriodo !== reqPeriodo.toUpperCase()) {
          return false;
        }
      }

      if (reqMode && exceptFilter !== "mode") {
        const normMode = getNormalizedMode(row);
        let targetFilter = reqMode.toUpperCase();
        if (targetFilter === "MOTORIZADO") targetFilter = "MOTO";
        if (normMode !== targetFilter) {
          return false;
        }
      }

      if (reqCaracter && exceptFilter !== "caracter") {
        const normCaracter = getNormalizedCaracter(row);
        let targetFilter = reqCaracter.toUpperCase();
        if (targetFilter === "CORRETIVA") targetFilter = "CORRETIVO";
        if (targetFilter === "PREVENTIVA") targetFilter = "PREVENTIVO";
        if (normCaracter !== targetFilter) {
          return false;
        }
      }

      if (reqMonth && exceptFilter !== "month") {
        const parsedDate = parseRowDate(dateStr);
        if (parsedDate) {
          const mNum = parsedDate.getMonth() + 1;
          const mKey = String(mNum).padStart(2, "0");
          const labelMonth = [
            "jan.",
            "fev.",
            "mar.",
            "abr.",
            "mai.",
            "jun.",
            "jul.",
            "ago.",
            "set.",
            "out.",
            "nov.",
            "dez."
          ][mNum - 1];

          if (reqMonth !== mKey && reqMonth !== labelMonth && reqMonth.toLowerCase() !== labelMonth) {
            return false;
          }
        } else {
          return false;
        }
      }

      return true;
    };

    const filteredDataRowsExceptMonth = dataRows.filter((row) => matchRow(row, "month"));
    const filteredDataRows = dataRows.filter((row) => matchRow(row));
    const filteredRows = [headerRow, ...filteredDataRows];

    const analyticsResult = processAnalytics(filteredRows);

    if (reqMonth) {
      const fullMensalAnalytics = processAnalytics([headerRow, ...filteredDataRowsExceptMonth]);
      analyticsResult.mensal = fullMensalAnalytics.mensal;
    }

    const availableBairros = new Set<string>();
    const availableSolicitantes = new Set<string>();
    const availableDiasSemana = new Set<string>();
    const availablePeriodos = new Set<string>();
    const availableModes = new Set<string>();
    const availableCaracters = new Set<string>();
    const availableMonths = new Set<string>();

    for (const row of dataRows) {
      const dateStr = row[mapping.data] || "";
      if (matchRow(row, "bairro")) {
        const rawB = mapping.bairro !== -1 ? row[mapping.bairro] : null;
        if (rawB) availableBairros.add(normalizeBairroLabel(rawB));
      }
      if (matchRow(row, "solicitante")) {
        const rawSol = mapping.solicitante !== -1 ? row[mapping.solicitante] : null;
        if (rawSol) availableSolicitantes.add(getNormalizedSolicitante(rawSol));
      }
      if (matchRow(row, "diaSemana")) {
        const rawDia = mapping.diaSemana !== -1 ? row[mapping.diaSemana] : "";
        let norm = normalizeDiaSemanaLabel(rawDia, dateStr);
        if (norm.endsWith(".")) norm = norm.slice(0, -1);
        if (norm !== "OUTRO") availableDiasSemana.add(norm);
      }
      if (matchRow(row, "periodo")) {
        const rawP = mapping.periodo !== -1 ? row[mapping.periodo] : null;
        if (rawP) availablePeriodos.add(getNormalizedPeriodo(rawP));
      }
      if (matchRow(row, "mode")) availableModes.add(getNormalizedMode(row));
      if (matchRow(row, "caracter")) availableCaracters.add(getNormalizedCaracter(row));
      if (matchRow(row, "month")) {
        const parsedDate = parseRowDate(dateStr);
        if (parsedDate) {
          const mNum = parsedDate.getMonth() + 1;
          const labelMonth = [
            "jan.",
            "fev.",
            "mar.",
            "abr.",
            "mai.",
            "jun.",
            "jul.",
            "ago.",
            "set.",
            "out.",
            "nov.",
            "dez."
          ][mNum - 1];
          availableMonths.add(labelMonth);
          availableMonths.add(String(mNum).padStart(2, "0"));
        }
      }
    }

    analyticsResult.availableFilters = {
      bairros: Array.from(availableBairros),
      solicitantes: Array.from(availableSolicitantes),
      diasSemana: Array.from(availableDiasSemana),
      periodos: Array.from(availablePeriodos),
      modes: Array.from(availableModes),
      caracters: Array.from(availableCaracters),
      months: Array.from(availableMonths)
    };

    const yearsCount: Record<string, number> = {};
    for (const r of unified.records) {
      if (r.ano_referencia) {
        const yKey = String(r.ano_referencia);
        yearsCount[yKey] = (yearsCount[yKey] || 0) + 1;
      }
    }

    analyticsResult.sourceMeta = {
      webRecordsCount: unified.webRecordsCount,
      sheetRecordsCount: unified.sheetRecordsCount,
      detectedTabs: baseResult.detectedTabs,
      yearsCount,
      sourceLabel: baseResult.detectedTabs[0] || "Planilha CTTU"
    };

    return res.json(analyticsResult);
  } catch (error: any) {
    console.error("Erro detalhado ao processar dados filtrados:", error);
    return res.status(500).json({ error: "Erro interno no processamento dos dados.", details: error.message });
  }
});

// Import local CSV file (e.g. demandas_consolidadas_2025_2026.csv)
app.post("/api/data/import-csv", (req, res) => {
  try {
    const { csvContent, fileName } = req.body || {};
    if (!csvContent || typeof csvContent !== "string") {
      return res.status(400).json({ error: "Conteúdo CSV inválido." });
    }
    const parsed = parseCSV(csvContent);
    if (parsed.length <= 1) {
      return res.status(400).json({ error: "O arquivo CSV precisa conter cabeçalho e ao menos uma linha de dados." });
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(IMPORTED_CSV_FILE, csvContent, "utf-8");
    fs.writeFileSync(
      IMPORTED_META_FILE,
      JSON.stringify({ fileName: fileName || "demandas_consolidadas_2025_2026.csv", importedAt: new Date().toISOString(), rowsCount: parsed.length - 1 }),
      "utf-8"
    );
    cachedRows = null;
    lastFetchTime = 0;
    return res.json({ success: true, rowsCount: parsed.length - 1, fileName: fileName || "demandas_consolidadas_2025_2026.csv" });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

app.delete("/api/data/import-csv", (_req, res) => {
  try {
    if (fs.existsSync(IMPORTED_CSV_FILE)) fs.unlinkSync(IMPORTED_CSV_FILE);
    if (fs.existsSync(IMPORTED_META_FILE)) fs.unlinkSync(IMPORTED_META_FILE);
    cachedRows = null;
    lastFetchTime = 0;
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// DEMANDAS OPERACIONAIS: DOMÍNIOS AUXILIARES (DEMANDAS_DADOS & DEMANDAS_LOGRADOURO)
// ============================================================================
app.get("/api/demandas/dominios", async (req, res) => {
  try {
    const customSpreadsheetId = req.query.spreadsheetId ? String(req.query.spreadsheetId).trim() : undefined;
    const authHeader = req.headers.authorization;
    const baseResult = await fetchBaseSheetRows(customSpreadsheetId, authHeader, false);
    const { records } = buildUnifiedDataset(baseResult.rows);

    const solicitantesSet = new Set<string>([
      "SERVIÇOS URBANOS",
      "CULTURA E LAZER",
      "MOBILIDADE",
      "ESPAÇOS PÚBLICOS",
      ...baseResult.extraDominios.solicitantes
    ]);
    const bairrosSet = new Set<string>();
    const tiposSet = new Set<string>([
      "PREVENTIVAS",
      "PLANEJADAS",
      "CORRETIVAS",
      "PRESENÇA ESTRATÉGICA",
      "EDUCATIVAS",
      "PROATIVAS",
      ...baseResult.extraDominios.tiposDemanda
    ]);
    const funcoesSet = new Set<string>([
      "ORIENTADOR I",
      "ORIENTADOR II",
      "ORIENTADOR",
      "MOTOCICLISTA",
      ...baseResult.extraDominios.funcoes
    ]);
    const etapasSet = new Set<string>(["3ª M", "3ª T", "M", "T", "N", ...baseResult.extraDominios.etapas]);
    const periodosSet = new Set<string>(["MANHÃ", "TARDE", "NOITE", ...baseResult.extraDominios.periodos]);

    const efetivoMap = new Map<string, { nome: string; matricula: string; funcao: string; etapa: string }>();
    const logradouroMap = new Map<
      string,
      { local: string; endereco: string; complemento: string; bairro: string; frequencia: number }
    >();

    for (const extraLog of baseResult.extraLogradouros) {
      const key = normalizeTextKey(extraLog.local || extraLog.endereco);
      if (key) {
        logradouroMap.set(key, { ...extraLog, frequencia: 1 });
      }
      if (extraLog.bairro) bairrosSet.add(extraLog.bairro);
    }

    for (const r of records) {
      if (r.solicitante) solicitantesSet.add(r.solicitante);
      if (r.bairro && r.bairro !== "OUTRO" && r.bairro !== "BAIRRO") bairrosSet.add(r.bairro);
      if (r.tipo_demanda) tiposSet.add(r.tipo_demanda);
      if (r.funcao) funcoesSet.add(r.funcao);
      if (r.etapa) etapasSet.add(r.etapa);

      if (r.efetivo && r.efetivo !== "EFETIVO" && r.efetivo !== "TOTAL") {
        if (!efetivoMap.has(r.efetivo)) {
          efetivoMap.set(r.efetivo, {
            nome: r.efetivo,
            matricula: r.matricula,
            funcao: r.funcao,
            etapa: r.etapa
          });
        } else if (r.matricula && !efetivoMap.get(r.efetivo)!.matricula) {
          efetivoMap.get(r.efetivo)!.matricula = r.matricula;
        }
      }

      const locKey = normalizeTextKey(r.local || r.endereco);
      if (locKey && locKey !== "LOCAL" && locKey !== "ENDERECO") {
        const existing = logradouroMap.get(locKey);
        if (existing) {
          existing.frequencia++;
        } else {
          logradouroMap.set(locKey, {
            local: r.local || r.endereco,
            endereco: r.endereco || r.local,
            complemento: r.complemento,
            bairro: r.bairro !== "OUTRO" ? r.bairro : "",
            frequencia: 1
          });
        }
      }
    }

    return res.json({
      solicitantes: Array.from(solicitantesSet).filter(Boolean).sort(),
      bairros: Array.from(bairrosSet).filter(Boolean).sort(),
      tiposDemanda: Array.from(tiposSet).filter(Boolean).sort(),
      funcoes: Array.from(funcoesSet).filter(Boolean).sort(),
      etapas: Array.from(etapasSet).filter(Boolean).sort(),
      periodos: Array.from(periodosSet).filter(Boolean),
      efetivos: Array.from(efetivoMap.values()).sort((a, b) => a.nome.localeCompare(b.nome)),
      logradouros: Array.from(logradouroMap.values())
        .sort((a, b) => b.frequencia - a.frequencia)
        .slice(0, 600),
      detectedTabs: baseResult.detectedTabs
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// DEMANDAS OPERACIONAIS: CONSULTA & FILTROS
// ============================================================================
app.get("/api/demandas", async (req, res) => {
  try {
    const customSpreadsheetId = req.query.spreadsheetId ? String(req.query.spreadsheetId).trim() : undefined;
    const authHeader = req.headers.authorization;
    const baseResult = await fetchBaseSheetRows(customSpreadsheetId, authHeader, false);
    const { records } = buildUnifiedDataset(baseResult.rows);

    const search = req.query.search ? normalizeTextKey(String(req.query.search)) : "";
    const solicitante = req.query.solicitante ? String(req.query.solicitante).toUpperCase().trim() : "";
    const bairro = req.query.bairro ? String(req.query.bairro).toUpperCase().trim() : "";
    const tipo = req.query.tipo ? String(req.query.tipo).toUpperCase().trim() : "";
    const periodo = req.query.periodo ? String(req.query.periodo).toUpperCase().trim() : "";
    const origem = req.query.origem ? String(req.query.origem).toUpperCase().trim() : "";
    const onlyDuplicates = req.query.onlyDuplicates === "true";
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10));
    const pageSize = Math.min(100, Math.max(10, parseInt(String(req.query.pageSize || "25"), 10)));

    // Sort newest/web first by default
    const sorted = [...records].reverse();

    const filtered = sorted.filter((r) => {
      if (origem && r.origem !== origem) return false;
      if (solicitante && r.solicitante !== solicitante) return false;
      if (bairro && r.bairro !== bairro) return false;
      if (tipo && !r.tipo_demanda.includes(tipo)) return false;
      if (periodo && r.periodo !== periodo) return false;
      if (onlyDuplicates && !r.possiveis_duplicados) return false;
      if (search) {
        const hay = normalizeTextKey(
          `${r.id_demanda} ${r.data} ${r.bairro} ${r.local} ${r.endereco} ${r.descricao} ${r.efetivo} ${r.solicitante} ${r.tipo_demanda}`
        );
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const startIdx = (page - 1) * pageSize;
    const items = filtered.slice(startIdx, startIdx + pageSize);

    return res.json({
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      webCount: records.filter((r) => r.origem === "WEB").length,
      duplicateCount: records.filter((r) => Boolean(r.possiveis_duplicados)).length
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// TRAVA DE DUPLICIDADE INTELIGENTE
// ============================================================================
app.post("/api/demandas/check-duplicate", async (req, res) => {
  try {
    const { data, local, endereco, descricao, solicitante, excludeId } = req.body || {};
    const customSpreadsheetId = req.query.spreadsheetId ? String(req.query.spreadsheetId).trim() : undefined;
    const authHeader = req.headers.authorization;
    const baseResult = await fetchBaseSheetRows(customSpreadsheetId, authHeader, false);
    const { records } = buildUnifiedDataset(baseResult.rows);

    const meta = computeDateMetadata(data || "");
    const targetLoc = local || endereco || "";
    const targetKey = buildDuplicateKey(meta.data, targetLoc, descricao || "", solicitante || "");

    const matches = records.filter((r) => {
      if (excludeId && r.id_demanda === excludeId) return false;
      const rKey = buildDuplicateKey(r.data, r.local || r.endereco, r.descricao, r.solicitante);
      return rKey === targetKey;
    });

    return res.json({
      hasDuplicate: matches.length > 0,
      matches: matches.slice(0, 5)
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// CADASTRO DE NOVA DEMANDA (COM CÁLCULO AUTOMÁTICO E AUDITORIA)
// ============================================================================
app.post("/api/demandas", async (req, res) => {
  try {
    const body = req.body || {};
    const {
      data,
      hora,
      solicitante,
      bairro,
      endereco,
      complemento,
      local,
      descricao,
      efetivo,
      matricula,
      funcao,
      etapa,
      tipo_demanda,
      motociclista,
      periodo,
      criado_por,
      ignorarDuplicidade
    } = body;

    if (!data || !solicitante || !bairro || !(local || endereco)) {
      return res.status(400).json({
        error: "Campos obrigatórios: Data, Solicitante, Bairro e Local/Endereço."
      });
    }

    const meta = computeDateMetadata(data, hora, periodo);
    const resolvedLocal = (local || (complemento ? `${endereco} x ${complemento}` : endereco)).trim().toUpperCase();
    const resolvedSolicitante = String(solicitante).trim().toUpperCase();
    const resolvedDescricao = String(descricao || "").trim().toUpperCase();

    // Check duplicate lock unless user explicitly confirmed override
    const baseResult = await fetchBaseSheetRows(undefined, undefined, false);
    const { records } = buildUnifiedDataset(baseResult.rows);
    const targetKey = buildDuplicateKey(meta.data, resolvedLocal, resolvedDescricao, resolvedSolicitante);
    const duplicates = records.filter(
      (r) => buildDuplicateKey(r.data, r.local || r.endereco, r.descricao, r.solicitante) === targetKey
    );

    if (duplicates.length > 0 && !ignorarDuplicidade) {
      return res.status(409).json({
        error: "Possível duplicidade detectada para Data + Local + Descrição + Solicitante.",
        duplicateAlert: true,
        matches: duplicates.slice(0, 5)
      });
    }

    const store = loadStore();
    const seq = store.nextSequence;
    store.nextSequence = seq + 1;

    const nowIso = new Date().toISOString();
    const actor = (criado_por || "Operador Web").trim();
    const newId = `DEM-${meta.ano_referencia}-W${String(seq).padStart(4, "0")}`;

    const newRecord: DemandaRecord = {
      id_demanda: newId,
      protocolo: newId,
      ano_referencia: meta.ano_referencia,
      data: meta.data,
      hora: (hora || "07:00").trim(),
      solicitante: resolvedSolicitante,
      bairro: normalizeBairroLabel(bairro),
      endereco: String(endereco || resolvedLocal).trim().toUpperCase(),
      complemento: String(complemento || "").trim().toUpperCase(),
      local: resolvedLocal,
      descricao: resolvedDescricao,
      efetivo: String(efetivo || "").trim().toUpperCase(),
      matricula: String(matricula || "").trim(),
      funcao: String(funcao || "ORIENTADOR I").trim().toUpperCase(),
      etapa: String(etapa || "").trim(),
      tipo_demanda: String(tipo_demanda || "PREVENTIVAS").trim().toUpperCase(),
      motociclista: Boolean(motociclista),
      periodo: meta.periodo,
      dia_semana: meta.dia_semana,
      mes: meta.mes,
      nome_mes: meta.nome_mes,
      possiveis_duplicados: duplicates.length > 0 ? `CONFIRMADO COM SIMILAR (${duplicates.length})` : "",
      origem: "WEB",
      criado_em: nowIso,
      criado_por: actor,
      atualizado_em: nowIso,
      atualizado_por: actor
    };

    store.webRecords.push(newRecord);
    store.historicoAlteracoes.unshift({
      id_auditoria: `AUD-${Date.now()}`,
      id_demanda: newId,
      acao: "CRIACAO",
      usuario: actor,
      data_hora: nowIso,
      resumo: `${newRecord.solicitante} · ${newRecord.bairro} · ${newRecord.local} (${newRecord.data})`
    });
    saveStore(store);

    return res.status(201).json({ record: newRecord });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// EDIÇÃO DE DEMANDA (COM AUDITORIA)
// ============================================================================
app.put("/api/demandas/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const body = req.body || {};
    const store = loadStore();
    const nowIso = new Date().toISOString();
    const actor = (body.atualizado_por || "Operador Web").trim();

    const meta = body.data ? computeDateMetadata(body.data, body.hora, body.periodo) : null;

    const patch: Partial<DemandaRecord> = {
      ...(meta ? {
        data: meta.data,
        ano_referencia: meta.ano_referencia,
        mes: meta.mes,
        nome_mes: meta.nome_mes,
        dia_semana: meta.dia_semana,
        periodo: meta.periodo
      } : {}),
      ...(body.hora !== undefined ? { hora: String(body.hora).trim() } : {}),
      ...(body.solicitante !== undefined ? { solicitante: String(body.solicitante).trim().toUpperCase() } : {}),
      ...(body.bairro !== undefined ? { bairro: normalizeBairroLabel(body.bairro) } : {}),
      ...(body.endereco !== undefined ? { endereco: String(body.endereco).trim().toUpperCase() } : {}),
      ...(body.complemento !== undefined ? { complemento: String(body.complemento).trim().toUpperCase() } : {}),
      ...(body.local !== undefined ? { local: String(body.local).trim().toUpperCase() } : {}),
      ...(body.descricao !== undefined ? { descricao: String(body.descricao).trim().toUpperCase() } : {}),
      ...(body.efetivo !== undefined ? { efetivo: String(body.efetivo).trim().toUpperCase() } : {}),
      ...(body.matricula !== undefined ? { matricula: String(body.matricula).trim() } : {}),
      ...(body.funcao !== undefined ? { funcao: String(body.funcao).trim().toUpperCase() } : {}),
      ...(body.etapa !== undefined ? { etapa: String(body.etapa).trim() } : {}),
      ...(body.tipo_demanda !== undefined ? { tipo_demanda: String(body.tipo_demanda).trim().toUpperCase() } : {}),
      ...(body.motociclista !== undefined ? { motociclista: Boolean(body.motociclista) } : {}),
      atualizado_em: nowIso,
      atualizado_por: actor
    };

    const webIdx = store.webRecords.findIndex((r) => r.id_demanda === id);
    if (webIdx !== -1) {
      store.webRecords[webIdx] = { ...store.webRecords[webIdx], ...patch };
    } else {
      store.editedSheetRecords[id] = {
        ...(store.editedSheetRecords[id] || {}),
        ...patch
      };
    }

    store.historicoAlteracoes.unshift({
      id_auditoria: `AUD-${Date.now()}`,
      id_demanda: id,
      acao: "EDICAO",
      usuario: actor,
      data_hora: nowIso,
      resumo: `Registro ${id} atualizado (${patch.local || patch.bairro || "campos operacionais"})`,
      campos_alterados: Object.keys(patch)
    });
    saveStore(store);

    return res.json({ success: true, id_demanda: id, updated: patch });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// AUDITORIA DE DADOS (DEMANDAS_AUDITORIA_DADOS & DEMANDAS_BAIRROS_CONTAGEM)
// ============================================================================
app.get("/api/demandas/auditoria", async (req, res) => {
  try {
    const customSpreadsheetId = req.query.spreadsheetId ? String(req.query.spreadsheetId).trim() : undefined;
    const authHeader = req.headers.authorization;
    const baseResult = await fetchBaseSheetRows(customSpreadsheetId, authHeader, false);
    const { records, webRecordsCount, sheetRecordsCount, historicoAlteracoes } = buildUnifiedDataset(baseResult.rows);

    const dupMap = new Map<
      string,
      {
        chave: string;
        data: string;
        local: string;
        solicitante: string;
        descricao: string;
        quantidade: number;
        ids: string[];
      }
    >();

    const bairrosContagemMap = new Map<
      string,
      { bairro: string; total: number; preventivas: number; corretivas: number; planejadas: number }
    >();

    let registrosSemBairro = 0;
    let registrosSemEfetivo = 0;
    let registrosSemHora = 0;

    for (const r of records) {
      if (!r.bairro || r.bairro === "OUTRO" || r.bairro === "BAIRRO") registrosSemBairro++;
      if (!r.efetivo) registrosSemEfetivo++;
      if (!r.hora) registrosSemHora++;

      if (r.data && (r.local || r.endereco)) {
        const chave = buildDuplicateKey(r.data, r.local || r.endereco, r.descricao, r.solicitante);
        const existing = dupMap.get(chave);
        if (existing) {
          existing.quantidade++;
          existing.ids.push(r.id_demanda);
        } else {
          dupMap.set(chave, {
            chave,
            data: r.data,
            local: r.local || r.endereco,
            solicitante: r.solicitante,
            descricao: r.descricao || "Sem descrição",
            quantidade: 1,
            ids: [r.id_demanda]
          });
        }
      }

      if (r.bairro && r.bairro !== "OUTRO" && r.bairro !== "BAIRRO") {
        const entry = bairrosContagemMap.get(r.bairro) || {
          bairro: r.bairro,
          total: 0,
          preventivas: 0,
          corretivas: 0,
          planejadas: 0
        };
        entry.total++;
        if (r.tipo_demanda.includes("CORRETIV")) entry.corretivas++;
        else if (r.tipo_demanda.includes("PLANEJAD")) entry.planejadas++;
        else entry.preventivas++;
        bairrosContagemMap.set(r.bairro, entry);
      }
    }

    const duplicidades = Array.from(dupMap.values())
      .filter((g) => g.quantidade > 1)
      .sort((a, b) => b.quantidade - a.quantidade)
      .slice(0, 120);

    const linhasDuplicadas = Array.from(dupMap.values())
      .filter((g) => g.quantidade > 1)
      .reduce((acc, g) => acc + (g.quantidade - 1), 0);

    const bairrosContagem = Array.from(bairrosContagemMap.values()).sort((a, b) => b.total - a.total);

    return res.json({
      resumo: {
        totalRegistros: records.length,
        registrosPlanilha: sheetRecordsCount,
        registrosWeb: webRecordsCount,
        gruposDuplicados: Array.from(dupMap.values()).filter((g) => g.quantidade > 1).length,
        linhasDuplicadas,
        registrosSemBairro,
        registrosSemEfetivo,
        registrosSemHora
      },
      duplicidades,
      bairrosContagem,
      historicoAlteracoes: historicoAlteracoes.slice(0, 100)
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// SINCRONIZAÇÃO COM GOOGLE SHEETS (APPEND DE NOVO REGISTRO COM PRESERVAÇÃO DE COLUNAS)
// ============================================================================
app.post("/api/sheets/append", async (req, res) => {
  const authHeader = req.headers.authorization;
  const { spreadsheetId, sheetName, record } = req.body || {};

  if (!authHeader) {
    return res.status(401).json({ error: "Token Google OAuth ausente." });
  }
  if (!spreadsheetId || !record) {
    return res.status(400).json({ error: "spreadsheetId e record são obrigatórios." });
  }

  try {
    // 1. Inspect target sheet headers so we preserve column alignment exactly
    const metaRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
      headers: { Authorization: authHeader }
    });
    if (!metaRes.ok) {
      throw new Error(`Erro ao ler metadados da planilha (${metaRes.status})`);
    }
    const metaJson = (await metaRes.json()) as any;
    const titles: string[] = (metaJson.sheets || []).map((s: any) => s?.properties?.title).filter(Boolean);
    const targetTab =
      sheetName ||
      titles.find((t) => t.toUpperCase() === `DEMANDAS_${record.ano_referencia || 2026}`) ||
      titles.find((t) => t.toUpperCase() === "DEMANDAS_2026") ||
      titles[0] ||
      "Sheet1";

    const headerRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${targetTab}!A1:AZ1`)}`,
      { headers: { Authorization: authHeader } }
    );
    const headerJson = headerRes.ok ? ((await headerRes.json()) as any) : { values: [[]] };
    const headers: string[] = (headerJson.values && headerJson.values[0]) || [];

    // Ensure audit columns P+ / trailing headers are mapped if present, or build standard row
    const colMap: Record<string, string> = {
      DATA: record.data || "",
      HORA: record.hora || "",
      SOLICITANTE: record.solicitante || "",
      BAIRRO: record.bairro || "",
      ENDEREÇO: record.endereco || "",
      ENDERECO: record.endereco || "",
      COMPLEMENTO: record.complemento || "",
      DESCRIÇÃO: record.descricao || "",
      DESCRICAO: record.descricao || "",
      EFETIVO: record.efetivo || "",
      FUNÇÃO: record.funcao || "",
      FUNCAO: record.funcao || "",
      ETAPA: record.etapa || "",
      DEMANDAS: record.tipo_demanda || "",
      MATRICULA: record.matricula || "",
      QUANTITATIVO: "1",
      PREVENTIVAS: record.tipo_demanda?.includes("PREVENTIV") ? record.descricao || "1" : "",
      PLANEJADAS: record.tipo_demanda?.includes("PLANEJAD") ? record.descricao || "1" : "",
      "PRESENÇA ESTRATEGICA": record.tipo_demanda?.includes("PRESEN") ? record.descricao || "1" : "",
      EDUCATIVAS: record.tipo_demanda?.includes("EDUCATIV") ? record.descricao || "1" : "",
      CORRETIVAS: record.tipo_demanda?.includes("CORRETIV") ? "1" : "",
      PROATIVAS: record.tipo_demanda?.includes("PROATIV") ? "1" : "",
      LOCAL: record.local || "",
      MOTOCICLISTA: record.motociclista ? "1" : "",
      PERIODO: record.periodo || "",
      DIA_SEMANA: record.dia_semana || "",
      MES: String(record.mes || ""),
      NOME_MES: record.nome_mes || "",
      POSSIVEIS_DUPLICADOS: record.possiveis_duplicados || "",
      ID_DEMANDA: record.id_demanda || "",
      CRIADO_EM: record.criado_em || "",
      CRIADO_POR: record.criado_por || "",
      ATUALIZADO_EM: record.atualizado_em || "",
      ATUALIZADO_POR: record.atualizado_por || ""
    };

    const rowValues =
      headers.length > 0
        ? headers.map((h) => colMap[String(h).toUpperCase().trim()] ?? "")
        : [
            record.data,
            record.hora,
            record.solicitante,
            record.bairro,
            record.endereco,
            record.complemento,
            record.descricao,
            record.efetivo,
            record.funcao,
            record.etapa,
            record.tipo_demanda,
            record.matricula,
            "1",
            record.local,
            record.motociclista ? "1" : "",
            record.periodo,
            record.dia_semana,
            String(record.mes),
            record.nome_mes,
            record.id_demanda,
            record.criado_em,
            record.criado_por,
            record.atualizado_em,
            record.atualizado_por
          ];

    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${targetTab}!A1`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

    const appendRes = await fetch(appendUrl, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ values: [rowValues] })
    });

    if (!appendRes.ok) {
      const errText = await appendRes.text();
      throw new Error(`Falha ao gravar na aba ${targetTab}: ${errText}`);
    }

    const store = loadStore();
    store.historicoAlteracoes.unshift({
      id_auditoria: `AUD-${Date.now()}`,
      id_demanda: record.id_demanda,
      acao: "SINCRONIZACAO_SHEETS",
      usuario: record.criado_por || "Operador Web",
      data_hora: new Date().toISOString(),
      resumo: `Enviado para aba ${targetTab} do Google Sheets`
    });
    saveStore(store);

    return res.json({ success: true, targetTab });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// EXPORTAÇÃO CSV CONSOLIDADA (BACKUP & LOOKER STUDIO)
// ============================================================================
app.get("/api/demandas/export/csv", async (req, res) => {
  try {
    const baseResult = await fetchBaseSheetRows(undefined, undefined, false);
    const { records } = buildUnifiedDataset(baseResult.rows);

    const exportHeaders = [
      "DATA",
      "HORA",
      "SOLICITANTE",
      "BAIRRO",
      "ENDEREÇO",
      "COMPLEMENTO",
      "DESCRIÇÃO",
      "EFETIVO",
      "FUNÇÃO",
      "ETAPA",
      "DEMANDAS",
      "MATRICULA",
      "LOCAL",
      "MOTOCICLISTA",
      "PERIODO",
      "DIA_SEMANA",
      "MES",
      "NOME_MES",
      "possiveis_duplicados",
      "id_demanda",
      "criado_em",
      "criado_por",
      "atualizado_em",
      "atualizado_por"
    ];

    const escapeCsv = (val: string | number | boolean | undefined) => {
      const s = String(val ?? "");
      if (s.includes(",") || s.includes('"') || s.includes("\n")) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const lines = [exportHeaders.join(",")];
    for (const r of records) {
      lines.push(
        [
          r.data,
          r.hora,
          r.solicitante,
          r.bairro,
          r.endereco,
          r.complemento,
          r.descricao,
          r.efetivo,
          r.funcao,
          r.etapa,
          r.tipo_demanda,
          r.matricula,
          r.local,
          r.motociclista ? "1" : "",
          r.periodo,
          r.dia_semana,
          r.mes,
          r.nome_mes,
          r.possiveis_duplicados,
          r.id_demanda,
          r.criado_em,
          r.criado_por,
          r.atualizado_em,
          r.atualizado_por
        ]
          .map(escapeCsv)
          .join(",")
      );
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="DEMANDAS_CONSOLIDADO_BACKUP.csv"');
    return res.send("\uFEFF" + lines.join("\n"));
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// GERADOR DO CÓDIGO.GS (CENÁRIO A — HÍBRIDO SEGURO PARA GOOGLE APPS SCRIPT)
// ============================================================================
app.get("/api/demandas/apps-script", (_req, res) => {
  const codigoGs = `/**
 * SISTEMA DE GESTÃO DE DEMANDAS OPERACIONAIS - CTTU RECIFE
 * Cenário A (Híbrido Seguro) - Compatível com DEMANDAS_2022..2027, DEMANDAS_DADOS, DEMANDAS_LOGRADOURO
 */

const CONFIG = {
  ABA_ATIVA: "DEMANDAS_2026",
  ABA_DADOS: "DEMANDAS_DADOS",
  ABA_LOGRADOURO: "DEMANDAS_LOGRADOURO",
  COLUNAS_AUDITORIA: ["id_demanda", "criado_em", "criado_por", "atualizado_em", "atualizado_por"]
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Index")
    .setTitle("Gestão de Demandas CTTU")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function garantirColunasAuditoria(sheet) {
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  let colMap = {};
  headers.forEach((h, i) => { colMap[String(h).trim().toLowerCase()] = i + 1; });

  CONFIG.COLUNAS_AUDITORIA.forEach((colName) => {
    if (!colMap[colName]) {
      const nextCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, nextCol).setValue(colName);
      colMap[colName] = nextCol;
    }
  });
  return colMap;
}

function calcularMetadadosData(dataISO, horaStr) {
  const partes = String(dataISO).split("-");
  const dt = partes.length === 3 ? new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2])) : new Date();
  const meses = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  const dias = ["Domingo","Segunda-Feira","Terça-Feira","Quarta-Feira","Quinta-Feira","Sexta-Feira","Sábado"];
  const h = Number(String(horaStr || "07:00").split(":")[0]);
  const periodo = h >= 5 && h < 12 ? "MANHÃ" : (h >= 12 && h < 18 ? "TARDE" : "NOITE");
  return {
    dataBR: Utilities.formatDate(dt, Session.getScriptTimeZone(), "dd/MM/yyyy"),
    ano: dt.getFullYear(),
    mesNum: dt.getMonth() + 1,
    mesNome: meses[dt.getMonth()],
    diaSemana: dias[dt.getDay()],
    periodo: periodo
  };
}

function salvarNovaDemanda(payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const abaNome = "DEMANDAS_" + (payload.ano || new Date().getFullYear());
  const sheet = ss.getSheetByName(abaNome) || ss.getSheetByName(CONFIG.ABA_ATIVA);
  const colMap = garantirColunasAuditoria(sheet);
  const meta = calcularMetadadosData(payload.dataISO, payload.hora);

  // Trava de Duplicidade Inteligente: data + local + descricao + solicitante
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim().toUpperCase());
  const idxData = headers.indexOf("DATA");
  const idxLocal = headers.indexOf("LOCAL");
  const idxDesc = headers.indexOf("DESCRIÇÃO");
  const idxSol = headers.indexOf("SOLICITANTE");

  if (!payload.forcarCadastro) {
    for (let i = 1; i < values.length; i++) {
      const r = values[i];
      if (String(r[idxData]).trim() === meta.dataBR &&
          String(r[idxLocal]).trim().toUpperCase() === String(payload.local).trim().toUpperCase() &&
          String(r[idxDesc]).trim().toUpperCase() === String(payload.descricao).trim().toUpperCase() &&
          String(r[idxSol]).trim().toUpperCase() === String(payload.solicitante).trim().toUpperCase()) {
        return { duplicado: true, linha: i + 1 };
      }
    }
  }

  const agora = new Date().toISOString();
  const usuario = Session.getActiveUser().getEmail() || "Operador";
  const novoId = "DEM-" + meta.ano + "-" + Utilities.getUuid().slice(0, 6).toUpperCase();

  const novaLinha = new Array(sheet.getLastColumn()).fill("");
  const setByName = (names, val) => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) novaLinha[idx] = val;
    }
  };

  setByName(["DATA"], meta.dataBR);
  setByName(["HORA"], payload.hora || "07:00");
  setByName(["SOLICITANTE"], String(payload.solicitante).toUpperCase());
  setByName(["BAIRRO"], String(payload.bairro).toUpperCase());
  setByName(["ENDEREÇO", "ENDERECO"], String(payload.endereco).toUpperCase());
  setByName(["COMPLEMENTO"], String(payload.complemento || "").toUpperCase());
  setByName(["DESCRIÇÃO", "DESCRICAO"], String(payload.descricao || "").toUpperCase());
  setByName(["EFETIVO"], String(payload.efetivo || "").toUpperCase());
  setByName(["FUNÇÃO", "FUNCAO"], String(payload.funcao || "ORIENTADOR I").toUpperCase());
  setByName(["ETAPA"], String(payload.etapa || ""));
  setByName(["DEMANDAS"], String(payload.tipoDemanda || "PREVENTIVAS").toUpperCase());
  setByName(["LOCAL"], String(payload.local).toUpperCase());
  setByName(["PERIODO"], payload.periodo || meta.periodo);
  setByName(["DIA_SEMANA"], meta.diaSemana);
  setByName(["MES"], meta.mesNum);
  setByName(["NOME_MES"], meta.mesNome);

  novaLinha[colMap["id_demanda"] - 1] = novoId;
  novaLinha[colMap["criado_em"] - 1] = agora;
  novaLinha[colMap["criado_por"] - 1] = usuario;
  novaLinha[colMap["atualizado_em"] - 1] = agora;
  novaLinha[colMap["atualizado_por"] - 1] = usuario;

  sheet.appendRow(novaLinha);
  return { duplicado: false, id_demanda: novoId };
}
`;

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="Codigo.gs"');
  return res.send(codigoGs);
});

app.get("/api/efetivo-fixo", async (_req, res) => {
  try {
    const response = await fetch(EFETIVO_FIXO_URL);
    if (!response.ok) throw new Error("Falha ao buscar dados do efetivo fixo.");
    const text = await response.text();
    const lines = text.split("\n");
    const data: any[] = [];

    function parseCSVLine(line: string) {
      const result = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"' && line[i + 1] === '"') {
          current += '"';
          i++;
        } else if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === "," && !inQuotes) {
          result.push(current);
          current = "";
        } else {
          current += char;
        }
      }
      result.push(current);
      return result;
    }

    for (let i = 3; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols = parseCSVLine(line);
      if (cols.length < 10) continue;

      const loc = cols[9].replace(/"/g, "").trim();
      let lat = null,
        lng = null;
      if (loc && loc !== "-") {
        const parts = loc.split(",");
        if (parts.length === 2) {
          lat = parseFloat(parts[0].trim());
          lng = parseFloat(parts[1].trim());
        }
      }

      data.push({
        nome: cols[2].trim(),
        cargo: cols[3].trim(),
        etapa: cols[4].trim(),
        contato: cols[5].trim(),
        localApoio: cols[6].trim(),
        especifico: cols[7].trim(),
        horario: cols[8].trim(),
        lat,
        lng,
        foto: cols[10] ? cols[10].trim() : ""
      });
    }
    res.json(data);
  } catch (error: any) {
    console.error("Erro ao carregar escala de efetivo fixo:", error.message);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint to run AI Analysis via Gemini
app.post("/api/ai/analyze", async (req, res) => {
  const { systemPrompt, userQuery } = req.body;

  if (!systemPrompt || !userQuery) {
    return res.status(400).json({ error: "Parâmetros systemPrompt e userQuery são obrigatórios." });
  }

  const modelsToTry = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash", "gemini-3.5-flash"];
  let lastError: any = null;

  for (const modelName of modelsToTry) {
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: modelName,
        contents: userQuery,
        config: {
          systemInstruction: systemPrompt,
          temperature: 0.4
        }
      });

      const answer = response.text || "Sem resposta do modelo.";
      return res.json({ result: answer });
    } catch (error: any) {
      console.warn(`Falha na API do Gemini com o modelo ${modelName}:`, error.message || error);
      lastError = error;
    }
  }

  console.error("Erro final em todos os modelos do Gemini:", lastError?.message || lastError);
  return res.status(500).json({
    error: lastError?.message || "Erro de comunicação com a Inteligência Artificial após tentar múltiplos modelos."
  });
});

// API Health Check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: new Date() });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Full-Stack Server] Executando com sucesso em http://0.0.0.0:${PORT}`);
  });
}

startServer();
