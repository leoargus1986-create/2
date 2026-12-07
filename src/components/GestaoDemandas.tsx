import React, { useState, useEffect, useMemo } from "react";
import {
  PlusCircle,
  Search,
  Edit3,
  ShieldAlert,
  CheckCircle2,
  Database,
  Download,
  FileCode2,
  MapPin,
  Clock,
  Calendar,
  Users,
  AlertTriangle,
  History,
  X,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ArrowUpRight
} from "lucide-react";
import type {
  DemandaRecord,
  DemandaDominios,
  AuditoriaResponse,
  LogradouroItem
} from "../types";

interface GestaoDemandasProps {
  activeSpreadsheetId: string | null;
  activeSpreadsheetName: string | null;
  accessToken: string | null;
  userEmail?: string | null;
  initialView?: "nova" | "consultar" | "auditoria" | "integracao";
  onDataChanged: () => void;
  onOpenSheetsModal: () => void;
}

const MESES_PT = [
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

const DIAS_PT = [
  "Domingo",
  "Segunda-Feira",
  "Terça-Feira",
  "Quarta-Feira",
  "Quinta-Feira",
  "Sexta-Feira",
  "Sábado"
];

function calcularCamposAutomaticos(isoDate: string, hora: string) {
  const parts = isoDate.split("-");
  const dt =
    parts.length === 3
      ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      : new Date();
  const hour = Number((hora || "07:00").split(":")[0]);
  const periodo = hour >= 5 && hour < 12 ? "MANHÃ" : hour >= 12 && hour < 18 ? "TARDE" : "NOITE";
  return {
    dataBR: `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`,
    ano: dt.getFullYear(),
    mesNum: dt.getMonth() + 1,
    mesNome: MESES_PT[dt.getMonth()] || "Janeiro",
    diaSemana: DIAS_PT[dt.getDay()] || "Segunda-Feira",
    periodo
  };
}

function brDateToIso(br: string): string {
  const parts = (br || "").split("/");
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
  }
  return new Date().toISOString().slice(0, 10);
}

