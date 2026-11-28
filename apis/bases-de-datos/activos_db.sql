-- ============================================================================
-- Base de datos del Servicio de Clientes y Activos (activos_db)
-- Datos FICTICIOS de prueba (empresas, RUC, personas y correos inventados).
-- Este servicio no guarda usuarios ni contraseñas (la identidad la gestiona Keycloak).
--
-- Formas de cargarla (ver README.md):
--   * Docker Compose: se carga sola al crear el contenedor de la base.
--   * PostgreSQL local:  npm run bd:cargar   (desde la carpeta apis)
--   * Manual con psql:   psql -U postgres -d activos_db -f activos_db.sql
-- El script es reejecutable: borra y vuelve a crear las tablas.
-- ============================================================================

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

ALTER TABLE IF EXISTS ONLY public.activo DROP CONSTRAINT IF EXISTS "FK_ea8e6d5daa02e986b86ea6ed9fa";
ALTER TABLE IF EXISTS ONLY public.garantia DROP CONSTRAINT IF EXISTS "FK_b0a21fdb9b8a02add94e946b74f";
ALTER TABLE IF EXISTS ONLY public.garantia DROP CONSTRAINT IF EXISTS "FK_9883d3313b856c6037bfea9de9d";
ALTER TABLE IF EXISTS ONLY public.servicio DROP CONSTRAINT IF EXISTS "FK_86d817df99ead2638051a6ff1fa";
ALTER TABLE IF EXISTS ONLY public.activo DROP CONSTRAINT IF EXISTS "FK_7eafc1196438a6aac13539b4f3c";
DROP INDEX IF EXISTS public."IDX_ea8e6d5daa02e986b86ea6ed9f";
DROP INDEX IF EXISTS public."IDX_b0a21fdb9b8a02add94e946b74";
DROP INDEX IF EXISTS public."IDX_9883d3313b856c6037bfea9de9";
DROP INDEX IF EXISTS public."IDX_86d817df99ead2638051a6ff1f";
DROP INDEX IF EXISTS public."IDX_7eafc1196438a6aac13539b4f3";
DROP INDEX IF EXISTS public."IDX_5c491e0e69984a733eeaec7c5d";
ALTER TABLE IF EXISTS ONLY public.servicio DROP CONSTRAINT IF EXISTS "PK_97e993b51f7ca56c10ae08abb94";
ALTER TABLE IF EXISTS ONLY public.importacion DROP CONSTRAINT IF EXISTS "PK_84572f4ed9b4a5d522bc212e154";
ALTER TABLE IF EXISTS ONLY public.cliente DROP CONSTRAINT IF EXISTS "PK_520ff2a49c8566639fcf2514275";
ALTER TABLE IF EXISTS ONLY public.proveedor DROP CONSTRAINT IF EXISTS "PK_35fb818af5797ff22207322b342";
ALTER TABLE IF EXISTS ONLY public.garantia DROP CONSTRAINT IF EXISTS "PK_2fd6d4b2c39388c76288afb0bf1";
ALTER TABLE IF EXISTS ONLY public.activo DROP CONSTRAINT IF EXISTS "PK_15a1f6d50c1755cf3d6f583f193";
ALTER TABLE IF EXISTS public.garantia ALTER COLUMN id DROP DEFAULT;
DROP TABLE IF EXISTS public.servicio;
DROP TABLE IF EXISTS public.proveedor;
DROP TABLE IF EXISTS public.importacion;
DROP SEQUENCE IF EXISTS public.garantia_id_seq;
DROP TABLE IF EXISTS public.garantia;
DROP TABLE IF EXISTS public.cliente;
DROP TABLE IF EXISTS public.activo;
DROP EXTENSION IF EXISTS "uuid-ossp";
--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activo (
    serie character varying(40) NOT NULL,
    tipo character varying(20) NOT NULL,
    marca character varying(60) NOT NULL,
    modelo character varying(80) NOT NULL,
    "clienteRuc" character varying(11) NOT NULL,
    "proveedorRuc" character varying(11),
    "fechaVenta" date,
    comprobante character varying(30),
    observaciones character varying(500),
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cliente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cliente (
    ruc character varying(11) NOT NULL,
    "razonSocial" character varying(150) NOT NULL,
    direccion character varying(200),
    "contactoNombre" character varying(100),
    "contactoEmail" character varying(120),
    "contactoTelefono" character varying(20),
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: garantia; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.garantia (
    id integer NOT NULL,
    "activoSerie" character varying(40),
    "servicioCodigo" character varying(20),
    origen character varying(20) NOT NULL,
    "fechaInicio" date NOT NULL,
    "fechaFin" date NOT NULL,
    cobertura character varying(300),
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_garantia_fechas" CHECK (("fechaFin" > "fechaInicio")),
    CONSTRAINT "CHK_garantia_un_recurso" CHECK ((("activoSerie" IS NULL) <> ("servicioCodigo" IS NULL)))
);


--
-- Name: garantia_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.garantia_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: garantia_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.garantia_id_seq OWNED BY public.garantia.id;


--
-- Name: importacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.importacion (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    tipo character varying(20) NOT NULL,
    "archivoNombre" character varying(200) NOT NULL,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    "totalFilas" integer DEFAULT 0 NOT NULL,
    insertadas integer DEFAULT 0 NOT NULL,
    actualizadas integer DEFAULT 0 NOT NULL,
    rechazadas integer DEFAULT 0 NOT NULL,
    errores jsonb DEFAULT '[]'::jsonb NOT NULL,
    "creadoPor" character varying(120),
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "finishedAt" timestamp with time zone
);


--
-- Name: proveedor; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proveedor (
    ruc character varying(11) NOT NULL,
    "razonSocial" character varying(150) NOT NULL,
    "contactoEmail" character varying(120),
    telefono character varying(20),
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: servicio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.servicio (
    codigo character varying(20) NOT NULL,
    nombre character varying(120) NOT NULL,
    tipo character varying(20) NOT NULL,
    "clienteRuc" character varying(11) NOT NULL,
    "fechaInicio" date NOT NULL,
    "fechaFin" date,
    estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
    descripcion character varying(500),
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: garantia id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.garantia ALTER COLUMN id SET DEFAULT nextval('public.garantia_id_seq'::regclass);


--
-- Data for Name: activo; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('HP-M404-7X2K91', 'IMPRESORA', 'HP', 'LaserJet Pro M404dn', '20512345678', '20100123456', '2025-11-16', 'F001-000231', 'Área de caja', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('LEN-E14-PF3A8Z', 'LAPTOP', 'Lenovo', 'ThinkPad E14 Gen 5', '20512345678', '20203456789', '2026-06-16', 'F001-000310', 'Almacén', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('DELL-OPT-5JQ2W7', 'DESKTOP', 'Dell', 'OptiPlex 3000', '20512345678', '20100123456', '2024-08-17', 'F001-000102', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('EPS-L3250-X9K4', 'IMPRESORA', 'Epson', 'EcoTank L3250', '20512345678', '20203456789', '2026-08-16', 'F001-000345', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('TPL-SG108-2201', 'SWITCH', 'TP-Link', 'TL-SG108', '20512345678', '20304567890', '2025-08-16', 'F001-000188', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('HP-PRO400-8Z1M5Q', 'DESKTOP', 'HP', 'ProDesk 400 G9', '20498765432', '20100123456', '2026-04-17', 'F001-000290', 'Laboratorio', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('LEN-V15-R7T2K1', 'LAPTOP', 'Lenovo', 'V15 G4', '20498765432', '20203456789', '2025-10-31', 'F001-000245', 'Admisión', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('BRO-HL1212-77Q', 'IMPRESORA', 'Brother', 'HL-1212W', '20498765432', '20203456789', '2024-04-17', 'F001-000055', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('MKT-HAP-AC2-99', 'ROUTER', 'MikroTik', 'hAP ac2', '20498765432', '20304567890', '2026-02-15', 'F001-000270', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('LG-24MP-5512', 'MONITOR', 'LG', '24MP400', '20498765432', '20100123456', '2026-07-17', 'F001-000330', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('ASUS-X515-K2P9', 'LAPTOP', 'Asus', 'Vivobook X515', '20545678901', '20203456789', '2025-12-16', 'F001-000260', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('CAN-G3110-55A', 'IMPRESORA', 'Canon', 'Pixma G3110', '20545678901', '20100123456', '2025-04-17', 'F001-000140', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('DELL-PE-T150-01', 'SERVIDOR', 'Dell', 'PowerEdge T150', '20545678901', '20100123456', '2026-05-17', 'F001-000300', 'Servidor de archivos', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('LEN-T14-DNY001', 'LAPTOP', 'Lenovo', 'ThinkPad T14 Gen 4', '20601548721', '20203456789', '2026-03-17', 'INT-0001', 'Marketing', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('HP-M428-DNY002', 'IMPRESORA', 'HP', 'LaserJet Pro M428fdw', '20601548721', '20100123456', '2025-10-01', 'INT-0002', 'Administración', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('CISCO-CBS250-DNY3', 'SWITCH', 'Cisco', 'CBS250-24T-4G', '20601548721', '20304567890', '2026-01-15', 'INT-0003', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.activo (serie, tipo, marca, modelo, "clienteRuc", "proveedorRuc", "fechaVenta", comprobante, observaciones, "createdAt", "updatedAt") VALUES ('HP-250G9-FP01', 'LAPTOP', 'HP', '250 G9', '20587654321', '20100123456', '2026-09-16', 'F001-000350', NULL, '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');


--
-- Data for Name: cliente; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.cliente (ruc, "razonSocial", direccion, "contactoNombre", "contactoEmail", "contactoTelefono", "createdAt", "updatedAt") VALUES ('20601548721', 'Soluciones Tecnológicas Danyris S.A.C.', 'Calle Víctor Jara Mz. R Lt. 6, Lurín', 'Valeria Campos', 'supervisora@danyris.test', '014305566', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.cliente (ruc, "razonSocial", direccion, "contactoNombre", "contactoEmail", "contactoTelefono", "createdAt", "updatedAt") VALUES ('20512345678', 'Comercial Andina del Sur S.A.C.', 'Av. San Pedro 450, Lurín', 'María Salazar', 'admin@andina.test', '014301122', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.cliente (ruc, "razonSocial", direccion, "contactoNombre", "contactoEmail", "contactoTelefono", "createdAt", "updatedAt") VALUES ('20498765432', 'Clínica Santa Rosa de Lurín S.A.C.', 'Jr. Los Jazmines 210, Lurín', 'Héctor Rojas', 'admin@clinica-santarosa.test', '014307788', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.cliente (ruc, "razonSocial", direccion, "contactoNombre", "contactoEmail", "contactoTelefono", "createdAt", "updatedAt") VALUES ('20545678901', 'Inversiones Pachacámac E.I.R.L.', 'Av. Paul Poblet 1200, Pachacámac', 'Raúl Medina', 'admin@pachacamac.test', '014309900', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.cliente (ruc, "razonSocial", direccion, "contactoNombre", "contactoEmail", "contactoTelefono", "createdAt", "updatedAt") VALUES ('20587654321', 'Ferretería El Progreso S.A.C.', 'Av. Industrial 88, Villa El Salvador', 'Óscar Lazo', 'compras@elprogreso.test', '012881234', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');


--
-- Data for Name: garantia; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (1, 'HP-M404-7X2K91', NULL, 'VENTA', '2025-11-16', '2026-11-16', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (2, 'LEN-E14-PF3A8Z', NULL, 'VENTA', '2026-06-16', '2027-06-16', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (3, 'LEN-E14-PF3A8Z', NULL, 'PROVEEDOR', '2026-06-16', '2028-06-15', 'Garantía de fábrica del fabricante', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (4, 'DELL-OPT-5JQ2W7', NULL, 'VENTA', '2024-08-17', '2026-08-17', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (5, 'EPS-L3250-X9K4', NULL, 'VENTA', '2026-08-16', '2027-08-16', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (6, 'TPL-SG108-2201', NULL, 'VENTA', '2025-08-16', '2026-08-16', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (7, 'HP-PRO400-8Z1M5Q', NULL, 'PROVEEDOR', '2026-04-17', '2029-04-15', 'Garantía de fábrica del fabricante', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (8, 'LEN-V15-R7T2K1', NULL, 'VENTA', '2025-10-31', '2026-10-31', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (9, 'BRO-HL1212-77Q', NULL, 'VENTA', '2024-04-17', '2025-04-17', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (10, 'MKT-HAP-AC2-99', NULL, 'VENTA', '2026-02-15', '2027-02-15', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (11, 'LG-24MP-5512', NULL, 'VENTA', '2026-07-17', '2027-07-17', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (12, 'ASUS-X515-K2P9', NULL, 'VENTA', '2025-12-16', '2026-12-16', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (13, 'CAN-G3110-55A', NULL, 'VENTA', '2025-04-17', '2026-04-17', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (14, 'DELL-PE-T150-01', NULL, 'PROVEEDOR', '2026-05-17', '2029-05-15', 'ProSupport del fabricante, atención al siguiente día hábil', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (15, 'LEN-T14-DNY001', NULL, 'PROVEEDOR', '2026-03-17', '2027-03-17', 'Garantía de fábrica del fabricante', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (16, 'HP-M428-DNY002', NULL, 'PROVEEDOR', '2025-10-01', '2026-10-01', 'Garantía de fábrica del fabricante', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (17, 'CISCO-CBS250-DNY3', NULL, 'PROVEEDOR', '2026-01-15', '2028-01-15', 'Garantía de fábrica del fabricante', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (18, 'HP-250G9-FP01', NULL, 'VENTA', '2026-09-16', '2027-09-16', 'Garantía Danyris: soporte, partes y mano de obra', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (19, NULL, 'SRV-2026-001', 'CONTRATO', '2026-09-16', '2026-12-16', 'Corrección de defectos del entregable', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.garantia (id, "activoSerie", "servicioCodigo", origen, "fechaInicio", "fechaFin", cobertura, "createdAt", "updatedAt") VALUES (20, NULL, 'SRV-2026-002', 'CONTRATO', '2026-05-05', '2026-11-03', 'Corrección de defectos del entregable', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');


--
-- Data for Name: importacion; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: proveedor; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.proveedor (ruc, "razonSocial", "contactoEmail", telefono, "createdAt", "updatedAt") VALUES ('20100123456', 'Distribuidora Tech Perú S.A.C.', 'ventas@techperu.test', '014445566', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.proveedor (ruc, "razonSocial", "contactoEmail", telefono, "createdAt", "updatedAt") VALUES ('20203456789', 'Importaciones CompuLima S.R.L.', 'pedidos@compulima.test', '013337788', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.proveedor (ruc, "razonSocial", "contactoEmail", telefono, "createdAt", "updatedAt") VALUES ('20304567890', 'Redes y Cableado Pacífico S.A.C.', 'contacto@redespacifico.test', '012229900', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');


--
-- Data for Name: servicio; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.servicio (codigo, nombre, tipo, "clienteRuc", "fechaInicio", "fechaFin", estado, descripcion, "createdAt", "updatedAt") VALUES ('SRV-2026-001', 'Desarrollo web corporativo', 'DESARROLLO_WEB', '20512345678', '2026-05-17', '2026-09-16', 'FINALIZADO', 'Sitio web con catálogo y formulario de contacto', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.servicio (codigo, nombre, tipo, "clienteRuc", "fechaInicio", "fechaFin", estado, descripcion, "createdAt", "updatedAt") VALUES ('SRV-2026-002', 'Implementación de red LAN - sede Lurín', 'REDES', '20498765432', '2026-02-15', '2026-05-05', 'FINALIZADO', 'Cableado estructurado categoría 6 y configuración de VLAN', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.servicio (codigo, nombre, tipo, "clienteRuc", "fechaInicio", "fechaFin", estado, descripcion, "createdAt", "updatedAt") VALUES ('SRV-2026-003', 'Soporte técnico mensual', 'SOPORTE_TECNICO', '20545678901', '2025-12-16', NULL, 'ACTIVO', 'Dos visitas al mes y atención remota', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');
INSERT INTO public.servicio (codigo, nombre, tipo, "clienteRuc", "fechaInicio", "fechaFin", estado, descripcion, "createdAt", "updatedAt") VALUES ('SRV-2026-004', 'Soporte técnico mensual', 'SOPORTE_TECNICO', '20512345678', '2026-04-17', NULL, 'ACTIVO', 'Atención remota en horario de oficina', '2026-10-17 04:41:04.620688+00', '2026-10-17 04:41:04.620688+00');


--
-- Name: garantia_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.garantia_id_seq', 20, true);


--
-- Name: activo PK_15a1f6d50c1755cf3d6f583f193; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activo
    ADD CONSTRAINT "PK_15a1f6d50c1755cf3d6f583f193" PRIMARY KEY (serie);


--
-- Name: garantia PK_2fd6d4b2c39388c76288afb0bf1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.garantia
    ADD CONSTRAINT "PK_2fd6d4b2c39388c76288afb0bf1" PRIMARY KEY (id);


--
-- Name: proveedor PK_35fb818af5797ff22207322b342; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proveedor
    ADD CONSTRAINT "PK_35fb818af5797ff22207322b342" PRIMARY KEY (ruc);


--
-- Name: cliente PK_520ff2a49c8566639fcf2514275; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cliente
    ADD CONSTRAINT "PK_520ff2a49c8566639fcf2514275" PRIMARY KEY (ruc);


--
-- Name: importacion PK_84572f4ed9b4a5d522bc212e154; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importacion
    ADD CONSTRAINT "PK_84572f4ed9b4a5d522bc212e154" PRIMARY KEY (id);


--
-- Name: servicio PK_97e993b51f7ca56c10ae08abb94; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.servicio
    ADD CONSTRAINT "PK_97e993b51f7ca56c10ae08abb94" PRIMARY KEY (codigo);


--
-- Name: IDX_5c491e0e69984a733eeaec7c5d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5c491e0e69984a733eeaec7c5d" ON public.garantia USING btree ("fechaFin");


--
-- Name: IDX_7eafc1196438a6aac13539b4f3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_7eafc1196438a6aac13539b4f3" ON public.activo USING btree ("clienteRuc");


--
-- Name: IDX_86d817df99ead2638051a6ff1f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_86d817df99ead2638051a6ff1f" ON public.servicio USING btree ("clienteRuc");


--
-- Name: IDX_9883d3313b856c6037bfea9de9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9883d3313b856c6037bfea9de9" ON public.garantia USING btree ("servicioCodigo");


--
-- Name: IDX_b0a21fdb9b8a02add94e946b74; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_b0a21fdb9b8a02add94e946b74" ON public.garantia USING btree ("activoSerie");


--
-- Name: IDX_ea8e6d5daa02e986b86ea6ed9f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ea8e6d5daa02e986b86ea6ed9f" ON public.activo USING btree ("proveedorRuc");


--
-- Name: activo FK_7eafc1196438a6aac13539b4f3c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activo
    ADD CONSTRAINT "FK_7eafc1196438a6aac13539b4f3c" FOREIGN KEY ("clienteRuc") REFERENCES public.cliente(ruc) ON DELETE RESTRICT;


--
-- Name: servicio FK_86d817df99ead2638051a6ff1fa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.servicio
    ADD CONSTRAINT "FK_86d817df99ead2638051a6ff1fa" FOREIGN KEY ("clienteRuc") REFERENCES public.cliente(ruc) ON DELETE RESTRICT;


--
-- Name: garantia FK_9883d3313b856c6037bfea9de9d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.garantia
    ADD CONSTRAINT "FK_9883d3313b856c6037bfea9de9d" FOREIGN KEY ("servicioCodigo") REFERENCES public.servicio(codigo) ON DELETE CASCADE;


--
-- Name: garantia FK_b0a21fdb9b8a02add94e946b74f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.garantia
    ADD CONSTRAINT "FK_b0a21fdb9b8a02add94e946b74f" FOREIGN KEY ("activoSerie") REFERENCES public.activo(serie) ON DELETE CASCADE;


--
-- Name: activo FK_ea8e6d5daa02e986b86ea6ed9fa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activo
    ADD CONSTRAINT "FK_ea8e6d5daa02e986b86ea6ed9fa" FOREIGN KEY ("proveedorRuc") REFERENCES public.proveedor(ruc) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--
