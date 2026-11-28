"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Monitor,
  Search,
  CalendarSearch,
  Briefcase,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/components/useAuthStore";
import {
  consultarGarantia,
  getActivos,
  getClientes,
  getGarantias,
  getServicios,
  getTickets,
  mensajeError,
} from "@/lib/api";

/* ========= Tipos (contrato del Servicio de Clientes y Activos) ========= */
type Activo = {
  serie: string;
  tipo: string;
  marca: string;
  modelo: string;
  clienteRuc: string;
  proveedorRuc: string | null;
  fechaVenta: string | null;
  comprobante: string | null;
  observaciones: string | null;
};
type Servicio = {
  codigo: string;
  nombre: string;
  tipo: string;
  clienteRuc: string;
  fechaInicio: string;
  fechaFin: string | null;
  estado: string;
};
type Garantia = {
  id: number;
  activoSerie: string | null;
  servicioCodigo: string | null;
  origen: string;
  fechaInicio: string;
  fechaFin: string;
  cobertura: string | null;
};
type EstadoGarantia = "vigente" | "por_vencer" | "vencida" | "sin_garantia";

const DIAS_ALERTA = 30;

const hoyLima = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const diasEntre = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Misma regla que el servicio: vigente si hoy está entre inicio y fin; se informa la que vence más tarde. */
function resumenGarantia(garantias: Garantia[], hoy: string) {
  const ordenadas = [...garantias].sort((x, y) => y.fechaFin.localeCompare(x.fechaFin));
  const vigente = ordenadas.find((g) => g.fechaInicio <= hoy && hoy <= g.fechaFin);
  const ref = vigente ?? ordenadas[0];
  if (!ref) return { estado: "sin_garantia" as EstadoGarantia, garantia: null, dias: null };
  if (!vigente) return { estado: "vencida" as EstadoGarantia, garantia: ref, dias: null };
  const dias = diasEntre(hoy, vigente.fechaFin);
  return { estado: (dias <= DIAS_ALERTA ? "por_vencer" : "vigente") as EstadoGarantia, garantia: vigente, dias };
}

const BADGE: Record<EstadoGarantia, { clase: string; texto: string; Icono: typeof ShieldCheck }> = {
  vigente: { clase: "bg-emerald-50 text-emerald-700 border-emerald-200", texto: "En garantía", Icono: ShieldCheck },
  por_vencer: { clase: "bg-amber-50 text-amber-700 border-amber-200", texto: "Por vencer", Icono: ShieldAlert },
  vencida: { clase: "bg-rose-50 text-rose-700 border-rose-200", texto: "Vencida", Icono: ShieldX },
  sin_garantia: { clase: "bg-slate-50 text-slate-600 border-slate-200", texto: "Sin garantía", Icono: ShieldX },
};

