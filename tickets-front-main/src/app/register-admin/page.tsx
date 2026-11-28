"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Mail, Phone, KeyRound, User, FileText } from "lucide-react";
import { registerEmpresaAdmin } from "@/lib/api";

export default function RegisterAdminPage() {
  const [form, setForm] = useState({
    razonSocial: "",
    telefono: "",
    correoContacto: "",
    ruc: "",
    adminNombre: "",
    adminEmail: "",
    adminPassword: "",
    smtpPassword: "", // opcional si tu backend lo acepta
  });

  const router = useRouter();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      // Usa el helper que ya usa axios + baseURL correcta
      await registerEmpresaAdmin(form);

      alert("Empresa + Admin creados correctamente ✅");
      router.push("/login");
    } catch (err: any) {
      // Si el backend no está respondiendo JSON, el helper ya normaliza el mensaje
      console.error("❌ Error en registro:", err?.message || err);
      alert(err?.message || "Error al registrar");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="mx-auto w-12 h-12 flex items-center justify-center rounded-md bg-sky-600 text-white mb-3">
            <Building2 className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-semibold text-slate-900">
            Registro Inicial de Empresa
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Crea la empresa y su primer administrador
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Razón Social
            </label>
            <div className="relative">
              <FileText className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                name="razonSocial"
                onChange={handleChange}
                placeholder="Mi Empresa SAC"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Teléfono
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                name="telefono"
                onChange={handleChange}
                placeholder="999 888 777"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Correo de contacto
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="email"
                name="correoContacto"
                onChange={handleChange}
                placeholder="contacto@empresa.com"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              RUC
            </label>
            <div className="relative">
              <FileText className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                name="ruc"
                onChange={handleChange}
                placeholder="12345678901"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>
          </div>

          {/* Admin info */}
          <div className="pt-2 border-t border-slate-200">
            <h3 className="text-sm font-medium text-slate-800 mb-2">
              Administrador
            </h3>

            <div className="relative mb-3">
              <User className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                name="adminNombre"
                onChange={handleChange}
                placeholder="Nombre completo"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>

            <div className="relative mb-3">
              <Mail className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="email"
                name="adminEmail"
                onChange={handleChange}
                placeholder="admin@empresa.com"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>

            <div className="relative mb-3">
              <KeyRound className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="password"
                name="adminPassword"
                onChange={handleChange}
                placeholder="Contraseña temporal (12 a 64 caracteres)"
                minLength={12}
                maxLength={64}
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>

            <div className="relative">
              <KeyRound className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="password"
                name="smtpPassword"
                onChange={handleChange}
                placeholder="Contraseña app Gmail (opcional)"
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-sky-600 text-white py-2.5 rounded-lg font-medium hover:bg-sky-700 transition-colors"
          >
            Registrar Empresa + Admin
          </button>
        </form>
      </div>
    </div>
  );
}
