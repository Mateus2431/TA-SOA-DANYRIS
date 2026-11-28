"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Network, ShieldCheck, ShieldX, AlertTriangle } from "lucide-react";
import { contextoTicket, mensajeError, ticketsSimilares, type ContextoTicket, type FilaSparql } from "@/lib/api";

/**
 * Enriquecimiento del ticket con el grafo de conocimiento (RF-15): equipo, cliente, proveedor, garantía
 * aplicable y tickets relacionados. Si el servicio semántico no está disponible, la página del ticket sigue
 * funcionando y aquí solo se muestra un aviso (degradación controlada).
 */
export default function ContextoSemantico({ ticketId }: { ticketId: number }) {
  const [ctx, setCtx] = useState<ContextoTicket | null>(null);
  const [similares, setSimilares] = useState<FilaSparql[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    contextoTicket(ticketId)
      .then((c) => vivo && setCtx(c))
      .catch((e) => vivo && setError(e?.response?.status === 404 ? "Este ticket aún no está en el grafo (falta sincronizarlo)." : mensajeError(e)));
    ticketsSimilares(ticketId)
      .then((s) => vivo && setSimilares(s))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [ticketId]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-2 mb-3 text-slate-700">
        <Network className="h-5 w-5" />
        <h2 className="text-lg font-semibold">Contexto del grafo de conocimiento</h2>
      </div>
      {error && <p className="text-sm text-slate-500">{error}</p>}
      {ctx && (
        <div className="space-y-3 text-sm">
          {ctx.degradado && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-800">
              <AlertTriangle className="h-4 w-4 mt-0.5" /> {ctx.advertencia}
            </div>
          )}
          {ctx.ticket.clases.length > 0 && <p>Clasificación: <strong>{ctx.ticket.clases.join(" · ")}</strong></p>}
          {ctx.activo ? (
            <p>
              Equipo <strong>{ctx.activo.marca} {ctx.activo.modelo}</strong> ({ctx.activo.serie})
              {ctx.activo.cliente ? ` de ${ctx.activo.cliente}` : ""}
              {ctx.activo.proveedor ? ` · proveedor ${ctx.activo.proveedor}` : ""}
            </p>
          ) : (
            <p className="text-slate-500">El ticket no está vinculado a un equipo.</p>
          )}
          {ctx.garantia &&
            (ctx.garantia.aplica ? (
              <p className="flex items-center gap-2 text-emerald-700">
                <ShieldCheck className="h-4 w-4" /> En garantía hasta {ctx.garantia.vigenteHasta}
                {ctx.garantia.reclamableA ? ` · reclamable a ${ctx.garantia.reclamableA}` : ""}
              </p>
            ) : (
              <p className="flex items-center gap-2 text-slate-600">
                <ShieldX className="h-4 w-4" /> Sin garantía vigente en la fecha del ticket
              </p>
            ))}
          {ctx.otrosTicketsAbiertosDelActivo.length > 0 && (
            <p>
              Otros tickets abiertos del mismo equipo:{" "}
              {ctx.otrosTicketsAbiertosDelActivo.map((t, i) => (
                <span key={String(t.id)}>
                  {i > 0 && ", "}
                  <Link className="text-sky-700 hover:underline" href={`/tickets/${t.id}`}>#{String(t.id)}</Link>
                </span>
              ))}
            </p>
          )}
        </div>
      )}
      {similares.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-600 mb-1">Tickets similares</h3>
          <ul className="space-y-1 text-sm">
            {similares.slice(0, 5).map((s) => (
              <li key={String(s.id)}>
                <Link className="text-sky-700 hover:underline" href={`/tickets/${s.id}`}>#{String(s.id)} {String(s.titulo)}</Link>{" "}
                <span className="text-xs text-slate-500">({String(s.motivos)} · {String(s.estado)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
