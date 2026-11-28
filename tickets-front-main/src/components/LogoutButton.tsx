"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { cerrarSesion } from "@/lib/api";

/** Cierra la sesión en Keycloak (revoca el token de actualización) y borra las cookies de la sesión. */
export default function LogoutButton() {
  const router = useRouter();

  const handleLogout = async () => {
    await cerrarSesion();
    router.push("/login");
  };

  return (
    <button
      onClick={handleLogout}
      className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors w-full"
    >
      <LogOut className="w-4 h-4 text-slate-600" />
      <span>Cerrar sesión</span>
    </button>
  );
}
