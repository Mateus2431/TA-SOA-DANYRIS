'use strict';
/**
 * Retención de respaldos (apartado 7.9.2): todo lo de las últimas 48 horas; después, el más reciente de
 * cada día durante 30 días, de cada semana durante 8 semanas y de cada mes durante 12 meses.
 * Devuelve los nombres de carpeta que deben conservarse (el resto se elimina).
 */
const HORA = 3_600_000;
const DIA = 24 * HORA;

/** Carpeta "AAAAMMDDTHHMMSSZ" → fecha. */
function fechaDe(nombre) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(nombre);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

function nombreDe(fecha) {
  return fecha.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function semanaIso(f) {
  const d = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate()));
  const dia = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dia);
  const inicio = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-S${Math.ceil(((d - inicio) / DIA + 1) / 7)}`;
}

function aConservar(nombres, ahora = new Date(), politica = { horas: 48, dias: 30, semanas: 8, meses: 12 }) {
  const lista = nombres
    .map((n) => ({ n, f: fechaDe(n) }))
    .filter((x) => x.f)
    .sort((a, b) => b.f - a.f); // más reciente primero
  const conservar = new Set();
  const vistos = { dia: new Set(), semana: new Set(), mes: new Set() };
  for (const { n, f } of lista) {
    const edad = ahora - f;
    if (edad <= politica.horas * HORA) conservar.add(n);
    const dia = f.toISOString().slice(0, 10);
    const semana = semanaIso(f);
    const mes = f.toISOString().slice(0, 7);
    if (edad <= politica.dias * DIA && !vistos.dia.has(dia)) conservar.add(n);
    if (edad <= politica.semanas * 7 * DIA && !vistos.semana.has(semana)) conservar.add(n);
    if (edad <= politica.meses * 31 * DIA && !vistos.mes.has(mes)) conservar.add(n);
    vistos.dia.add(dia);
    vistos.semana.add(semana);
    vistos.mes.add(mes);
  }
  // Nunca se elimina el último respaldo, aunque sea antiguo.
  if (lista[0]) conservar.add(lista[0].n);
  return conservar;
}

module.exports = { aConservar, fechaDe, nombreDe };
