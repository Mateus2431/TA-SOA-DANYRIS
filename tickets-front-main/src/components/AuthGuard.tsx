// components/AuthGuard.tsx
"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "./useAuthStore";
import { irAlInicioDeSesion, obtenerSesion } from "@/lib/api";


/* ========= Config única de accesos ========= */
export const publicRoutes = ["/login", "/register-admin"] as const;

export const roleRoutes: Record<string, string[]> = {
  "super-admi": ["/usuarios", "/dashboard", "/registro", "/tickets", "/metricas", "/activos", "/clientes", "/importaciones", "/conocimiento"],
  admin: ["/usuarios", "/dashboard", "/registro", "/tickets", "/metricas", "/activos", "/conocimiento"], // /usuarios y subrutas
  user: ["/dashboard", "/tickets", "/activos", "/conocimiento"],
  ti: ["/dashboard", "/tickets", "/activos", "/conocimiento"],
};

/* ========= Utilidades de matching ========= */
export function normalize(pattern: string) {
  if (!pattern) return "/";
  return pattern.startsWith("/") ? pattern : `/${pattern}`;
}

export function matches(pattern: string, pathname: string) {
  const p = normalize(pattern);
  const path = normalize(pathname);
  return path === p || path.startsWith(p + "/");
}

export function canAccessPath(role: string | null | undefined, pathname: string) {
  const path = normalize(pathname);
  if ((publicRoutes as readonly string[]).some((r) => matches(r, path))) return true;
  if (!role) return false;
  const allowed = roleRoutes[role] || [];
  return allowed.some((pat) => matches(pat, path));
}

/** Decide si mostrar un item de navegación según rol/href (para Sidebar) */
export function canSeeNavItem(role: string | null | undefined, href: string) {
  return canAccessPath(role, href);
}

/* ========= Guard ========= */
/**
 * Verifica la sesión con el servidor de Next.js (/api/auth/sesion), que valida el token de Keycloak de la
 * cookie HttpOnly y consulta el perfil vigente en la API. Este control es solo de interfaz: la autorización
 * real la hacen el gateway y cada servicio (no se confía en el middleware del frontend, CVE-2025-29927).
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const prevPathRef = useRef<string | null>(null);
  const verificadaRef = useRef(false);

  const sesionActiva = useAuthStore((s) => s.sesionActiva);
  const role = useAuthStore((s) => s.user?.role);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);

  useEffect(() => {
    if (!hasHydrated) return;
    const isPublic = (publicRoutes as readonly string[]).some((r) => matches(r, pathname));
    if (isPublic) return;

    // Primera visita de la pestaña (o perfil ausente): confirmar la sesión con el servidor.
    if (!verificadaRef.current || !sesionActiva) {
      verificadaRef.current = true;
      obtenerSesion().then((u) => {
        if (!u) irAlInicioDeSesion();
      });
      return;
    }

    const permitted = canAccessPath(role?.toString().toLowerCase(), pathname);
    if (!permitted) {
      alert("No tienes permisos para acceder a esta página.");
      const prev = prevPathRef.current;
      if (prev && prev !== pathname) router.push(prev);
      else router.replace("/dashboard");
    }
  }, [pathname, sesionActiva, role, hasHydrated, router]);

  useEffect(() => {
    prevPathRef.current = pathname;
  }, [pathname]);

  return <>{children}</>;
}
