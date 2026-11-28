"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Network, RefreshCw, Search, ShieldCheck, Truck, Download, Terminal, Loader2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/components/useAuthStore";
import {
  consultarSemantica,
  consultaSparql,
  descargarRdf,
  mensajeError,
  sincronizarGrafo,
  ultimaSincronizacion,
  type FilaSparql,
} from "@/lib/api";

type Estadisticas = { tripletas: number; porClase: FilaSparql[] };
type Busqueda = { concepto: string; clases: { uri: string; etiqueta: string | null }[]; tickets: FilaSparql[] };

const EJEMPLO_SPARQL = `# Incidencias en garantía con el proveedor al que se reclaman
SELECT ?ticket ?titulo ?proveedor WHERE {
  ?ticket a dny:SolicitudDeGarantia ; dcterms:title ?titulo ;
          dny:sobreActivo/dny:proveedor/schema:name ?proveedor .
} LIMIT 20`;

const fecha = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? new Date(v).toLocaleString("es-PE", { timeZone: "America/Lima" }) : String(v ?? "—"));

function Tabla({ filas, columnas }: { filas: FilaSparql[]; columnas: { clave: string; titulo: string; enlace?: (f: FilaSparql) => string | null }[] }) {
  if (!filas.length) return <p className="text-sm text-slate-500">Sin resultados.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500 border-b">
            {columnas.map((c) => (
              <th key={c.clave} className="py-2 pr-4 font-medium">{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i} className="border-b last:border-0">
              {columnas.map((c) => {
                const href = c.enlace?.(f);
                const valor = c.clave === "registrado" ? fecha(f[c.clave]) : typeof f[c.clave] === "boolean" ? (f[c.clave] ? "Sí" : "No") : String(f[c.clave] ?? "—");
                return (
                  <td key={c.clave} className="py-2 pr-4 align-top">
                    {href ? <Link href={href} className="text-sky-700 hover:underline">{valor}</Link> : valor}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Grafo de conocimiento (Unidad 3): sincronización del grafo RDF de la empresa, búsqueda por conceptos con
 * equivalencias de la ontología, consultas SPARQL predefinidas y consola SPARQL de solo lectura.
 */
export default function ConocimientoPage() {
  const role = useAuthStore((s) => s.user?.role);
  const esAdmin = role === "admin" || role === "super-admi";
  const puedeConsultar = esAdmin || role === "ti";

  const [ultima, setUltima] = useState<{ sincronizadoEn: string; triples: number; antiguedadMinutos: number } | null>(null);
  const [stats, setStats] = useState<Estadisticas | null>(null);
  const [reclamables, setReclamables] = useState<FilaSparql[]>([]);
  const [proveedores, setProveedores] = useState<FilaSparql[]>([]);
  const [concepto, setConcepto] = useState("reclamo");
  const [busqueda, setBusqueda] = useState<Busqueda | null>(null);
  const [sparql, setSparql] = useState(EJEMPLO_SPARQL);
  const [resultado, setResultado] = useState<{ vars: string[]; filas: Record<string, { value: string }>[]; booleano?: boolean } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setAviso(null);
    try {
      setUltima(await ultimaSincronizacion());
    } catch (e: any) {
      setUltima(null);
      if (e?.response?.status === 404) {
        setAviso(esAdmin ? "El grafo de su empresa aún no se ha generado: pulse «Sincronizar grafo»." : "El grafo de su empresa aún no se ha generado; pida a un administrador que lo sincronice.");
        return;
      }
      setAviso(mensajeError(e));
      return;
    }
    try {
      const [s, r, p] = await Promise.all([
        consultarSemantica<Estadisticas>("estadisticas"),
        consultarSemantica("garantias/reclamables"),
        consultarSemantica("proveedores/incidencias"),
      ]);
      setStats(s);
      setReclamables(r);
      setProveedores(p);
    } catch (e) {
      setAviso(mensajeError(e));
    }
  }, [esAdmin]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const sincronizar = async () => {
    setCargando(true);
    try {
      const r = await sincronizarGrafo();
      setAviso(`Grafo actualizado: ${r.triples} tripletas, ${r.recursos.tickets} tickets, ${r.inferencias.solicitudesDeGarantia} solicitudes de garantía inferidas (${r.duracionMs} ms).`);
      await cargar();
    } catch (e) {
      setAviso(mensajeError(e));
    } finally {
      setCargando(false);
    }
  };

  const buscar = async () => {
    try {
      setBusqueda(await consultarSemantica<Busqueda>("tickets", { concepto }));
    } catch (e) {
      alert(mensajeError(e));
    }
  };

  const ejecutar = async () => {
    try {
      const r = await consultaSparql(sparql);
      setResultado({ vars: r.head.vars ?? [], filas: r.results?.bindings ?? [], booleano: r.boolean });
    } catch (e) {
      alert(mensajeError(e));
    }
  };

  const descargar = async (formato: "text/turtle" | "application/ld+json") => {
    try {
      const texto = await descargarRdf("ontologia", formato);
      const url = URL.createObjectURL(new Blob([texto], { type: formato }));
      const a = document.createElement("a");
      a.href = url;
      a.download = formato === "text/turtle" ? "ontologia-danyris.ttl" : "ontologia-danyris.jsonld";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      alert(mensajeError(e));
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-800">
              <Network className="h-6 w-6 text-sky-600" /> Grafo de conocimiento
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Tickets, equipos, garantías, clientes y proveedores de su empresa como un grafo RDF con la ontología DANYRIS.
              Permite buscar por conceptos equivalentes («reclamo», «caso», «avería»…) y detectar qué incidencias se pueden reclamar al proveedor.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {ultima ? `Última sincronización: ${fecha(ultima.sincronizadoEn)} · ${ultima.triples} tripletas` : "Sin sincronizar"}
              {stats ? ` · ${stats.tripletas} tripletas consultables (incluida la ontología)` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {esAdmin && (
              <Button onClick={sincronizar} disabled={cargando} className="bg-sky-600 hover:bg-sky-700 text-white">
                {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sincronizar grafo
              </Button>
            )}
            <Button variant="outline" onClick={() => descargar("text/turtle")}>
              <Download className="h-4 w-4" /> Ontología (Turtle)
            </Button>
            <Button variant="outline" onClick={() => descargar("application/ld+json")}>
              <Download className="h-4 w-4" /> JSON-LD
            </Button>
          </div>
        </div>
        {aviso && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4 mt-0.5" /> {aviso}
          </div>
        )}
      </div>

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {stats.porClase.slice(0, 12).map((c) => (
            <div key={String(c.clase)} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="text-xs text-slate-500">{String(c.etiqueta ?? c.clase)}</div>
              <div className="text-xl font-semibold text-slate-800">{String(c.recursos)}</div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-700">
          <Search className="h-5 w-5" /> Buscar tickets por concepto
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && buscar()}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm w-64"
            placeholder="reclamo, caso, avería, pedido…"
            maxLength={60}
          />
          <Button onClick={buscar}>Buscar</Button>
        </div>
        {busqueda && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-slate-600">
              «{busqueda.concepto}» se interpreta como:{" "}
              {busqueda.clases.length ? busqueda.clases.map((c) => c.etiqueta ?? c.uri).join(", ") : "ningún concepto de la ontología"}
            </p>
            <Tabla
              filas={busqueda.tickets}
              columnas={[
                { clave: "id", titulo: "#", enlace: (f) => `/tickets/${f.id}` },
                { clave: "titulo", titulo: "Título" },
                { clave: "tipos", titulo: "Clases" },
                { clave: "estado", titulo: "Estado" },
                { clave: "prioridad", titulo: "Prioridad" },
                { clave: "registrado", titulo: "Registrado" },
              ]}
            />
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-700">
            <ShieldCheck className="h-5 w-5" /> Incidencias reclamables al proveedor
          </h2>
          <p className="mb-3 text-xs text-slate-500">Incidencias sobre equipos cuya garantía estaba vigente al registrar el ticket (inferencia de la ontología).</p>
          <Tabla
            filas={reclamables}
            columnas={[
              { clave: "id", titulo: "#", enlace: (f) => `/tickets/${f.id}` },
              { clave: "titulo", titulo: "Título" },
              { clave: "serie", titulo: "Equipo" },
              { clave: "proveedorNombre", titulo: "Proveedor" },
              { clave: "vigenteHasta", titulo: "Garantía hasta" },
            ]}
          />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-700">
            <Truck className="h-5 w-5" /> Incidencias por proveedor
          </h2>
          <Tabla
            filas={proveedores}
            columnas={[
              { clave: "nombre", titulo: "Proveedor" },
              { clave: "activos", titulo: "Equipos" },
              { clave: "incidencias", titulo: "Incidencias" },
              { clave: "enGarantia", titulo: "En garantía" },
            ]}
          />
        </div>
      </div>

      {puedeConsultar && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-700">
            <Terminal className="h-5 w-5" /> Consola SPARQL (solo lectura)
          </h2>
          <p className="mb-2 text-xs text-slate-500">
            SELECT o ASK sobre el grafo de su empresa y la ontología. Prefijos disponibles: dny, dnyc, rdf, rdfs, owl, xsd, skos, schema, foaf, dcterms.
          </p>
          <textarea
            value={sparql}
            onChange={(e) => setSparql(e.target.value)}
            rows={7}
            spellCheck={false}
            className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
          />
          <div className="mt-2">
            <Button onClick={ejecutar}>Ejecutar</Button>
          </div>
          {resultado && (
            <div className="mt-4">
              {resultado.booleano !== undefined ? (
                <p className="text-sm">Resultado: <strong>{resultado.booleano ? "verdadero" : "falso"}</strong></p>
              ) : (
                <Tabla
                  filas={resultado.filas.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])))}
                  columnas={resultado.vars.map((v) => ({ clave: v, titulo: `?${v}` }))}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
