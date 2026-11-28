// src/components/useAuthStore.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type User = {
  id?: number | null;
  username?: string | null;
  role?: string | null;
  empresaId?: number | string | null;
  empresaNombre?: string | null;
  empresaRuc?: string | null;
  email?: string | null;
} | null;

/**
 * Estado de la sesión en el navegador. NO guarda tokens: el token de acceso y el de actualización viven
 * en cookies HttpOnly cifradas que solo lee el servidor de Next.js (patrón BFF, apartado 7.11.3).
 * Aquí solo se conserva el perfil para pintar la interfaz.
 */
type AuthState = {
  sesionActiva: boolean;
  user: User;
  hasHydrated: boolean;

  setAuth: (sesionActiva: boolean, user: User | null) => void;
  clearAuth: () => void;
  setHydrated: (val: boolean) => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      sesionActiva: false,
      user: null,
      hasHydrated: false,

      setAuth: (sesionActiva, user) => set({ sesionActiva, user }),
      clearAuth: () => set({ sesionActiva: false, user: null }),
      setHydrated: (val) => set({ hasHydrated: val }),
    }),
    {
      name: "danyris-perfil",
      // sessionStorage: el perfil se borra al cerrar la pestaña (no contiene tokens ni secretos)
      storage: {
        getItem: (n) => {
          try {
            const v = sessionStorage.getItem(n);
            return v ? JSON.parse(v) : null;
          } catch {
            return null;
          }
        },
        setItem: (n, v) => {
          try {
            sessionStorage.setItem(n, JSON.stringify(v));
          } catch {
            /* sin almacenamiento */
          }
        },
        removeItem: (n) => {
          try {
            sessionStorage.removeItem(n);
          } catch {
            /* sin almacenamiento */
          }
        },
      },
      partialize: (state) => ({ sesionActiva: state.sesionActiva, user: state.user }) as any,
      onRehydrateStorage: () => (state) => {
        state?.setHydrated(true);
      },
    }
  )
);
