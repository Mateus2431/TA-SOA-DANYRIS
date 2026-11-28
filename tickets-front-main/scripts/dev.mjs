// npm run dev: Next.js en modo desarrollo confiando en la CA del laboratorio (Keycloak y el gateway usan HTTPS).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ca = resolve(import.meta.dirname, '..', '..', 'apis', 'secretos', 'pki', 'ca.crt');
const env = { ...process.env };
if (!env.NODE_EXTRA_CA_CERTS && existsSync(ca)) env.NODE_EXTRA_CA_CERTS = ca;
const next = spawn(process.execPath, [resolve(import.meta.dirname, '..', 'node_modules', 'next', 'dist', 'bin', 'next'), 'dev', '-p', '4000'], { stdio: 'inherit', env });
next.on('exit', (c) => process.exit(c ?? 0));
