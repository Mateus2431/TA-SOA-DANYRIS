#!/usr/bin/env node
/**
 * npm run start:local — inicia los servicios (y un almacén SPARQL local en memoria) sin Docker (modo desarrollo), confiando en la CA del
 * laboratorio (Keycloak responde por HTTPS en https://localhost:8443).
 */
const { spawn } = require('child_process');
const { CA } = require('./lib/ca');
const { existsSync } = require('fs');
const path = require('path');

const env = { ...process.env };
if (!env.NODE_EXTRA_CA_CERTS && existsSync(CA)) env.NODE_EXTRA_CA_CERTS = CA;
const bin = path.join(__dirname, '..', 'node_modules', 'concurrently', 'dist', 'bin', 'concurrently.js');
const p = spawn(
  process.execPath,
  [bin, '-n', 'tickets,activos,semantica,sparql,gateway', '-c', 'blue,green,cyan,gray,magenta',
    'npm --prefix tickets-service run start:dev', 'npm --prefix clientes-activos-service run start:dev',
    'npm --prefix semantic-service run start:dev', 'npm --prefix semantic-service run sparql:local', 'npm --prefix gateway run start:dev'],
  { stdio: 'inherit', env, cwd: path.join(__dirname, '..') },
);
p.on('exit', (c) => process.exit(c ?? 0));
