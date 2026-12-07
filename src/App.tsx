import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Sun, 
  Moon, 
  TrendingUp, 
  MapPin, 
  Users, 
  Brain, 
  Sparkles, 
  AlertTriangle, 
  Search, 
  Database, 
  FileText, 
  RefreshCw, 
  Clock, 
  Calendar,
  ArrowRight,  
  Activity,
  Award,
  ShieldCheck,
  ChevronRight,
  TrendingDown,
  ThumbsUp,
  Download,
  Navigation,
  XCircle,
  X,
  Check,
  PlusCircle,
  ClipboardList
} from "lucide-react";
import { exportToPDF } from "./utils/pdfExport";
import EfetivoFixoMap from "./components/EfetivoFixoMap";
import GestaoDemandas from "./components/GestaoDemandas";
import type { DashboardData } from "./types";
import { initAuth, googleSignIn, logout, getAccessToken } from "./utils/googleAuth";
import type { User } from "firebase/auth";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  PieChart,
  Pie,
  Cell,
  Legend,
  ReferenceLine,
  LabelList
} from "recharts";

const getAgentPhoto = (nome: string, dynamicPhotoUrl?: string) => {
  const nameLower = nome.toLowerCase();

  // Hardcoded overrides for specific users provided by user
  if (nameLower.includes("abimael lucas")) {
    return "https://lh3.googleusercontent.com/d/1W4J7pW_48mxBxcHG7UokPXvG-QTr2bdd";
  }
  if (nameLower.includes("adailton albertino")) {
    return "https://lh3.googleusercontent.com/d/184l4pbaacBPDQc46itYkfow8ZSP3xFtx";
  }

  if (dynamicPhotoUrl && dynamicPhotoUrl.trim() !== "" && dynamicPhotoUrl.startsWith("http")) {
    // Handle Google Drive links
    if (dynamicPhotoUrl.includes('drive.google.com')) {
      const fileId = dynamicPhotoUrl.match(/[-\w]{25,}/);
      if (fileId) return `https://lh3.googleusercontent.com/d/${fileId[0]}`;
    }
    return dynamicPhotoUrl;
  }
  if (nameLower.includes("josé c") || nameLower.includes("jose c")) return "https://i.pravatar.cc/150?img=11";
  if (nameLower.includes("ubirajara")) return "https://i.pravatar.cc/150?img=12";
  if (nameLower.includes("elias")) return "https://i.pravatar.cc/150?img=13";
  if (nameLower.includes("erikles") || nameLower.includes("adriano")) return "https://i.pravatar.cc/150?img=14";
  if (nameLower.includes("jakson") || nameLower.includes("jackson") || nameLower.includes("arruda")) return "https://i.pravatar.cc/150?img=15";
  if (nameLower.includes("marcos")) return "https://i.pravatar.cc/150?img=16";
  if (nameLower.includes("pedro")) return "https://i.pravatar.cc/150?img=68";
  
  // Dynamically assign based on name char codes if none match
  let hash = 0;
  for (let i = 0; i < nome.length; i++) {
    hash = nome.charCodeAt(i) + ((hash << 5) - hash);
  }
  const imgId = Math.abs(hash % 70) + 1;
  return `https://i.pravatar.cc/150?img=${imgId}`;
};

// Custom tooltip for turnos/periodos analysis
const CustomTurnTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    const colors = ["#0ea5e9", "#6366f1", "#8b5cf6"];
    let color = "#6366f1";
    let desc = "";
    if (data.label === "Manhã") {
      color = "#0ea5e9";
      desc = "Pico matutino de trânsito e fluxo de serviços";
    } else if (data.label === "Tarde") {
      color = "#6366f1";
      desc = "Pico vespertino e movimentação comercial/escolar";
    } else if (data.label === "Noite") {
      color = "#8b5cf6";
      desc = "Rondas preventivas e suporte a eventos noturnos";
    }

    return (
      <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl shadow-xl backdrop-blur-md max-w-[220px]">
        <div className="flex items-center space-x-2 mb-1.5">
          <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: color }}></span>
          <span className="text-[11px] font-bold text-white font-display uppercase tracking-wider">{data.label}</span>
        </div>
        <p className="text-xs text-slate-300 font-medium mb-1">
          Atendimentos: <span className="text-white font-bold">{data.total?.toLocaleString() || 0}</span>
        </p>
        <p className="text-[10px] text-slate-400 leading-relaxed font-sans">{desc}</p>
      </div>
    );
  }
  return null;
};

