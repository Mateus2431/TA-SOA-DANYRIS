-- ============================================================================
-- Base de datos del Servicio de Tickets (tickets_db)
-- Datos FICTICIOS de prueba (empresas, RUC, personas y correos inventados).
-- Contraseña de todos los usuarios de demostración: ver README.md
--
-- Las tablas pertenecen a la cuenta de la aplicación "danyris_tickets", que NO es superusuario
-- ni tiene BYPASSRLS: así las políticas de Row Level Security (aislamiento por empresa) tienen
-- efecto también sobre la propia API. La cuenta debe existir antes de cargar este archivo:
--   * Docker Compose: la crea 00-cuenta-aplicacion.sh al iniciar el contenedor por primera vez.
--   * PostgreSQL local: npm run bd:cargar (desde la carpeta apis) la crea y carga este archivo.
-- El script es reejecutable: borra y vuelve a crear las tablas.
-- ============================================================================

DO $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'danyris_tickets') THEN
    RAISE EXCEPTION 'Falta la cuenta danyris_tickets. Use npm run bd:cargar o 00-cuenta-aplicacion.sh (ver README).';
  END IF;
  EXECUTE format('ALTER DATABASE %I OWNER TO danyris_tickets', current_database());
  EXECUTE 'ALTER SCHEMA public OWNER TO danyris_tickets';
  -- Si la base se cargó antes con otra cuenta, sus tablas pasan a la cuenta de la aplicación.
  FOR r IN SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v') AND pg_get_userbyid(c.relowner) <> 'danyris_tickets'
  LOOP
    EXECUTE format('ALTER %s public.%I OWNER TO danyris_tickets',
                   CASE r.relkind WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END, r.relname);
  END LOOP;
END $$;

-- Todo lo que sigue se crea como la cuenta de la aplicación (dueña de las tablas).
SET ROLE danyris_tickets;
--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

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

DROP POLICY IF EXISTS aislamiento_empresa ON public.ticket_history;
DROP POLICY IF EXISTS aislamiento_empresa ON public.ticket;
ALTER TABLE IF EXISTS ONLY public.ticket DROP CONSTRAINT IF EXISTS "FK_fc73d71fe3965e8bf6ff9560c10";
ALTER TABLE IF EXISTS ONLY public."user" DROP CONSTRAINT IF EXISTS "FK_c61de3f105d4df98f8f62c95d77";
ALTER TABLE IF EXISTS ONLY public.notification DROP CONSTRAINT IF EXISTS "FK_b9a45bd1f674ab08564c5ff327d";
ALTER TABLE IF EXISTS ONLY public.ticket DROP CONSTRAINT IF EXISTS "FK_8f39aebfe95a905bafb494fd74b";
ALTER TABLE IF EXISTS ONLY public.ticket DROP CONSTRAINT IF EXISTS "FK_37eba91b332b3b17b4717ad8ccc";
ALTER TABLE IF EXISTS ONLY public.ticket_history DROP CONSTRAINT IF EXISTS "FK_2bde375c7f9f2ffd77381df611b";
ALTER TABLE IF EXISTS ONLY public.notification DROP CONSTRAINT IF EXISTS "FK_179d8b2bd2a2edf46137fc4a141";
ALTER TABLE IF EXISTS ONLY public.ticket_history DROP CONSTRAINT IF EXISTS "FK_131d5d5c27ccc515ec96f820d29";
ALTER TABLE IF EXISTS ONLY public.ticket DROP CONSTRAINT IF EXISTS "FK_0c35ccd898c7ffea6d36338ba34";
DROP INDEX IF EXISTS public."IDX_fc73d71fe3965e8bf6ff9560c1";
DROP INDEX IF EXISTS public."IDX_f5c39442c376750b2a52e540da";
DROP INDEX IF EXISTS public."IDX_ecc6672adb0cf9f455016e9453";
DROP INDEX IF EXISTS public."IDX_c61de3f105d4df98f8f62c95d7";
DROP INDEX IF EXISTS public."IDX_b9a45bd1f674ab08564c5ff327";
DROP INDEX IF EXISTS public."IDX_8f39aebfe95a905bafb494fd74";
DROP INDEX IF EXISTS public."IDX_89b0129dcb346cd9be42a6bbbf";
DROP INDEX IF EXISTS public."IDX_37eba91b332b3b17b4717ad8cc";
DROP INDEX IF EXISTS public."IDX_2bde375c7f9f2ffd77381df611";
ALTER TABLE IF EXISTS ONLY public."user" DROP CONSTRAINT IF EXISTS "UQ_e12875dfb3b1d92d7d7c5377e22";
ALTER TABLE IF EXISTS ONLY public.empresa DROP CONSTRAINT IF EXISTS "UQ_dc656dc24f6986afbfe84ebf130";
ALTER TABLE IF EXISTS ONLY public."user" DROP CONSTRAINT IF EXISTS "UQ_78a916df40e02a9deb1c4b75edb";
ALTER TABLE IF EXISTS ONLY public.ticket DROP CONSTRAINT IF EXISTS "PK_d9a0835407701eb86f874474b7c";
ALTER TABLE IF EXISTS ONLY public."user" DROP CONSTRAINT IF EXISTS "PK_cace4a159ff9f2512dd42373760";
ALTER TABLE IF EXISTS ONLY public.empresa DROP CONSTRAINT IF EXISTS "PK_bee78e8f1760ccf9cff402118a6";
ALTER TABLE IF EXISTS ONLY public.notification DROP CONSTRAINT IF EXISTS "PK_705b6c7cdf9b2c2ff7ac7872cb7";
ALTER TABLE IF EXISTS ONLY public.ticket_history DROP CONSTRAINT IF EXISTS "PK_6d0f4bc32cc3581d6a016bca30a";
ALTER TABLE IF EXISTS public."user" ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.ticket_history ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.ticket ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.notification ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.empresa ALTER COLUMN id DROP DEFAULT;
DROP SEQUENCE IF EXISTS public.user_id_seq;
DROP TABLE IF EXISTS public."user";
DROP SEQUENCE IF EXISTS public.ticket_id_seq;
DROP SEQUENCE IF EXISTS public.ticket_history_id_seq;
DROP TABLE IF EXISTS public.ticket_history;
DROP TABLE IF EXISTS public.ticket;
DROP SEQUENCE IF EXISTS public.notification_id_seq;
DROP TABLE IF EXISTS public.notification;
DROP SEQUENCE IF EXISTS public.empresa_id_seq;
DROP TABLE IF EXISTS public.empresa;
SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: empresa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.empresa (
    id integer NOT NULL,
    "razonSocial" character varying NOT NULL,
    telefono character varying NOT NULL,
    "correoContacto" character varying NOT NULL,
    ruc character varying(11) NOT NULL,
    logo character varying
);