function BadgeGarantia({ estado }: { estado: EstadoGarantia }) {
  const { clase, texto, Icono } = BADGE[estado];
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border whitespace-nowrap ${clase}`}>
      <Icono className="w-3.5 h-3.5" />
      {texto}
    </span>
  );
}

export default function ActivosPage() {
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const user = useAuthStore((s) => s.user);
  const esSuper = (user?.role || "").toLowerCase() === "super-admi";

  const [activos, setActivos] = useState<Activo[]>([]);
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [garantias, setGarantias] = useState<Garantia[]>([]);
  const [clientes, setClientes] = useState<Record<string, string>>({});
  const [incidencias, setIncidencias] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // filtros
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState<"" | EstadoGarantia>("");
  const [clienteRuc, setClienteRuc] = useState("");

  // consulta puntual de garantía (RF-11)
  const [serieConsulta, setSerieConsulta] = useState("");
  const [fechaConsulta, setFechaConsulta] = useState(hoyLima());
  const [consulta, setConsulta] = useState<any | null>(null);
  const [consultando, setConsultando] = useState(false);

  const hoy = hoyLima();

  useEffect(() => {
    if (!hasHydrated) return;
    (async () => {
      try {
        setLoading(true);
        setErrorMsg(null);
        const [a, s, g] = await Promise.all([getActivos(), getServicios(), getGarantias()]);
        setActivos(a);
        setServicios(s);
        setGarantias(g);
        if (esSuper) {
          const c = await getClientes();
          setClientes(Object.fromEntries(c.map((x: any) => [x.ruc, x.razonSocial])));
        }
        // Incidencias registradas por equipo (Servicio de Tickets): integra ambas fuentes en una vista.
        try {
          const tickets = await getTickets();
          const conteo: Record<string, number> = {};
          for (const t of tickets) if (t.activoSerie) conteo[t.activoSerie] = (conteo[t.activoSerie] ?? 0) + 1;
          setIncidencias(conteo);
        } catch {
          /* la vista funciona aunque el servicio de tickets no responda */
        }
      } catch (err) {
        setErrorMsg(mensajeError(err, "No se pudieron cargar los equipos."));
      } finally {
        setLoading(false);
      }
    })();
  }, [hasHydrated, esSuper]);

  const porActivo = useMemo(() => {
    const m: Record<string, Garantia[]> = {};
    for (const g of garantias) if (g.activoSerie) (m[g.activoSerie] ??= []).push(g);
    return m;
  }, [garantias]);
  const porServicio = useMemo(() => {
    const m: Record<string, Garantia[]> = {};
    for (const g of garantias) if (g.servicioCodigo) (m[g.servicioCodigo] ??= []).push(g);
    return m;
  }, [garantias]);

  const filas = useMemo(
    () =>
      activos
        .map((a) => ({ ...a, ...resumenGarantia(porActivo[a.serie] ?? [], hoy) }))
        .filter((a) => !tipo || a.tipo === tipo)
        .filter((a) => !estado || a.estado === estado)
        .filter((a) => !clienteRuc || a.clienteRuc === clienteRuc)
        .filter((a) => {
          const t = q.trim().toLowerCase();
          return !t || `${a.serie} ${a.marca} ${a.modelo}`.toLowerCase().includes(t);
        }),
    [activos, porActivo, hoy, tipo, estado, clienteRuc, q],
  );

  const kpis = useMemo(() => {
    const todos = activos.map((a) => resumenGarantia(porActivo[a.serie] ?? [], hoy).estado);
    return {
      total: activos.length,
      vigente: todos.filter((e) => e === "vigente").length,
      porVencer: todos.filter((e) => e === "por_vencer").length,
      vencida: todos.filter((e) => e === "vencida" || e === "sin_garantia").length,
    };
  }, [activos, porActivo, hoy]);

  const tipos = useMemo(() => [...new Set(activos.map((a) => a.tipo))].sort(), [activos]);

  const consultar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serieConsulta.trim()) return;
    try {
      setConsultando(true);
      setConsulta(await consultarGarantia(serieConsulta.trim(), fechaConsulta));
    } catch (err) {
      setConsulta({ error: mensajeError(err, "No se pudo consultar la garantía.") });
    } finally {
      setConsultando(false);
    }
  };

  if (!hasHydrated) return null;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
          <Monitor className="w-6 h-6 text-sky-600" />
          Equipos y garantías
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          {esSuper
            ? "Equipos de todos los clientes, con la vigencia de su garantía."
            : `Equipos registrados a nombre de ${user?.empresaNombre ?? "tu empresa"} y la vigencia de su garantía.`}
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Equipos", valor: kpis.total, clase: "text-slate-900" },
          { label: "En garantía", valor: kpis.vigente, clase: "text-emerald-700" },
          { label: `Vencen en ≤ ${DIAS_ALERTA} días`, valor: kpis.porVencer, clase: "text-amber-700" },
          { label: "Sin garantía vigente", valor: kpis.vencida, clase: "text-rose-700" },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">{k.label}</div>
            <div className={`text-2xl font-semibold mt-1 ${k.clase}`}>{loading ? "—" : k.valor}</div>
          </div>
        ))}
      </div>

      {/* Consulta de garantía a una fecha */}
      <form onSubmit={consultar} className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-slate-700 mb-3">
          <CalendarSearch className="w-4 h-4" />
          <h2 className="text-sm font-semibold">Consultar garantía por número de serie</h2>
        </div>
        <div className="grid md:grid-cols-[1fr_180px_auto] gap-3">
          <input
            list="series"
            value={serieConsulta}
            onChange={(e) => setSerieConsulta(e.target.value)}
            placeholder="Número de serie, ej. HP-M404-7X2K91"
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono"
          />
          <datalist id="series">
            {activos.map((a) => (
              <option key={a.serie} value={a.serie} />
            ))}
          </datalist>
          <input
            type="date"
            value={fechaConsulta}
            onChange={(e) => setFechaConsulta(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          />
          <Button type="submit" disabled={consultando} className="h-10 inline-flex items-center gap-2">
            {consultando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Consultar
          </Button>
        </div>
        {consulta && (
          <div className="mt-3 text-sm">
            {consulta.error ? (
              <p className="text-rose-700">{consulta.error}</p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-slate-900">{consulta.recurso.id}</span>
                <BadgeGarantia
                  estado={
                    consulta.enGarantia
                      ? (consulta.diasRestantes ?? 99) <= DIAS_ALERTA
                        ? "por_vencer"
                        : "vigente"
                      : consulta.garantias.length
                        ? "vencida"
                        : "sin_garantia"
                  }
                />
                <span className="text-slate-600">
                  al {consulta.fechaConsulta}
                  {consulta.fechaFin && (
                    <>
                      {" "}· {consulta.enGarantia ? "vence" : "venció"} el <b>{consulta.fechaFin}</b>
                    </>
                  )}
                  {consulta.enGarantia && <> · {consulta.diasRestantes} días restantes</>}
                </span>
                {consulta.cobertura && <span className="text-slate-500">· {consulta.cobertura}</span>}
              </div>
            )}
          </div>
        )}
      </form>

      {/* Filtros */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid md:grid-cols-4 gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar serie, marca o modelo"
          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
        />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <option value="">Todos los tipos</option>
          {tipos.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={estado}
          onChange={(e) => setEstado(e.target.value as EstadoGarantia | "")}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">Cualquier garantía</option>
          <option value="vigente">En garantía</option>
          <option value="por_vencer">Por vencer</option>
          <option value="vencida">Vencida</option>
          <option value="sin_garantia">Sin garantía</option>
        </select>
        {esSuper ? (
          <select value={clienteRuc} onChange={(e) => setClienteRuc(e.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Todos los clientes</option>
            {Object.entries(clientes).map(([ruc, nombre]) => (
              <option key={ruc} value={ruc}>
                {nombre}
              </option>
            ))}
          </select>
        ) : (
          <div className="text-xs text-slate-500 self-center">RUC: {user?.empresaRuc ?? "—"}</div>
        )}
      </div>

      {errorMsg && <div className="border border-rose-200 p-4 rounded-lg bg-rose-50 text-rose-700">{errorMsg}</div>}

      {/* Tabla de equipos */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="text-left font-medium px-4 py-3">Serie</th>
              <th className="text-left font-medium px-4 py-3">Equipo</th>
              {esSuper && <th className="text-left font-medium px-4 py-3">Cliente</th>}
              <th className="text-left font-medium px-4 py-3">Venta</th>
              <th className="text-left font-medium px-4 py-3">Garantía</th>
              <th className="text-left font-medium px-4 py-3">Vence</th>
              <th className="text-left font-medium px-4 py-3">Tickets</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-slate-500">
                  Cargando equipos…
                </td>
              </tr>
            ) : filas.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-slate-500">
                  No hay equipos que coincidan con los filtros.
                </td>
              </tr>
            ) : (
              filas.map((a) => (
                <tr key={a.serie} className="border-t border-slate-100 hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono text-slate-900 whitespace-nowrap">{a.serie}</td>
                  <td className="px-4 py-3">
                    <div className="text-slate-900">
                      {a.marca} {a.modelo}
                    </div>
                    <div className="text-xs text-slate-500">
                      {a.tipo}
                      {a.observaciones ? ` · ${a.observaciones}` : ""}
                    </div>
                  </td>
                  {esSuper && <td className="px-4 py-3 text-slate-700">{clientes[a.clienteRuc] ?? a.clienteRuc}</td>}
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {a.fechaVenta ?? "—"}
                    {a.comprobante && <div className="text-xs text-slate-500">{a.comprobante}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <BadgeGarantia estado={a.estado} />
                    {a.garantia && <div className="text-xs text-slate-500 mt-1">{a.garantia.origen}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {a.garantia?.fechaFin ?? "—"}
                    {a.dias !== null && <div className="text-xs text-slate-500">{a.dias} días</div>}
                  </td>
                  <td className="px-4 py-3">
                    {incidencias[a.serie] ? (
                      <span className="text-slate-700">
                        {incidencias[a.serie]} registrado{incidencias[a.serie] === 1 ? "" : "s"}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Servicios contratados */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <div className="flex items-center gap-2 text-slate-700 px-4 pt-4">
          <Briefcase className="w-4 h-4" />
          <h2 className="text-sm font-semibold">Servicios contratados</h2>
        </div>
        <table className="min-w-full text-sm mt-2">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="text-left font-medium px-4 py-3">Código</th>
              <th className="text-left font-medium px-4 py-3">Servicio</th>
              {esSuper && <th className="text-left font-medium px-4 py-3">Cliente</th>}
              <th className="text-left font-medium px-4 py-3">Vigencia</th>
              <th className="text-left font-medium px-4 py-3">Estado</th>
              <th className="text-left font-medium px-4 py-3">Garantía</th>
            </tr>
          </thead>
          <tbody>
            {servicios.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-slate-500">
                  {loading ? "Cargando…" : "No hay servicios contratados."}
                </td>
              </tr>
            ) : (
              servicios.map((s) => {
                const r = resumenGarantia(porServicio[s.codigo] ?? [], hoy);
                return (
                  <tr key={s.codigo} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-mono text-slate-900 whitespace-nowrap">{s.codigo}</td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900">{s.nombre}</div>
                      <div className="text-xs text-slate-500">{s.tipo}</div>
                    </td>
                    {esSuper && <td className="px-4 py-3 text-slate-700">{clientes[s.clienteRuc] ?? s.clienteRuc}</td>}
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {s.fechaInicio} → {s.fechaFin ?? "en curso"}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{s.estado}</td>
                    <td className="px-4 py-3">
                      <BadgeGarantia estado={r.estado} />
                      {r.garantia && <div className="text-xs text-slate-500 mt-1">hasta {r.garantia.fechaFin}</div>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
