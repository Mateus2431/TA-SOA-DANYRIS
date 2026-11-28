"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload, CheckCircle2, XCircle, SearchCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/components/useAuthStore";
import { descargarPlantilla, getImportacion, getImportaciones, mensajeError, perfilarFuente, subirImportacion } from "@/lib/api";

const TIPOS = [
  { value: "clientes", label: "Clientes (Administración)" },
  { value: "proveedores", label: "Proveedores (Logística)" },
  { value: "activos", label: "Equipos (Ventas / Logística)" },
  { value: "servicios", label: "Servicios contratados (Ventas)" },
  { value: "garantias", label: "Garantías (Ventas)" },
];

type Importacion = {
  id: string;
  tipo: string;
  archivoNombre: string;
  estado: "PENDIENTE" | "PROCESANDO" | "COMPLETADA" | "FALLIDA";
  totalFilas: number;
  insertadas: number;
  actualizadas: number;
  rechazadas: number;
  errores: { fila: number; campo: string | null; mensaje: string }[];
  createdAt: string;
};

type Perfil = {
  totalFilas: number;
  filasValidas: number;
  filasInvalidas: number;
  porcentajeRechazo: number;
  umbralRechazo: number;
  seInsertarian: number;
  seActualizarian: number;
  formatosFecha: Record<string, number>;
  veredicto: "apto" | "apto-con-observaciones" | "no-apto";
  hallazgos: { tipo: string; severidad: "error" | "advertencia"; fila: number | null; campo: string | null; valor: string | null; mensaje: string }[];
};

const VEREDICTO_CLASE: Record<string, string> = {
  apto: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "apto-con-observaciones": "bg-amber-50 text-amber-800 border-amber-200",
  "no-apto": "bg-rose-50 text-rose-700 border-rose-200",
};

const ESTADO_CLASE: Record<string, string> = {
  PENDIENTE: "bg-slate-50 text-slate-600 border-slate-200",
  PROCESANDO: "bg-sky-50 text-sky-700 border-sky-200",
  COMPLETADA: "bg-emerald-50 text-emerald-700 border-emerald-200",
  FALLIDA: "bg-rose-50 text-rose-700 border-rose-200",
};

/**
 * Carga por lotes (RF-10): el archivo se acepta de inmediato (202 Accepted) y se procesa
 * en segundo plano; la pantalla consulta el estado hasta que termina y muestra las filas rechazadas.
 */
