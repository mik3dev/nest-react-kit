#!/usr/bin/env bash
# init-project.sh — Inicializa un proyecto nuevo a partir del boilerplate nest-react-kit
#
# Uso:
#   npx degit mik3dev/nest-react-kit mi-proyecto
#   cd mi-proyecto
#   ./scripts/init-project.sh mi-proyecto @miapp
#
# Argumentos:
#   $1 — Nombre del proyecto (ej: binance-b2b, my-saas)
#   $2 — Scope de los paquetes (ej: @b2b, @saas). Reemplaza @repo en imports y package.json.
#
# Qué hace:
#   1. Renombra "nest-react-kit" → nombre del proyecto en package.json, README, CLAUDE.md, .env.example, HTML
#   2. Renombra "@repo/" → scope elegido en todos los package.json, tsconfig, imports (.ts, .tsx)
#   3. Elimina docs/superpowers/ (planes y specs del boilerplate — no del proyecto nuevo)
#   4. Limpia archivos temporales (dev.db, tmp/, test-results/)
#   5. Genera .env desde .env.example
#   6. Corre pnpm install + prisma generate + prisma db push
#   7. Inicializa git con un commit inicial
#   8. Imprime instrucciones para arrancar

set -euo pipefail

# ── Colores ───────────────────────────────────────────────────────────
RED=$'\033[0;31m'
GREEN=$'\033[0;32m'
CYAN=$'\033[0;36m'
BOLD=$'\033[1m'
RESET=$'\033[0m'

info()  { echo "${CYAN}▸${RESET} $1"; }
ok()    { echo "${GREEN}✔${RESET} $1"; }
error() { echo "${RED}✖${RESET} $1" >&2; exit 1; }

