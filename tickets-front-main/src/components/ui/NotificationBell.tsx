"use client";

import { useEffect, useState, useCallback } from "react";
import { Bell, Loader2 } from "lucide-react";
import { useAuthStore } from "../useAuthStore";
import { contarNoLeidas, getNotificaciones, marcarTodasLeidas } from "@/lib/api";


type NotificationItem = {
  id: number;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
  ticketId?: number | null;
};

export default function NotificationBell() {
  const token = useAuthStore((s) => s.sesionActiva);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);

  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const hasAuth = !!token;

  // 🔢 Contador de no leídas: GET /notificaciones?read=false&limit=1 → meta.total
  const fetchCount = useCallback(async () => {
    if (!hasAuth) return;
    try {
      setCount(await contarNoLeidas());
    } catch (err) {
      console.error("Error fetching unread count", err);
    }
  }, [hasAuth]);

  // 📋 Lista: GET /notificaciones?limit=30
  const fetchList = useCallback(async () => {
    if (!hasAuth) return;
    setLoading(true);
    try {
      setItems(await getNotificaciones());
    } catch (err) {
      console.error("Error fetching notifications", err);
    } finally {
      setLoading(false);
    }
  }, [hasAuth]);

  // 🧹 Marcar todas como leídas: PATCH /notificaciones { read: true }
  const markAllAsRead = useCallback(async () => {
    if (!hasAuth) return;
    try {
      await marcarTodasLeidas();
      setCount(0);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      console.error("Error marking all as read", err);
    }
  }, [hasAuth]);

  // ⏱️ Polling del contador cada 30s
  useEffect(() => {
    if (!hasHydrated || !hasAuth) return;
    fetchCount();
    const id = setInterval(fetchCount, 30000);
    return () => clearInterval(id);
  }, [hasHydrated, hasAuth, fetchCount]);

  if (!hasHydrated || !hasAuth) return null;

  const toggleOpen = async () => {
    const next = !open;
    setOpen(next);

    if (next) {
      await fetchList();
      if (count > 0) {
        // si había no leídas, márcalas
        await markAllAsRead();
      }
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("es-PE", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Función para determinar si la notificación es de hoy
  const isToday = (date: string) => {
    const notifDate = new Date(date);
    const today = new Date();
    return notifDate.toDateString() === today.toDateString();
  };

  // Filtrar notificaciones de hoy y de fechas anteriores
  const todayNotifications = items.filter((n) => isToday(n.createdAt));
  const pastNotifications = items.filter((n) => !isToday(n.createdAt));

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        className="relative inline-flex items-center justify-center rounded-full p-2 hover:bg-slate-100 transition"
        aria-label="Notificaciones"
      >
        <Bell className="w-5 h-5 text-slate-600" />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] px-1.5 py-0.5">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg z-50">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">
              Notificaciones
            </span>
            {loading && (
              <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            )}
          </div>

          {items.length === 0 && !loading && (
            <div className="px-3 py-4 text-sm text-slate-500">
              No tienes notificaciones por ahora.
            </div>
          )}

          {todayNotifications.length > 0 && (
            <div className="px-3 py-2 border-b border-slate-100">
              <h4 className="text-sm font-semibold text-slate-800">Hoy</h4>
            </div>
          )}

          {todayNotifications.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {todayNotifications.map((n) => (
                <li
                  key={n.id}
                  className={`px-3 py-2 text-sm ${n.read ? "bg-white" : "bg-sky-50"}`}
                >
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5 h-2 w-2 rounded-full bg-sky-500" />
                    <div className="flex-1">
                      <a
                        href={`/tickets/${n.ticketId}`}
                        className="text-slate-800 hover:text-sky-500"
                      >
                        <p className="text-slate-800">{n.message}</p>
                      </a>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {formatDate(n.createdAt)}
                        {n.ticketId ? ` · Ticket #${n.ticketId}` : ""}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {pastNotifications.length > 0 && (
            <div className="px-3 py-2 border-b border-slate-100">
              <h4 className="text-sm font-semibold text-slate-800">Anteriores</h4>
            </div>
          )}

          {pastNotifications.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {pastNotifications.map((n) => (
                <li
                  key={n.id}
                  className={`px-3 py-2 text-sm ${n.read ? "bg-white" : "bg-sky-50"}`}
                >
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5 h-2 w-2 rounded-full bg-sky-500" />
                    <div className="flex-1">
                      <a
                        href={`/tickets/${n.ticketId}`}
                        className="text-slate-800 hover:text-sky-500"
                      >
                        <p className="text-slate-800">{n.message}</p>
                      </a>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {formatDate(n.createdAt)}
                        {n.ticketId ? ` · Ticket #${n.ticketId}` : ""}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