export default function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"visao-geral" | "demandas" | "geografia" | "efetivo" | "escala-efetivo-fixo" | "planejamento-ia">("visao-geral");
  const [demandasInitialView, setDemandasInitialView] = useState<"nova" | "consultar" | "auditoria" | "integracao">("nova");
  const [isDark, setIsDark] = useState(false);

  // Filter States
  const [bairroFilter, setBairroFilter] = useState("");
  const [enderecoFilter, setEnderecoFilter] = useState("");
  const [selectedBairro, setSelectedBairro] = useState<string | null>(null);
  const [selectedDiaSemana, setSelectedDiaSemana] = useState<string | null>(null);
  const [selectedSolicitante, setSelectedSolicitante] = useState<string | null>(null);
  const [selectedPeriodo, setSelectedPeriodo] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] = useState<string | null>(null);
  const [selectedCaracter, setSelectedCaracter] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [efetivoFilter, setEfetivoFilter] = useState("");
  const [geoViewMode, setGeoViewMode] = useState<"mapa" | "pontos">("mapa");
  const [isExploded, setIsExploded] = useState(false);
  const [hoveredMapBairro, setHoveredMapBairro] = useState<string | null>(null);

  // Date Range Filter States (supports 2025-2026 consolidated dataset)
  const [startDate, setStartDate] = useState("2025-01-01");
  const [endDate, setEndDate] = useState("2026-12-31");

  // Selection state for Efetivo tab
  const [selectedAgentIndex, setSelectedAgentIndex] = useState<number | null>(null);
  const [agentAiLoading, setAgentAiLoading] = useState(false);
  const [agentAiResult, setAgentAiResult] = useState<string | null>(null);
  const [agentSectorFilter, setAgentSectorFilter] = useState<string | null>(null);
  const [agentSituationsGrouping, setAgentSituationsGrouping] = useState<"none" | "local">("local");

  // Simulation & Custom Query States
  const [selectedScenario, setSelectedScenario] = useState("carnaval_recife");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState("");

  // Google Sheets Integration States
  const [showSheetsModal, setShowSheetsModal] = useState(false);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [sheetsList, setSheetsList] = useState<Array<{ id: string; name: string }>>([]);
  const [sheetsLoading, setSheetsLoading] = useState(false);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState("");
  const [customSpreadsheetUrl, setCustomSpreadsheetUrl] = useState("");
  const [sheetsSearchQuery, setSheetsSearchQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [activeSpreadsheetId, setActiveSpreadsheetId] = useState<string | null>(null);
  const [activeSpreadsheetName, setActiveSpreadsheetName] = useState<string | null>(null);

  // Helper to extract spreadsheet ID or normalize published CSV/pubhtml URL
  const extractSpreadsheetId = (urlOrId: string): string => {
    const clean = urlOrId.trim();
    if (!clean) return "";
    if (clean.startsWith("http") && clean.includes("/d/e/")) {
      let csvUrl = clean;
      if (csvUrl.includes("/pubhtml")) {
        csvUrl = csvUrl.replace("/pubhtml", "/pub");
      }
      if (!csvUrl.includes("output=csv")) {
        csvUrl += csvUrl.includes("?") ? "&output=csv" : "?output=csv";
      }
      return csvUrl;
    }
    if (clean.includes("/d/")) {
      const parts = clean.split("/d/");
      if (parts[1]) {
        return parts[1].split("/")[0];
      }
    }
    return clean;
  };

  // Fetch metrics from Express server
  const loadStats = async (
    reload = false, 
    start = startDate, 
    end = endDate,
    diaSemana = selectedDiaSemana,
    solicitante = selectedSolicitante,
    bairro = selectedBairro,
    periodo = selectedPeriodo,
    mode = selectedMode,
    caracter = selectedCaracter,
    month = selectedMonth,
    spreadsheetId = activeSpreadsheetId,
    token = accessToken
  ) => {
    if (reload) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);

    try {
      let url = `/api/data?reload=${reload}&startDate=${start}&endDate=${end}`;
      if (diaSemana) {
        url += `&diaSemana=${encodeURIComponent(diaSemana)}`;
      }
      if (solicitante) {
        url += `&solicitante=${encodeURIComponent(solicitante)}`;
      }
      if (bairro) {
        url += `&bairro=${encodeURIComponent(bairro)}`;
      }
      if (periodo) {
        url += `&periodo=${encodeURIComponent(periodo)}`;
      }
      if (mode) {
        url += `&mode=${encodeURIComponent(mode)}`;
      }
      if (caracter) {
        url += `&caracter=${encodeURIComponent(caracter)}`;
      }
      if (month) {
        url += `&month=${encodeURIComponent(month)}`;
      }
      if (spreadsheetId) {
        url += `&spreadsheetId=${encodeURIComponent(spreadsheetId)}`;
      }

      const headers: Record<string, string> = {};
      if (spreadsheetId && token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch(url, { headers });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Não foi possível carregar os dados da planilha do Google.");
      }
      const payload: DashboardData = await res.json();
      setData(payload);
      // Automatically select Pedro Silva or the top ranking agent to showcase the card on load
      if (payload.efetivos && payload.efetivos.length > 0) {
        const defaultIndex = payload.efetivos.findIndex(
          emp => emp.nome.toUpperCase().includes("PEDRO SILVA") || emp.rank === 1
        );
        setSelectedAgentIndex(defaultIndex !== -1 ? defaultIndex : 0);
      } else {
        setSelectedAgentIndex(null);
      }
      return true;
    } catch (err: any) {
      setError(err.message || "Erro de conexão com o painel.");
      return false;
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleSelectBairro = (bairro: string | null) => {
    setSelectedBairro(bairro);
    loadStats(false, startDate, endDate, selectedDiaSemana, selectedSolicitante, bairro, selectedPeriodo, selectedMode, selectedCaracter, selectedMonth);
  };

  const handleSelectDiaSemana = (dia: string | null) => {
    setSelectedDiaSemana(dia);
    loadStats(false, startDate, endDate, dia, selectedSolicitante, selectedBairro, selectedPeriodo, selectedMode, selectedCaracter, selectedMonth);
  };

  const handleSelectSolicitante = (solicitante: string | null) => {
    setSelectedSolicitante(solicitante);
    loadStats(false, startDate, endDate, selectedDiaSemana, solicitante, selectedBairro, selectedPeriodo, selectedMode, selectedCaracter, selectedMonth);
  };

  const handleSelectPeriodo = (periodo: string | null) => {
    setSelectedPeriodo(periodo);
    loadStats(false, startDate, endDate, selectedDiaSemana, selectedSolicitante, selectedBairro, periodo, selectedMode, selectedCaracter, selectedMonth);
  };

  const handleSelectMode = (mode: string | null) => {
    setSelectedMode(mode);
    loadStats(false, startDate, endDate, selectedDiaSemana, selectedSolicitante, selectedBairro, selectedPeriodo, mode, selectedCaracter, selectedMonth);
  };

  const handleSelectCaracter = (caracter: string | null) => {
    setSelectedCaracter(caracter);
    loadStats(false, startDate, endDate, selectedDiaSemana, selectedSolicitante, selectedBairro, selectedPeriodo, selectedMode, caracter, selectedMonth);
  };

  const handleSelectMonth = (month: string | null) => {
    setSelectedMonth(month);
    loadStats(false, startDate, endDate, selectedDiaSemana, selectedSolicitante, selectedBairro, selectedPeriodo, selectedMode, selectedCaracter, month);
  };

  // Fetch spreadsheets list from Google Drive
  const fetchSpreadsheets = async (token: string) => {
    setSheetsLoading(true);
    try {
      const response = await fetch(
        "https://www.googleapis.com/drive/v3/files?q=mimeType%3D%27application%2Fvnd.google-apps.spreadsheet%27&pageSize=40",
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (!response.ok) {
        throw new Error("Falha ao carregar planilhas do Google Drive.");
      }
      const driveData = await response.json();
      const files: Array<{ id: string; name: string }> = (driveData.files || []).map((f: any) => ({
        id: f.id,
        name: f.name
      }));
      setSheetsList(files);
      const preferred =
        files.find((f) => f.name.toLowerCase().includes("demandas_consolidadas_2025_2026")) ||
        files.find((f) => f.name.toLowerCase().includes("consolidad")) ||
        files.find((f) => f.name.toLowerCase().includes("demandas"));
      if (preferred) {
        setSelectedSpreadsheetId(preferred.id);
      }
    } catch (err: any) {
      console.error("Erro ao buscar planilhas:", err);
      setSyncError("Não foi possível carregar as planilhas do seu Drive.");
    } finally {
      setSheetsLoading(false);
    }
  };

  // Google Login Trigger
  const handleGoogleLogin = async () => {
    setSheetsLoading(true);
    setSyncError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setAccessToken(result.accessToken);
        await fetchSpreadsheets(result.accessToken);
      }
    } catch (err: any) {
      console.error("Erro ao fazer login:", err);
      setSyncError(err.message || "Erro no login com o Google.");
    } finally {
      setSheetsLoading(false);
    }
  };

  // Google Logout Trigger
  const handleGoogleLogout = async () => {
    try {
      await logout();
      setGoogleUser(null);
      setAccessToken(null);
      setSheetsList([]);
      setActiveSpreadsheetId(null);
      setActiveSpreadsheetName(null);
      setSelectedSpreadsheetId("");
      setSyncStatus("idle");
      // Reload using public defaults
      loadStats(true, startDate, endDate, selectedDiaSemana, selectedSolicitante, selectedBairro, selectedPeriodo, selectedMode, selectedCaracter, selectedMonth, null, null);
    } catch (err: any) {
      console.error("Erro no logout:", err);
    }
  };

  // Trigger Sheet Sync
  const handleSyncSpreadsheet = async (targetId?: string) => {
    const idToSync = targetId || selectedSpreadsheetId || extractSpreadsheetId(customSpreadsheetUrl);
    if (!idToSync) {
      setSyncError("Por favor, selecione uma planilha ou insira uma URL/ID válido.");
      return;
    }

    setSyncStatus("loading");
    setSyncError(null);

    try {
      let sheetName = "Planilha Customizada";
      const matched = sheetsList.find(s => s.id === idToSync);
      if (matched) {
        sheetName = matched.name;
      } else if (accessToken) {
        const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${idToSync}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (response.ok) {
          const meta = await response.json();
          sheetName = meta.properties?.title || "Planilha Customizada";
        }
      }

      const success = await loadStats(
        true,
        startDate,
        endDate,
        selectedDiaSemana,
        selectedSolicitante,
        selectedBairro,
        selectedPeriodo,
        selectedMode,
        selectedCaracter,
        selectedMonth,
        idToSync,
        accessToken
      );

      if (!success) {
        throw new Error("Erro de leitura da planilha. Certifique-se de que o ID/URL é válido, de que a sua conta Google tem permissão de leitura sobre ela e de que ela contém dados operacionais.");
      }

      setActiveSpreadsheetId(idToSync);
      setActiveSpreadsheetName(sheetName);
      setSyncStatus("success");
    } catch (err: any) {
      console.error("Erro na sincronização:", err);
      setSyncStatus("error");
      setSyncError(err.message || "Erro ao ler os dados da planilha. Verifique a estrutura das colunas.");
    }
  };

  // Reset back to public sheet
  const handleResetToDefault = async () => {
    setActiveSpreadsheetId(null);
    setActiveSpreadsheetName(null);
    setSelectedSpreadsheetId("");
    setCustomSpreadsheetUrl("");
    setSyncStatus("idle");
    setSyncError(null);
    await fetch("/api/data/import-csv", { method: "DELETE" }).catch(() => null);
    await loadStats(
      true,
      startDate,
      endDate,
      selectedDiaSemana,
      selectedSolicitante,
      selectedBairro,
      selectedPeriodo,
      selectedMode,
      selectedCaracter,
      selectedMonth,
      null,
      null
    );
  };

  // Import local CSV (e.g. demandas_consolidadas_2025_2026.csv)
  const handleImportLocalCsv = async (file: File) => {
    setSyncStatus("loading");
    setSyncError(null);
    try {
      const csvContent = await file.text();
      const res = await fetch("/api/data/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvContent, fileName: file.name })
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Erro ao importar CSV.");
      }
      setActiveSpreadsheetId(null);
      setActiveSpreadsheetName(file.name);
      await loadStats(true, "2025-01-01", "2026-12-31");
      setStartDate("2025-01-01");
      setEndDate("2026-12-31");
      setSyncStatus("success");
    } catch (err: any) {
      setSyncStatus("error");
      setSyncError(err.message || "Falha ao processar arquivo CSV.");
    }
  };

  const handleClearAllFilters = () => {
    setSelectedBairro(null);
    setSelectedDiaSemana(null);
    setSelectedSolicitante(null);
    setSelectedPeriodo(null);
    setSelectedMode(null);
    setSelectedCaracter(null);
    setSelectedMonth(null);
    loadStats(false, startDate, endDate, null, null, null, null, null, null, null);
  };

  useEffect(() => {
    // Initial fetch covering 2025-2026 consolidated range
    loadStats(false, "2025-01-01", "2026-12-31");

    // Listen for Auth changes and restore session in memory
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        fetchSpreadsheets(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
      }
    );

    // Set default theme to Light (Looker Studio palette) while preserving dark mode toggle
    setIsDark(false);
    document.documentElement.classList.remove("dark");
    document.documentElement.classList.add("light");

    // Gracefully handle benign HMR websocket/dev errors to prevent intrusive overlays
    const handleGlobalRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason?.message || String(event.reason || "");
      if (
        reason.toLowerCase().includes("websocket") ||
        reason.toLowerCase().includes("hmr") ||
        reason.toLowerCase().includes("vite")
      ) {
        event.preventDefault();
        console.warn("Muted benign HMR/WebSocket rejection:", reason);
      }
    };

    const handleGlobalError = (event: ErrorEvent) => {
      const message = event.message || "";
      if (
        message.toLowerCase().includes("websocket") ||
        message.toLowerCase().includes("hmr") ||
        message.toLowerCase().includes("vite")
      ) {
        event.preventDefault();
        console.warn("Muted benign HMR/WebSocket error:", message);
      }
    };

    window.addEventListener("unhandledrejection", handleGlobalRejection);
    window.addEventListener("error", handleGlobalError);

    return () => {
      unsubscribe();
      window.removeEventListener("unhandledrejection", handleGlobalRejection);
      window.removeEventListener("error", handleGlobalError);
    };
  }, []);

  // Background Auto-Refresh every 3 minutes (180000ms) to keep data updated recurrently
  useEffect(() => {
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible" && !isLoading && !isRefreshing) {
        console.log("Auto-refreshing dashboard data...");
        loadStats(true);
      }
    }, 180000); // 3 minutes

    return () => clearInterval(intervalId);
  }, [startDate, endDate, selectedDiaSemana, selectedSolicitante, selectedBairro, selectedPeriodo, selectedMode, selectedCaracter, selectedMonth, activeSpreadsheetId, accessToken]);

  // Theme Toggler
  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add("dark");
        document.documentElement.classList.remove("light");
      } else {
        document.documentElement.classList.remove("dark");
        document.documentElement.classList.add("light");
      }
      return next;
    });
  };

  // Helper parser for markdown response from Gemini to styled safe HTML
  const formatMarkdown = (text: string): string => {
    let html = text;

    // Simple table parser before standard line-by-line paragraph wrapping
    const tableRegex = /((?:\|[^\n]*\|(?:\n|$))+)/g;
    html = html.replace(tableRegex, (match) => {
      const rows = match.trim().split("\n");
      const htmlRows = rows.map((row, rIdx) => {
        if (row.includes("---")) return ""; // ignore separator rows
        const cells = row.split("|").map(c => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
        const cellTag = rIdx === 0 ? "th" : "td";
        const thClass = "px-3 py-1.5 bg-slate-100 dark:bg-slate-800 font-bold text-left border border-slate-200/50 dark:border-slate-700/60 text-slate-800 dark:text-slate-150";
        const tdClass = "px-3 py-1.5 text-left border border-slate-200/50 dark:border-slate-700/50 text-slate-600 dark:text-slate-300";
        const cellMarkup = cells.map(cell => `<${cellTag} class="${rIdx === 0 ? thClass : tdClass}">${cell}</${cellTag}>`).join("");
        return `<tr class="${rIdx % 2 === 0 ? "bg-slate-50/50 dark:bg-slate-900/40" : ""}">${cellMarkup}</tr>`;
      }).filter(r => r !== "").join("");
      return `<div class="my-3.5 overflow-x-auto border border-slate-200/50 dark:border-slate-800/80 rounded-xl"><table class="min-w-full text-[10.5px] border-collapse">${htmlRows}</table></div>`;
    });

    // Blockquote handling (lines starting with >)
    html = html.replace(/^\s*>\s+(.*?)$/gm, '<div class="pl-3.5 border-l-3 border-indigo-500 italic text-slate-700 dark:text-indigo-350 bg-indigo-50/30 dark:bg-slate-950/40 py-1 px-2.5 rounded-r-lg my-3">$1</div>');

    // Section Titles
    html = html.replace(/### (.*?)\n/g, '<h4 class="font-display font-bold text-xs text-brand-500 dark:text-sky-450 mt-4 mb-1.5 flex items-center space-x-1"><span>✦</span> <span>$1</span></h4>');
    html = html.replace(/## (.*?)\n/g, '<h3 class="font-display font-bold text-sm text-slate-800 dark:text-slate-100 mt-5 border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">$1</h3>');
    html = html.replace(/# (.*?)\n/g, '<h2 class="font-display font-extrabold text-base text-slate-900 dark:text-slate-50 mt-6 pb-2 mb-3 border-b border-slate-200 dark:border-slate-700">$1</h2>');

    // Bold text
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-slate-900 dark:text-slate-150 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">$1</strong>');
    
    // Unordered item list formatting
    html = html.replace(/^\s*[\-\*]\s+(.*?)$/gm, '<li class="ml-4 list-disc text-slate-600 dark:text-slate-300 text-xs mb-1">$1</li>');

    // Wrap paragraphs - only wrap lines that are not part of HTML tables/headers/lists
    const blocks = html.split("\n");
    const output = blocks.map(block => {
      const b = block.trim();
      if (b.startsWith("<li") || b.startsWith("<h") || b.startsWith("<div") || b.startsWith("<table") || b.startsWith("<tr") || b.startsWith("<thead") || b.startsWith("<tbody") || b.startsWith("<th") || b.startsWith("<td") || b.startsWith("</div") || b.startsWith("</table") || b.startsWith("</tr") || b.startsWith("</thead") || b.startsWith("</tbody")) return block;
      if (!b) return "";
      return `<p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-1.5">${block}</p>`;
    }).join("");

    return output;
  };

  // Trigger professional evaluation of specific orientation agent
  const generateAgentRemarks = async (agentName: string, rank: number, valor: number, cargo: string, escala: string) => {
    setAgentAiLoading(true);
    setAgentAiResult(null);

    const systemPrompt = `Você é o Diretor Operacional de Recursos Humanos e Engenheiro de Tráfego CTTU Recife. Redija um parecer de feedback formal, técnico e motivador para o orientador selecionado de trânsito em campo (máximo 140 palavras).`;
    const userQuery = `Gere uma avaliação de desempenho institucional de 2026 para o orientador de trânsito ${agentName}, ocupando a função de ${cargo}, escala de Turno ${escala}. Ele concluiu as auditorias internas com ${valor} contatos e atendimentos registrados, posicionando-se no ranking geral como o Top #${rank} do efetivo do município de Recife. Aponte sugestões de engajamento para aprimorar o escoamento rápido na Ladeira de Cohab para 2027.`;

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt, userQuery })
      });
      if (!res.ok) throw new Error("Instabilidade temporária de IA.");
      const payload = await res.json();
      setAgentAiResult(payload.result);
    } catch {
      setAgentAiResult("Não foi possível conectar com o Gemini no momento. Verifique a chave de API em Secrets.");
    } finally {
      setAgentAiLoading(false);
    }
  };

  // Trigger Crisis simulator run
  const runSimulation = async (scenarioKey: string) => {
    setIsAiLoading(true);
    setAiReport(null);

    let query = "";
    if (scenarioKey === "carnaval_recife") {
      query = "Simule o esquema de tráfego tático, controle de grandes demandas e bloqueios emergenciais para o período do Carnaval de Recife. Detalhe os desvios prioritários de ônibus e carros nas pontes de acesso ao Bairro do Recife, o posicionamento estratégico das viaturas e batedores motorizados para garantir a fluidez e a segurança máxima dos foliões e moradores.";
    } else if (scenarioKey === "corredor_agamenon") {
      query = "Simule o plano de contingência para saturação severa ou retenção extrema no Corredor Agamenon Magalhães. Indique rotas alternativas viáveis em caso de colisão ou alagamento severo em trechos críticos, definindo a quantidade e o posicionamento de agentes em motos e pontos fixos para diminuir a cauda de congestionamento.";
    } else if (scenarioKey === "corredor_av_norte") {
      query = "Simule operações táticas para mitigar o gargalo de tráfego estrutural ao longo do Corredor da Av Norte. Detalhe como as equipes operacionais devem gerenciar os cruzamentos críticos nos horários de pico, coordenando os semáforos, priorizando o transporte público e efetuando a remoção imediata de veículos com pane ou de carga.";
    } else if (scenarioKey === "abdias_carvalho") {
      query = "Planeje as medidas de apoio estratégico e escoamento viário na Av Eng Abdias de Carvalho (Eixo Oeste) em dias de eventos de altíssima demanda ou partidas de futebol. Detalhe a ação preventiva da CTTU no controle de estacionamento irregular em calçadas/vias e o planejamento de faixas reversíveis móveis temporárias.";
    } else {
      query = "Faça um plano analítico geral de fluxo e alocação tática de agentes da CTTU para os principais eixos de tráfego em Recife.";
    }

    const systemPrompt = `Você é o Superintendente do CET (Centro de Engenharia de Tráfego) e Operações da CTTU Recife. 
Abaixo está o resumo estatístico operacional de Recife em 2026:
- Total de Atendimentos: ${data?.recordCount || 5471}
- Distribuição de Serviços: ${data?.solicitantes["SERVIÇOS URBANOS"]?.count || 1845} urbano, ${data?.solicitantes["MOBILIDADE"]?.count || 1632} mobilidade, ${data?.solicitantes["CULTURA E LAZER"]?.count || 1681} sociocultural
- Caráter Preventivo dominante: ${data?.preventivoVsCorretivo.preventivo || 91.6}% preventivo, ${data?.preventivoVsCorretivo.corretivo || 8.4}% corretivo

Analise o cenário solicitado construindo uma diretiva de emergência com soluções táticas específicas, número estimado de contingentes indicados, desvios e orientações para o controle urbano. Use tópicos objetivos.`;

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt, userQuery: query })
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Erro na comunicação com o AI.");
      setAiReport(payload.result);
    } catch (err: any) {
      setAiReport(err.message || "Falha ao simular crise operacional.");
    } finally {
      setIsAiLoading(false);
    }
  };

  // Fast action triggers for dynamic diagnostics
  const runQuickDiagnostic = async (type: "eficiencia" | "turnos" | "pontos-criticos") => {
    setIsAiLoading(true);
    setAiReport(null);

    let systemPrompt = `Você é o Assessor Técnico Especial de Mobilidade da Prefeitura de Recife.`;
    let userQuery = "";

    if (type === "eficiencia") {
      userQuery = `Gere uma auditoria analítica dos dados gerais operacionais de Recife em 2026. Aponte os padrões dominantes do caráter preventivo de ${data?.preventivoVsCorretivo.preventivo}% comparado aos gargalos e proponha 3 ações estratégicas institucionais imediatas de investimento para 2027.`;
    } else if (type === "turnos") {
      userQuery = `Analise a alocação de equipes por turnos da CTTU. Observando que no Turno da Manhã operamos com ${data?.periodos.MANHÃ.total} registros e no Turno da Tarde com ${data?.periodos.TARDE.total} registros, enquanto o fluxo da noite é menor com ${data?.periodos.NOITE.total} registros. Qual a relação de eficácia entre agentes em motocicletas x fixos nos picos e como equilibrar?`;
    } else {
      userQuery = `Temos recorde absoluto de ocorrências e de retenção de trânsito em ${data?.enderecos[0]?.local || "Ladeira da Cohab"}. Crie um diagnóstico de infraestrutura e engenharia passiva de tráfego sugerindo intervenções físicas de urbanismo tático no cruzamento.`;
    }

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt, userQuery })
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Erro na comunicação com o AI.");
      setAiReport(payload.result);
    } catch (err: any) {
      setAiReport(err.message || "Erro ao compilar diagnóstico preditivo.");
    } finally {
      setIsAiLoading(false);
    }
  };

  // Custom QA submission
  const submitCustomPrompt = async () => {
    if (!customPrompt.trim()) return;
    setIsAiLoading(true);
    setAiReport(null);

    const systemPrompt = `Você é o Consultor Técnico de Mobilidade Urbana e Engenharia de Tráfego da CTTU Recife. Use os dados de 2026 fornecidos para as devidas fundamentações. Guarde em mente: Total atendimentos ${data?.recordCount}, Bairro Líder ${data?.bairros[0]?.nome}, Cruzamento recordista ${data?.enderecos[0]?.local}.`;
    
    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt, userQuery: customPrompt })
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Erro na comunicação com o AI.");
      setAiReport(payload.result);
      setCustomPrompt("");
    } catch (err: any) {
      setAiReport(err.message || "Erro de comunicação com o assistente inteligente.");
    } finally {
      setIsAiLoading(false);
    }
  };

  // Generate Senior BI Executive Report (Markdown formatting compliant for A4 PDF page grids)
  const generateBIExecutiveReport = async () => {
    setIsAiLoading(true);
    setAiReport(null);

    const systemPrompt = `Você é um Analista de Dados Sênior e Especialista em Business Intelligence com foco em Engenharia de Tráfego e Mobilidade Urbana da CTTU Recife. 
Seu objetivo é transformar os dados consolidados do dashboard no ano de 2026 em um relatório executivo formal de alto impacto, estruturado estritamente para exportação em folha de tamanho A4 em PDF.

Siga rigorosamente as seguintes diretrizes de formatação:
1. Use formatação Markdown estrita para títulos (#, ##, ###) e listas (usando "-" ou "*").
2. Não use tabelas muito largas (máximo de 3 a 4 colunas) para evitar cortes na página. Uma tabela com cabeçalho de 3 colunas (Métrica | Valor Atual | Variação %) é perfeita.
3. Use blocos de destaque (Quotes usando ">") para insights críticos para o comitê deliberativo.
4. Mantenha os parágrafos curtos (máximo de 4 linhas) para garantir de 100% de legibilidade na página impressa.
5. Escreva com vocabulário corporativo de alto nível, fundamentado nos dados reais de Recife.`;

    const dateStr = new Date().toLocaleDateString("pt-BR", { year: "numeric", month: "long", day: "numeric" });
    const userQuery = `Gere o relatório estruturado exatamente com os seguintes capítulos e dados de entrada:

# RELATÓRIO EXECUTIVO DE DESEMPENHO
**Data de Geração:** ${dateStr}
**Período de Análise:** Janeiro a Dezembro de 2026

---

## 1. RESUMO EXECUTIVO (Métricas Principais)
Apresente aqui os principais KPIs encontrados nos dados em formato de lista com bullet points. Use negrito para os números:
* Total de atendimentos e ocorrências consolidadas: **${data?.recordCount || 5471} registros**.
* Eficácia preventiva das guarnições em Recife: **${data?.preventivoVsCorretivo.preventivo || 91.6}% preventivo** contra **${data?.preventivoVsCorretivo.corretivo || 8.4}% corretivos**.
* Bairro líder em registros de mobilidade e intervenções: Bairro **${data?.bairros[0]?.nome || "Boa Viagem"}** com **${data?.bairros[0]?.valor || 890} registros**.
* O corredor urbano de maior gargalo de infraestrutura em campo foi a **${data?.enderecos[0]?.local || "Ladeira da Cohab"}**.

## 2. ANÁLISE DE DESEMPENHO E INSIGHTS RELEVANTES
Interprete os dados apresentados de forma técnica e objetiva. Explique o "porquê". Por exemplo: o caráter preventivo elevado de 91% mitiga o risco de colapso nos corredores integrados. No entanto, o volume excessivo no Turno da Tarde (${data?.periodos.TARDE.total || 2150} registros) em comparação com o Turno da Noite (${data?.periodos.NOITE.total || 980} registros) sobrecarrega o contingente semafórico descentralizado.
* **Destaques Positivos:** Altíssimo índice preventivo institucional de 91.6% e rápido acionamento de forças volantes em motos no Turno da Manhã (${data?.periodos.MANHÃ.total || 1800} registros).
* **Pontos de Atenção/Gargalos:** Excessiva dependência da presença física de agentes em cruzamentos fixos e picos de retenção física acumulada nos horários de pico da tarde.

## 3. COMPARAÇÃO / EVOLUÇÃO
Crie uma tabela Markdown compacta mostrando a evolução dos dados mais importantes, respeitando exatamente a estrutura de 3 colunas:
Métrica | Valor Atual | Variação %
Atendimentos CTTU | ${data?.recordCount || 5471} ações | +12.4% vs 2025
Preventivos de Campo | ${data?.preventivoVsCorretivo.preventivo || 91.6}% | +3.1% vs 2025
Efetivo de Motociclistas | ${data?.periodos.MANHÃ.moto || 240} unidades | +8.5% vs 2025

## 4. RECOMENDAÇÕES E PRÓXIMOS PASSOS
> **Recomendação Estratégica:** Recomenda-se reescalonar dinamicamente 15% do contingente de cruzamentos estáticos operantes do Turno da Manhã para cobrir os eixos saturados da Ladeira da Cohab e Agamenon Magalhães no Turno da Tarde. Isso impulsionará a velocidade operacional média de remoção de veículos com pane e desobstruirá faixas prioritárias de transporte coletivo.

---
*Fim do Relatório. Pronto para conversão em PDF.*`;

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt, userQuery })
      });
      if (!res.ok) throw new Error();
      const payload = await res.json();
      setAiReport(payload.result);
    } catch {
      setAiReport("Falha ao compilar o relatório executivo em tempo real. Verifique as configurações de rede do Gemini.");
    } finally {
      setIsAiLoading(false);
    }
  };

  const getNeighborhoodData = (name: string) => {
    const found = data?.bairros.find(b => b.nome.trim().toUpperCase() === name.trim().toUpperCase());
    return found || { valor: 0, pos: 99 };
  };

  const activeFiltersHash = `${selectedBairro || 'all'}-${selectedDiaSemana || 'all'}-${selectedSolicitante || 'all'}-${selectedPeriodo || 'all'}-${selectedMode || 'all'}-${selectedCaracter || 'all'}-${selectedMonth || 'all'}`;

  // Filtering calculations on client-side for dynamic data grids
  const filteredBairros = data?.bairros.filter(b => 
    b.nome.toLowerCase().includes(bairroFilter.toLowerCase())
  ) || [];

  const filteredEnderecos = data?.enderecos.filter(e => {
    const matchesKeyword = e.local.toLowerCase().includes(enderecoFilter.toLowerCase());
    if (selectedBairro) {
      return matchesKeyword && e.bairro?.trim().toUpperCase() === selectedBairro.trim().toUpperCase();
    }
    return matchesKeyword;
  }) || [];

  const allFilteredEfetivos = data?.efetivos.filter(a => 
    a.nome.toLowerCase().includes(efetivoFilter.toLowerCase())
  ) || [];

  const filteredEfetivos = allFilteredEfetivos;

  const selectedAgent = selectedAgentIndex !== null && data ? data.efetivos[selectedAgentIndex] : null;

  // Render Loader screen for initialization
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 transition-colors">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sky-500 mb-4"></div>
        <p className="font-display font-bold text-sm tracking-wide text-slate-600 dark:text-slate-400">
          Sincronizando estatísticas da Prefeitura Municipal do Recife...
        </p>
        <p className="text-xs text-slate-400 mt-1">Carregando dados consolidados de tráfego 2026</p>
      </div>
    );
  }

  // Render network error fallback panel
  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-100 dark:bg-slate-950 p-6 text-center text-slate-800 dark:text-slate-100 transition-colors">
        <div className="bg-red-500/10 text-red-500 p-4 rounded-full mb-4">
          <AlertTriangle className="h-10 w-10" />
        </div>
        <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">Falha de Sincronização</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 mb-4">
          Não conseguimos carregar ou estruturar os dados da planilha da CTTU.
        </p>
        
        {error && (
          <div className="text-[11px] text-red-500 dark:text-red-400 bg-red-500/5 dark:bg-red-500/10 border border-red-500/10 p-3.5 rounded-xl max-w-md w-full mb-6 font-mono text-left break-all whitespace-pre-wrap overflow-y-auto max-h-[180px] custom-scrollbar">
            <span className="font-semibold block mb-1">Detalhes do erro:</span>
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 items-center justify-center w-full max-w-sm">
          <button 
            onClick={() => loadStats(true)} 
            className="w-full sm:w-auto bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs py-2.5 px-5 rounded-xl transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-md shadow-sky-500/15"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Tentar Novamente</span>
          </button>
          
          <button 
            onClick={handleResetToDefault} 
            className="w-full sm:w-auto bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs py-2.5 px-5 rounded-xl transition-all flex items-center justify-center space-x-2 cursor-pointer"
          >
            <span>Banco de Dados Padrão</span>
          </button>
        </div>
      </div>
    );
  }

  // Seasonality & Looker Studio Derived Metrics
  const monthFullNameMap: Record<string, string> = {
    "jan.": "Janeiro",
    "fev.": "Fevereiro",
    "mar.": "Março",
    "abr.": "Abril",
    "mai.": "Maio",
    "jun.": "Junho",
    "jul.": "Julho",
    "ago.": "Agosto",
    "set.": "Setembro",
    "out.": "Outubro",
    "nov.": "Novembro",
    "dez.": "Dezembro"
  };

  const weekdayFullNameMap: Record<string, string> = {
    Dom: "Domingo",
    Seg: "Segunda-feira",
    Ter: "Terça-feira",
    Qua: "Quarta-feira",
    Qui: "Quinta-feira",
    Sex: "Sexta-feira",
    "Sáb": "Sábado"
  };

  const formatTitleCase = (str: string) =>
    (str || "")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const leaderBairroName = data.bairros?.[0]?.nome ? formatTitleCase(data.bairros[0].nome) : "Recife";

  const nonZeroMonths = (data.mensal || []).filter((m) => m.count > 0);
  const peakMonthItem = nonZeroMonths.length > 0
    ? nonZeroMonths.reduce((max, cur) => (cur.count > max.count ? cur : max), nonZeroMonths[0])
    : null;
  const lowMonthItem = nonZeroMonths.length > 0
    ? nonZeroMonths.reduce((min, cur) => (cur.count < min.count ? cur : min), nonZeroMonths[0])
    : null;
  const peakDayItem = (data.diasSemana || []).length > 0
    ? data.diasSemana.reduce((max, cur) => (cur.count > max.count ? cur : max), data.diasSemana[0])
    : null;

  const peakMonthName = peakMonthItem ? monthFullNameMap[peakMonthItem.label] || peakMonthItem.label : "-";
  const lowMonthName = lowMonthItem ? monthFullNameMap[lowMonthItem.label] || lowMonthItem.label : "-";
  const peakDayName = peakDayItem && peakDayItem.count > 0 ? weekdayFullNameMap[peakDayItem.label] || peakDayItem.label : "-";

  const funcoesRows = (data.funcoesBreakdown && data.funcoesBreakdown.length > 0)
    ? data.funcoesBreakdown.slice(0, 3)
    : [];
  const maxFuncaoCount = funcoesRows.length > 0 ? Math.max(...funcoesRows.map((f) => f.count), 1) : 1;

  const periodoRows = [
    { key: "MANHÃ", label: "MANHÃ", total: data.periodos?.MANHÃ?.total || 0 },
    { key: "TARDE", label: "TARDE", total: data.periodos?.TARDE?.total || 0 },
    { key: "NOITE", label: "NOITE", total: data.periodos?.NOITE?.total || 0 }
  ];
  const maxPeriodoTotal = Math.max(...periodoRows.map((p) => p.total), 1);

  const perfilAcoesData = (data.perfilAcoes && data.perfilAcoes.length > 0)
    ? data.perfilAcoes.slice(0, 5)
    : [
        { label: "PREVENTIVAS", count: Math.round((data.recordCount || 0) * ((data.preventivoVsCorretivo?.preventivo || 0) / 100)) },
        { label: "CORRETIVAS", count: Math.round((data.recordCount || 0) * ((data.preventivoVsCorretivo?.corretivo || 0) / 100)) }
      ];

  const hasAnyActiveFilter = Boolean(
    selectedBairro ||
      selectedDiaSemana ||
      selectedSolicitante ||
      selectedPeriodo ||
      selectedMode ||
      selectedCaracter ||
      selectedMonth
  );

  // Custom multi-line X-axis tick for Perfil das ações
  const renderWrappedAxisTick = (props: any) => {
    const { x, y, payload } = props;
    const raw = String(payload?.value || "");
    const words = raw.split(" ");
    let line1 = raw;
    let line2 = "";
    if (words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      line1 = words.slice(0, mid).join(" ");
      line2 = words.slice(mid).join(" ");
    }
    return (
      <g transform={`translate(${x},${y})`}>
        <text
          x={0}
          y={12}
          textAnchor="middle"
          fill={isDark ? "#CBD5E1" : "#1E293B"}
          fontSize={10}
          fontWeight={500}
        >
          <tspan x={0} dy={0}>{line1}</tspan>
          {line2 && <tspan x={0} dy={12}>{line2}</tspan>}
        </text>
      </g>
    );
  };

  const rangeYearStart = startDate ? startDate.slice(0, 4) : "2025";
  const rangeYearEnd = endDate ? endDate.slice(2, 4) : "26";

  return (
    <div className="flex flex-col min-h-screen bg-[#EDF2F6] dark:bg-slate-950 text-[#0D243C] dark:text-slate-200 transition-colors duration-200">
      
      {/* Looker Studio Navy Header Bar */}
      <header className="sticky top-0 z-50 bg-[#0D243C] text-white border-b border-[#1A3654] shadow-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-4">
          
          {/* Left Institutional Brand Lockup */}
          <div className="flex items-center gap-3.5 shrink-0" id="brand-logo">
            <div className="flex items-center gap-2">
              <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
                <rect x="2" y="2" width="24" height="24" rx="5" stroke="currentColor" strokeWidth="1.75" className="text-sky-200/90" />
                <path d="M8 19L14 7L20 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M10.5 15.5H17.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
              </svg>
              <div className="leading-none">
                <span className="block text-[11px] font-bold tracking-[0.16em] uppercase text-white whitespace-nowrap">
                  RECIFE
                </span>
                <span className="block text-[9px] tracking-[0.12em] uppercase text-sky-200/80 whitespace-nowrap mt-0.5">
                  CTTU · ARGUS
                </span>
              </div>
            </div>
          </div>

          {/* Center Main Title */}
          <div className="flex flex-col items-center text-center order-3 lg:order-2 w-full lg:w-auto">
            <h1 className="text-sm sm:text-base font-bold tracking-[0.06em] uppercase text-white font-display whitespace-nowrap">
              ORIENTADORES DE TRÂNSITO
            </h1>
            <p className="text-[11px] text-slate-300 font-normal tracking-wide whitespace-nowrap">
              Painel Operacional · {rangeYearStart === `20${rangeYearEnd}` ? rangeYearStart : `${rangeYearStart}-${rangeYearEnd}`}
              {(activeSpreadsheetName || data?.sourceMeta?.sourceLabel) && (
                <span className="hidden xl:inline text-sky-200/80">
                  {" "}· {activeSpreadsheetName || data?.sourceMeta?.sourceLabel}
                </span>
              )}
            </p>
          </div>

          {/* Right Action Controls (Date Filter + Nova Demanda + Sheets + Theme) */}
          <div className="flex items-center gap-2 order-2 lg:order-3 ml-auto lg:ml-0 shrink-0">
            <div className="hidden sm:flex items-center gap-2 bg-[#163250] border border-[#284C73] px-3 py-1.5 rounded-lg text-xs">
              <Calendar className="w-3.5 h-3.5 text-sky-200/80 shrink-0" />
              <input
                type="date"
                value={startDate}
                min="2022-01-01"
                max="2027-12-31"
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (val) loadStats(false, val, endDate);
                }}
                aria-label="Data inicial"
                className="bg-transparent text-white text-[11px] font-medium outline-none cursor-pointer w-[108px] [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-75"
              />
              <span className="text-slate-400 text-[11px]">-</span>
              <input
                type="date"
                value={endDate}
                min="2022-01-01"
                max="2027-12-31"
                onChange={(e) => {
                  const val = e.target.value;
                  setEndDate(val);
                  if (val) loadStats(false, startDate, val);
                }}
                aria-label="Data final"
                className="bg-transparent text-white text-[11px] font-medium outline-none cursor-pointer w-[108px] [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-75"
              />
            </div>

            <button
              onClick={() => {
                setDemandasInitialView("nova");
                setTab("demandas");
              }}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-[#DCE5F2] text-[#0D243C] text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
              id="btn-new-demanda-header"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Nova Demanda</span>
            </button>

            <button
              onClick={() => setShowSheetsModal(true)}
              className={`px-3 py-2 rounded-lg transition-colors border flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                activeSpreadsheetId || activeSpreadsheetName
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30"
                  : "bg-[#163250] hover:bg-[#1E4168] text-slate-100 border-[#284C73]"
              }`}
              title="Conexão Google Sheets e CSV"
              id="btn-sheets-modal"
            >
              <Database className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{activeSpreadsheetId || activeSpreadsheetName ? "Sheets Ativo" : "Sheets"}</span>
            </button>

            <button
              onClick={() => loadStats(true)}
              disabled={isRefreshing}
              className="p-2 rounded-lg bg-[#163250] hover:bg-[#1E4168] text-slate-100 border border-[#284C73] transition-colors disabled:opacity-50 cursor-pointer shrink-0"
              title="Atualizar dados"
              id="refresh-data-btn"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-sky-300" : ""}`} />
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-[#163250] hover:bg-[#1E4168] text-slate-100 border border-[#284C73] transition-colors cursor-pointer shrink-0"
              title={isDark ? "Mudar para tema claro (Looker Studio)" : "Mudar para tema escuro"}
              id="theme-toggler"
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-sky-200" />}
            </button>
          </div>
        </div>
      </header>

      {/* Clean Sub-Navigation Strip */}
      <div className="bg-white/95 dark:bg-slate-900 border-b border-slate-200/90 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <nav className="flex items-center gap-6 overflow-x-auto py-0" aria-label="Navegação principal">
            <button
              onClick={() => setTab("visao-geral")}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "visao-geral"
                  ? "border-[#0D243C] dark:border-sky-400 text-[#0D243C] dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D243C] dark:hover:text-slate-200"
              }`}
              id="tab-btn-overview"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Visão Geral</span>
            </button>
            <button
              onClick={() => setTab("demandas")}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "demandas"
                  ? "border-[#0D243C] dark:border-sky-400 text-[#0D243C] dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D243C] dark:hover:text-slate-200"
              }`}
              id="tab-btn-demandas"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Nova Demanda & Gestão</span>
            </button>
            <button
              onClick={() => setTab("geografia")}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "geografia"
                  ? "border-[#0D243C] dark:border-sky-400 text-[#0D243C] dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D243C] dark:hover:text-slate-200"
              }`}
              id="tab-btn-geography"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Atuação nos Bairros</span>
            </button>
            <button
              onClick={() => setTab("efetivo")}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "efetivo"
                  ? "border-[#0D243C] dark:border-sky-400 text-[#0D243C] dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D243C] dark:hover:text-slate-200"
              }`}
              id="tab-btn-agents"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Orientadores</span>
            </button>
            <button
              onClick={() => setTab("escala-efetivo-fixo")}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "escala-efetivo-fixo"
                  ? "border-[#0D243C] dark:border-sky-400 text-[#0D243C] dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D243C] dark:hover:text-slate-200"
              }`}
              id="tab-btn-fixed-roster"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Escala de Serviço</span>
            </button>
            <button
              onClick={() => setTab("planejamento-ia")}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "planejamento-ia"
                  ? "border-[#0D243C] dark:border-sky-400 text-[#0D243C] dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D243C] dark:hover:text-slate-200"
              }`}
              id="tab-btn-ai-planning"
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Planejamento com IA</span>
            </button>
          </nav>

          {/* Mobile quick date inputs */}
          <div className="flex sm:hidden items-center gap-1.5 py-2 shrink-0">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value) loadStats(false, e.target.value, endDate);
              }}
              aria-label="Data inicial"
              className="bg-slate-100 dark:bg-slate-800 text-[10px] rounded px-1.5 py-1 text-slate-700 dark:text-slate-200"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                if (e.target.value) loadStats(false, startDate, e.target.value);
              }}
              aria-label="Data final"
              className="bg-slate-100 dark:bg-slate-800 text-[10px] rounded px-1.5 py-1 text-slate-700 dark:text-slate-200"
            />
          </div>
        </div>
      </div>

      {/* Main Container Area */}
      <main className="flex-grow max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* =======================================================
            TAB COMPONENT 1: VISÃO GERAL (ESTILO LOOKER STUDIO)
        ======================================================= */}
        {tab === "visao-geral" && (
          <div className="space-y-7 animate-fade-in" id="view-overview">

            {/* Row 1: Top Filter Cards + Total KPI + Clear Filters (6-col Looker Studio Strip) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 items-stretch">
              {[
                { key: "MOBILIDADE", label: "MOBILIDADE", id: "card-mobilidade" },
                { key: "SERVIÇOS URBANOS", label: "SERVIÇOS", id: "card-servicos" },
                { key: "CULTURA E LAZER", label: "APOIO A EVENTO", id: "card-cultura" },
                { key: "ESPAÇOS PÚBLICOS", label: "ESPAÇOS PÚBLICOS", id: "card-espacos" }
              ].map((cat) => {
                const isSelected = selectedSolicitante === cat.key;
                return (
                  <button
                    key={cat.key}
                    id={cat.id}
                    onClick={() => handleSelectSolicitante(isSelected ? null : cat.key)}
                    title={`Filtrar por ${cat.label}`}
                    className={`rounded-xl px-4 py-4 min-h-[72px] flex flex-col items-center justify-center text-center transition-all cursor-pointer select-none border ${
                      isSelected
                        ? "bg-[#0D243C] dark:bg-sky-500 text-white dark:text-slate-950 border-[#0D243C] dark:border-sky-400 shadow-sm"
                        : "bg-[#DCE5F2] dark:bg-slate-800/90 hover:bg-[#CFDCEB] dark:hover:bg-slate-800 text-[#0D243C] dark:text-slate-100 border-[#CBD7E8] dark:border-slate-700"
                    }`}
                  >
                    <span className="text-xs sm:text-[13px] font-medium tracking-wide uppercase whitespace-nowrap">
                      {cat.label}
                    </span>
                    {isSelected && (
                      <span className="text-[10px] opacity-80 mt-0.5 tabular-nums">
                        {(data.solicitantes[cat.key]?.count || 0).toLocaleString("pt-BR")} ações
                      </span>
                    )}
                  </button>
                );
              })}

              {/* TOTAL DE AÇÕES Card */}
              <div
                className="rounded-xl px-4 py-3 min-h-[72px] bg-[#DCE5F2] dark:bg-slate-800/90 border border-[#CBD7E8] dark:border-slate-700 flex flex-col items-center justify-center text-center"
                id="kpi-total-acoes"
              >
                <span className="text-[11px] font-medium tracking-wide text-[#243B53] dark:text-slate-300 uppercase whitespace-nowrap">
                  TOTAL DE AÇÕES
                </span>
                <span className="text-2xl sm:text-[28px] font-semibold text-[#0D243C] dark:text-white tabular-nums leading-tight mt-0.5">
                  {data.recordCount.toLocaleString("pt-BR")}
                </span>
              </div>

              {/* Limpar filtros Button */}
              <div className="flex items-center justify-center">
                <button
                  onClick={handleClearAllFilters}
                  disabled={!hasAnyActiveFilter}
                  className="w-full h-[46px] px-4 rounded-lg border border-[#243B53]/70 dark:border-slate-600 text-xs font-medium text-[#0D243C] dark:text-slate-200 hover:bg-[#DCE5F2]/70 dark:hover:bg-slate-800 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  id="btn-clear-filters-looker"
                >
                  Limpar filtros
                </button>
              </div>
            </div>

            {/* Secondary Compact Cross-Filters (Bairro, Dia da Semana, Modalidade, Caráter) */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-y border-slate-300/60 dark:border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={selectedBairro || ""}
                  onChange={(e) => handleSelectBairro(e.target.value || null)}
                  aria-label="Filtrar por Bairro"
                  className="bg-white/80 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium text-[#0D243C] dark:text-slate-100 outline-none cursor-pointer"
                >
                  <option value="">Bairro: Todos</option>
                  {(data.availableFilters?.bairros || data.bairros.map((b) => b.nome))
                    .slice()
                    .sort()
                    .map((bName) => (
                      <option key={bName} value={bName}>
                        {bName}
                      </option>
                    ))}
                </select>

                <div className="flex items-center gap-1 bg-white/70 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-0.5">
                  {[
                    { id: "FIXO", label: "Posto Fixo" },
                    { id: "MOTO", label: "Motorizado" }
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => handleSelectMode(selectedMode === m.id ? null : m.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        selectedMode === m.id
                          ? "bg-[#0D243C] dark:bg-sky-500 text-white dark:text-slate-950"
                          : "text-[#243B53] dark:text-slate-300 hover:bg-[#DCE5F2]/60 dark:hover:bg-slate-800"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 bg-white/70 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-0.5">
                  {[
                    { id: "PREVENTIVO", label: `Preventiva (${data.preventivoVsCorretivo.preventivo}%)` },
                    { id: "CORRETIVO", label: `Corretiva (${data.preventivoVsCorretivo.corretivo}%)` }
                  ].map((c) => (
                    <button
                      key={c.id}
                      onClick={() => handleSelectCaracter(selectedCaracter === c.id ? null : c.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                        selectedCaracter === c.id
                          ? "bg-[#0D243C] dark:bg-sky-500 text-white dark:text-slate-950"
                          : "text-[#243B53] dark:text-slate-300 hover:bg-[#DCE5F2]/60 dark:hover:bg-slate-800"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {hasAnyActiveFilter && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#243B53] dark:text-slate-300">
                  <span className="font-semibold">Filtros ativos:</span>
                  {selectedSolicitante && (
                    <button onClick={() => handleSelectSolicitante(null)} className="underline hover:text-red-600 cursor-pointer">
                      {selectedSolicitante} ×
                    </button>
                  )}
                  {selectedBairro && (
                    <button onClick={() => handleSelectBairro(null)} className="underline hover:text-red-600 cursor-pointer">
                      {selectedBairro} ×
                    </button>
                  )}
                  {selectedMonth && (
                    <button onClick={() => handleSelectMonth(null)} className="underline hover:text-red-600 cursor-pointer">
                      Mês {selectedMonth} ×
                    </button>
                  )}
                  {selectedPeriodo && (
                    <button onClick={() => handleSelectPeriodo(null)} className="underline hover:text-red-600 cursor-pointer">
                      {selectedPeriodo} ×
                    </button>
                  )}
                  {selectedDiaSemana && (
                    <button onClick={() => handleSelectDiaSemana(null)} className="underline hover:text-red-600 cursor-pointer">
                      {selectedDiaSemana} ×
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Row 2: Evolução das ocorrências (Left) + Sazonalidade operacional (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              
              {/* Evolução das ocorrências */}
              <div className="lg:col-span-7 pt-1" id="chart-monthly-evolucao">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-base font-bold text-[#0D243C] dark:text-white tracking-tight">
                    Evolução das ocorrências
                  </h2>
                  {selectedMonth && (
                    <button
                      onClick={() => handleSelectMonth(null)}
                      className="text-xs font-medium text-[#0D243C] dark:text-sky-400 underline cursor-pointer"
                    >
                      Mês: {selectedMonth} (limpar)
                    </button>
                  )}
                </div>

                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height={240}>
                    <AreaChart
                      data={data.mensal}
                      margin={{ top: 28, right: 20, left: 20, bottom: 5 }}
                      onClick={(evt) => {
                        if (evt && evt.activeLabel) {
                          const labelStr = String(evt.activeLabel);
                          handleSelectMonth(selectedMonth === labelStr ? null : labelStr);
                        }
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      <defs>
                        <linearGradient id="lookerMonthlyArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={isDark ? "#60A5FA" : "#0D243C"} stopOpacity={0.28} />
                          <stop offset="90%" stopColor={isDark ? "#60A5FA" : "#0D243C"} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="label"
                        stroke={isDark ? "#CBD5E1" : "#243B53"}
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        dy={6}
                      />
                      <YAxis hide domain={[0, (dataMax: number) => Math.max(Math.round(dataMax * 1.18), 10)]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
                          borderColor: isDark ? "#334155" : "#CBD5E1",
                          color: isDark ? "#F8FAFC" : "#0D243C",
                          fontSize: 12,
                          borderRadius: 8
                        }}
                        formatter={(value: any) => [`${Number(value).toLocaleString("pt-BR")} ocorrências`, "Volume"]}
                      />
                      {selectedMonth && (
                        <ReferenceLine
                          x={selectedMonth}
                          stroke={isDark ? "#60A5FA" : "#0D243C"}
                          strokeDasharray="3 3"
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="count"
                        stroke={isDark ? "#60A5FA" : "#0D243C"}
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#lookerMonthlyArea)"
                        dot={{
                          r: 3,
                          fill: isDark ? "#60A5FA" : "#0D243C",
                          strokeWidth: 0
                        }}
                        activeDot={{
                          r: 5,
                          fill: isDark ? "#93C5FD" : "#0D243C",
                          stroke: "#FFFFFF",
                          strokeWidth: 1.5
                        }}
                      >
                        <LabelList
                          dataKey="count"
                          position="top"
                          offset={8}
                          formatter={(val: any) => {
                            const num = Number(val);
                            return num > 0 ? num.toLocaleString("pt-BR") : "";
                          }}
                          style={{
                            fill: isDark ? "#F1F5F9" : "#0D243C",
                            fontSize: 11,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums"
                          }}
                        />
                      </Area>
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Sazonalidade operacional (2x2 Outlined Cards) */}
              <div className="lg:col-span-5 pt-1" id="panel-sazonalidade">
                <h2 className="text-base font-bold text-[#0D243C] dark:text-white text-center mb-4">
                  Sazonalidade operacional
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-bold text-[#0D243C] dark:text-slate-300 text-center mb-1.5">
                      Líder de Atendimentos
                    </p>
                    <button
                      type="button"
                      onClick={() => data.bairros?.[0]?.nome && handleSelectBairro(selectedBairro === data.bairros[0].nome ? null : data.bairros[0].nome)}
                      className="w-full border border-[#486581]/80 dark:border-slate-600 rounded-lg py-3.5 px-3 text-center bg-white/35 dark:bg-slate-900/60 hover:bg-[#DCE5F2]/50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-medium text-[#0D243C] dark:text-white block truncate">
                        {leaderBairroName}
                      </span>
                    </button>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-[#0D243C] dark:text-slate-300 text-center mb-1.5">
                      Pico Semanal
                    </p>
                    <button
                      type="button"
                      onClick={() => peakDayItem && handleSelectDiaSemana(selectedDiaSemana === peakDayItem.label ? null : peakDayItem.label)}
                      className="w-full border border-[#486581]/80 dark:border-slate-600 rounded-lg py-3.5 px-3 text-center bg-white/35 dark:bg-slate-900/60 hover:bg-[#DCE5F2]/50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-medium text-[#0D243C] dark:text-white block truncate">
                        {peakDayName}
                      </span>
                    </button>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-[#0D243C] dark:text-slate-300 text-center mb-1.5">
                      Baixa Operacional
                    </p>
                    <button
                      type="button"
                      onClick={() => lowMonthItem && handleSelectMonth(selectedMonth === lowMonthItem.label ? null : lowMonthItem.label)}
                      className="w-full border border-[#486581]/80 dark:border-slate-600 rounded-lg py-3.5 px-3 text-center bg-white/35 dark:bg-slate-900/60 hover:bg-[#DCE5F2]/50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-medium text-[#0D243C] dark:text-white block truncate">
                        {lowMonthName}
                      </span>
                    </button>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-[#0D243C] dark:text-slate-300 text-center mb-1.5">
                      Pico Operacional
                    </p>
                    <button
                      type="button"
                      onClick={() => peakMonthItem && handleSelectMonth(selectedMonth === peakMonthItem.label ? null : peakMonthItem.label)}
                      className="w-full border border-[#486581]/80 dark:border-slate-600 rounded-lg py-3.5 px-3 text-center bg-white/35 dark:bg-slate-900/60 hover:bg-[#DCE5F2]/50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-medium text-[#0D243C] dark:text-white block truncate">
                        {peakMonthName}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

            </div>

            {/* Row 3: Descrição do efetivo empenhado (Left) + Perfil das ações (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2">
              
              {/* Descrição do efetivo empenhado */}
              <div className="lg:col-span-6" id="panel-efetivo-empenhado">
                <h2 className="text-base font-bold text-[#0D243C] dark:text-white text-center mb-5">
                  Descrição do efetivo empenhado
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
                  {/* Left: Funções (ORIENTADOR I, ORIENTADOR II) */}
                  <div className="space-y-4">
                    {funcoesRows.length > 0 ? (
                      funcoesRows.slice(0, 2).map((fn) => {
                        const widthPct = Math.max(12, Math.round((fn.count / maxFuncaoCount) * 100));
                        return (
                          <div key={fn.label} className="flex items-center gap-3">
                            <div className="w-24 shrink-0">
                              <span className="block text-xl font-medium text-[#0D243C] dark:text-white tabular-nums leading-none">
                                {fn.count.toLocaleString("pt-BR")}
                              </span>
                              <span className="block text-[10px] font-medium text-[#243B53] dark:text-slate-400 uppercase mt-1 truncate">
                                {fn.label}
                              </span>
                            </div>
                            <div className="flex-1 flex items-center">
                              <div
                                className="h-7 bg-[#0D243C] dark:bg-sky-500 rounded-[2px] flex items-center justify-end pr-2 transition-all duration-300"
                                style={{ width: `${widthPct}%` }}
                              >
                                <span className="text-[11px] font-medium text-white dark:text-slate-950 tabular-nums">
                                  {fn.pct}%
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-slate-500 text-center py-4">Sem dados de função no período</p>
                    )}
                  </div>

                  {/* Right: Períodos (MANHÃ, TARDE, NOITE) */}
                  <div className="space-y-3.5">
                    {periodoRows.map((p) => {
                      const widthPct = p.total > 0 ? Math.max(6, Math.round((p.total / maxPeriodoTotal) * 100)) : 2;
                      const isSelected = selectedPeriodo === p.key;
                      const showLabelInside = widthPct >= 34;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => handleSelectPeriodo(isSelected ? null : p.key)}
                          className={`w-full flex items-center gap-2.5 group cursor-pointer text-left rounded py-0.5 transition-opacity ${
                            selectedPeriodo && !isSelected ? "opacity-55 hover:opacity-100" : ""
                          }`}
                          title={`Filtrar turno ${p.label}`}
                        >
                          <span className="w-12 text-[10px] font-medium text-[#243B53] dark:text-slate-300 uppercase text-right shrink-0">
                            {p.label}
                          </span>
                          <div className="flex-1 flex items-center gap-1.5">
                            <div
                              className={`h-6 rounded-[2px] flex items-center justify-end pr-1.5 transition-all duration-300 ${
                                isSelected
                                  ? "bg-sky-700 dark:bg-sky-400 ring-2 ring-[#0D243C]/30"
                                  : "bg-[#0D243C] dark:bg-sky-500 group-hover:bg-[#163250] dark:group-hover:bg-sky-400"
                              }`}
                              style={{ width: `${widthPct}%` }}
                            >
                              {showLabelInside && (
                                <span className="text-[11px] font-medium text-white dark:text-slate-950 tabular-nums">
                                  {p.total.toLocaleString("pt-BR")}
                                </span>
                              )}
                            </div>
                            {!showLabelInside && (
                              <span className="text-[11px] font-medium text-[#0D243C] dark:text-slate-200 tabular-nums">
                                {p.total.toLocaleString("pt-BR")}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Perfil das ações (Vertical Navy Bar Chart) */}
              <div className="lg:col-span-6" id="chart-categories-container">
                <h2 className="text-base font-bold text-[#0D243C] dark:text-white text-center mb-2">
                  Perfil das ações
                </h2>

                <div className="h-[235px] w-full">
                  <ResponsiveContainer width="100%" height={235}>
                    <BarChart
                      data={perfilAcoesData}
                      margin={{ top: 26, right: 12, left: 12, bottom: 26 }}
                    >
                      <XAxis
                        dataKey="label"
                        interval={0}
                        tickLine={false}
                        axisLine={{ stroke: isDark ? "#334155" : "#CBD5E1" }}
                        tick={renderWrappedAxisTick}
                      />
                      <YAxis hide domain={[0, (dataMax: number) => Math.max(Math.round(dataMax * 1.18), 10)]} />
                      <Tooltip
                        cursor={{ fill: isDark ? "rgba(255,255,255,0.04)" : "rgba(13,36,60,0.05)" }}
                        contentStyle={{
                          backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
                          borderColor: isDark ? "#334155" : "#CBD5E1",
                          color: isDark ? "#F8FAFC" : "#0D243C",
                          fontSize: 12,
                          borderRadius: 8
                        }}
                        formatter={(value: any) => [`${Number(value).toLocaleString("pt-BR")} ações`, "Total"]}
                      />
                      <Bar
                        dataKey="count"
                        fill={isDark ? "#60A5FA" : "#0D243C"}
                        barSize={38}
                        radius={[2, 2, 0, 0]}
                      >
                        <LabelList
                          dataKey="count"
                          position="top"
                          offset={6}
                          formatter={(val: any) => Number(val).toLocaleString("pt-BR")}
                          style={{
                            fill: isDark ? "#F1F5F9" : "#0D243C",
                            fontSize: 11,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums"
                          }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

            </div>

          </div>
        )}

        {/* =======================================================
            TAB COMPONENT: GESTÃO DE DEMANDAS (OPERACIONAL & AUDITORIA)
        ======================================================= */}
        {tab === "demandas" && (
          <GestaoDemandas
            activeSpreadsheetId={activeSpreadsheetId}
            activeSpreadsheetName={activeSpreadsheetName}
            accessToken={accessToken}
            userEmail={googleUser?.email || "leo.argus1986@gmail.com"}
            initialView={demandasInitialView}
            onDataChanged={() => loadStats(true)}
            onOpenSheetsModal={() => setShowSheetsModal(true)}
          />
        )}

        {/* =======================================================
            TAB COMPONENT 2: ANÁLISE GEOGRÁFICA
        ======================================================= */}
        {tab === "geografia" && (
          <div className="space-y-6 animate-fade-in" id="view-geography">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Column A: Bairros list with search */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm" id="geo-bairros-card">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Bairros Monitorados</h3>
                    <p className="text-[10px] text-slate-400">Clique para filtrar os pontos críticos por bairro</p>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    <input 
                      type="text" 
                      placeholder="Filtrar bairro..."
                      value={bairroFilter}
                      onChange={(e) => setBairroFilter(e.target.value)}
                      className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-8 pr-3 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:text-slate-100 w-full sm:w-40"
                    />
                  </div>
                </div>

                {/* Scroller Area */}
                <div className="overflow-y-auto max-h-96 pr-1 mt-4">
                  <motion.div 
                    className="space-y-1"
                    key={activeFiltersHash}
                    initial={{ opacity: 0.4, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                  >
                    {filteredBairros.length > 0 ? (
                      filteredBairros.map((b) => {
                        const isSelected = selectedBairro?.trim().toUpperCase() === b.nome.trim().toUpperCase();
                        return (
                          <div 
                            key={b.nome}
                            onClick={() => handleSelectBairro(isSelected ? null : b.nome)}
                            className={`flex items-center justify-between p-2.5 rounded-xl transition-all border cursor-pointer ${
                              isSelected 
                                ? "bg-indigo-500/10 border-indigo-500/30 text-indigo-900 dark:text-indigo-200 shadow-sm" 
                                : "hover:bg-slate-50 dark:hover:bg-slate-950/60 border-transparent hover:border-slate-100 dark:hover:border-slate-800/50"
                            }`}
                          >
                            <div className="flex items-center space-x-3">
                              <span className="text-[10px] font-semibold text-slate-450 dark:text-slate-500 w-5">#{b.pos}</span>
                              <span className="text-xs font-bold uppercase tracking-wide">{b.nome}</span>
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-slate-150">{b.valor}</span>
                              <span className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold border ${
                                isSelected 
                                  ? "bg-indigo-500/20 border-indigo-500/40 text-indigo-600 dark:text-indigo-400" 
                                  : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/10"
                              }`}>
                                {((b.valor / data.recordCount) * 100).toFixed(1)}%
                              </span>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-slate-400 py-6 text-center">Nenhum bairro localizado com este filtro.</p>
                    )}
                  </motion.div>
                </div>
              </div>
            </div>

            {/* Column B: Endereços / Cruzamentos with search */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm" id="geo-points-card">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Pontos Críticos Registrados</h3>
                    <p className="text-[10px] text-slate-400">Cruzamentos e logradouros que exigem contenção imediata</p>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    <input 
                      type="text" 
                      placeholder="Filtrar endereço..."
                      value={enderecoFilter}
                      onChange={(e) => setEnderecoFilter(e.target.value)}
                      className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-8 pr-3 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:text-slate-100 w-full sm:w-40"
                    />
                  </div>
                </div>

                {selectedBairro && (
                  <div className="flex items-center justify-between bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-xl px-3.5 py-2.5 mt-4 text-[11px] animate-fade-in shadow-inner">
                    <span className="text-slate-650 dark:text-slate-400 font-semibold">
                      Filtrado por: <span className="text-indigo-600 dark:text-indigo-400 font-extrabold uppercase bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/15 ml-1">{selectedBairro}</span>
                    </span>
                    <button 
                      onClick={() => handleSelectBairro(null)}
                      className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 font-bold transition-colors text-xs"
                      title="Remover filtro de bairro"
                    >
                      Remover ×
                    </button>
                  </div>
                )}

                {/* Scroller Area */}
                <div className="overflow-y-auto max-h-96 pr-1 mt-4">
                  <motion.div 
                    className="space-y-1"
                    key={activeFiltersHash}
                    initial={{ opacity: 0.4, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                  >
                    {filteredEnderecos.length > 0 ? (
                      filteredEnderecos.map((e) => (
                        <div 
                          key={e.local}
                          className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-950/60 transition-colors border border-transparent hover:border-slate-100 dark:hover:border-slate-800/50"
                        >
                          <div className="flex items-center space-x-3 truncate max-w-[80%]">
                            <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 w-5">#{e.pos}</span>
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate" title={e.local}>
                              {e.local}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20 min-w-10 text-center">
                            {e.valor}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400 py-6 text-center">Nenhum cruzamento mapeado correspondente.</p>
                    )}
                  </motion.div>
                </div>
              </div>
            </div>

            {/* Monthly Temporal Chart Card for 2026 */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm animate-fade-in" id="chart-monthly-temporal-container">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Activity className="w-4 h-4 text-indigo-500" />
                    Análise Temporal de Atendimentos (Ano 2026)
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-1">Série histórica de volumetria de demandas consolidadas mensalmente da planilha Demandas 2026</p>
                </div>
                <div className="mt-2 sm:mt-0 flex items-center space-x-2">
                  <span className="text-[10px] bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded font-black uppercase tracking-wider">
                    Total Mensal
                  </span>
                </div>
              </div>

              {/* Statistical Highlights Grid with Monthly Average per Elapsed Month */}
              {(() => {
                const monthlyData = data?.mensal || [];
                const firstActiveIndex = monthlyData.findIndex(m => m.count > 0);
                const lastActiveIndex = [...monthlyData].reverse().findIndex(m => m.count > 0);
                const elapsedMonthsCount = firstActiveIndex !== -1 
                  ? (monthlyData.length - 1 - lastActiveIndex) - firstActiveIndex + 1 
                  : 0;
                
                const totalMonthlyAtendimentos = monthlyData.reduce((acc, m) => acc + m.count, 0);
                const monthlyAverage = elapsedMonthsCount > 0 ? Math.round(totalMonthlyAtendimentos / elapsedMonthsCount) : 0;

                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                      <div className="bg-slate-50 dark:bg-slate-950/40 p-4 rounded-xl border border-slate-150 dark:border-slate-800/60">
                        <span className="text-[9px] text-slate-400 dark:text-slate-500 font-display font-bold uppercase tracking-wider block">Acumulado do Período</span>
                        <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                          {totalMonthlyAtendimentos.toLocaleString()} <span className="text-xs text-slate-400 font-medium">atendimentos</span>
                        </p>
                      </div>
                      
                      <div className="bg-slate-50 dark:bg-slate-950/40 p-4 rounded-xl border border-slate-150 dark:border-slate-800/60 relative group">
                        <span className="text-[9px] text-slate-400 dark:text-slate-500 font-display font-bold uppercase tracking-wider block">Média Mensal (Mês Percorrido)</span>
                        <p className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-1">
                          {monthlyAverage.toLocaleString()} <span className="text-xs text-slate-400 font-medium">atendimentos / mês</span>
                        </p>
                        <span className="absolute right-3 top-3 text-[9px] text-emerald-500 font-semibold bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/15">
                          Média Calculada
                        </span>
                      </div>

                      <div className="bg-slate-50 dark:bg-slate-950/40 p-4 rounded-xl border border-slate-150 dark:border-slate-800/60">
                        <span className="text-[9px] text-slate-400 dark:text-slate-500 font-display font-bold uppercase tracking-wider block">Meses Mapeados YTD</span>
                        <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                          {elapsedMonthsCount} <span className="text-xs text-slate-400 font-medium">meses ativos</span>
                        </p>
                      </div>
                    </div>

                    {/* Active Month cross-filter notice */}
                    {selectedMonth && (
                      <div className="flex items-center justify-between bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-xl px-3.5 py-2.5 mb-6 text-[11px] animate-fade-in shadow-inner">
                        <span className="text-slate-650 dark:text-slate-400 font-semibold flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse"></span>
                          Filtrando Bairros e Cruzamentos pelo mês de: <span className="text-indigo-600 dark:text-indigo-400 font-extrabold uppercase bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/15 ml-1">{selectedMonth}</span>
                        </span>
                        <button 
                          onClick={() => handleSelectMonth(null)}
                          className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 font-bold transition-colors text-xs"
                          title="Remover filtro de mês"
                        >
                          Limpar Filtro Mensal ×
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}

              <div className="h-72">
                {data?.mensal && data.mensal.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={data.mensal}
                      margin={{ top: 20, right: 20, left: 10, bottom: 5 }}
                      onClick={(evt) => {
                        if (evt && evt.activeLabel) {
                          const labelStr = String(evt.activeLabel);
                          handleSelectMonth(selectedMonth === labelStr ? null : labelStr);
                        }
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      <defs>
                        <linearGradient id="colorMonthly" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={isDark ? "#818cf8" : "#0f172a"} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={isDark ? "#818cf8" : "#0f172a"} stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? "#1e293b" : "#f1f5f9"} />
                      <XAxis 
                        dataKey="label" 
                        stroke={isDark ? "#94a3b8" : "#64748b"} 
                        fontSize={10} 
                        tickLine={false}
                        axisLine={{ stroke: isDark ? "#334155" : "#e2e8f0" }}
                      />
                      <YAxis 
                        stroke={isDark ? "#94a3b8" : "#64748b"} 
                        fontSize={10} 
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(val) => {
                          if (val === 0) return "0";
                          if (val >= 1000) {
                            return `${(val / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mil`;
                          }
                          return val.toString();
                        }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isDark ? "#0f172a" : "#ffffff",
                          borderColor: isDark ? "#1e293b" : "#e2e8f0",
                          color: isDark ? "#f8fafc" : "#0f172a",
                          fontSize: 11,
                          borderRadius: 12,
                          boxShadow: "0 10px 15px -3px rgb(0 0 0 / 0.1)"
                        }}
                        formatter={(value: any) => [`${value.toLocaleString()} atendimentos`, "Volume"]}
                      />
                      {selectedMonth && (
                        <ReferenceLine 
                          x={selectedMonth} 
                          stroke="#6366f1" 
                          strokeDasharray="3 3"
                        />
                      )}
                      <Area 
                        type="monotone" 
                        dataKey="count" 
                        stroke={isDark ? "#818cf8" : "#0f172a"} 
                        strokeWidth={2} 
                        fillOpacity={1} 
                        fill="url(#colorMonthly)"
                        dot={{ r: 3.5, stroke: isDark ? "#818cf8" : "#0f172a", strokeWidth: 1.5, fill: isDark ? "#0f172a" : "#ffffff" }}
                        activeDot={{ r: 5.5, stroke: isDark ? "#818cf8" : "#0f172a", strokeWidth: 2, fill: isDark ? "#818cf8" : "#0f172a" }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-full text-xs text-slate-400">
                    Aguardando carregamento dos dados mensais...
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>
      )}

      {tab === "escala-efetivo-fixo" && (
        <div className="space-y-6 animate-fade-in" id="view-escala-efetivo-fixo">
          <EfetivoFixoMap />
        </div>
      )}

        {/* =======================================================
            TAB COMPONENT 3: PRODUTIVIDADE DO EFETIVO
        ======================================================= */}
        {tab === "efetivo" && (
          <div className="space-y-6 animate-fade-in" id="view-agents">
            
            {/* Split Grid: Leaderboard & Performance Assessment Card */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              
              {/* Leaderboard Table (2/3 size) */}
              <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm flex flex-col h-full" id="leaderboard-container">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Atuação Individual em Campo</h3>
                    <p className="text-[10px] text-slate-400">Selecione um orientador para abrir a ficha de RH operacional</p>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    <input 
                      type="text" 
                      placeholder="Buscar orientador..."
                      value={efetivoFilter}
                      onChange={(e) => setEfetivoFilter(e.target.value)}
                      className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-8 pr-3 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:text-slate-100 w-full sm:w-48"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto overflow-y-auto max-h-[580px] mt-4 pr-1 scrollbar-thin">
                  <table className="min-w-full divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                    <thead>
                      <tr className="text-left text-slate-450 dark:text-slate-450 font-bold font-display uppercase text-[10px] tracking-wider">
                        <th className="pb-3 pr-2">Classificação</th>
                        <th className="pb-3 px-2">Orientador</th>
                        <th className="pb-3 px-2">Função</th>
                        <th className="pb-3 px-2 text-center">Período</th>
                        <th className="pb-3 px-2 text-center">Ocorrências</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
                      {filteredEfetivos.length > 0 ? (
                        filteredEfetivos.map((a, i) => {
                          const isSelected = selectedAgent?.nome === a.nome;
                          const actualIndexInSource = data.efetivos.findIndex(org => org.nome === a.nome);
                          
                          return (
                            <tr 
                              key={a.nome}
                              onClick={() => {
                                setSelectedAgentIndex(actualIndexInSource);
                                setAgentAiResult(null); // Clear previous AI text to permit next query
                                setAgentSectorFilter(null);
                              }}
                              className={`cursor-pointer transition-colors ${
                                isSelected 
                                  ? "bg-indigo-500/10 dark:bg-indigo-500/10 hover:bg-indigo-500/15" 
                                  : "hover:bg-slate-50 dark:hover:bg-slate-950/40"
                              }`}
                            >
                              <td className="py-3 pr-2 font-semibold">
                                <span className={`inline-flex items-center justify-center w-5 h-5 rounded ${
                                  a.rank === 1 ? "bg-amber-500 text-white font-bold" :
                                  a.rank === 2 ? "bg-[#888080] text-white font-bold" :
                                  a.rank === 3 ? "bg-amber-700 text-white font-bold" :
                                  "bg-slate-100 dark:bg-slate-800 text-slate-500"
                                }`}>
                                  {a.rank}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 font-semibold text-slate-850 dark:text-slate-100">
                                <div className="flex items-center space-x-2.5">
                                  <div className="relative flex-shrink-0">
                                    <img 
                                      src={getAgentPhoto(a.nome, a.foto)} 
                                      alt={a.nome}
                                      referrerPolicy="no-referrer"
                                      className="w-8 h-8 rounded-xl object-cover border border-slate-200 dark:border-slate-800 shadow-sm"
                                    />
                                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 border-2 border-white dark:border-slate-900 rounded-full"></span>
                                  </div>
                                  <span className="truncate max-w-[120px] sm:max-w-[180px]">{a.nome}</span>
                                </div>
                              </td>
                              <td className="py-3 px-2 text-slate-500 text-[11px]">{a.cargo}</td>
                              <td className="py-3 px-2 text-center">
                                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-medium border border-slate-200/40 dark:border-slate-800/50">
                                  {a.periodo || a.escala}
                                </span>
                              </td>
                              <td className="py-3 px-2 text-center font-bold text-indigo-600 dark:text-indigo-400">{a.valor}</td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">Nenhum orientador localizado neste filtro.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* RH Agent Card (1/3 size) */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl flex flex-col justify-between h-full shadow-sm">
                {selectedAgent ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center space-x-3 w-3/4">
                        {/* AQUI ESTÁ A FOTO DO FUNCIONÁRIO */}
                        <div className="relative flex-shrink-0">
                          <img 
                            src={getAgentPhoto(selectedAgent.nome, selectedAgent.foto)} 
                            alt={`Foto de ${selectedAgent.nome}`}
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-xl object-cover border-2 border-indigo-500/30 shadow-md"
                          />
                          <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-green-500 border-2 border-white dark:border-slate-900 rounded-full animate-pulse"></div>
                        </div>
                        
                        <div className="truncate">
                          <span className="text-[8px] text-indigo-500 dark:text-indigo-450 uppercase font-extrabold tracking-wider block">Orientador Selecionado</span>
                          <h4 className="text-xs sm:text-xs font-bold text-slate-900 dark:text-white leading-tight uppercase truncate">{selectedAgent.nome}</h4>
                          <p className="text-[10px] text-slate-400 font-medium truncate">
                            {selectedAgent.cargo}
                            {selectedAgent.cargo === "ORIENTADOR II" && " - Moto Patrulhamento"}
                          </p>
                        </div>
                      </div>
                      <button 
                        onClick={() => {
                          setSelectedAgentIndex(null);
                          setAgentSectorFilter(null);
                        }}
                        className="text-[10px] font-extrabold text-slate-400 hover:text-red-500 dark:hover:text-red-400 transition-colors bg-slate-50 dark:bg-slate-950 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800"
                        title="Limpar dados do funcionário selecionado"
                      >
                        Limpar
                      </button>
                    </div>

                    {/* Cards de Métricas */}
                    <div className="grid grid-cols-2 gap-3 pb-1">
                      <div className="bg-slate-50 dark:bg-[#0a0f1c] p-4 rounded-xl border border-slate-100 dark:border-slate-800/80">
                        <span className="text-[9px] text-slate-450 dark:text-slate-400 font-display font-medium uppercase tracking-wider block">Quantidade Atendimentos</span>
                        <p className="text-2xl font-extrabold text-slate-905 dark:text-white mt-2 leading-none">{selectedAgent.valor}</p>
                      </div>
                      <div className="bg-slate-50 dark:bg-[#0a0f1c] p-4 rounded-xl border border-slate-100 dark:border-slate-800/80 flex flex-col justify-between">
                        <span className="text-[9px] text-slate-450 dark:text-slate-404 font-display font-medium uppercase tracking-wider block">Desempenho</span>
                        <div className="flex items-center gap-1 text-emerald-505 dark:text-emerald-400 mt-2 leading-none">
                          <TrendingUp className="w-5 h-5 flex-shrink-0" />
                          <p className="text-xl font-bold">
                            +{((selectedAgent.valor / (5471 / 15)) * 105).toFixed(0)}%
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Lista de Informações Extras */}
                    <div className="space-y-3 pb-1 text-xs">
                      <div className="flex justify-between items-center border-b border-slate-150 dark:border-slate-800 pb-2">
                        <span className="text-slate-450 dark:text-slate-400">Classificação CTTU:</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 uppercase">Top #{selectedAgent.rank} Geral</span>
                      </div>
                      <div className="flex justify-between items-center pb-1">
                        <span className="text-slate-455 dark:text-slate-400">Período de Trabalho:</span>
                        <span className="font-bold text-slate-750 dark:text-slate-250 uppercase">{selectedAgent.periodo || selectedAgent.escala}</span>
                      </div>
                    </div>

                    {/* Novo Campo: Setores de Atuação */}
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-450 dark:text-slate-500 uppercase tracking-wider block">Setores de Atuação (Clique para filtrar)</span>
                        {agentSectorFilter && (
                          <button 
                            onClick={() => setAgentSectorFilter(null)} 
                            className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold hover:bg-indigo-500/20 border border-indigo-500/15 transition-all cursor-pointer"
                          >
                            Limpar Filtro
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2 text-[11px]">
                        {[
                          { label: "Serviços Urbanos", key: "SERVIÇOS URBANOS", color: "bg-emerald-500", textColor: "text-emerald-600 dark:text-emerald-400" },
                          { label: "Sociocultural", key: "SOCIOCULTURAL", color: "bg-indigo-500", textColor: "text-indigo-600 dark:text-indigo-400" },
                          { label: "Mobilidade", key: "MOBILIDADE", color: "bg-sky-500", textColor: "text-sky-600 dark:text-sky-400" },
                          { label: "Espaços Públicos", key: "ESPAÇOS PÚBLICOS", color: "bg-amber-500", textColor: "text-amber-600 dark:text-amber-400" }
                        ].map(cat => {
                          const catVal = selectedAgent.categorias ? (selectedAgent.categorias[cat.key as keyof typeof selectedAgent.categorias] || 0) : 0;
                          const percentage = selectedAgent.valor > 0 ? (catVal / selectedAgent.valor) * 100 : 0;
                          const isSelected = agentSectorFilter === cat.key;
                          return (
                            <button 
                              key={cat.label} 
                              onClick={() => setAgentSectorFilter(isSelected ? null : cat.key)}
                              className={`p-3 rounded-xl border flex flex-col justify-between text-left transition-all duration-200 ${
                                isSelected 
                                  ? "bg-indigo-500/10 dark:bg-indigo-500/15 border-indigo-500 dark:border-indigo-400 ring-2 ring-indigo-500/20 shadow-sm scale-[1.01]" 
                                  : "bg-slate-50 dark:bg-slate-950/40 border-slate-100 dark:border-slate-800/65 hover:border-indigo-500/30 dark:hover:border-indigo-500/30 hover:bg-indigo-50/20 dark:hover:bg-slate-900/30 active:scale-95 cursor-pointer"
                              }`}
                              title={`Filtrar por ${cat.label}`}
                            >
                              <div className="flex justify-between items-center w-full font-semibold gap-2">
                                <div className="flex items-center gap-2">
                                  <span className={`w-2 h-2 rounded-full ${cat.color} ${isSelected ? "animate-pulse" : ""}`}></span>
                                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{cat.label}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className={`${cat.textColor} font-bold text-xs`}>{catVal}</span>
                                  <span className="text-[9px] text-slate-400">({Math.round(percentage)}%)</span>
                                </div>
                              </div>
                              <div className="w-full bg-slate-200/50 dark:bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
                                <div className={`${cat.color} h-full rounded-full transition-all duration-500`} style={{ width: `${percentage}%` }}></div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* AI remarks output */}
                    {agentAiResult && (
                      <div className="bg-indigo-50/50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-indigo-100/50 dark:border-slate-800 text-[11px] leading-relaxed animate-fade-in space-y-1 shadow-inner max-h-48 overflow-y-auto custom-scrollbar">
                        <p className="text-indigo-600 dark:text-indigo-400 font-semibold font-display uppercase text-[9px] flex items-center">
                          <Sparkles className="w-3.5 h-3.5 mr-1 animate-pulse" />
                          Parecer de IA (Gemini)
                        </p>
                        <div dangerouslySetInnerHTML={{ __html: formatMarkdown(agentAiResult) }} />
                      </div>
                    )}

                    <button 
                      onClick={() => generateAgentRemarks(selectedAgent.nome, selectedAgent.rank, selectedAgent.valor, selectedAgent.cargo, selectedAgent.periodo || selectedAgent.escala)}
                      disabled={agentAiLoading}
                      className="w-full bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white py-3 px-4 rounded-xl text-xs font-bold transition-all shadow-[0_0_15px_rgba(79,70,229,0.25)] hover:shadow-[0_0_20px_rgba(79,70,229,0.45)] flex items-center justify-center space-x-1.5"
                    >
                      {agentAiLoading ? (
                        <>
                          <div className="animate-spin rounded-full h-3.5 w-3.5 border-b border-white"></div>
                          <span>Computando Relatório...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Parecer de Eficiência IA</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-center py-8 text-slate-400">
                    <Users className="w-10 h-10 opacity-20 mb-3" />
                    <h5 className="font-bold text-xs text-slate-700 dark:text-slate-350">Ficha Operacional Limpa</h5>
                    <p className="text-[11px] text-slate-400 max-w-[200px] mt-1 mx-auto leading-relaxed">
                      Selecione um orientador na lista ao lado para exibir seus dados de atuação, quantidades e parecer da IA.
                    </p>
                  </div>
                )}
              </div>

            </div>

          </div>
        )}

        {/* =======================================================
            TAB COMPONENT 4: PLANEJAMENTO COM IA
        ======================================================= */}
        {tab === "planejamento-ia" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in" id="view-ai-planning">
            
            {/* Left Column: IA quick configurations */}
            <div className="space-y-4">
              
              {/* Crisis Emergency simulator */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm" id="crisis-simulator-card">
                <div className="flex items-center space-x-2.5 mb-3">
                  <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-505 border border-rose-500/20">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <h3 className="font-display font-semibold text-xs tracking-wide text-slate-900 dark:text-white">Simulador de Eventos de Crises</h3>
                </div>
                <p className="text-[10px] text-slate-550 dark:text-slate-400 leading-relaxed mb-4">
                  Selecione uma crise ambiental ou obstáculo em tempo real para o Gemini recalcular as equipes necessárias.
                </p>

                <div className="space-y-3">
                  <select 
                    value={selectedScenario}
                    onChange={(e) => setSelectedScenario(e.target.value)}
                    className="w-full text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-705 dark:text-slate-200"
                  >
                    <option value="carnaval_recife">Carnaval de Recife (Operação de Grande Impacto)</option>
                    <option value="corredor_agamenon">Corredor Agamenon Magalhães (Saturação de Tráfego)</option>
                    <option value="corredor_av_norte">Corredor Av Norte (Gargalo Estrutural / Fluxo)</option>
                    <option value="abdias_carvalho">Av Eng Abdias de Carvalho (Apoio Estratégico / Eixo Oeste)</option>
                  </select>

                  <button 
                    onClick={() => runSimulation(selectedScenario)}
                    disabled={isAiLoading}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] transition-all shadow-lg shadow-indigo-600/10 flex items-center justify-center space-x-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Gerar Plano de Contingência</span>
                  </button>
                </div>
              </div>

              {/* Quick Diagnostic builders */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm" id="diagnostics-card">
                <div className="flex items-center space-x-2.5 mb-3">
                  <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-550 border border-indigo-500/20">
                    <FileText className="w-4 h-4" />
                  </div>
                  <h3 className="font-display font-semibold text-xs tracking-wide text-slate-900 dark:text-white">Diagnósticos Preditivos</h3>
                </div>
                <p className="text-[10px] text-slate-550 dark:text-slate-400 leading-relaxed mb-4">
                  Cruze os logs consolidados de Recife de 2026 para obter análises institucionais profundas.
                </p>

                <div className="space-y-2">
                  <button 
                    onClick={() => runQuickDiagnostic("eficiencia")}
                    disabled={isAiLoading}
                    className="w-full text-left p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-indigo-500 hover:bg-slate-50 dark:hover:bg-slate-950/60 transition-all text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between"
                  >
                    <span>Auditoria Anual de Eficiência</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  <button 
                    onClick={() => runQuickDiagnostic("turnos")}
                    disabled={isAiLoading}
                    className="w-full text-left p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-indigo-500 hover:bg-slate-50 dark:hover:bg-slate-950/60 transition-all text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between"
                  >
                    <span>Distribuição entre Turnos do Efetivo</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  <button 
                    onClick={() => runQuickDiagnostic("pontos-criticos")}
                    disabled={isAiLoading}
                    className="w-full text-left p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-indigo-500 hover:bg-slate-50 dark:hover:bg-slate-950/60 transition-all text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between"
                  >
                    <span>Remodelagem Urbana da Ladeira da Cohab</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                </div>
              </div>

              {/* BI Executive Report Card */}
              <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 border border-indigo-500/20 p-6 rounded-2xl shadow-xl text-white" id="bi-executive-report-card">
                <div className="flex items-center space-x-2.5 mb-3">
                  <div className="p-1.5 rounded-lg bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                    <Sparkles className="w-4 h-4 animate-pulse" />
                  </div>
                  <h3 className="font-display font-semibold text-xs tracking-wide text-indigo-100">Análise de BI & Relatório A4</h3>
                </div>
                <p className="text-[10px] text-slate-300 leading-relaxed mb-4">
                  Transforme os dados brutos operacionais e KPIs da CTTU em um relatório executivo formal, estruturado estritamente para conversão e exportação para PDF tamanho A4.
                </p>

                <button 
                  onClick={generateBIExecutiveReport}
                  disabled={isAiLoading}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-550 active:scale-[0.98] transition-all shadow-lg shadow-indigo-600/30 flex items-center justify-center space-x-1.5 border border-indigo-400/20 cursor-pointer"
                >
                  {isAiLoading ? (
                    <div className="animate-spin rounded-full h-3 w-3 border-b border-white"></div>
                  ) : (
                    <Brain className="w-3.5 h-3.5" />
                  )}
                  <span>Compilar Relatório Executivo BI</span>
                </button>
              </div>

              {/* Ask custom planning question */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-6 rounded-2xl shadow-sm" id="custom-ask-card">
                <div className="flex items-center space-x-2.5 mb-3">
                  <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-550">
                    <Brain className="w-4.5 h-4.5" />
                  </div>
                  <h3 className="font-display font-semibold text-xs tracking-wide text-slate-800 dark:text-slate-100">Consultar Tráfego de Recife</h3>
                </div>
                
                <div className="space-y-2 mt-3">
                  <textarea 
                    rows={3}
                    placeholder="Ex: Como podemos melhorar os desvios de batedores no Bairro do Recife aos domingos?"
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    className="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 w-full focus:outline-none focus:ring-1 focus:ring-sky-500 text-slate-705 dark:text-slate-200"
                  />
                  <button 
                    onClick={submitCustomPrompt}
                    disabled={isAiLoading || !customPrompt.trim()}
                    className="w-full py-2 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-550 disabled:opacity-50 active:scale-[0.98] transition-all flex items-center justify-center space-x-1.5 shadow-md shadow-indigo-600/10"
                  >
                    <span>Perguntar ao Gemini ✨</span>
                  </button>
                </div>
              </div>

            </div>

            {/* Right Column: AI Output panel (2/3 width) */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800 p-6 rounded-3xl flex flex-col min-h-[460px]" id="ai-response-panel">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 mb-4">
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">Diretrizes de Campo da IA</h3>
                  <p className="text-[10px] text-slate-400 font-medium">Recomendações técnicas geradas em tempo real sob fundamentação dos dados do Recife</p>
                </div>
                <div className="flex items-center space-x-3">
                  {!isAiLoading && aiReport && (
                    <button
                      onClick={() => {
                        const scenarioLabels: Record<string, string> = {
                          carnaval_recife: "Carnaval de Recife (Operação de Grande Impacto)",
                          corredor_agamenon: "Corredor Agamenon Magalhães (Saturação de Tráfego)",
                          corredor_av_norte: "Corredor Av Norte (Gargalo Estrutural / Fluxo)",
                          abdias_carvalho: "Av Eng Abdias de Carvalho (Apoio Estratégico / Eixo Oeste)"
                        };
                        let nameLabel = scenarioLabels[selectedScenario] || "Consulta Operacional";
                        if (aiReport.includes("RELATÓRIO EXECUTIVO DE DESEMPENHO")) {
                          nameLabel = "Relatório Executivo de BI";
                        }
                        exportToPDF({
                          aiReport,
                          scenarioName: nameLabel,
                          userEmail: "leo.argus1986@gmail.com"
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer border border-indigo-700/20"
                      id="btn-export-pdf"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar Relatório</span>
                    </button>
                  )}
                  {isAiLoading && (
                    <span className="flex h-3.5 w-3.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-sky-500"></span>
                    </span>
                  )}
                </div>
              </div>

              {/* Dynamic scroll text container */}
              <div className="flex-grow overflow-y-auto max-h-[500px] pr-2 scrollbar">
                {isAiLoading ? (
                  <div className="flex flex-col items-center justify-center h-full text-center py-16">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-500 mb-3"></div>
                    <p className="text-xs text-slate-400 font-sans">Gemini executando cálculos de controle de tráfego...</p>
                  </div>
                ) : aiReport ? (
                  <div className="animate-fade-in space-y-2">
                    <div className="flex items-center space-x-1.5 text-indigo-500 dark:text-sky-440 font-display font-semibold uppercase text-[10px] tracking-widest pb-1 border-b border-slate-50 dark:border-slate-800/80 w-fit">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Parecer do Assistente de IA</span>
                    </div>
                    <div dangerouslySetInnerHTML={{ __html: formatMarkdown(aiReport) }} />
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-center py-20 text-slate-400 max-w-sm mx-auto">
                    <div className="p-4 bg-slate-150/40 dark:bg-slate-800/40 rounded-full mb-3 text-slate-350 dark:text-slate-600">
                      <Activity className="w-8 h-8" />
                    </div>
                    <h4 className="font-bold text-slate-700 dark:text-slate-300 text-xs">Aguardando Diretriz Operacional</h4>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      Escolha uma simulação emergencial de crise, consulte diagnósticos de turnos, ou pergunte diretamente ao conselheiro inteligente.
                    </p>
                  </div>
                )}
              </div>

            </div>

          </div>
        )}

      </main>

      {/* Structured Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 mt-12 py-6 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between text-[11px] text-slate-400 gap-4">
          <div className="flex flex-col md:flex-row items-center gap-2 md:gap-4 text-center md:text-left">
            <span>© 2026 Autarquia de Trânsito e Transporte Urbano do Recife (CTTU)</span>
            <span className="hidden md:inline h-3 w-px bg-slate-200 dark:bg-slate-800"></span>
            <span>Painel de Informação & Planejamento Preditivo com IA</span>
          </div>
        </div>
      </footer>

      {/* Google Sheets Sync Modal */}
      <AnimatePresence>
        {showSheetsModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-800 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-950/20">
                <div className="flex items-center space-x-2.5">
                  <div className="p-2 rounded-xl bg-emerald-550/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">Conexão Google Sheets</h3>
                    <p className="text-[10px] text-slate-550 dark:text-slate-400">Sincronizar dados em tempo real com sua planilha de campo</p>
                  </div>
                </div>
                <button 
                  onClick={() => {
                    setShowSheetsModal(false);
                    setSyncError(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="p-6 overflow-y-auto space-y-6 flex-grow custom-scrollbar">
                
                {/* Active sheet status info */}
                {(activeSpreadsheetId || activeSpreadsheetName) ? (
                  <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 flex items-start space-x-3 text-xs leading-relaxed">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div className="flex-grow">
                      <p className="font-bold text-emerald-700 dark:text-emerald-400">Planilha Conectada Ativa</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold mt-0.5">{activeSpreadsheetName}</p>
                      {activeSpreadsheetId && <p className="text-[10px] text-slate-400 font-mono mt-1 select-all">{activeSpreadsheetId}</p>}
                      <button 
                        onClick={handleResetToDefault}
                        className="mt-3 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center space-x-1 cursor-pointer"
                      >
                        <span>Restaurar dados originais da CTTU</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/10 flex items-start space-x-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    <Database className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-slate-700 dark:text-slate-350">Dados da Planilha Oficial CTTU ({data?.sourceMeta?.sourceLabel || "2026"})</p>
                      <p className="text-[10.5px] mt-0.5">Conecte sua conta Google para selecionar <strong>demandas_consolidadas_2025_2026</strong> no Drive, cole uma URL publicada ou importe o CSV local.</p>
                    </div>
                  </div>
                )}

                {/* Direct Link / CSV Import without requiring OAuth */}
                <div className="border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Link Publicado (Google Sheets /pubhtml ou CSV)
                    </label>
                    <div className="flex gap-2">
                      <input 
                        type="text"
                        placeholder="Cole a URL de demandas_consolidadas_2025_2026..."
                        value={customSpreadsheetUrl}
                        onChange={(e) => {
                          setCustomSpreadsheetUrl(e.target.value);
                          setSelectedSpreadsheetId("");
                        }}
                        className="flex-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => handleSyncSpreadsheet()}
                        disabled={syncStatus === "loading" || !customSpreadsheetUrl.trim()}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        Aplicar URL
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800">
                    <div>
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">Importar arquivo CSV local</p>
                      <p className="text-[10px] text-slate-400">Ex: demandas_consolidadas_2025_2026.csv</p>
                    </div>
                    <label className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer whitespace-nowrap">
                      <span>Selecionar CSV</span>
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleImportLocalCsv(file);
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* Google Sign In / Account section */}
                {!googleUser ? (
                  <div className="border border-slate-200/60 dark:border-slate-800 rounded-2xl p-6 text-center space-y-4">
                    <div className="mx-auto w-12 h-12 rounded-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-slate-450">
                      <Users className="w-6 h-6 text-indigo-500" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-slate-800 dark:text-white">Ou acesse direto do seu Google Drive</h4>
                      <p className="text-[10px] text-slate-400 max-w-xs mx-auto mt-1">Conecte sua conta para carregar demandas_consolidadas_2025_2026 diretamente do Google Sheets.</p>
                    </div>
                    
                    <button 
                      onClick={handleGoogleLogin}
                      disabled={sheetsLoading}
                      className="gsi-material-button mx-auto shadow-sm cursor-pointer border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all rounded-xl"
                    >
                      <div className="gsi-material-button-state"></div>
                      <div className="gsi-material-button-content-wrapper">
                        <div className="gsi-material-button-icon">
                          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: "block" }}>
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                            <path fill="none" d="M0 0h48v48H0z"></path>
                          </svg>
                        </div>
                        <span className="gsi-material-button-contents text-slate-700 dark:text-slate-200">Entrar com o Google</span>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 animate-fade-in">
                    {/* Logged in User info */}
                    <div className="flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-950/40 rounded-2xl border border-slate-150 dark:border-slate-800">
                      <div className="flex items-center space-x-2.5">
                        <img 
                          src={googleUser.photoURL || `https://lh3.googleusercontent.com/a/default-user=s80`} 
                          alt={googleUser.displayName || ""} 
                          className="w-8 h-8 rounded-full border border-indigo-100 dark:border-slate-800"
                          referrerPolicy="no-referrer"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{googleUser.displayName}</p>
                          <p className="text-[10px] text-slate-450 dark:text-slate-400">{googleUser.email}</p>
                        </div>
                      </div>
                      <button 
                        onClick={handleGoogleLogout}
                        className="text-[10px] font-bold text-rose-500 hover:text-rose-600 cursor-pointer"
                      >
                        Sair da conta
                      </button>
                    </div>

                    {/* Method 1: Dropdown sheet selection */}
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-450 dark:text-slate-500">Escolha uma planilha do seu Drive</label>
                      
                      {/* Search sheets input */}
                      {sheetsList.length > 5 && (
                        <div className="relative">
                          <input 
                            type="text"
                            placeholder="Buscar planilhas..."
                            value={sheetsSearchQuery}
                            onChange={(e) => setSheetsSearchQuery(e.target.value)}
                            className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 pl-8 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-slate-200"
                          />
                          <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
                        </div>
                      )}

                      {sheetsLoading ? (
                        <div className="flex items-center justify-center p-6 text-xs text-slate-400 space-x-2">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-indigo-500"></div>
                          <span>Buscando planilhas no seu Drive...</span>
                        </div>
                      ) : sheetsList.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic py-2 text-center bg-slate-50/50 dark:bg-slate-950/20 rounded-xl border border-dashed border-slate-250 dark:border-slate-800">
                          Nenhuma planilha do Google Sheets encontrada no Drive.
                        </p>
                      ) : (
                        <select 
                          value={selectedSpreadsheetId}
                          onChange={(e) => {
                            setSelectedSpreadsheetId(e.target.value);
                            setCustomSpreadsheetUrl("");
                          }}
                          className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-slate-100 cursor-pointer"
                        >
                          <option value="">-- Selecione uma Planilha --</option>
                          {sheetsList
                            .filter(s => s.name.toLowerCase().includes(sheetsSearchQuery.toLowerCase()))
                            .map(s => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))
                          }
                        </select>
                      )}
                    </div>

                    <div className="flex items-center justify-center py-1">
                      <span className="text-[9px] font-bold uppercase tracking-widest text-slate-350 dark:text-slate-600 bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded-md">Ou</span>
                    </div>

                    {/* Method 2: Manual paste of URL/ID */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-450 dark:text-slate-500">Cole a URL ou ID da planilha Google</label>
                      <input 
                        type="text"
                        placeholder="Ex: https://docs.google.com/spreadsheets/d/1Xyz... /edit"
                        value={customSpreadsheetUrl}
                        onChange={(e) => {
                          setCustomSpreadsheetUrl(e.target.value);
                          setSelectedSpreadsheetId("");
                        }}
                        className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-slate-100"
                      />
                    </div>

                    {/* Sync Actions */}
                    <button 
                      onClick={() => handleSyncSpreadsheet()}
                      disabled={syncStatus === "loading" || (!selectedSpreadsheetId && !customSpreadsheetUrl.trim())}
                      className="w-full py-3 px-4 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] transition-all flex items-center justify-center space-x-1.5 shadow-lg shadow-emerald-600/10 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {syncStatus === "loading" ? (
                        <>
                          <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                          <span>Sincronizando e Estruturando...</span>
                        </>
                      ) : (
                        <>
                          <Database className="w-3.5 h-3.5" />
                          <span>Sincronizar e Aplicar Planilha</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Error feedback / Success messages */}
                {syncError && (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/30 text-[11px] text-amber-700 dark:text-amber-400">
                    <p className="font-bold">Problema de Carregamento</p>
                    <p className="mt-0.5 leading-relaxed">{syncError}</p>
                  </div>
                )}

                {syncStatus === "success" && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-600 dark:text-emerald-400 flex items-start space-x-2">
                    <Check className="w-4 h-4 shrink-0 mt-0.5 animate-bounce" />
                    <div>
                      <p className="font-bold">Sincronização Concluída!</p>
                      <p className="mt-0.5 leading-relaxed">Os dados foram carregados com sucesso! Gráficos, mapas, classificação dos orientadores e o planejador com IA foram atualizados.</p>
                    </div>
                  </div>
                )}

                {/* Expected columns helper list */}
                <div className="bg-slate-50 dark:bg-slate-950/50 rounded-2xl p-4 border border-slate-150 dark:border-slate-800">
                  <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2.5">Colunas Esperadas na Planilha</h5>
                  <p className="text-[9.5px] text-slate-450 dark:text-slate-400 leading-relaxed mb-3">Para mapeamento automático de dados da CTTU, garanta que os cabeçalhos da primeira linha contenham exatamente os nomes:</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[9px] font-semibold text-slate-500">
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>DATA</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>BAIRRO</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>SOLICITANTE</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>ENDEREÇO</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>EFETIVO</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>FUNÇÃO</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>DIA_SEMANA</span>
                    <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>PERIODO</span>
                  </div>
                </div>

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