export default function ImportacionesPage() {
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const [tipo, setTipo] = useState("activos");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [actual, setActual] = useState<Importacion | null>(null);
  const [historial, setHistorial] = useState<Importacion[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [perfilando, setPerfilando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cargarHistorial = useCallback(async () => {
    try {
      setHistorial(await getImportaciones());
    } catch (err) {
      setErrorMsg(mensajeError(err, "No se pudo cargar el historial de importaciones."));
    }
  }, []);

  useEffect(() => {
    if (hasHydrated) cargarHistorial();
    return () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, [hasHydrated, cargarHistorial]);

  const seguir = useCallback(
    async (id: string) => {
      const imp = (await getImportacion(id)) as Importacion;
      setActual(imp);
      if (imp.estado === "PENDIENTE" || imp.estado === "PROCESANDO") {
        temporizador.current = setTimeout(() => seguir(id), 1000);
      } else {
        cargarHistorial();
      }
    },
    [cargarHistorial],
  );

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archivo) return;
    setErrorMsg(null);
    setEnviando(true);
    try {
      const imp = (await subirImportacion(tipo, archivo)) as Importacion;
      setActual(imp);
      await seguir(imp.id);
    } catch (err) {
      setErrorMsg(mensajeError(err, "No se pudo subir el archivo."));
    } finally {
      setEnviando(false);
    }
  };

  /** Perfila la fuente (POST /importaciones/perfiles): no guarda nada, solo informa incompatibilidades. */
  const validar = async () => {
    if (!archivo) return;
    setErrorMsg(null);
    setPerfilando(true);
    try {
      setPerfil((await perfilarFuente(tipo, archivo)) as Perfil);
    } catch (err) {
      setErrorMsg(mensajeError(err, "No se pudo analizar el archivo."));
    } finally {
      setPerfilando(false);
    }
  };

  if (!hasHydrated) return null;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
          <FileSpreadsheet className="w-6 h-6 text-sky-600" />
          Cargas por lotes
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Sube los archivos CSV o XLSX que exportan Ventas, Logística y Administración. Las filas válidas se cargan
          (o actualizan si ya existen) y las inválidas se reportan con su número de fila.
        </p>
      </div>

      <form onSubmit={enviar} className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="grid md:grid-cols-[1fr_1fr_auto_auto] gap-3">
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            {TIPOS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <input
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              setArchivo(e.target.files?.[0] ?? null);
              setPerfil(null);
            }}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <Button
            type="button"
            variant="outline"
            onClick={validar}
            disabled={!archivo || perfilando}
            className="h-10 inline-flex items-center gap-2"
            title="Analiza el archivo sin guardar nada"
          >
            {perfilando ? <Loader2 className="w-4 h-4 animate-spin" /> : <SearchCheck className="w-4 h-4" />}
            Validar sin importar
          </Button>
          <Button type="submit" disabled={!archivo || enviando} className="h-10 inline-flex items-center gap-2">
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Subir y procesar
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          Plantillas:
          {TIPOS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => descargarPlantilla(t.value).catch((err) => alert(mensajeError(err)))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50 text-slate-700"
            >
              <Download className="w-3 h-3" /> {t.value}.csv
            </button>
          ))}
        </div>
      </form>

      {perfil && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`text-xs px-2 py-0.5 rounded-full border ${VEREDICTO_CLASE[perfil.veredicto]}`}>{perfil.veredicto}</span>
            <span className="text-sm text-slate-700">
              Perfil de la fuente: {perfil.filasValidas} de {perfil.totalFilas} filas válidas ({perfil.porcentajeRechazo}% rechazo;
              umbral {perfil.umbralRechazo}%). Se insertarían {perfil.seInsertarian} y se actualizarían {perfil.seActualizarian}.
            </span>
          </div>
          {Object.keys(perfil.formatosFecha).length > 0 && (
            <p className="text-xs text-slate-500">
              Formatos de fecha: {Object.entries(perfil.formatosFecha).map(([f, n]) => `${f} (${n})`).join(", ")}
            </p>
          )}
          {perfil.hallazgos.length > 0 && (
            <table className="min-w-full text-sm">
              <thead className="text-slate-600">
                <tr>
                  <th className="text-left font-medium py-2 w-28">Severidad</th>
                  <th className="text-left font-medium py-2 w-48">Hallazgo</th>
                  <th className="text-left font-medium py-2 w-16">Fila</th>
                  <th className="text-left font-medium py-2">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {perfil.hallazgos.map((h, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className={`py-2 ${h.severidad === "error" ? "text-rose-700" : "text-amber-700"}`}>{h.severidad}</td>
                    <td className="py-2 font-mono text-xs text-slate-700">{h.tipo}</td>
                    <td className="py-2 text-slate-900">{h.fila ?? "—"}</td>
                    <td className="py-2 text-slate-700">{h.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {errorMsg && <div className="border border-rose-200 p-4 rounded-lg bg-rose-50 text-rose-700">{errorMsg}</div>}

      {actual && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`text-xs px-2 py-0.5 rounded-full border ${ESTADO_CLASE[actual.estado]}`}>{actual.estado}</span>
            <span className="text-sm text-slate-900 font-medium">{actual.archivoNombre}</span>
            <span className="text-xs text-slate-500">({actual.tipo})</span>
            {(actual.estado === "PENDIENTE" || actual.estado === "PROCESANDO") && (
              <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
            )}
          </div>
          {actual.estado === "COMPLETADA" && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg bg-slate-50 p-3">Filas: <b>{actual.totalFilas}</b></div>
              <div className="rounded-lg bg-emerald-50 p-3 text-emerald-800">
                <CheckCircle2 className="w-4 h-4 inline mr-1" /> Insertadas: <b>{actual.insertadas}</b>
              </div>
              <div className="rounded-lg bg-sky-50 p-3 text-sky-800">Actualizadas: <b>{actual.actualizadas}</b></div>
              <div className="rounded-lg bg-rose-50 p-3 text-rose-800">
                <XCircle className="w-4 h-4 inline mr-1" /> Rechazadas: <b>{actual.rechazadas}</b>
              </div>
            </div>
          )}
          {actual.errores?.length > 0 && (
            <table className="min-w-full text-sm">
              <thead className="text-slate-600">
                <tr>
                  <th className="text-left font-medium py-2 w-20">Fila</th>
                  <th className="text-left font-medium py-2 w-40">Campo</th>
                  <th className="text-left font-medium py-2">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {actual.errores.map((e, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="py-2 text-slate-900">{e.fila}</td>
                    <td className="py-2 font-mono text-slate-700">{e.campo ?? "—"}</td>
                    <td className="py-2 text-slate-700">{e.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <div className="px-4 pt-4 text-sm font-semibold text-slate-700">Historial</div>
        <table className="min-w-full text-sm mt-2">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="text-left font-medium px-4 py-3">Fecha</th>
              <th className="text-left font-medium px-4 py-3">Tipo</th>
              <th className="text-left font-medium px-4 py-3">Archivo</th>
              <th className="text-left font-medium px-4 py-3">Estado</th>
              <th className="text-right font-medium px-4 py-3">Insertadas</th>
              <th className="text-right font-medium px-4 py-3">Actualizadas</th>
              <th className="text-right font-medium px-4 py-3">Rechazadas</th>
            </tr>
          </thead>
          <tbody>
            {historial.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-slate-500">
                  Aún no hay importaciones.
                </td>
              </tr>
            ) : (
              historial.map((h) => (
                <tr key={h.id} className="border-t border-slate-100 hover:bg-slate-50/60 cursor-pointer" onClick={() => setActual(h)}>
                  <td className="px-4 py-3 text-slate-700">{new Date(h.createdAt).toLocaleString("es-PE")}</td>
                  <td className="px-4 py-3 text-slate-700">{h.tipo}</td>
                  <td className="px-4 py-3 text-slate-900">{h.archivoNombre}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${ESTADO_CLASE[h.estado]}`}>{h.estado}</span>
                  </td>
                  <td className="px-4 py-3 text-right">{h.insertadas}</td>
                  <td className="px-4 py-3 text-right">{h.actualizadas}</td>
                  <td className="px-4 py-3 text-right">{h.rechazadas}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
