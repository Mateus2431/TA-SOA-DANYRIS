# Sistema de Tickets Danyris — Solución orientada a servicios con grafo de conocimiento

Prototipo del Trabajo Aplicativo de **Arquitectura de Servicios** y de **Seguridad de la Información** (UNTELS 2026-II).

Incluye:
- un API Gateway;
- tres servicios REST: Tickets, Clientes y Activos, y el **Servicio Semántico** (RDF / SPARQL);
- **Keycloak** como proveedor de identidad;
- un almacén RDF **Apache Jena Fuseki**;
- respaldos automáticos cifrados;
- antivirus de adjuntos (**ClamAV**) y monitoreo de seguridad con **Wazuh** (SIEM);
- el consumidor web.

Todo corre en una PC con Windows, macOS o Linux con **datos ficticios de prueba**, y todo el tráfico va por **HTTPS**.

```
Arq de Servicios/
├─ apis/
│  ├─ gateway/                    API Gateway (NestJS, HTTPS 3443): tokens, límite de solicitudes, enrutamiento, /docs
│  ├─ tickets-service/            Servicio de Tickets (NestJS, 3001) + tickets_db (Row Level Security)
│  ├─ clientes-activos-service/   Servicio de Clientes y Activos (NestJS, 3002) + activos_db
│  ├─ semantic-service/           Servicio Semántico (NestJS, 3003): ontología, grafo RDF y consultas SPARQL
│  ├─ fuseki/                     Imagen de Apache Jena Fuseki 6.2.0 (almacén RDF)
│  ├─ keycloak/                   Realm "danyris" (roles, clientes, TOTP, WebAuthn, políticas) e importación
│  ├─ keycloak-proxy/             Entrada pública de Keycloak (8443): inicio de sesión sí, administración no
│  ├─ monitoreo/                  Wazuh: reglas y decodificadores propios, configuración del manager e indexador
│  ├─ respaldos/                  Respaldos automáticos cifrados, firmados y con prueba de restauración
│  ├─ seguridad/pki/              Generación de la CA y los certificados del laboratorio con OpenSSL
│  ├─ contracts/                  Contratos OpenAPI 3.1 de los tres servicios
│  ├─ bases-de-datos/             tickets_db.sql, activos_db.sql y scripts de inicialización (cuentas, solo TLS)
│  ├─ tests/                      Colección Postman y material de prueba
│  ├─ scripts/                    preparar, pruebas, Nmap, Wireshark, Trivy, simulación de ataques, alertas de Wazuh…
│  └─ docker-compose.yml          Entorno completo en un solo comando
├─ tickets-front-main/            Consumidor web (Next.js con patrón BFF, HTTPS 4443)
└─ otras/                         Diagramas (arquitectura, MER, URI, ontología…), evidencias de pruebas y datos de ejemplo
```

**La opción A (Docker) es la recomendada.** Levanta todo con un comando y siempre arranca con los datos de prueba.

---

## Opción A — Con Docker Desktop (recomendada)

### 1. Requisitos (una sola vez)