--
-- Name: empresa_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.empresa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: empresa_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.empresa_id_seq OWNED BY public.empresa.id;


--
-- Name: notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification (
    id integer NOT NULL,
    userid integer NOT NULL,
    ticketid integer,
    type character varying(50) NOT NULL,
    message text NOT NULL,
    "isRead" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notification_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notification_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notification_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notification_id_seq OWNED BY public.notification.id;


--
-- Name: ticket; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket (
    id integer NOT NULL,
    title character varying NOT NULL,
    description text NOT NULL,
    status character varying DEFAULT 'no iniciado'::character varying NOT NULL,
    prioridad character varying DEFAULT 'media'::character varying NOT NULL,
    tipo character varying DEFAULT 'incidencia'::character varying NOT NULL,
    categoria text DEFAULT 'OTROS'::text NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "startedAt" timestamp with time zone,
    "empresaId" integer,
    "creatorId" integer NOT NULL,
    "assignedToId" integer,
    "usuarioSolicitanteId" integer,
    "archivoNombre" text,
    "confirmadoPorUsuario" boolean DEFAULT false NOT NULL,
    "fechaConfirmacion" timestamp with time zone,
    "rechazadoPorUsuario" boolean DEFAULT false NOT NULL,
    "fechaRechazo" timestamp with time zone,
    "activoSerie" character varying(40),
    "servicioCodigo" character varying(20),
    "slaTotalMinutos" integer,
    "slaStartAt" timestamp with time zone,
    "slaGreenEndAt" timestamp with time zone,
    "slaYellowEndAt" timestamp with time zone,
    "deadlineAt" timestamp with time zone
);

ALTER TABLE ONLY public.ticket FORCE ROW LEVEL SECURITY;


--
-- Name: ticket_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_history (
    id integer NOT NULL,
    "ticketId" integer NOT NULL,
    "actualizadoPorId" integer,
    "statusAnterior" character varying,
    "statusNuevo" character varying,
    "prioridadAnterior" character varying,
    "prioridadNueva" character varying,
    fecha timestamp with time zone DEFAULT now() NOT NULL,
    mensaje text,
    "adjuntoNombre" text
);

ALTER TABLE ONLY public.ticket_history FORCE ROW LEVEL SECURITY;


--
-- Name: ticket_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_history_id_seq OWNED BY public.ticket_history.id;


--
-- Name: ticket_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_id_seq OWNED BY public.ticket.id;


--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id integer NOT NULL,
    username character varying NOT NULL,
    email character varying NOT NULL,
    "keycloakId" character varying(36),
    role character varying(20) DEFAULT 'user'::character varying NOT NULL,
    "empresaId" integer,
    "isActive" boolean DEFAULT true NOT NULL,
    "smtpPassword" character varying
);


--
-- Name: user_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.user_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: user_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.user_id_seq OWNED BY public."user".id;


--
-- Name: empresa id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa ALTER COLUMN id SET DEFAULT nextval('public.empresa_id_seq'::regclass);


--
-- Name: notification id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification ALTER COLUMN id SET DEFAULT nextval('public.notification_id_seq'::regclass);


--
-- Name: ticket id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket ALTER COLUMN id SET DEFAULT nextval('public.ticket_id_seq'::regclass);


--
-- Name: ticket_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_history ALTER COLUMN id SET DEFAULT nextval('public.ticket_history_id_seq'::regclass);


--
-- Name: user id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user" ALTER COLUMN id SET DEFAULT nextval('public.user_id_seq'::regclass);


--
-- Data for Name: empresa; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.empresa (id, "razonSocial", telefono, "correoContacto", ruc, logo) VALUES (1, 'Soluciones Tecnológicas Danyris S.A.C.', '014305566', 'contacto@danyris.test', '20601548721', NULL);
INSERT INTO public.empresa (id, "razonSocial", telefono, "correoContacto", ruc, logo) VALUES (2, 'Comercial Andina del Sur S.A.C.', '014301122', 'contacto@andina.test', '20512345678', NULL);
INSERT INTO public.empresa (id, "razonSocial", telefono, "correoContacto", ruc, logo) VALUES (3, 'Clínica Santa Rosa de Lurín S.A.C.', '014307788', 'contacto@clinica-santarosa.test', '20498765432', NULL);
INSERT INTO public.empresa (id, "razonSocial", telefono, "correoContacto", ruc, logo) VALUES (4, 'Inversiones Pachacámac E.I.R.L.', '014309900', 'contacto@pachacamac.test', '20545678901', NULL);