export default function GestaoDemandas({
  activeSpreadsheetId,
  activeSpreadsheetName,
  accessToken,
  userEmail,
  initialView = "nova",
  onDataChanged,
  onOpenSheetsModal
}: GestaoDemandasProps) {
  const [subTab, setSubTab] = useState<"nova" | "consultar" | "auditoria" | "integracao">(initialView);

  useEffect(() => {
    setSubTab(initialView);
  }, [initialView]);

  // Domain Lists (DEMANDAS_DADOS & DEMANDAS_LOGRADOURO)
  const [dominios, setDominios] = useState<DemandaDominios | null>(null);
  const [dominiosLoading, setDominiosLoading] = useState(false);

  // Nova Demanda Form State
  const todayIso = new Date().toISOString().slice(0, 10);
  const [formData, setFormData] = useState({
    data: todayIso,
    hora: "07:00",
    solicitante: "SERVIÇOS URBANOS",
    bairro: "",
    endereco: "",
    complemento: "",
    local: "",
    descricao: "",
    efetivo: "",
    matricula: "",
    funcao: "ORIENTADOR I",
    etapa: "3ª M",
    tipo_demanda: "PREVENTIVAS",
    motociclista: false,
    periodoOverride: ""
  });

  const [logradouroQuery, setLogradouroQuery] = useState("");
  const [showLogradouroSuggestions, setShowLogradouroSuggestions] = useState(false);

  const [duplicateAlert, setDuplicateAlert] = useState<DemandaRecord[] | null>(null);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<DemandaRecord | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Google Sheets Write Confirmation Modal State
  const [sheetsConfirmRecord, setSheetsConfirmRecord] = useState<DemandaRecord | null>(null);
  const [sheetsSyncBusy, setSheetsSyncBusy] = useState(false);
  const [sheetsSyncMsg, setSheetsSyncMsg] = useState<string | null>(null);

  // Consultar & Editar State
  const [records, setRecords] = useState<DemandaRecord[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [recordsPage, setRecordsPage] = useState(1);
  const [recordsTotalPages, setRecordsTotalPages] = useState(1);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterOrigem, setFilterOrigem] = useState("");
  const [filterSolicitante, setFilterSolicitante] = useState("");
  const [filterBairro, setFilterBairro] = useState("");
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);

  // Edit Modal State
  const [editingRecord, setEditingRecord] = useState<DemandaRecord | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Auditoria State
  const [auditoria, setAuditoria] = useState<AuditoriaResponse | null>(null);
  const [auditoriaLoading, setAuditoriaLoading] = useState(false);
  const [auditView, setAuditView] = useState<"duplicidades" | "bairros" | "historico">("duplicidades");

  const autoCalc = useMemo(
    () => calcularCamposAutomaticos(formData.data, formData.hora),
    [formData.data, formData.hora]
  );

  const buildApiHeaders = () => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (activeSpreadsheetId && accessToken) {
      h["Authorization"] = `Bearer ${accessToken}`;
    }
    return h;
  };

  const buildSheetQuery = () =>
    activeSpreadsheetId ? `spreadsheetId=${encodeURIComponent(activeSpreadsheetId)}` : "";

  const loadDominios = async () => {
    setDominiosLoading(true);
    try {
      const res = await fetch(
        `/api/demandas/dominios?${activeSpreadsheetId ? `spreadsheetId=${encodeURIComponent(activeSpreadsheetId)}` : ""}`,
        { headers: buildApiHeaders() }
      );
      if (res.ok) {
        const json: DemandaDominios = await res.json();
        setDominios(json);
      }
    } catch (e) {
      console.error("Erro ao carregar domínios:", e);
    } finally {
      setDominiosLoading(false);
    }
  };

  const loadDemandasList = async (targetPage = recordsPage) => {
    setRecordsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: "20"
      });
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (filterOrigem) params.set("origem", filterOrigem);
      if (filterSolicitante) params.set("solicitante", filterSolicitante);
      if (filterBairro) params.set("bairro", filterBairro);
      if (onlyDuplicates) params.set("onlyDuplicates", "true");
      if (activeSpreadsheetId) params.set("spreadsheetId", activeSpreadsheetId);

      const res = await fetch(`/api/demandas?${params.toString()}`, { headers: buildApiHeaders() });
      if (res.ok) {
        const json = await res.json();
        setRecords(json.items || []);
        setRecordsTotal(json.total || 0);
        setRecordsPage(json.page || 1);
        setRecordsTotalPages(json.totalPages || 1);
      }
    } catch (e) {
      console.error("Erro ao listar demandas:", e);
    } finally {
      setRecordsLoading(false);
    }
  };

  const loadAuditoria = async () => {
    setAuditoriaLoading(true);
    try {
      const res = await fetch(
        `/api/demandas/auditoria?${activeSpreadsheetId ? `spreadsheetId=${encodeURIComponent(activeSpreadsheetId)}` : ""}`,
        { headers: buildApiHeaders() }
      );
      if (res.ok) {
        setAuditoria(await res.json());
      }
    } catch (e) {
      console.error("Erro ao carregar auditoria:", e);
    } finally {
      setAuditoriaLoading(false);
    }
  };

  useEffect(() => {
    loadDominios();
  }, [activeSpreadsheetId]);

  useEffect(() => {
    if (subTab === "consultar") {
      loadDemandasList(1);
    } else if (subTab === "auditoria") {
      loadAuditoria();
    }
  }, [subTab, filterOrigem, filterSolicitante, filterBairro, onlyDuplicates, activeSpreadsheetId]);

  const filteredLogradouros = useMemo(() => {
    if (!dominios?.logradouros) return [];
    const q = logradouroQuery.trim().toUpperCase();
    if (!q) return dominios.logradouros.slice(0, 12);
    return dominios.logradouros
      .filter(
        (l) =>
          l.local.toUpperCase().includes(q) ||
          l.endereco.toUpperCase().includes(q) ||
          l.bairro.toUpperCase().includes(q)
      )
      .slice(0, 12);
  }, [dominios, logradouroQuery]);

  const handleSelectLogradouro = (item: LogradouroItem) => {
    setFormData((prev) => ({
      ...prev,
      local: item.local,
      endereco: item.endereco,
      complemento: item.complemento,
      bairro: item.bairro || prev.bairro
    }));
    setLogradouroQuery(item.local);
    setShowLogradouroSuggestions(false);
    setDuplicateAlert(null);
  };

  const handleSelectEfetivo = (nomeEfetivo: string) => {
    const match = dominios?.efetivos.find((e) => e.nome === nomeEfetivo);
    setFormData((prev) => ({
      ...prev,
      efetivo: nomeEfetivo,
      matricula: match?.matricula || prev.matricula,
      funcao: match?.funcao || prev.funcao,
      etapa: match?.etapa || prev.etapa
    }));
  };

  const handleSaveNovaDemanda = async (ignorarDuplicidade = false) => {
    setSubmitError(null);
    setSubmitSuccess(null);
    setSheetsSyncMsg(null);

    const resolvedLocal =
      formData.local.trim() ||
      (formData.complemento.trim()
        ? `${formData.endereco.trim()} x ${formData.complemento.trim()}`
        : formData.endereco.trim());

    if (!formData.data || !formData.solicitante || !formData.bairro || !resolvedLocal) {
      setSubmitError("Preencha os campos obrigatórios: Data, Solicitante, Bairro e Local/Endereço.");
      return;
    }

    setSubmitLoading(true);
    try {
      const res = await fetch(`/api/demandas?${buildSheetQuery()}`, {
        method: "POST",
        headers: buildApiHeaders(),
        body: JSON.stringify({
          data: formData.data,
          hora: formData.hora,
          solicitante: formData.solicitante,
          bairro: formData.bairro,
          endereco: formData.endereco || resolvedLocal,
          complemento: formData.complemento,
          local: resolvedLocal,
          descricao: formData.descricao,
          efetivo: formData.efetivo,
          matricula: formData.matricula,
          funcao: formData.funcao,
          etapa: formData.etapa,
          tipo_demanda: formData.tipo_demanda,
          motociclista: formData.motociclista,
          periodo: formData.periodoOverride || autoCalc.periodo,
          criado_por: userEmail || "Operador Web",
          ignorarDuplicidade
        })
      });

      const json = await res.json();

      if (res.status === 409 && json.duplicateAlert) {
        setDuplicateAlert(json.matches || []);
        setSubmitLoading(false);
        return;
      }

      if (!res.ok) {
        throw new Error(json.error || "Erro ao registrar demanda.");
      }

      setDuplicateAlert(null);
      setSubmitSuccess(json.record);
      setFormData((prev) => ({
        ...prev,
        descricao: ""
      }));
      onDataChanged();
    } catch (err: any) {
      setSubmitError(err.message || "Erro ao salvar demanda.");
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleConfirmSyncToSheets = async () => {
    if (!sheetsConfirmRecord || !activeSpreadsheetId || !accessToken) return;
    setSheetsSyncBusy(true);
    setSheetsSyncMsg(null);
    try {
      const res = await fetch("/api/sheets/append", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          spreadsheetId: activeSpreadsheetId,
          record: sheetsConfirmRecord
        })
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Falha ao enviar para o Google Sheets.");
      }
      setSheetsSyncMsg(`Backup gravado com sucesso na aba "${json.targetTab}" do Google Sheets.`);
      setSheetsConfirmRecord(null);
    } catch (err: any) {
      setSheetsSyncMsg(`Erro na gravação: ${err.message}`);
      setSheetsConfirmRecord(null);
    } finally {
      setSheetsSyncBusy(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingRecord) return;
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/demandas/${encodeURIComponent(editingRecord.id_demanda)}`, {
        method: "PUT",
        headers: buildApiHeaders(),
        body: JSON.stringify({
          ...editingRecord,
          data: brDateToIso(editingRecord.data),
          atualizado_por: userEmail || "Operador Web"
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao salvar alterações.");
      setEditingRecord(null);
      await loadDemandasList(recordsPage);
      onDataChanged();
    } catch (err: any) {
      setEditError(err.message || "Falha ao atualizar registro.");
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in" id="view-gestao-demandas">
      {/* Workspace Header & Sub-Navigation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
            Gestão Integrada de Demandas Operacionais
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Cadastro padronizado · Trava de duplicidade · Auditoria e sincronização híbrida com Google Sheets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200/70 dark:border-slate-800">
          {[
            { id: "nova", label: "Nova Demanda", icon: PlusCircle },
            { id: "consultar", label: "Consultar e Editar", icon: Search },
            { id: "auditoria", label: "Auditoria e Bairros", icon: ShieldAlert },
            { id: "integracao", label: "Integração e Backup", icon: Database }
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSubTab(item.id as typeof subTab)}
                className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          1. NOVA DEMANDA (FORMULÁRIO PADRONIZADO + TRAVA DE DUPLICIDADE)
      ===================================================================== */}
      {subTab === "nova" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Registro de Ocorrência / Demanda
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Listas alimentadas por DEMANDAS_DADOS e DEMANDAS_LOGRADOURO
                </p>
              </div>
              {dominiosLoading && (
                <span className="text-xs text-slate-400 flex items-center space-x-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Atualizando listas...</span>
                </span>
              )}
            </div>

            {/* Duplicate Alert Banner */}
            {duplicateAlert && duplicateAlert.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 space-y-3">
                <div className="flex items-start space-x-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      Trava de Duplicidade Inteligente: registro semelhante encontrado
                    </h4>
                    <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                      Já existe ocorrência com a mesma combinação de Data + Local + Descrição + Solicitante:
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {duplicateAlert.map((dup) => (
                        <div
                          key={dup.id_demanda}
                          className="text-[11px] bg-white/80 dark:bg-slate-900/70 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800/50 text-slate-700 dark:text-slate-200 font-mono tabular-nums"
                        >
                          {dup.id_demanda} · {dup.data} · {dup.local} · {dup.solicitante} ·{" "}
                          {dup.efetivo || "Sem efetivo"}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end space-x-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDuplicateAlert(null)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Revisar Campos
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveNovaDemanda(true)}
                    disabled={submitLoading}
                    className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 cursor-pointer"
                  >
                    Confirmar e Salvar Mesmo Assim
                  </button>
                </div>
              </div>
            )}

            {/* Success Confirmation Banner */}
            {submitSuccess && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
                <div className="flex items-start space-x-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      Demanda registrada com protocolo {submitSuccess.id_demanda}
                    </h4>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                      {submitSuccess.data} ({submitSuccess.dia_semana} · {submitSuccess.periodo}) ·{" "}
                      {submitSuccess.bairro} · {submitSuccess.local}
                    </p>
                  </div>
                </div>

                {activeSpreadsheetId && accessToken ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50">
                    <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      Planilha conectada: <strong>{activeSpreadsheetName}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSheetsConfirmRecord(submitSuccess)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center space-x-1.5 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Enviar Cópia para Google Sheets</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50">
                    <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      Salvo na base operacional. Conecte o Google Sheets se desejar gravar backup na planilha.
                    </span>
                    <button
                      type="button"
                      onClick={onOpenSheetsModal}
                      className="text-xs font-bold text-emerald-700 dark:text-emerald-300 underline cursor-pointer"
                    >
                      Conectar Planilha
                    </button>
                  </div>
                )}
              </div>
            )}

            {sheetsSyncMsg && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                {sheetsSyncMsg}
              </div>
            )}

            {submitError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                {submitError}
              </div>
            )}

            {/* Form Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Data *
                </label>
                <input
                  type="date"
                  value={formData.data}
                  onChange={(e) => {
                    setFormData({ ...formData, data: e.target.value });
                    setDuplicateAlert(null);
                  }}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Hora *
                </label>
                <input
                  type="time"
                  value={formData.hora}
                  onChange={(e) => setFormData({ ...formData, hora: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Período (Automático ou Ajuste)
                </label>
                <select
                  value={formData.periodoOverride || autoCalc.periodo}
                  onChange={(e) => setFormData({ ...formData, periodoOverride: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {(dominios?.periodos || ["MANHÃ", "TARDE", "NOITE"]).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Solicitante (DEMANDAS_DADOS) *
                </label>
                <select
                  value={formData.solicitante}
                  onChange={(e) => {
                    setFormData({ ...formData, solicitante: e.target.value });
                    setDuplicateAlert(null);
                  }}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {(dominios?.solicitantes || ["SERVIÇOS URBANOS", "CULTURA E LAZER", "MOBILIDADE", "ESPAÇOS PÚBLICOS"]).map(
                    (s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Classificação / Tipo de Demanda *
                </label>
                <select
                  value={formData.tipo_demanda}
                  onChange={(e) => setFormData({ ...formData, tipo_demanda: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {(
                    dominios?.tiposDemanda || [
                      "PREVENTIVAS",
                      "CORRETIVAS",
                      "PLANEJADAS",
                      "PRESENÇA ESTRATÉGICA",
                      "EDUCATIVAS",
                      "PROATIVAS"
                    ]
                  ).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Autocomplete DEMANDAS_LOGRADOURO */}
            <div className="relative">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Buscar Logradouro / Ponto de Referência (DEMANDAS_LOGRADOURO)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={logradouroQuery}
                  onFocus={() => setShowLogradouroSuggestions(true)}
                  onChange={(e) => {
                    setLogradouroQuery(e.target.value);
                    setShowLogradouroSuggestions(true);
                  }}
                  placeholder="Digite o cruzamento, avenida ou bairro para autopreencher..."
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              </div>

              {showLogradouroSuggestions && filteredLogradouros.length > 0 && (
                <div className="absolute z-30 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-56 overflow-y-auto">
                  <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 text-[10px] text-slate-400">
                    <span>Sugestões padronizadas de logradouros</span>
                    <button
                      type="button"
                      onClick={() => setShowLogradouroSuggestions(false)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                  {filteredLogradouros.map((item, idx) => (
                    <button
                      key={`${item.local}-${idx}`}
                      type="button"
                      onClick={() => handleSelectLogradouro(item)}
                      className="w-full text-left px-3 py-2 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-between text-xs border-b border-slate-50 dark:border-slate-800/60 last:border-0 cursor-pointer"
                    >
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{item.local}</p>
                        <p className="text-[11px] text-slate-400">
                          {item.bairro || "Sem bairro"} · {item.endereco}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        {item.frequencia}x
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Bairro *
                </label>
                <input
                  list="bairros-datalist"
                  value={formData.bairro}
                  onChange={(e) => setFormData({ ...formData, bairro: e.target.value.toUpperCase() })}
                  placeholder="Ex: RECIFE, COHAB, BOA VIAGEM"
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <datalist id="bairros-datalist">
                  {(dominios?.bairros || []).map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Endereço *
                </label>
                <input
                  type="text"
                  value={formData.endereco}
                  onChange={(e) => {
                    const end = e.target.value.toUpperCase();
                    setFormData((prev) => ({
                      ...prev,
                      endereco: end,
                      local: prev.complemento ? `${end} x ${prev.complemento}` : end
                    }));
                    setDuplicateAlert(null);
                  }}
                  placeholder="Ex: AV DOIS RIOS"
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Complemento / Cruzamento
                </label>
                <input
                  type="text"
                  value={formData.complemento}
                  onChange={(e) => {
                    const comp = e.target.value.toUpperCase();
                    setFormData((prev) => ({
                      ...prev,
                      complemento: comp,
                      local: prev.endereco ? (comp ? `${prev.endereco} x ${comp}` : prev.endereco) : prev.local
                    }));
                    setDuplicateAlert(null);
                  }}
                  placeholder="Ex: LADEIRA DA COHAB"
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Descrição Operacional da Demanda
              </label>
              <textarea
                rows={2}
                value={formData.descricao}
                onChange={(e) => {
                  setFormData({ ...formData, descricao: e.target.value.toUpperCase() });
                  setDuplicateAlert(null);
                }}
                placeholder="Descreva a ação realizada ou solicitada (usado também na verificação de duplicidade)..."
                className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            {/* Efetivo & Modalidade */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Orientador / Efetivo
                </label>
                <input
                  list="efetivos-datalist"
                  value={formData.efetivo}
                  onChange={(e) => handleSelectEfetivo(e.target.value.toUpperCase())}
                  placeholder="Selecione ou digite o nome do orientador..."
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <datalist id="efetivos-datalist">
                  {(dominios?.efetivos || []).map((ef) => (
                    <option key={ef.nome} value={ef.nome}>
                      {ef.matricula ? `Mat. ${ef.matricula} · ${ef.funcao}` : ef.funcao}
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Função
                </label>
                <select
                  value={formData.funcao}
                  onChange={(e) => setFormData({ ...formData, funcao: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {(dominios?.funcoes || ["ORIENTADOR I", "ORIENTADOR II", "ORIENTADOR", "MOTOCICLISTA"]).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Etapa / Turno
                </label>
                <select
                  value={formData.etapa}
                  onChange={(e) => setFormData({ ...formData, etapa: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {(dominios?.etapas || ["3ª M", "3ª T", "M", "T", "N"]).map((et) => (
                    <option key={et} value={et}>
                      {et}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="flex items-center space-x-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.motociclista}
                  onChange={(e) => setFormData({ ...formData, motociclista: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Atuação Motorizada (Motociclista)</span>
              </label>

              <button
                type="button"
                onClick={() => handleSaveNovaDemanda(false)}
                disabled={submitLoading}
                className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 active:scale-[0.99] transition-all flex items-center space-x-2 shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {submitLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Validando e Salvando...</span>
                  </>
                ) : (
                  <>
                    <PlusCircle className="w-4 h-4" />
                    <span>Registrar Demanda</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Sidebar: Automatic Calendar & Audit Preview */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  Cálculo Automático de Datas e Períodos
                </h4>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Para eliminar divergências entre data, mês e dia da semana, os campos abaixo são derivados automaticamente:
              </p>

              <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  <span className="block text-[10px] font-sans text-slate-400">Data Formatada</span>
                  <strong className="text-slate-900 dark:text-white">{autoCalc.dataBR}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  <span className="block text-[10px] font-sans text-slate-400">Aba Destino</span>
                  <strong className="text-blue-600 dark:text-blue-400">DEMANDAS_{autoCalc.ano}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  <span className="block text-[10px] font-sans text-slate-400">Mês (MES / NOME_MES)</span>
                  <strong className="text-slate-900 dark:text-white">
                    {autoCalc.mesNum} · {autoCalc.mesNome}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  <span className="block text-[10px] font-sans text-slate-400">Dia da Semana</span>
                  <strong className="text-slate-900 dark:text-white">{autoCalc.diaSemana}</strong>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center space-x-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Período Derivado</span>
                </span>
                <strong className="font-mono text-slate-900 dark:text-white">
                  {formData.periodoOverride || autoCalc.periodo}
                </strong>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Metadados de Auditoria Automáticos
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Cada registro recebe identificador único (<code className="font-mono">id_demanda</code>) e carimbo de autoria sem alterar as colunas usadas pelo Looker Studio.
              </p>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 space-y-1 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                <div>id_demanda: DEM-{autoCalc.ano}-Wxxxx</div>
                <div>criado_por: {userEmail || "Operador Web"}</div>
                <div>trava_duplicidade: data + local + desc + sol</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          2. CONSULTAR E EDITAR DEMANDAS
      ===================================================================== */}
      {subTab === "consultar" && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Base Consolidada de Demandas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {recordsTotal.toLocaleString()} registros encontrados
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && loadDemandasList(1)}
                  placeholder="Buscar ID, local, bairro, efetivo..."
                  className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-2 w-60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              </div>

              <select
                value={filterOrigem}
                onChange={(e) => setFilterOrigem(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-800 dark:text-slate-200"
              >
                <option value="">Todas Origens</option>
                <option value="WEB">Cadastradas na Web</option>
                <option value="PLANILHA">Planilha Oficial</option>
              </select>

              <select
                value={filterSolicitante}
                onChange={(e) => setFilterSolicitante(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-800 dark:text-slate-200"
              >
                <option value="">Todos Solicitantes</option>
                {(dominios?.solicitantes || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={filterBairro}
                onChange={(e) => setFilterBairro(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-800 dark:text-slate-200 max-w-[160px]"
              >
                <option value="">Todos Bairros</option>
                {(dominios?.bairros || []).map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setOnlyDuplicates(!onlyDuplicates)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  onlyDuplicates
                    ? "bg-amber-600 text-white border-amber-600"
                    : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                }`}
              >
                Duplicidades
              </button>

              <button
                type="button"
                onClick={() => loadDemandasList(1)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
              >
                Filtrar
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-3.5">Protocolo</th>
                  <th className="py-3 px-3.5">Data / Período</th>
                  <th className="py-3 px-3.5">Solicitante / Tipo</th>
                  <th className="py-3 px-3.5">Bairro / Local</th>
                  <th className="py-3 px-3.5">Efetivo</th>
                  <th className="py-3 px-3.5">Origem / Status</th>
                  <th className="py-3 px-3.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {recordsLoading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Carregando demandas operacionais...
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Nenhum registro encontrado para os filtros atuais.
                    </td>
                  </tr>
                ) : (
                  records.map((rec) => (
                    <tr
                      key={rec.id_demanda}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-950/50 transition-colors"
                    >
                      <td className="py-2.5 px-3.5 font-mono tabular-nums text-[11px] font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {rec.id_demanda}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-900 dark:text-white font-semibold">
                          {rec.data} {rec.hora ? `· ${rec.hora}` : ""}
                        </div>
                        <div className="text-[11px] font-sans text-slate-400">
                          {rec.periodo} · {rec.dia_semana}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {rec.solicitante}
                        </div>
                        <div className="text-[11px] text-slate-400">{rec.tipo_demanda}</div>
                      </td>
                      <td className="py-2.5 px-3.5 max-w-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {rec.bairro} · {rec.local}
                        </div>
                        {rec.descricao && (
                          <div className="text-[11px] text-slate-400 truncate">{rec.descricao}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5">
                        <div className="text-slate-800 dark:text-slate-200 font-medium">
                          {rec.efetivo || "—"}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {rec.funcao} {rec.etapa ? `· ${rec.etapa}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {rec.origem === "WEB" ? "Sistema Web" : "Planilha CTTU"}
                        </div>
                        {rec.possiveis_duplicados && (
                          <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            {rec.possiveis_duplicados}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingRecord({ ...rec })}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Página {recordsPage} de {recordsTotalPages}
            </span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={recordsPage <= 1 || recordsLoading}
                onClick={() => loadDemandasList(recordsPage - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center space-x-1 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={recordsPage >= recordsTotalPages || recordsLoading}
                onClick={() => loadDemandasList(recordsPage + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center space-x-1 disabled:opacity-40 cursor-pointer"
              >
                <span>Próxima</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          3. AUDITORIA E BAIRROS (DEMANDAS_AUDITORIA_DADOS & DEMANDAS_BAIRROS_CONTAGEM)
      ===================================================================== */}
      {subTab === "auditoria" && (
        <div className="space-y-6">
          {auditoriaLoading || !auditoria ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-xs text-slate-400">
              Executando auditoria de qualidade e consistência dos dados...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Base Consolidada</span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {auditoria.resumo.totalRegistros.toLocaleString()}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                    {auditoria.resumo.registrosPlanilha.toLocaleString()} planilha ·{" "}
                    {auditoria.resumo.registrosWeb.toLocaleString()} web
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Possíveis Duplicidades (Auditoria)
                  </span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                    {auditoria.resumo.linhasDuplicadas.toLocaleString()}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                    {auditoria.resumo.gruposDuplicados.toLocaleString()} grupos com mesma chave
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Pendências de Bairro / Hora</span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {(auditoria.resumo.registrosSemBairro + auditoria.resumo.registrosSemHora).toLocaleString()}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                    {auditoria.resumo.registrosSemBairro} sem bairro · {auditoria.resumo.registrosSemHora} sem hora
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Eventos no Log Web</span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                    {auditoria.historicoAlteracoes.length}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Criações, edições e sincronizações</p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div className="flex items-center space-x-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl">
                    {[
                      { id: "duplicidades", label: "DEMANDAS_AUDITORIA_DADOS" },
                      { id: "bairros", label: "DEMANDAS_BAIRROS_CONTAGEM" },
                      { id: "historico", label: "Histórico de Alterações" }
                    ].map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setAuditView(v.id as typeof auditView)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                          auditView === v.id
                            ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={loadAuditoria}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Recalcular Auditoria</span>
                  </button>
                </div>

                {auditView === "duplicidades" && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-3">Data</th>
                          <th className="py-2.5 px-3">Local</th>
                          <th className="py-2.5 px-3">Solicitante</th>
                          <th className="py-2.5 px-3">Descrição</th>
                          <th className="py-2.5 px-3 text-right">Ocorrências</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {auditoria.duplicidades.map((g) => (
                          <tr key={g.chave} className="hover:bg-slate-50 dark:hover:bg-slate-950/40">
                            <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{g.data}</td>
                            <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">{g.local}</td>
                            <td className="py-2.5 px-3">{g.solicitante}</td>
                            <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate">{g.descricao}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                              {g.quantidade}x
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {auditView === "bairros" && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-3">Bairro</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                          <th className="py-2.5 px-3 text-right">Preventivas</th>
                          <th className="py-2.5 px-3 text-right">Planejadas</th>
                          <th className="py-2.5 px-3 text-right">Corretivas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {auditoria.bairrosContagem.map((b) => (
                          <tr key={b.bairro} className="hover:bg-slate-50 dark:hover:bg-slate-950/40">
                            <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                              {b.bairro}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                              {b.total.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                              {b.preventivas.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                              {b.planejadas.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                              {b.corretivas.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {auditView === "historico" && (
                  <div className="space-y-2">
                    {auditoria.historicoAlteracoes.length === 0 ? (
                      <p className="text-xs text-slate-400 py-6 text-center">
                        Nenhuma alteração registrada pela interface web até o momento.
                      </p>
                    ) : (
                      auditoria.historicoAlteracoes.map((h) => (
                        <div
                          key={h.id_auditoria}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center space-x-2.5">
                            <History className="w-4 h-4 text-blue-500 shrink-0" />
                            <div>
                              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                {h.id_demanda}
                              </span>
                              <span className="mx-1.5 text-slate-400">·</span>
                              <span className="font-semibold text-slate-700 dark:text-slate-300">{h.acao}</span>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{h.resumo}</p>
                            </div>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400">
                            {h.usuario} · {new Date(h.data_hora).toLocaleString("pt-BR")}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          4. INTEGRAÇÃO E BACKUP (CENÁRIO A + LOOKER STUDIO + APPS SCRIPT)
      ===================================================================== */}
      {subTab === "integracao" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center space-x-2.5">
              <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Cenário A: Operação Híbrida Segura (Planilha + Web + Looker Studio)
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              O sistema preserva integralmente as colunas originais da planilha (<code className="font-mono">DATA</code>{" "}
              até <code className="font-mono">possiveis_duplicados</code>) e acrescenta à direita os metadados de auditoria
              invisíveis aos painéis atuais do Looker Studio:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
              {["id_demanda", "criado_em", "criado_por", "atualizado_em", "atualizado_por"].map((col) => (
                <div
                  key={col}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {col}
                </div>
              ))}
            </div>

            <div className="pt-2 space-y-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                Abas Mapeadas na Conexão Atual
              </span>
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                {(dominios?.detectedTabs || ["DEMANDAS_2026 (Oficial CTTU)"]).map((t) => (
                  <div key={t} className="flex items-center space-x-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenSheetsModal}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 flex items-center space-x-2 cursor-pointer"
              >
                <Database className="w-4 h-4" />
                <span>Configurar Conexão Google Sheets</span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Exportação de Backup e Google Apps Script
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Exporte a base consolidada (planilha + registros web) para conferência ou baixe o script{" "}
                <code className="font-mono">Código.gs</code> compatível com as abas <code className="font-mono">DEMANDAS_2026</code>,{" "}
                <code className="font-mono">DEMANDAS_DADOS</code> e <code className="font-mono">DEMANDAS_LOGRADOURO</code>.
              </p>
            </div>

            <div className="space-y-3">
              <a
                href="/api/demandas/export/csv"
                download="DEMANDAS_CONSOLIDADO_BACKUP.csv"
                className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 bg-slate-50 dark:bg-slate-950 flex items-center justify-between transition-all"
              >
                <div className="flex items-center space-x-3">
                  <Download className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Exportar CSV Consolidado (Looker Studio & Backup)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Inclui colunas originais + id_demanda, criado_em, criado_por, atualizado_em e atualizado_por
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400" />
              </a>

              <a
                href="/api/demandas/apps-script"
                download="Codigo.gs"
                className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 bg-slate-50 dark:bg-slate-950 flex items-center justify-between transition-all"
              >
                <div className="flex items-center space-x-3">
                  <FileCode2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Baixar Código.gs (Google Apps Script)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Back-end pronto com trava de duplicidade e geração automática de IDs na planilha
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL DE CONFIRMAÇÃO EXPLÍCITA PARA ESCRITA NO GOOGLE SHEETS
      ===================================================================== */}
      {sheetsConfirmRecord && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Confirmar Gravação no Google Sheets
              </h4>
              <button
                type="button"
                onClick={() => setSheetsConfirmRecord(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta ação adicionará uma nova linha na planilha{" "}
              <strong>{activeSpreadsheetName || activeSpreadsheetId}</strong> (aba{" "}
              <code className="font-mono">DEMANDAS_{sheetsConfirmRecord.ano_referencia}</code>) preservando as
              colunas originais e os metadados de auditoria:
            </p>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono space-y-1 text-slate-700 dark:text-slate-300">
              <div>ID: {sheetsConfirmRecord.id_demanda}</div>
              <div>Data: {sheetsConfirmRecord.data} ({sheetsConfirmRecord.periodo})</div>
              <div>Bairro: {sheetsConfirmRecord.bairro}</div>
              <div>Local: {sheetsConfirmRecord.local}</div>
              <div>Solicitante: {sheetsConfirmRecord.solicitante}</div>
            </div>
            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setSheetsConfirmRecord(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSyncToSheets}
                disabled={sheetsSyncBusy}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
              >
                {sheetsSyncBusy ? "Enviando..." : "Confirmar Gravação"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL DE EDIÇÃO DE DEMANDA
      ===================================================================== */}
      {editingRecord && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Editar Demanda · <span className="font-mono">{editingRecord.id_demanda}</span>
                </h4>
                <p className="text-[11px] text-slate-400">
                  Alterações são registradas no histórico de auditoria operacional
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {editError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Data</label>
                <input
                  type="date"
                  value={brDateToIso(editingRecord.data)}
                  onChange={(e) => {
                    const calc = calcularCamposAutomaticos(e.target.value, editingRecord.hora);
                    setEditingRecord({ ...editingRecord, data: calc.dataBR });
                  }}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Hora</label>
                <input
                  type="time"
                  value={editingRecord.hora || "07:00"}
                  onChange={(e) => setEditingRecord({ ...editingRecord, hora: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Período</label>
                <select
                  value={editingRecord.periodo}
                  onChange={(e) => setEditingRecord({ ...editingRecord, periodo: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="MANHÃ">MANHÃ</option>
                  <option value="TARDE">TARDE</option>
                  <option value="NOITE">NOITE</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Solicitante</label>
                <select
                  value={editingRecord.solicitante}
                  onChange={(e) => setEditingRecord({ ...editingRecord, solicitante: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {(dominios?.solicitantes || [editingRecord.solicitante]).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tipo de Demanda</label>
                <select
                  value={editingRecord.tipo_demanda}
                  onChange={(e) => setEditingRecord({ ...editingRecord, tipo_demanda: e.target.value })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {(dominios?.tiposDemanda || [editingRecord.tipo_demanda]).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Bairro</label>
                <input
                  type="text"
                  value={editingRecord.bairro}
                  onChange={(e) => setEditingRecord({ ...editingRecord, bairro: e.target.value.toUpperCase() })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Local</label>
                <input
                  type="text"
                  value={editingRecord.local}
                  onChange={(e) => setEditingRecord({ ...editingRecord, local: e.target.value.toUpperCase() })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Efetivo</label>
                <input
                  type="text"
                  value={editingRecord.efetivo}
                  onChange={(e) => setEditingRecord({ ...editingRecord, efetivo: e.target.value.toUpperCase() })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Descrição</label>
                <input
                  type="text"
                  value={editingRecord.descricao}
                  onChange={(e) => setEditingRecord({ ...editingRecord, descricao: e.target.value.toUpperCase() })}
                  className="w-full text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={editSaving}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 cursor-pointer disabled:opacity-50"
              >
                {editSaving ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
