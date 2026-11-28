/**
 * Pruebas de contrato: verifica que cada respuesta de la API cumpla el contrato OpenAPI 3.1
 * (código de estado documentado + esquema del cuerpo), usando Ajv con JSON Schema 2020-12.
 */
import $RefParser from '@apidevtools/json-schema-ref-parser';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { readFileSync } from 'fs';
import * as yaml from 'js-yaml';
import { resolve } from 'path';
import type { Response } from 'supertest';

export class Contrato {
  private constructor(
    private readonly doc: any,
    private readonly ajv: Ajv2020,
  ) {}

  static async cargar(archivo: string) {
    const crudo = yaml.load(readFileSync(resolve(__dirname, '..', '..', 'contracts', archivo), 'utf8'));
    const doc = await $RefParser.dereference(crudo as any);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    return new Contrato(doc, ajv);
  }

  private operacion(metodo: string, ruta: string) {
    const limpia = ruta.split('?')[0].replace(/^\/api\/v1/, '');
    for (const [plantilla, item] of Object.entries<any>(this.doc.paths)) {
      const regex = new RegExp('^' + plantilla.replace(/\{[^}]+\}/g, '[^/]+') + '/?$');
      if (regex.test(limpia) && item[metodo.toLowerCase()]) return { plantilla, op: item[metodo.toLowerCase()] };
    }
    throw new Error(`La operación ${metodo} ${ruta} no está en el contrato`);
  }

  /** Lanza un error descriptivo si la respuesta no cumple el contrato. */
  validar(res: Response) {
    const metodo = (res as any).req.method as string;
    const ruta = (res as any).req.path as string;
    const { plantilla, op } = this.operacion(metodo, ruta);
    const definicion = op.responses[String(res.status)];
    if (!definicion) {
      throw new Error(`${metodo} ${plantilla} respondió ${res.status}, código no documentado en el contrato`);
    }
    const tipo = String(res.headers['content-type'] ?? '').split(';')[0];
    const contenido = definicion.content;
    if (!contenido) return; // p. ej. 204 sin cuerpo
    const media = contenido[tipo];
    if (!media) {
      throw new Error(
        `${metodo} ${plantilla} ${res.status} devolvió ${tipo}; el contrato espera ${Object.keys(contenido).join(', ')}`,
      );
    }
    if (!media.schema || tipo === 'application/octet-stream' || tipo === 'text/csv') return;
    // Representaciones RDF de texto (Turtle, N-Triples): se valida solo el tipo de contenido.
    if (tipo.startsWith('text/') || tipo === 'application/n-triples') return;
    const cuerpo =
      tipo.endsWith('+json') && typeof res.body !== 'object'
        ? JSON.parse(res.text)
        : tipo.endsWith('+json') && res.text
          ? JSON.parse(res.text)
          : res.body;
    const validar = this.ajv.compile(media.schema);
    if (!validar(cuerpo)) {
      throw new Error(
        `${metodo} ${plantilla} ${res.status} no cumple el esquema:\n` +
          JSON.stringify(validar.errors?.slice(0, 5), null, 2),
      );
    }
  }
}