1. **Docker Desktop**: <https://www.docker.com/products/docker-desktop/>. En Windows deje marcada **“Use WSL 2”**; si lo pide, reinicie el equipo.
2. **Node.js 22 LTS**: <https://nodejs.org/>. Se usa para generar los certificados, obtener códigos TOTP y ejecutar las pruebas.
3. Abra Docker Desktop y espere a que diga **“Engine running”**.
4. La primera vez necesita internet: se descargan las imágenes de Node.js, PostgreSQL, Keycloak, ClamAV y Java, y la distribución de Fuseki.
5. **Memoria:** el sistema usa unos 5 GB de RAM (ClamAV necesita ~2 GB). Con el monitoreo (Wazuh) se necesitan unos 9 GB: en Windows cree `C:\Users\SU_USUARIO\.wslconfig` con `[wsl2]` y `memory=12GB`, y reinicie Docker Desktop.
6. **Herramientas de verificación (capítulo 8):** [Nmap](https://nmap.org/download) y [Wireshark](https://www.wireshark.org/download.html) (instale **Npcap** con la opción *Support loopback traffic*). Trivy no se instala: corre en un contenedor.

### 2. Preparar certificados y secretos (una sola vez)

```powershell
cd "C:\Users\SU_USUARIO\Documents\Proyectos Personales\Arq de Servicios\apis"
npm install
npm run preparar
```

`npm run preparar` genera con **OpenSSL** la PKI y los secretos del laboratorio en `apis\secretos\`. Usa el OpenSSL de su equipo (Linux, macOS o Git Bash) y, si no lo tiene, uno dentro de Docker. Esa carpeta nunca se sube al repositorio y se monta en los contenedores como **secretos de Docker**.

Genera:
- **CA raíz** (ECDSA P-384);
- **certificados TLS** de cada servicio y base (ECDSA P-256, 1 año);
- **certificados de firma** de constancias y respaldos (ECDSA P-384);
- **contraseñas y claves aleatorias**: bases de datos, clientes de Keycloak, cookies de sesión y las dos partes de la clave de respaldos;
- **certificados y credenciales del monitoreo** (Wazuh): RSA 3072 de la misma CA y contraseñas aleatorias en `secretos\wazuh\`.

**Para que el navegador confíe en `https://localhost`**, importe `apis\secretos\pki\ca.crt`:
- **Windows:** doble clic → *Instalar certificado* → *Usuario actual* → *Colocar todos los certificados en el siguiente almacén* → **Entidades de certificación raíz de confianza**.
- **Firefox:** *Ajustes* → *Privacidad y seguridad* → *Certificados* → *Importar*.

### 3. Levantar todo

```powershell
docker compose up --build
```

- La primera vez tarda entre **10 y 15 minutos**; las siguientes, alrededor de un minuto.
- Está listo cuando el contenedor `frontend` muestra `Consumidor web en https://localhost:4443`.
- Las bases se crean y se llenan solas con `bases-de-datos/*.sql`, y Keycloak importa el realm `danyris` con todas las cuentas de prueba.
- **Monitoreo (opcional):** `docker compose --profile monitoreo up -d` agrega Wazuh (manager, indexador y dashboard). La primera vez tarda unos 5 minutos.

### 4. Abrir

| Qué | Dirección |
|---|---|
| Sistema web | <https://localhost:4443> |
| Documentación OpenAPI / Swagger UI (tres contratos) | <https://localhost:3443/docs> |
| Salud de todos los servicios | <https://localhost:3443/health> |
| Consola de administración de Keycloak (solo desde este equipo) | <https://localhost:8444/admin> — usuario `admin`, contraseña en `apis\secretos\claves\keycloak-admin.txt` |
| Wazuh (perfil `monitoreo`, solo desde este equipo) | <https://localhost:5601> — usuario `admin`, contraseña `INDEXER_PASSWORD` de `apis\secretos\wazuh\wazuh.env` |

El puerto público de Keycloak (<https://localhost:8443>) solo atiende el inicio de sesión: `/admin` y el realm `master` responden **403**.

**Iniciar sesión**
1. Pulse **Ingresar con la cuenta DANYRIS**: el inicio de sesión lo hace **Keycloak**.
2. Use un [usuario de prueba](#usuarios-de-prueba) con la contraseña **`Lurin-Soporte-2026`**.
3. Ingrese el **código TOTP** de 6 dígitos. Para obtenerlo, desde `apis`:

   ```powershell
   npm run totp -- caja@andina.test
   ```

   El comando muestra el código actual y también el secreto, para registrarlo en Google o Microsoft Authenticator.

**Cuentas administrativas (`admin` y `super-admi`):** además del TOTP, registran **Windows Hello o una llave de seguridad** la primera vez (WebAuthn). Si su equipo no lo tiene, cree `apis\.env` con la línea siguiente **antes** de la primera ejecución (o después de `docker compose down -v`):

```
DANYRIS_FLUJO_NAVEGADOR=navegador-danyris-solo-totp
```

### 5. Detener y reiniciar los datos

```powershell
docker compose down          # detiene (conserva los cambios hechos en la demo)
docker compose up            # vuelve a levantar
docker compose down -v       # borra bases, grafo y respaldos; la próxima vez vuelve a los datos de prueba
```

---

## Opción B — Sin Docker para los servicios (desarrollo)

Para modificar el código con recarga automática. **Keycloak sigue corriendo en Docker.**

1. Requisitos: **Node.js 22 LTS** y **PostgreSQL 16** instalados. Anote la contraseña del usuario `postgres`.
2. Desde `apis`:

   ```powershell
   npm run install:all
   npm run preparar
   npm run configurar -- --db-password=TU_CLAVE     # crea los .env de cada servicio y del frontend
   npm run bd:cargar                                 # crea tickets_db y activos_db con los datos de prueba
   docker compose up -d keycloak keycloak-publico    # solo Keycloak (su base y su entrada pública)
   npm run start:local
   ```

   `npm run start:local` levanta tickets, activos, el servicio semántico, un almacén SPARQL local en memoria y el gateway.

3. En otra terminal:

   ```powershell
   cd ..\tickets-front-main
   npm install
   npm run dev
   ```

   Luego abra <http://localhost:4000>.

En este modo los servicios usan HTTP entre sí. Para activar HTTPS y TLS hacia PostgreSQL, descomente `TLS_CERT_FILE`, `TLS_KEY_FILE`, `DB_SSL` y `DB_SSL_CA_FILE` en cada `.env`.

---

## Usuarios de prueba

Todos los datos son **ficticios**: empresas, RUC, personas y correos inventados.
- Contraseña de todas las cuentas: **`Lurin-Soporte-2026`**.
- Código TOTP: `npm run totp -- <correo>`.
- Las cuentas que **crea un administrador** reciben una contraseña temporal. En su primer ingreso definen la suya (de 12 a 64 caracteres) y configuran su propio TOTP.

| Empresa (RUC) | Usuario | Correo | Rol |
|---|---|---|---|
| Soluciones Tecnológicas Danyris S.A.C. (20601548721) | Super Admin | `superadmin@danyris.test` | super-admi |
| | Valeria Campos | `supervisora@danyris.test` | admin |
| | Carlos Quispe | `soporte1@danyris.test` | ti |
| | Lucía Mendoza | `soporte2@danyris.test` | ti |
| | Ana Torres | `marketing@danyris.test` | user |
| | Jorge Ramírez | `ventas@danyris.test` | user |
| | Rosa Huamán | `logistica@danyris.test` | user |
| Comercial Andina del Sur S.A.C. (20512345678) | María Salazar | `admin@andina.test` | admin |
| | Diego Paredes | `ti@andina.test` | ti |
| | Karen Flores | `caja@andina.test` | user |
| | Luis Vargas | `almacen@andina.test` | user |
| Clínica Santa Rosa de Lurín S.A.C. (20498765432) | Héctor Rojas | `admin@clinica-santarosa.test` | admin |
| | Miguel Soto | `ti@clinica-santarosa.test` | ti |
| | Patricia Gómez | `recepcion@clinica-santarosa.test` | user |
| Inversiones Pachacámac E.I.R.L. (20545678901) | Raúl Medina | `admin@pachacamac.test` | admin |
| | Sofía Chávez | `ti@pachacamac.test` | ti |
| | Elena Ruiz | `contabilidad@pachacamac.test` | user |

**Bases de prueba** (`apis/bases-de-datos/`):
- `tickets_db.sql`: 4 empresas, 17 usuarios, 26 tickets en todos los estados, 95 registros de historial y 25 notificaciones.
- `activos_db.sql`: 5 clientes, 3 proveedores, 17 equipos, 4 servicios y 20 garantías (vigentes, vencidas y por vencer).

El **RUC** es el identificador común entre servicios.

### Recorrido sugerido para la demostración

1. **`caja@andina.test`** → *Nuevo Ticket*: registre una incidencia sobre el equipo `HP-M404-7X2K91` y adjunte un PDF. El adjunto queda con su SHA-256/SHA-512.
2. **`admin@andina.test`** → abra el ticket: verá el equipo y su garantía, consultada al otro servicio. Asígnelo a *Diego Paredes* y defina el SLA.
3. **`ti@andina.test`** → cambie el estado a *en proceso* y luego a *resuelto*.
4. **`caja@andina.test`** → **Conforme: cerrar ticket**. El ticket queda *completado*; descargue la **constancia firmada digitalmente**.
5. **`admin@andina.test`** → **Grafo de conocimiento** → *Sincronizar grafo*. Luego:
   - busque «reclamo» o «avería»: aparecen las incidencias por equivalencia semántica;
   - revise las *incidencias reclamables al proveedor*;
   - pruebe la consola SPARQL.

   En el ticket aparece el panel *Contexto del grafo de conocimiento*.
6. **`admin@clinica-santarosa.test`** → abra el mismo ticket por URL: responde *no encontrado* (aislamiento multiempresa). Su grafo tampoco incluye los datos de Andina.
7. **`superadmin@danyris.test`** → *Cargas por lotes*: suba `otras/datos-demo/activos-ferreteria.csv`.
8. <https://localhost:3443/docs> → *Authorize* (Keycloak con PKCE) y pruebe los endpoints.

---

## Seguridad implementada

| Control | Implementación |
|---|---|
| Identidad | Keycloak 26.8.2: OIDC con PKCE, tokens RS256 de 5 minutos con refresh rotado, TOTP obligatorio, WebAuthn para cuentas privilegiadas, contraseñas de 12 a 64 caracteres con lista de prohibidas y bloqueo por fuerza bruta. |
| Sesión web | Patrón BFF: los tokens viven en cookies HttpOnly, Secure, SameSite=Strict, cifradas con AES-256-GCM. Protección CSRF. |
| Transporte | TLS 1.3, o 1.2 solo con suites AEAD + ECDHE, en todos los saltos (incluido PostgreSQL con `verify-full`). HTTP → HTTPS con 308 y HSTS. Certificados ECDSA de la CA del laboratorio. |
| Datos | Row Level Security por empresa en PostgreSQL. Grafo RDF separado por empresa. SHA-256 y SHA-512 de cada adjunto, verificados al descargar. |
| Firmas digitales | Constancias de conformidad y manifiestos de respaldo firmados con ECDSA P-384 / SHA-384, verificables con OpenSSL. Claves del realm RSA 3072, HMAC-SHA-512 y AES-256. |
| Exposición de servicios | Solo se publican puertos HTTPS (4443, 3443, 8443). La entrada pública de Keycloak bloquea `/admin` y el realm `master`; la consola, las bases y Wazuh escuchan solo en `127.0.0.1`. Fuseki y clamd están en redes internas aisladas. |
| Antimalware | Cada adjunto se analiza con **ClamAV** (clamd 1.4, protocolo INSTREAM) además de verificar su firma de tipo. Si contiene malware se rechaza (422) y se registra; si el antivirus no responde, la carga se rechaza (503). |
| Auditoría | El historial de tickets es **inmutable** en PostgreSQL: un disparador rechaza `UPDATE`, `DELETE` y `TRUNCATE` incluso al superusuario, y el intento queda en el registro de la base. |
| Monitoreo | **Wazuh 4.14.10** lee los registros del gateway, del servicio de tickets, de Keycloak, de su entrada pública y de PostgreSQL. 28 reglas propias (5 base sin alerta y 23 de detección) (`apis/monitoreo/wazuh/danyris_rules.xml`) alertan fuerza bruta, tokens robados, escalamiento, ráfagas, malware, adjuntos alterados, manipulación de la auditoría y acceso a la consola de Keycloak. |
| Respaldos | Cada hora: `pg_dump` de tickets, activos y Keycloak, más los adjuntos. Cifrado AES-256-GCM con clave PBKDF2-HMAC-SHA-512 (210 000 iteraciones) dividida entre dos custodios. Manifiesto firmado, retención y segunda copia. |
| Secretos | Ningún secreto en el repositorio ni en variables de entorno: secretos de Docker (`*_FILE`). Escáner de secretos y configuración de Gitleaks. |
| Vulnerabilidades | Versiones corregidas: Next.js 15.5.29, React 19.1.10, Fuseki 6.2.0 y nodemailer 10.2.0. `xlsx` retirado. `npm run auditar` sin vulnerabilidades altas ni críticas; `npm run trivy` analiza las imágenes de Docker. |

---

## Pruebas

Desde la carpeta `apis`.

| Comando | Qué hace | Requisito |
|---|---|---|
| `npm run test:all` | Pruebas unitarias: máquina de estados, cifrado de respaldos, retención, mapeo RDF e interruptor de circuito. | — |
| `npm run test:e2e` | Pruebas funcionales de tickets, activos, gateway y servicio semántico; cada respuesta se valida contra su contrato OpenAPI. | Un PostgreSQL accesible (ver nota) |
| `npm run lint:contracts` | Valida los tres contratos OpenAPI 3.1. | — |
| `npm run test:postman` | Recorre la API por el gateway con tokens reales de Keycloak (autenticación, aislamiento, ciclo de vida, cargas, grafo de conocimiento). Genera `tests/postman/reporte-newman.html`. | Sistema levantado |
| `npm run test:keycloak` | KC-01 a KC-06: fuerza bruta, TOTP, política de contraseñas, revocación, WebAuthn y aislamiento. Genera `otras/evidencias/pruebas-keycloak.md`. | Sistema levantado |
| `npm run test:seguridad` | PS-01 a PS-17: TLS, certificados, HSTS, PostgreSQL solo con TLS, Keycloak, tokens falsificados, respaldo cifrado, firma y huellas, alteración, restauración, adjuntos, constancia firmada, secretos, dependencias, consola de Keycloak bloqueada, archivo EICAR e historial inmutable. Genera `otras/evidencias/pruebas-seguridad.md`. | Sistema levantado con Docker |
| `npm run nmap` | Escanea los 65 535 puertos TCP desde el equipo y desde su IP de red, identifica servicios y suites TLS, y evalúa la exposición contra la política. Para el *antes/después*: levante con `docker compose -f docker-compose.yml -f monitoreo/compose.sin-bastionado.yml up -d` y ejecute `npm run nmap -- --etiqueta antes`; luego `docker compose up -d` y `npm run nmap -- --etiqueta despues`. Genera `otras/evidencias/nmap/`. | Nmap |
| `npm run wireshark` | Captura con tshark el inicio de sesión y el uso de la API, verifica TLS 1.3/1.2 y que no haya credenciales en claro, y descifra la captura con las claves de sesión del cliente. `-- --interno` captura además el tráfico interno (PostgreSQL, Keycloak, activos, clamd); `-- --guardar-claves` deja el archivo de claves para Wireshark. Genera `otras/evidencias/wireshark/`. | Wireshark (tshark + Npcap) |
| `npm run trivy` | Analiza con Trivy 0.69.3 las imágenes de Docker (vulnerabilidades altas y críticas con corrección). `-- --todas` incluye Wazuh. Genera `otras/evidencias/trivy/`. | Docker |
| `npm run wazuh:simular` y `npm run wazuh:alertas` | Genera los eventos de la Tabla 43 (fuerza bruta, tokens falsos, escalamiento, consola de Keycloak, EICAR, historial, ráfaga) y, un minuto después, consulta las alertas en Wazuh y las analiza. Genera `otras/evidencias/wazuh/`. | Perfil `monitoreo` |
| `npm run evidencias` | Ejecuta todo lo anterior en orden (omite lo que no tenga instalado) y la auditoría. Deja los informes en `otras/evidencias/`. | Sistema levantado con Docker |
| `npm run respaldos:ahora` · `respaldos:verificar` · `respaldos:probar` | Respaldo inmediato, verificación de firma y huellas, y restauración en bases aisladas con acta. | Sistema levantado con Docker |
| `npm run formato:verificar` · `npm run formato` | Comprueba (o aplica) el formato Prettier del código de los cuatro servicios. | — |
| `npm run secretos:escanear` · `npm run auditar` | Búsqueda de secretos expuestos y `npm audit` de todos los componentes. | — |

**Notas**
- `test:e2e` usa sus propias bases (`tickets_test`, `activos_test`) en `localhost:5432` con `postgres`/`postgres`. No necesita Keycloak (usa un emisor de prueba) ni Fuseki (usa el almacén SPARQL local). Para otros datos: `$env:DB_PASSWORD="TU_CLAVE"; npm run test:e2e`.
- `test:postman`, `test:keycloak` y `test:seguridad` leen la contraseña del administrador de Keycloak y la CA desde `apis\secretos\`.
- `test:postman` crea tickets. Para volver a los datos originales use `docker compose down -v`.

---

## Puertos

| Puerto | Componente |
|---|---|
| 4443 | Sistema web (Next.js, HTTPS) |
| 3443 | API Gateway: **única entrada a la API** (`/api/v1`, `/docs`, `/health`) |
| 8443 | Keycloak público: solo inicio de sesión (HTTPS) |
| 127.0.0.1:8444 | Consola y API de administración de Keycloak (solo desde este equipo) |
| 127.0.0.1:5433 / 5434 | PostgreSQL de tickets / activos (solo desde este equipo y solo con TLS) |
| 127.0.0.1:5601 / 9200 | Wazuh dashboard / indexador (perfil `monitoreo`) |
| — | Servicios de dominio, Fuseki, clamd, respaldos y el manager de Wazuh: solo en redes internas de Docker |

---

## Solución de problemas

| Problema | Solución |
|---|---|
| `docker` no se reconoce, o *“error during connect”* | Abra Docker Desktop y espere a que diga *Engine running*. |
| *“secret … file … not found”* al levantar | Falta `npm run preparar` en la carpeta `apis`. |
| El navegador dice *“La conexión no es privada”* | Importe `apis\secretos\pki\ca.crt` como entidad raíz de confianza (paso 2) y reinicie el navegador. |
| *“port is already allocated”* | Otro programa usa 4443, 3443, 8443 u 8444. Ciérrelo o búsquelo con `netstat -ano \| findstr :3443`. Para PostgreSQL cree `apis\.env` con `DB_TICKETS_PORT=5535` y `DB_ACTIVOS_PORT=5536`. |
| Keycloak rechaza el código TOTP | Ese código ya se usó (cada uno sirve una sola vez) o el reloj del equipo está desfasado. Espere al siguiente código de 30 s. |
| La cuenta admin pide una llave de seguridad que no tengo | Use `DANYRIS_FLUJO_NAVEGADOR=navegador-danyris-solo-totp` en `apis\.env` y `docker compose down -v`. |
| *Grafo de conocimiento* dice que no se ha generado | Un `admin` debe pulsar *Sincronizar grafo* (el grafo de cada empresa se construye a demanda). |
| El build del frontend falla con *“Failed to fetch Geist from Google Fonts”* | Necesita internet para la fuente. Conéctese y repita `docker compose up --build`. |
| Después de unos minutos pide iniciar sesión | El token dura 5 minutos y se renueva solo; tras 30 minutos sin actividad la sesión vence (política de seguridad). |
| Al adjuntar dice *“El análisis antimalware no está disponible”* (503) | ClamAV todavía está cargando sus firmas (1-2 minutos tras levantar) o le falta memoria. Revise `docker compose logs clamav`. |
| `wazuh.indexer` se reinicia con *“max virtual memory areas vm.max_map_count is too low”* | En PowerShell: `wsl -d docker-desktop sysctl -w vm.max_map_count=262144` y vuelva a levantar el perfil `monitoreo`. |
| `npm run wireshark` no encuentra la interfaz de loopback | Reinstale Npcap con *Support loopback traffic* o indique la interfaz: `npm run wireshark -- --interfaz 5` (número de `tshark -D`). |
| Quiero ver los datos en la base | pgAdmin o DBeaver a `localhost:5433` (tickets) o `5434` (activos), usuario `postgres`. La contraseña está en `apis\secretos\claves\postgres-tickets.txt` (o `postgres-activos.txt`). Active SSL en modo *require*. |
