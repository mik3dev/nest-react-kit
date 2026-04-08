#!/usr/bin/env bash
# dev-setup.sh — prepara el entorno local de desarrollo
#
# Uso:
#   ./scripts/dev-setup.sh
#
# Qué hace (idempotente — podés correrlo varias veces sin romper nada):
#   1. Crea .env a partir de .env.example si no existe
#   2. Reescribe DATABASE_URL a una ruta absoluta (evita ambigüedades entre
#      Prisma y NestJS)
#   3. Aplica el schema de Prisma a la DB SQLite
#   4. Imprime instrucciones para arrancar los servidores

set -euo pipefail

# Resolver el directorio raíz del repo (donde vive este script)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

# Colores bonitos para el output (ANSI-C quoting → el escape se expande
# una sola vez y se puede usar tanto con printf como dentro de heredocs).
readonly GREEN=$'\033[0;32m'
readonly BLUE=$'\033[0;34m'
readonly YELLOW=$'\033[1;33m'
readonly RED=$'\033[0;31m'
readonly NC=$'\033[0m'

info() { printf "${BLUE}▶${NC} %s\n" "$*"; }
ok()   { printf "${GREEN}✓${NC} %s\n" "$*"; }
warn() { printf "${YELLOW}!${NC} %s\n" "$*"; }
err()  { printf "${RED}✗${NC} %s\n" "$*" >&2; }

# -----------------------------------------------------------------------------
# 1. Chequeo rápido de dependencias
# -----------------------------------------------------------------------------
info "Verificando dependencias del sistema"

if ! command -v node >/dev/null 2>&1; then
  err "Node no está instalado. Necesitas Node 20+."
  exit 1
fi

NODE_VERSION="$(node -v | sed 's/^v//;s/\..*//')"
if [ "$NODE_VERSION" -lt 20 ]; then
  err "Node $NODE_VERSION detectado. Necesitas Node 20+."
  exit 1
fi
ok "Node $(node -v)"

if ! command -v pnpm >/dev/null 2>&1; then
  err "pnpm no está instalado. Instalalo con: npm install -g pnpm"
  exit 1
fi
ok "pnpm $(pnpm -v)"

# -----------------------------------------------------------------------------
# 2. Asegurar .env
# -----------------------------------------------------------------------------
info "Verificando .env"

if [ ! -f ".env" ]; then
  if [ ! -f ".env.example" ]; then
    err "No existe .env ni .env.example. No puedo continuar."
    exit 1
  fi
  cp .env.example .env
  ok "Creado .env a partir de .env.example"
else
  ok ".env ya existe"
fi

# -----------------------------------------------------------------------------
# 3. Normalizar DATABASE_URL a ruta absoluta
# -----------------------------------------------------------------------------
info "Normalizando DATABASE_URL a ruta absoluta"

DB_PATH="$REPO_ROOT/dev.db"
DB_URL="file:$DB_PATH"

# macOS y Linux difieren en la sintaxis de sed -i; usamos el flag -i.bak
# como mínimo común denominador y borramos el backup después.
if grep -q '^DATABASE_URL=' .env; then
  sed -i.bak "s|^DATABASE_URL=.*|DATABASE_URL=$DB_URL|" .env
  rm -f .env.bak
  ok "DATABASE_URL=$DB_URL"
else
  echo "DATABASE_URL=$DB_URL" >> .env
  ok "DATABASE_URL agregado al .env"
fi

# -----------------------------------------------------------------------------
# 4. Instalar dependencias del monorepo si hace falta
# -----------------------------------------------------------------------------
if [ ! -d "node_modules" ] || [ ! -d "packages/db-prisma/node_modules" ]; then
  info "Instalando dependencias (pnpm install)"
  pnpm install
  ok "Dependencias instaladas"
else
  ok "Dependencias ya instaladas (saltando pnpm install)"
fi

# -----------------------------------------------------------------------------
# 5. Aplicar el schema de Prisma a SQLite
# -----------------------------------------------------------------------------
info "Aplicando schema Prisma a $DB_PATH"

DATABASE_URL="$DB_URL" \
  pnpm --filter @repo/db-prisma exec prisma db push \
  --schema=./prisma/schema.prisma \
  --skip-generate \
  --accept-data-loss \
  >/dev/null
ok "Schema aplicado (tablas: User, Organization, Membership, Session, ApiKey, VerificationToken)"

# -----------------------------------------------------------------------------
# 6. Instrucciones finales
# -----------------------------------------------------------------------------
cat <<EOF

${GREEN}Listo.${NC} Tu entorno local está preparado.

${BLUE}Siguientes pasos${NC}

  1) Terminal 1 — Backend (NestJS):
     ${YELLOW}pnpm --filter @repo/api dev${NC}
     → http://localhost:3000/health

  2) Terminal 2 — Frontend (React + Vite):
     ${YELLOW}pnpm --filter @repo/web dev${NC}
     → http://localhost:5173

  3) Abrí http://localhost:5173 en el navegador.

${BLUE}Flujo de prueba sugerido${NC}

  • Ir a /register y crear una cuenta
  • El email de verificación sale por la terminal del backend
    (EMAIL_DRIVER=console)
  • Copiar el enlace del email y pegarlo en el navegador para verificar
  • Volver a /login y entrar

${BLUE}Comandos útiles${NC}

  pnpm lint              # type-check todo el monorepo
  pnpm test              # correr todos los tests
  pnpm build             # build de producción
  rm $DB_PATH && ./scripts/dev-setup.sh   # reset completo de la DB

EOF