--
-- Data for Name: notification; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (1, 9, 1, 'ticket_assigned', 'El Ticket #1 fue asignado a Diego Paredes.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (2, 9, 2, 'ticket_assigned', 'El Ticket #2 fue asignado a Diego Paredes.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (3, 9, 3, 'ticket_assigned', 'El Ticket #3 fue asignado a Diego Paredes.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (4, 9, 4, 'ticket_assigned', 'El Ticket #4 fue asignado a Diego Paredes.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (5, 11, 4, 'status_changed', 'El Ticket #4 cambió de estado a "resuelto".', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (6, 9, 6, 'ticket_assigned', 'El Ticket #6 fue asignado a Diego Paredes.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (7, 9, 7, 'ticket_assigned', 'El Ticket #7 fue asignado a Diego Paredes.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (8, 9, 8, 'ticket_assigned', 'El Ticket #8 fue asignado a Diego Paredes.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (9, 13, 10, 'ticket_assigned', 'El Ticket #10 fue asignado a Miguel Soto.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (10, 13, 11, 'ticket_assigned', 'El Ticket #11 fue asignado a Miguel Soto.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (11, 13, 12, 'ticket_assigned', 'El Ticket #12 fue asignado a Miguel Soto.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (12, 14, 12, 'status_changed', 'El Ticket #12 cambió de estado a "resuelto".', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (13, 13, 13, 'ticket_assigned', 'El Ticket #13 fue asignado a Miguel Soto.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (14, 13, 15, 'ticket_assigned', 'El Ticket #15 fue asignado a Miguel Soto.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (15, 13, 16, 'ticket_assigned', 'El Ticket #16 fue asignado a Miguel Soto.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (16, 16, 17, 'ticket_assigned', 'El Ticket #17 fue asignado a Sofía Chávez.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (17, 17, 17, 'status_changed', 'El Ticket #17 cambió de estado a "resuelto".', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (18, 16, 18, 'ticket_assigned', 'El Ticket #18 fue asignado a Sofía Chávez.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (19, 16, 20, 'ticket_assigned', 'El Ticket #20 fue asignado a Sofía Chávez.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (20, 3, 21, 'ticket_assigned', 'El Ticket #21 fue asignado a Carlos Quispe.', true, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (21, 4, 22, 'ticket_assigned', 'El Ticket #22 fue asignado a Lucía Mendoza.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (22, 3, 23, 'ticket_assigned', 'El Ticket #23 fue asignado a Carlos Quispe.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (23, 7, 23, 'status_changed', 'El Ticket #23 cambió de estado a "resuelto".', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (24, 4, 25, 'ticket_assigned', 'El Ticket #25 fue asignado a Lucía Mendoza.', false, '2026-11-16 01:28:16.360266+00');
INSERT INTO public.notification (id, userid, ticketid, type, message, "isRead", "createdAt") VALUES (25, 3, 26, 'ticket_assigned', 'El Ticket #26 fue asignado a Carlos Quispe.', true, '2026-11-16 01:28:16.360266+00');


--
-- Data for Name: ticket; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (1, 'La impresora de caja no imprime a doble cara', 'Desde ayer la impresora HP de caja muestra el error 49 al imprimir comprobantes a doble cara.', 'en proceso', 'alta', 'incidencia', 'HARDWARE', '2026-11-13 22:28:16.402+00', '2026-11-14 01:28:16.402+00', '2026-11-14 01:28:16.402+00', 2, 10, 9, NULL, '[]', false, NULL, false, NULL, 'HP-M404-7X2K91', NULL, 4320, '2026-11-13 23:28:16.402+00', '2026-11-15 18:40:16.402+00', '2026-11-16 16:16:16.402+00', '2026-11-16 23:28:16.402+00');
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (2, 'Atasco recurrente de papel en impresora de caja', 'La impresora se atasca cada 20 hojas aproximadamente.', 'completado', 'media', 'incidencia', 'HARDWARE', '2026-10-05 22:28:16.418+00', '2026-10-07 16:28:16.418+00', '2026-10-06 01:28:16.418+00', 2, 10, 9, NULL, '[]', true, '2026-10-07 14:28:16.418+00', false, NULL, 'HP-M404-7X2K91', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (3, 'Impresora HP muestra mensaje de tóner bajo con cartucho nuevo', 'Se cambió el cartucho y sigue indicando tóner bajo.', 'completado', 'bajo', 'incidencia', 'HARDWARE', '2026-10-21 22:28:16.444+00', '2026-10-23 16:28:16.444+00', '2026-10-22 01:28:16.444+00', 2, 11, 9, NULL, '[]', true, '2026-10-23 14:28:16.444+00', false, NULL, 'HP-M404-7X2K91', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (4, 'Laptop de almacén no reconoce el lector de códigos', 'El lector USB funciona en otras PC pero no en la ThinkPad de almacén.', 'resuelto', 'media', 'incidencia', 'HARDWARE', '2026-11-09 22:28:16.461+00', '2026-11-11 00:28:16.461+00', '2026-11-10 01:28:16.461+00', 2, 11, 9, NULL, '[]', false, NULL, false, NULL, 'LEN-E14-PF3A8Z', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (5, 'Solicitud de instalación de sistema de facturación', 'Requerimos instalar el cliente del sistema de facturación electrónica en la PC de caja 2.', 'no iniciado', 'media', 'requerimiento', 'SOFTWARE', '2026-11-14 22:28:16.479+00', '2026-11-14 22:28:16.479+00', NULL, 2, 10, NULL, NULL, '[]', false, NULL, false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (6, 'PC de oficina se reinicia sola', 'La Dell OptiPlex se reinicia varias veces al día sin aviso.', 'asignado', 'alta', 'incidencia', 'HARDWARE', '2026-11-12 22:28:16.483+00', '2026-11-12 23:28:16.483+00', NULL, 2, 11, 9, NULL, '[]', false, NULL, false, NULL, 'DELL-OPT-5JQ2W7', NULL, 2880, '2026-11-12 23:28:16.483+00', '2026-11-14 04:16:16.483+00', '2026-11-14 18:40:16.483+00', '2026-11-14 23:28:16.483+00');
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (7, 'Formulario de contacto de la web no envía correos', 'El formulario de la web corporativa muestra éxito pero no llega el correo.', 'en proceso', 'alta', 'incidencia', 'SOFTWARE', '2026-11-11 22:28:16.493+00', '2026-11-13 04:28:16.493+00', '2026-11-12 01:28:16.493+00', 2, 10, 9, NULL, '[]', false, NULL, true, '2026-11-13 04:28:16.493+00', NULL, 'SRV-2026-001', NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (8, 'Switch de almacén con luces intermitentes', 'Los puertos 3 y 4 del switch parpadean en ámbar y se pierde la conexión.', 'completado', 'muy_alta', 'incidencia', 'REDES', '2026-09-24 22:28:16.505+00', '2026-09-26 16:28:16.505+00', '2026-09-25 01:28:16.505+00', 2, 11, 9, NULL, '[]', true, '2026-09-26 14:28:16.505+00', false, NULL, 'TPL-SG108-2201', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (9, 'Consulta sobre garantía de impresora Epson', '¿La garantía de la Epson cubre el cabezal de impresión?', 'no iniciado', 'muy_bajo', 'consulta', 'OTROS', '2026-11-15 22:28:16.519+00', '2026-11-15 22:28:16.519+00', NULL, 2, 10, NULL, NULL, '[]', false, NULL, false, NULL, 'EPS-L3250-X9K4', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (10, 'Laptop de admisión con pantalla parpadeante', 'La Lenovo V15 de admisión parpadea al abrir el sistema de citas.', 'en proceso', 'alta', 'incidencia', 'HARDWARE', '2026-11-10 22:28:16.522+00', '2026-11-11 01:28:16.522+00', '2026-11-11 01:28:16.522+00', 3, 14, 13, NULL, '[]', false, NULL, false, NULL, 'LEN-V15-R7T2K1', NULL, 10080, '2026-11-10 23:28:16.522+00', '2026-11-15 04:16:16.522+00', '2026-11-17 06:40:16.522+00', '2026-11-17 23:28:16.522+00');
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (11, 'Laptop de admisión no carga la batería', 'El indicador de carga no se enciende con el cargador original.', 'completado', 'media', 'incidencia', 'HARDWARE', '2026-10-13 22:28:16.542+00', '2026-10-15 16:28:16.542+00', '2026-10-14 01:28:16.542+00', 3, 14, 13, NULL, '[]', true, '2026-10-15 14:28:16.542+00', false, NULL, 'LEN-V15-R7T2K1', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (12, 'Sin conexión a internet en consultorios del 2.° piso', 'Desde la mañana los consultorios 201 a 205 no tienen internet.', 'resuelto', 'muy_alta', 'incidencia', 'REDES', '2026-11-14 22:28:16.561+00', '2026-11-16 00:28:16.561+00', '2026-11-15 01:28:16.561+00', 3, 14, 13, NULL, '[]', false, NULL, false, NULL, 'MKT-HAP-AC2-99', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (13, 'Caída intermitente de la red LAN de la sede', 'La red implementada presenta cortes de 1 a 2 minutos varias veces al día.', 'asignado', 'alta', 'incidencia', 'REDES', '2026-11-13 22:28:16.575+00', '2026-11-13 23:28:16.575+00', NULL, 3, 14, 13, NULL, '[]', false, NULL, false, NULL, NULL, 'SRV-2026-002', NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (14, 'Configurar segundo monitor en farmacia', 'Se requiere configurar un monitor adicional para el puesto de farmacia.', 'no iniciado', 'bajo', 'requerimiento', 'HARDWARE', '2026-11-13 22:28:16.583+00', '2026-11-13 22:28:16.583+00', NULL, 3, 12, NULL, NULL, '[]', false, NULL, false, NULL, 'LG-24MP-5512', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (15, 'Impresora Brother no imprime recetas', 'La impresora de recetas no responde aunque está encendida.', 'completado', 'media', 'incidencia', 'HARDWARE', '2026-09-18 22:28:16.587+00', '2026-09-20 16:28:16.587+00', '2026-09-19 01:28:16.587+00', 3, 14, 13, NULL, '[]', true, '2026-09-20 14:28:16.587+00', false, NULL, 'BRO-HL1212-77Q', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (16, 'PC de laboratorio lenta al abrir resultados', 'La HP ProDesk demora más de 2 minutos en abrir los resultados en PDF.', 'en proceso', 'media', 'incidencia', 'SOFTWARE', '2026-11-07 22:28:16.605+00', '2026-11-08 01:28:16.605+00', '2026-11-08 01:28:16.605+00', 3, 14, 13, NULL, '[]', false, NULL, false, NULL, 'HP-PRO400-8Z1M5Q', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (17, 'Servidor de archivos sin acceso desde contabilidad', 'No se puede acceder a la carpeta compartida del servidor Dell.', 'resuelto', 'muy_alta', 'incidencia', 'REDES', '2026-11-12 22:28:16.615+00', '2026-11-14 00:28:16.615+00', '2026-11-13 01:28:16.615+00', 4, 17, 16, NULL, '[]', false, NULL, false, NULL, 'DELL-PE-T150-01', NULL, 480, '2026-11-12 23:28:16.615+00', '2026-11-13 04:16:16.615+00', '2026-11-13 06:40:16.615+00', '2026-11-13 07:28:16.615+00');
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (18, 'Laptop Asus con teclado que no responde', 'Varias teclas de la fila superior no responden.', 'completado', 'media', 'incidencia', 'HARDWARE', '2026-10-26 22:28:16.627+00', '2026-10-28 16:28:16.627+00', '2026-10-27 01:28:16.627+00', 4, 17, 16, NULL, '[]', true, '2026-10-28 14:28:16.627+00', false, NULL, 'ASUS-X515-K2P9', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (19, 'Impresora Canon imprime con rayas', 'Las impresiones salen con rayas horizontales.', 'no iniciado', 'bajo', 'incidencia', 'HARDWARE', '2026-11-14 22:28:16.641+00', '2026-11-14 22:28:16.641+00', NULL, 4, 17, NULL, NULL, '[]', false, NULL, false, NULL, 'CAN-G3110-55A', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (20, 'Actualizar antivirus en equipos de contabilidad', 'Renovar la licencia y actualizar el antivirus en los 3 equipos del área.', 'en proceso', 'media', 'requerimiento', 'MANTENIMIENTO', '2026-11-06 22:28:16.645+00', '2026-11-07 01:28:16.645+00', '2026-11-07 01:28:16.645+00', 4, 17, 16, NULL, '[]', false, NULL, false, NULL, NULL, 'SRV-2026-003', NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (21, 'Instalar Adobe Illustrator en laptop de marketing', 'Se requiere la suite de diseño para la campaña de fin de año.', 'completado', 'media', 'requerimiento', 'SOFTWARE', '2026-10-31 22:28:16.653+00', '2026-11-02 16:28:16.653+00', '2026-11-01 01:28:16.653+00', 1, 5, 3, NULL, '[]', true, '2026-11-02 14:28:16.653+00', false, NULL, 'LEN-T14-DNY001', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (22, 'Impresora de administración atasca papel', 'La HP M428 de administración atasca papel en la bandeja 2.', 'en proceso', 'alta', 'incidencia', 'HARDWARE', '2026-11-13 22:28:16.666+00', '2026-11-14 01:28:16.666+00', '2026-11-14 01:28:16.666+00', 1, 6, 4, NULL, '[]', false, NULL, false, NULL, 'HP-M428-DNY002', NULL, 5760, '2026-11-13 23:28:16.666+00', '2026-11-16 09:04:16.666+00', '2026-11-17 13:52:16.666+00', '2026-11-17 23:28:16.666+00');
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (23, 'Puerto del switch principal sin enlace', 'El puerto 12 del switch Cisco no levanta enlace con el almacén.', 'resuelto', 'alta', 'incidencia', 'REDES', '2026-11-11 22:28:16.677+00', '2026-11-13 00:28:16.677+00', '2026-11-12 01:28:16.677+00', 1, 7, 3, NULL, '[]', false, NULL, false, NULL, 'CISCO-CBS250-DNY3', NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (24, 'Crear usuario para nuevo practicante de logística', 'Crear cuenta de correo y acceso al sistema de inventario.', 'no iniciado', 'bajo', 'requerimiento', 'OTROS', '2026-11-15 22:28:16.688+00', '2026-11-15 22:28:16.688+00', NULL, 1, 7, NULL, NULL, '[]', false, NULL, false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (25, 'Error al exportar reporte de ventas a Excel', 'El sistema muestra error 500 al exportar el reporte mensual.', 'asignado', 'media', 'incidencia', 'SOFTWARE', '2026-11-14 22:28:16.692+00', '2026-11-14 23:28:16.692+00', NULL, 1, 6, 4, NULL, '[]', false, NULL, false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO public.ticket (id, title, description, status, prioridad, tipo, categoria, "createdAt", "updatedAt", "startedAt", "empresaId", "creatorId", "assignedToId", "usuarioSolicitanteId", "archivoNombre", "confirmadoPorUsuario", "fechaConfirmacion", "rechazadoPorUsuario", "fechaRechazo", "activoSerie", "servicioCodigo", "slaTotalMinutos", "slaStartAt", "slaGreenEndAt", "slaYellowEndAt", "deadlineAt") VALUES (26, 'Consulta sobre respaldo de archivos de diseño', '¿Con qué frecuencia se respaldan los archivos de la carpeta de diseño?', 'completado', 'muy_bajo', 'consulta', 'OTROS', '2026-10-16 22:28:16.698+00', '2026-10-18 16:28:16.698+00', '2026-10-17 01:28:16.698+00', 1, 5, 3, NULL, '[]', true, '2026-10-18 14:28:16.698+00', false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);


--
-- Data for Name: ticket_history; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (1, 1, 10, NULL, 'no iniciado', NULL, 'alta', '2026-11-13 22:28:16.402+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (2, 1, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-11-13 23:28:16.402+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (3, 1, 9, 'asignado', 'en proceso', NULL, NULL, '2026-11-14 01:28:16.402+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (4, 2, 10, NULL, 'no iniciado', NULL, 'media', '2026-10-05 22:28:16.418+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (5, 2, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-10-05 23:28:16.418+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (6, 2, 9, 'asignado', 'en proceso', NULL, NULL, '2026-10-06 01:28:16.418+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (7, 2, 9, 'en proceso', 'resuelto', NULL, NULL, '2026-10-07 00:28:16.418+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (8, 2, 10, NULL, NULL, NULL, NULL, '2026-10-07 14:28:16.418+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (9, 2, 9, 'resuelto', 'completado', NULL, NULL, '2026-10-07 16:28:16.418+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (10, 3, 11, NULL, 'no iniciado', NULL, 'bajo', '2026-10-21 22:28:16.444+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (11, 3, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-10-21 23:28:16.444+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (12, 3, 9, 'asignado', 'en proceso', NULL, NULL, '2026-10-22 01:28:16.444+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (13, 3, 9, 'en proceso', 'resuelto', NULL, NULL, '2026-10-23 00:28:16.444+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (14, 3, 11, NULL, NULL, NULL, NULL, '2026-10-23 14:28:16.444+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (15, 3, 9, 'resuelto', 'completado', NULL, NULL, '2026-10-23 16:28:16.444+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (16, 4, 11, NULL, 'no iniciado', NULL, 'media', '2026-11-09 22:28:16.461+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (17, 4, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-11-09 23:28:16.461+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (18, 4, 9, 'asignado', 'en proceso', NULL, NULL, '2026-11-10 01:28:16.461+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (19, 4, 9, 'en proceso', 'resuelto', NULL, NULL, '2026-11-11 00:28:16.461+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (20, 5, 10, NULL, 'no iniciado', NULL, 'media', '2026-11-14 22:28:16.479+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (21, 6, 11, NULL, 'no iniciado', NULL, 'alta', '2026-11-12 22:28:16.483+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (22, 6, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-11-12 23:28:16.483+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (23, 7, 10, NULL, 'no iniciado', NULL, 'alta', '2026-11-11 22:28:16.493+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (24, 7, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-11-11 23:28:16.493+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (25, 7, 9, 'asignado', 'en proceso', NULL, NULL, '2026-11-12 01:28:16.493+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (26, 7, 9, 'en proceso', 'resuelto', NULL, NULL, '2026-11-12 18:28:16.493+00', 'Se corrigió la configuración del servidor de correo.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (27, 7, 10, 'resuelto', 'en proceso', NULL, NULL, '2026-11-13 04:28:16.493+00', 'Resolución rechazada; el ticket se reabre. El problema persiste en algunos formularios.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (28, 8, 11, NULL, 'no iniciado', NULL, 'muy_alta', '2026-09-24 22:28:16.505+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (29, 8, 8, 'no iniciado', 'asignado', NULL, NULL, '2026-09-24 23:28:16.505+00', 'Asignado a Diego Paredes.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (30, 8, 9, 'asignado', 'en proceso', NULL, NULL, '2026-09-25 01:28:16.505+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (31, 8, 9, 'en proceso', 'resuelto', NULL, NULL, '2026-09-26 00:28:16.505+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (32, 8, 11, NULL, NULL, NULL, NULL, '2026-09-26 14:28:16.505+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (33, 8, 9, 'resuelto', 'completado', NULL, NULL, '2026-09-26 16:28:16.505+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (34, 9, 10, NULL, 'no iniciado', NULL, 'muy_bajo', '2026-11-15 22:28:16.519+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (35, 10, 14, NULL, 'no iniciado', NULL, 'alta', '2026-11-10 22:28:16.522+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (36, 10, 12, 'no iniciado', 'asignado', NULL, NULL, '2026-11-10 23:28:16.522+00', 'Asignado a Miguel Soto.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (37, 10, 13, 'asignado', 'en proceso', NULL, NULL, '2026-11-11 01:28:16.522+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (38, 11, 14, NULL, 'no iniciado', NULL, 'media', '2026-10-13 22:28:16.542+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (39, 11, 12, 'no iniciado', 'asignado', NULL, NULL, '2026-10-13 23:28:16.542+00', 'Asignado a Miguel Soto.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (40, 11, 13, 'asignado', 'en proceso', NULL, NULL, '2026-10-14 01:28:16.542+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (41, 11, 13, 'en proceso', 'resuelto', NULL, NULL, '2026-10-15 00:28:16.542+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (42, 11, 14, NULL, NULL, NULL, NULL, '2026-10-15 14:28:16.542+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (43, 11, 13, 'resuelto', 'completado', NULL, NULL, '2026-10-15 16:28:16.542+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (44, 12, 14, NULL, 'no iniciado', NULL, 'muy_alta', '2026-11-14 22:28:16.561+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (45, 12, 12, 'no iniciado', 'asignado', NULL, NULL, '2026-11-14 23:28:16.561+00', 'Asignado a Miguel Soto.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (46, 12, 13, 'asignado', 'en proceso', NULL, NULL, '2026-11-15 01:28:16.561+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (47, 12, 13, 'en proceso', 'resuelto', NULL, NULL, '2026-11-16 00:28:16.561+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (48, 13, 14, NULL, 'no iniciado', NULL, 'alta', '2026-11-13 22:28:16.575+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (49, 13, 12, 'no iniciado', 'asignado', NULL, NULL, '2026-11-13 23:28:16.575+00', 'Asignado a Miguel Soto.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (50, 14, 12, NULL, 'no iniciado', NULL, 'bajo', '2026-11-13 22:28:16.583+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (51, 15, 14, NULL, 'no iniciado', NULL, 'media', '2026-09-18 22:28:16.587+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (52, 15, 12, 'no iniciado', 'asignado', NULL, NULL, '2026-09-18 23:28:16.587+00', 'Asignado a Miguel Soto.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (53, 15, 13, 'asignado', 'en proceso', NULL, NULL, '2026-09-19 01:28:16.587+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (54, 15, 13, 'en proceso', 'resuelto', NULL, NULL, '2026-09-20 00:28:16.587+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (55, 15, 14, NULL, NULL, NULL, NULL, '2026-09-20 14:28:16.587+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (56, 15, 13, 'resuelto', 'completado', NULL, NULL, '2026-09-20 16:28:16.587+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (57, 16, 14, NULL, 'no iniciado', NULL, 'media', '2026-11-07 22:28:16.605+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (58, 16, 12, 'no iniciado', 'asignado', NULL, NULL, '2026-11-07 23:28:16.605+00', 'Asignado a Miguel Soto.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (59, 16, 13, 'asignado', 'en proceso', NULL, NULL, '2026-11-08 01:28:16.605+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (60, 17, 17, NULL, 'no iniciado', NULL, 'muy_alta', '2026-11-12 22:28:16.615+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (61, 17, 15, 'no iniciado', 'asignado', NULL, NULL, '2026-11-12 23:28:16.615+00', 'Asignado a Sofía Chávez.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (62, 17, 16, 'asignado', 'en proceso', NULL, NULL, '2026-11-13 01:28:16.615+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (63, 17, 16, 'en proceso', 'resuelto', NULL, NULL, '2026-11-14 00:28:16.615+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (64, 18, 17, NULL, 'no iniciado', NULL, 'media', '2026-10-26 22:28:16.627+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (65, 18, 15, 'no iniciado', 'asignado', NULL, NULL, '2026-10-26 23:28:16.627+00', 'Asignado a Sofía Chávez.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (66, 18, 16, 'asignado', 'en proceso', NULL, NULL, '2026-10-27 01:28:16.627+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (67, 18, 16, 'en proceso', 'resuelto', NULL, NULL, '2026-10-28 00:28:16.627+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (68, 18, 17, NULL, NULL, NULL, NULL, '2026-10-28 14:28:16.627+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (69, 18, 16, 'resuelto', 'completado', NULL, NULL, '2026-10-28 16:28:16.627+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (70, 19, 17, NULL, 'no iniciado', NULL, 'bajo', '2026-11-14 22:28:16.641+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (71, 20, 17, NULL, 'no iniciado', NULL, 'media', '2026-11-06 22:28:16.645+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (72, 20, 15, 'no iniciado', 'asignado', NULL, NULL, '2026-11-06 23:28:16.645+00', 'Asignado a Sofía Chávez.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (73, 20, 16, 'asignado', 'en proceso', NULL, NULL, '2026-11-07 01:28:16.645+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (74, 21, 5, NULL, 'no iniciado', NULL, 'media', '2026-10-31 22:28:16.653+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (75, 21, 2, 'no iniciado', 'asignado', NULL, NULL, '2026-10-31 23:28:16.653+00', 'Asignado a Carlos Quispe.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (76, 21, 3, 'asignado', 'en proceso', NULL, NULL, '2026-11-01 01:28:16.653+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (77, 21, 3, 'en proceso', 'resuelto', NULL, NULL, '2026-11-02 00:28:16.653+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (78, 21, 5, NULL, NULL, NULL, NULL, '2026-11-02 14:28:16.653+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (79, 21, 3, 'resuelto', 'completado', NULL, NULL, '2026-11-02 16:28:16.653+00', 'Ticket cerrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (80, 22, 6, NULL, 'no iniciado', NULL, 'alta', '2026-11-13 22:28:16.666+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (81, 22, 2, 'no iniciado', 'asignado', NULL, NULL, '2026-11-13 23:28:16.666+00', 'Asignado a Lucía Mendoza.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (82, 22, 4, 'asignado', 'en proceso', NULL, NULL, '2026-11-14 01:28:16.666+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (83, 23, 7, NULL, 'no iniciado', NULL, 'alta', '2026-11-11 22:28:16.677+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (84, 23, 2, 'no iniciado', 'asignado', NULL, NULL, '2026-11-11 23:28:16.677+00', 'Asignado a Carlos Quispe.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (85, 23, 3, 'asignado', 'en proceso', NULL, NULL, '2026-11-12 01:28:16.677+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (86, 23, 3, 'en proceso', 'resuelto', NULL, NULL, '2026-11-13 00:28:16.677+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (87, 24, 7, NULL, 'no iniciado', NULL, 'bajo', '2026-11-15 22:28:16.688+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (88, 25, 6, NULL, 'no iniciado', NULL, 'media', '2026-11-14 22:28:16.692+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (89, 25, 2, 'no iniciado', 'asignado', NULL, NULL, '2026-11-14 23:28:16.692+00', 'Asignado a Lucía Mendoza.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (90, 26, 5, NULL, 'no iniciado', NULL, 'muy_bajo', '2026-10-16 22:28:16.698+00', 'Ticket registrado.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (91, 26, 2, 'no iniciado', 'asignado', NULL, NULL, '2026-10-16 23:28:16.698+00', 'Asignado a Carlos Quispe.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (92, 26, 3, 'asignado', 'en proceso', NULL, NULL, '2026-10-17 01:28:16.698+00', 'Se inició el diagnóstico.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (93, 26, 3, 'en proceso', 'resuelto', NULL, NULL, '2026-10-18 00:28:16.698+00', 'Se aplicó la solución y se verificó con el usuario.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (94, 26, 5, NULL, NULL, NULL, NULL, '2026-10-18 14:28:16.698+00', 'Conformidad registrada. Todo funciona correctamente.', '[]');
INSERT INTO public.ticket_history (id, "ticketId", "actualizadoPorId", "statusAnterior", "statusNuevo", "prioridadAnterior", "prioridadNueva", fecha, mensaje, "adjuntoNombre") VALUES (95, 26, 3, 'resuelto', 'completado', NULL, NULL, '2026-10-18 16:28:16.698+00', 'Ticket cerrado.', '[]');


--
-- Data for Name: user; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (1, 'Super Admin', 'superadmin@danyris.test', 'a475fef3-2981-5103-9c58-eaa3ff2c6ae1', 'super-admi', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (2, 'Valeria Campos', 'supervisora@danyris.test', '42278e01-812b-5c8e-b5d7-8d0fd4199d2c', 'admin', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (3, 'Carlos Quispe', 'soporte1@danyris.test', '03089f4b-a4b6-529c-9240-5ec975f40a19', 'ti', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (4, 'Lucía Mendoza', 'soporte2@danyris.test', '69d83e5b-bf61-5116-97fc-3b677e0cab46', 'ti', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (5, 'Ana Torres', 'marketing@danyris.test', 'd2063e7b-780d-54a7-bd44-e90ec6d58208', 'user', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (6, 'Jorge Ramírez', 'ventas@danyris.test', '4cfa3f05-cc27-5634-807b-0e9dbdf1f29f', 'user', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (7, 'Rosa Huamán', 'logistica@danyris.test', 'bb271bb7-d61e-5635-a135-17278cad686e', 'user', 1, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (8, 'María Salazar', 'admin@andina.test', '2eb4428f-c70f-508b-a4a8-e329cbc0527f', 'admin', 2, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (9, 'Diego Paredes', 'ti@andina.test', '5409176e-a343-5419-a165-4affe83315b8', 'ti', 2, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (10, 'Karen Flores', 'caja@andina.test', '90e91ac2-795e-5910-bb41-e35fbb2d3819', 'user', 2, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (11, 'Luis Vargas', 'almacen@andina.test', 'f89d38c1-cdfe-5878-a7cb-7d616d964032', 'user', 2, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (12, 'Héctor Rojas', 'admin@clinica-santarosa.test', '3b8c1ead-f652-51c9-b443-995067851520', 'admin', 3, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (13, 'Miguel Soto', 'ti@clinica-santarosa.test', '45f6cd1c-50ec-591d-bd8b-c1ea41a9bc92', 'ti', 3, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (14, 'Patricia Gómez', 'recepcion@clinica-santarosa.test', 'fdd92ef1-4f19-574a-8c6f-297dad1d3de8', 'user', 3, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (15, 'Raúl Medina', 'admin@pachacamac.test', 'e5e2771d-114e-54ec-9252-5c2c7d9603e0', 'admin', 4, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (16, 'Sofía Chávez', 'ti@pachacamac.test', 'e84a5291-3310-5c7a-8f99-dc2194d60081', 'ti', 4, true, NULL);
INSERT INTO public."user" (id, username, email, "keycloakId", role, "empresaId", "isActive", "smtpPassword") VALUES (17, 'Elena Ruiz', 'contabilidad@pachacamac.test', '988881a6-d790-5270-b36f-4ccb66744dcb', 'user', 4, true, NULL);


--
-- Name: empresa_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.empresa_id_seq', 4, true);


--
-- Name: notification_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.notification_id_seq', 25, true);


--
-- Name: ticket_history_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ticket_history_id_seq', 95, true);


--
-- Name: ticket_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ticket_id_seq', 26, true);


--
-- Name: user_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.user_id_seq', 17, true);


--
-- Name: ticket_history PK_6d0f4bc32cc3581d6a016bca30a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_history
    ADD CONSTRAINT "PK_6d0f4bc32cc3581d6a016bca30a" PRIMARY KEY (id);


--
-- Name: notification PK_705b6c7cdf9b2c2ff7ac7872cb7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "PK_705b6c7cdf9b2c2ff7ac7872cb7" PRIMARY KEY (id);


--
-- Name: empresa PK_bee78e8f1760ccf9cff402118a6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT "PK_bee78e8f1760ccf9cff402118a6" PRIMARY KEY (id);


--
-- Name: user PK_cace4a159ff9f2512dd42373760; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY (id);


--
-- Name: ticket PK_d9a0835407701eb86f874474b7c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket
    ADD CONSTRAINT "PK_d9a0835407701eb86f874474b7c" PRIMARY KEY (id);


--
-- Name: user UQ_78a916df40e02a9deb1c4b75edb; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "UQ_78a916df40e02a9deb1c4b75edb" UNIQUE (username);


--
-- Name: empresa UQ_dc656dc24f6986afbfe84ebf130; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT "UQ_dc656dc24f6986afbfe84ebf130" UNIQUE (ruc);


--
-- Name: user UQ_e12875dfb3b1d92d7d7c5377e22; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE (email);


--
-- Name: IDX_2bde375c7f9f2ffd77381df611; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_2bde375c7f9f2ffd77381df611" ON public.ticket_history USING btree ("ticketId");


--
-- Name: IDX_37eba91b332b3b17b4717ad8cc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_37eba91b332b3b17b4717ad8cc" ON public.ticket USING btree ("empresaId");


--
-- Name: IDX_89b0129dcb346cd9be42a6bbbf; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_89b0129dcb346cd9be42a6bbbf" ON public.ticket USING btree (status);


--
-- Name: IDX_8f39aebfe95a905bafb494fd74; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_8f39aebfe95a905bafb494fd74" ON public.ticket USING btree ("creatorId");


--
-- Name: IDX_b9a45bd1f674ab08564c5ff327; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_b9a45bd1f674ab08564c5ff327" ON public.notification USING btree (userid);


--
-- Name: IDX_c61de3f105d4df98f8f62c95d7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c61de3f105d4df98f8f62c95d7" ON public."user" USING btree ("empresaId");


--
-- Name: IDX_ecc6672adb0cf9f455016e9453; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ecc6672adb0cf9f455016e9453" ON public.ticket USING btree ("activoSerie");


--
-- Name: IDX_f5c39442c376750b2a52e540da; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_f5c39442c376750b2a52e540da" ON public."user" USING btree ("keycloakId") WHERE ("keycloakId" IS NOT NULL);


--
-- Name: IDX_fc73d71fe3965e8bf6ff9560c1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_fc73d71fe3965e8bf6ff9560c1" ON public.ticket USING btree ("assignedToId");


--
-- Name: ticket FK_0c35ccd898c7ffea6d36338ba34; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket
    ADD CONSTRAINT "FK_0c35ccd898c7ffea6d36338ba34" FOREIGN KEY ("usuarioSolicitanteId") REFERENCES public."user"(id);


--
-- Name: ticket_history FK_131d5d5c27ccc515ec96f820d29; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_history
    ADD CONSTRAINT "FK_131d5d5c27ccc515ec96f820d29" FOREIGN KEY ("actualizadoPorId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: notification FK_179d8b2bd2a2edf46137fc4a141; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "FK_179d8b2bd2a2edf46137fc4a141" FOREIGN KEY (ticketid) REFERENCES public.ticket(id) ON DELETE CASCADE;


--
-- Name: ticket_history FK_2bde375c7f9f2ffd77381df611b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_history
    ADD CONSTRAINT "FK_2bde375c7f9f2ffd77381df611b" FOREIGN KEY ("ticketId") REFERENCES public.ticket(id) ON DELETE CASCADE;


--
-- Name: ticket FK_37eba91b332b3b17b4717ad8ccc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket
    ADD CONSTRAINT "FK_37eba91b332b3b17b4717ad8ccc" FOREIGN KEY ("empresaId") REFERENCES public.empresa(id) ON DELETE CASCADE;


--
-- Name: ticket FK_8f39aebfe95a905bafb494fd74b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket
    ADD CONSTRAINT "FK_8f39aebfe95a905bafb494fd74b" FOREIGN KEY ("creatorId") REFERENCES public."user"(id);


--
-- Name: notification FK_b9a45bd1f674ab08564c5ff327d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "FK_b9a45bd1f674ab08564c5ff327d" FOREIGN KEY (userid) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: user FK_c61de3f105d4df98f8f62c95d77; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "FK_c61de3f105d4df98f8f62c95d77" FOREIGN KEY ("empresaId") REFERENCES public.empresa(id) ON DELETE CASCADE;


--
-- Name: ticket FK_fc73d71fe3965e8bf6ff9560c10; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket
    ADD CONSTRAINT "FK_fc73d71fe3965e8bf6ff9560c10" FOREIGN KEY ("assignedToId") REFERENCES public."user"(id);


--
-- Name: ticket aislamiento_empresa; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aislamiento_empresa ON public.ticket USING (((current_setting('app.contexto'::text, true) = 'sistema'::text) OR ("empresaId" = (NULLIF(current_setting('app.empresa_id'::text, true), ''::text))::integer))) WITH CHECK (((current_setting('app.contexto'::text, true) = 'sistema'::text) OR ("empresaId" = (NULLIF(current_setting('app.empresa_id'::text, true), ''::text))::integer)));


--
-- Name: ticket_history aislamiento_empresa; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aislamiento_empresa ON public.ticket_history USING (((current_setting('app.contexto'::text, true) = 'sistema'::text) OR (EXISTS ( SELECT 1
   FROM public.ticket t
  WHERE (t.id = ticket_history."ticketId"))))) WITH CHECK (((current_setting('app.contexto'::text, true) = 'sistema'::text) OR (EXISTS ( SELECT 1
   FROM public.ticket t
  WHERE (t.id = ticket_history."ticketId")))));


--
-- Name: ticket; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ticket ENABLE ROW LEVEL SECURITY;

--
-- Name: ticket_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ticket_history ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


RESET ROLE;