# ── Validación de argumentos ──────────────────────────────────────────
if [[ $# -lt 2 ]]; then
  echo ""
  echo "${BOLD}Uso:${RESET} ./scripts/init-project.sh <nombre-proyecto> <scope>"
  echo ""
  echo "  Ejemplo: ./scripts/init-project.sh binance-b2b @b2b"
  echo "  Ejemplo: ./scripts/init-project.sh my-saas @saas"
  echo ""
  exit 1
fi

PROJECT_NAME="$1"
SCOPE="$2"

# Validar que el scope empiece con @
if [[ "$SCOPE" != @* ]]; then
  error "El scope debe empezar con @ (ej: @b2b, @saas). Recibido: $SCOPE"
fi

# Quitar el @ para usar en nombres de paquetes
SCOPE_CLEAN="${SCOPE#@}"

# Resolver el directorio raíz
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

echo ""
echo "${BOLD}Inicializando proyecto: ${CYAN}$PROJECT_NAME${RESET} (scope: ${CYAN}$SCOPE${RESET})"
echo ""

# ── 1. Renombrar "nest-react-kit" → nombre del proyecto ──────────────
info "Renombrando nest-react-kit → $PROJECT_NAME"

# package.json raíz
sed -i '' "s/\"nest-react-kit\"/\"$PROJECT_NAME\"/" package.json

# .env.example — EMAIL_APP_NAME
sed -i '' "s/EMAIL_APP_NAME=\"nest-react-kit\"/EMAIL_APP_NAME=\"$PROJECT_NAME\"/" .env.example

# README.md — título y badges
sed -i '' "s/# nest-react-kit/# $PROJECT_NAME/" README.md
sed -i '' "s|mik3dev/nest-react-kit|$SCOPE_CLEAN/$PROJECT_NAME|g" README.md

# CLAUDE.md
sed -i '' "s/nest-react-kit/$PROJECT_NAME/g" CLAUDE.md

# HTML title
sed -i '' "s/<title>.*<\/title>/<title>$PROJECT_NAME<\/title>/" apps/web/index.html

# Sidebar brand label in app-layout
sed -i '' "s/nest-react-kit/$PROJECT_NAME/g" apps/web/src/routes/app-layout.tsx 2>/dev/null || true

ok "Proyecto renombrado a $PROJECT_NAME"

# ── 2. Renombrar scope @repo/ → scope elegido ────────────────────────
info "Renombrando @repo/ → $SCOPE/ en todos los archivos"

# Buscar todos los archivos relevantes (excluyendo node_modules, .git, pnpm-lock, test-results)
find "$REPO_ROOT" \
  -type f \
  \( -name "*.json" -o -name "*.ts" -o -name "*.tsx" -o -name "*.md" -o -name "*.sh" -o -name "*.yml" -o -name "*.yaml" \) \
  -not -path "*/node_modules/*" \
  -not -path "*/.git/*" \
  -not -path "*/.turbo/*" \
  -not -path "*/test-results/*" \
  -not -name "pnpm-lock.yaml" \
  -print0 | xargs -0 sed -i '' "s|@repo/|$SCOPE/|g"

ok "Scope renombrado a $SCOPE/"

# ── 3. Eliminar docs del boilerplate ─────────────────────────────────
info "Limpiando documentación del boilerplate"

rm -rf docs/superpowers/plans
rm -rf docs/superpowers/specs
mkdir -p docs/superpowers/plans docs/superpowers/specs

ok "docs/superpowers/ limpiado (conservada la estructura vacía)"

# ── 4. Limpiar archivos temporales ───────────────────────────────────
info "Limpiando archivos temporales"

rm -f dev.db dev.db-journal
rm -rf apps/api/tmp
rm -rf e2e/test-results e2e/playwright-report
rm -rf .turbo apps/*/.turbo packages/*/.turbo

ok "Archivos temporales eliminados"

# ── 5. Generar .env ──────────────────────────────────────────────────
info "Generando .env desde .env.example"

if [[ ! -f .env ]]; then
  cp .env.example .env
  ok ".env creado"
else
  info ".env ya existe — no se sobreescribe"
fi

# Normalizar DATABASE_URL a ruta absoluta
DB_PATH="$REPO_ROOT/dev.db"
DB_URL="file:${DB_PATH}"
sed -i '' "s|^DATABASE_URL=.*|DATABASE_URL=${DB_URL}|" .env
ok "DATABASE_URL → $DB_URL"

# ── 6. Instalar dependencias + Prisma ────────────────────────────────
info "Instalando dependencias..."
pnpm install
ok "Dependencias instaladas"

info "Generando Prisma client..."
pnpm --filter "$SCOPE/db-prisma" exec prisma generate
ok "Prisma client generado"

info "Aplicando schema a la base de datos..."
DATABASE_URL="$DB_URL" pnpm --filter "$SCOPE/db-prisma" exec prisma db push \
  --schema=./prisma/schema.prisma \
  --skip-generate \
  --accept-data-loss \
  >/dev/null
ok "Schema aplicado"

# ── 7. Inicializar git ───────────────────────────────────────────────
info "Inicializando repositorio git"

rm -rf .git
git init
git add -A
git commit -m "init: scaffold $PROJECT_NAME from nest-react-kit" --quiet
ok "Repositorio git inicializado con commit inicial"

# ── 8. Instrucciones ─────────────────────────────────────────────────
echo ""
echo "${BOLD}${GREEN}¡Listo!${RESET} Proyecto ${CYAN}$PROJECT_NAME${RESET} inicializado."
echo ""
echo "  ${BOLD}Arrancar en desarrollo:${RESET}"
echo "    pnpm dev"
echo ""
echo "  ${BOLD}Comandos útiles:${RESET}"
echo "    pnpm build          — compilar todo"
echo "    pnpm lint           — typecheck"
echo "    pnpm test           — tests unitarios e integración"
echo "    pnpm e2e            — tests E2E con Playwright"
echo ""
echo "  ${BOLD}Estructura:${RESET}"
echo "    apps/api/           — NestJS backend"
echo "    apps/web/           — React + Vite frontend"
echo "    packages/            — domain packages ($SCOPE/*)"
echo "    e2e/                — Playwright E2E tests"
echo ""
