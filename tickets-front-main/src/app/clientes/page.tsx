"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Building2, ChevronDown, ChevronRight, Search } from "lucide-react";
import { useAuthStore } from "@/components/useAuthStore";
import { getActivos, getClientes, getServicios, mensajeError } from "@/lib/api";

type Cliente = {
  ruc: string;
  razonSocial: string;
  direccion: string | null;
  contactoNombre: string | null;
  contactoEmail: string | null;
  contactoTelefono: string | null;
};

/** Vista del administrador de la plataforma: clientes identificados por RUC con sus equipos y servicios. */
export default function ClientesPage() {
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [activos, setActivos] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!hasHydrated) return;
    (async () => {
      try {
        const [c, a, s] = await Promise.all([getClientes(), getActivos(), getServicios()]);
        setClientes(c);
        setActivos(a);
        setServicios(s);
      } catch (err) {
        setErrorMsg(mensajeError(err, "No se pudieron cargar los clientes."));
      } finally {
        setLoading(false);
      }
    })();
  }, [hasHydrated]);

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    return clientes.filter((c) => !t || c.razonSocial.toLowerCase().includes(t) || c.ruc.includes(t));
  }, [clientes, q]);

  if (!hasHydrated) return null;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-sky-600" />
            Clientes
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Clientes identificados por su RUC, con sus equipos y servicios contratados.
          </p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por razón social o RUC"
            className="h-10 w-72 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      {errorMsg && <div className="border border-rose-200 p-4 rounded-lg bg-rose-50 text-rose-700">{errorMsg}</div>}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="w-8" />
              <th className="text-left font-medium px-4 py-3">RUC</th>
              <th className="text-left font-medium px-4 py-3">Razón social</th>
              <th className="text-left font-medium px-4 py-3">Contacto</th>
              <th className="text-right font-medium px-4 py-3">Equipos</th>
              <th className="text-right font-medium px-4 py-3">Servicios</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-slate-500">
                  Cargando clientes…
                </td>
              </tr>
            ) : (
              filtrados.map((c) => {
                const susActivos = activos.filter((a) => a.clienteRuc === c.ruc);
                const susServicios = servicios.filter((s) => s.clienteRuc === c.ruc);
                const expandido = abierto === c.ruc;
                return (
                  <Fragment key={c.ruc}>
                    <tr
                      className="border-t border-slate-100 hover:bg-slate-50/60 cursor-pointer"
                      onClick={() => setAbierto(expandido ? null : c.ruc)}
                    >
                      <td className="pl-3 text-slate-400">
                        {expandido ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-900">{c.ruc}</td>
                      <td className="px-4 py-3">
                        <div className="text-slate-900">{c.razonSocial}</div>
                        {c.direccion && <div className="text-xs text-slate-500">{c.direccion}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {c.contactoNombre ?? "—"}
                        {c.contactoEmail && <div className="text-xs text-slate-500">{c.contactoEmail}</div>}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-900">{susActivos.length}</td>
                      <td className="px-4 py-3 text-right text-slate-900">{susServicios.length}</td>
                    </tr>
                    {expandido && (
                      <tr className="bg-slate-50/60">
                        <td />
                        <td colSpan={5} className="px-4 py-3">
                          <div className="grid md:grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs font-semibold text-slate-600 mb-2">Equipos</div>
                              {susActivos.length === 0 ? (
                                <p className="text-xs text-slate-500">Sin equipos registrados.</p>
                              ) : (
                                <ul className="space-y-1">
                                  {susActivos.map((a) => (
                                    <li key={a.serie} className="text-xs text-slate-700">
                                      <span className="font-mono">{a.serie}</span> · {a.marca} {a.modelo} ({a.tipo})
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-slate-600 mb-2">Servicios contratados</div>
                              {susServicios.length === 0 ? (
                                <p className="text-xs text-slate-500">Sin servicios contratados.</p>
                              ) : (
                                <ul className="space-y-1">
                                  {susServicios.map((s) => (
                                    <li key={s.codigo} className="text-xs text-slate-700">
                                      <span className="font-mono">{s.codigo}</span> · {s.nombre} ({s.estado})
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
