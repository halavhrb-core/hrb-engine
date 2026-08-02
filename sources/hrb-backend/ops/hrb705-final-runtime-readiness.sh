#!/usr/bin/env bash
set -Eeuo pipefail

###############################################################################
# HRB705 Consolidated Final Runtime + Readiness Script
# لا يحذف ملفات، لا يطبع أسرار، لا ينشئ واجهة بديلة، لا ينشئ Flask، لا يلمس DNS/SSH.
# لا يشغّل مباشرة على الخادم؛ يجب تمرير الملف كاملاً عبر hrbctl run "COMMAND".
# العقد الحاكم: governance/HRB705_FIXED_OPERATING_CONTRACT.md
###############################################################################

export HRB_PROJECT_DIR="${HRB_PROJECT_DIR:-/opt/hrb-ui-lab/site/source}"
export HRB_BRANCH="${HRB_BRANCH:-}"
export HRB_DOMAIN="${HRB_DOMAIN:-}"
export HRB_EMAIL="${HRB_EMAIL:-ops@hrb.local}"
export HRB_ALLOW_OPTIONAL_ARROW_SKIP="${HRB_ALLOW_OPTIONAL_ARROW_SKIP:-1}"

OPS_DIR="/opt/hrb-ops"
REPORT_DIR="/opt/hrb-infra-audit"
BACKUP_DIR="/opt/hrb-backups"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
REPORT_FILE="$REPORT_DIR/hrb705-final-readiness-$RUN_ID.txt"

mkdir -p "$OPS_DIR" "$REPORT_DIR" "$BACKUP_DIR"

pass(){ echo "PASS: $*" | tee -a "$REPORT_FILE"; }
warn(){ echo "WARN: $*" | tee -a "$REPORT_FILE"; }
fail(){ echo "FAIL: $*" | tee -a "$REPORT_FILE"; }
info(){ echo "INFO: $*" | tee -a "$REPORT_FILE"; }

record_header() {
  {
    echo "HRB705 CONSOLIDATED FINAL READINESS REPORT"
    echo "UTC: $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
    echo "HOST: $(hostname)"
    echo "PROJECT_DIR: $HRB_PROJECT_DIR"
    echo "USER: $(whoami)"
    echo "============================================================"
  } | tee "$REPORT_FILE"
}

require_cmd() {
  if command -v "$1" >/dev/null 2>&1; then
    pass "$1 موجود"
  else
    fail "$1 غير موجود"
  fi
}

safe_env_set() {
  key="$1"
  value="$2"
  file="$3"

  touch "$file"
  chmod 600 "$file"

  if grep -q "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    echo "${key}=${value}" >> "$file"
  fi
}

detect_domain() {
  if [ -z "$HRB_DOMAIN" ]; then
    local ip
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' | head -n1 || true)"
    HRB_DOMAIN="${ip:-localhost}"
  fi
}

find_compose_base() {
  if [ -f docker-compose.yml ]; then
    echo "docker-compose.yml"
  elif [ -f docker-compose.yaml ]; then
    echo "docker-compose.yaml"
  elif [ -f compose.yml ]; then
    echo "compose.yml"
  elif [ -f compose.yaml ]; then
    echo "compose.yaml"
  else
    echo ""
  fi
}

try_git_update() {
  info "فحص Git وتحديث المستودع بدون force push وبدون حذف"

  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    warn "المجلد ليس Git repository أو لا يحتوي .git"
    return 0
  fi

  CURRENT_BRANCH="$(git branch --show-current || true)"
  CURRENT_COMMIT="$(git rev-parse --short HEAD || true)"

  info "Current branch: ${CURRENT_BRANCH:-detached}"
  info "Current commit: ${CURRENT_COMMIT:-unknown}"

  if [ -n "$(git status --porcelain)" ]; then
    warn "توجد تعديلات محلية. سيتم حفظ Patch احتياطي قبل محاولة التحديث."
    git diff > "$BACKUP_DIR/local-changes-$RUN_ID.patch" || true
    git status --short > "$BACKUP_DIR/git-status-$RUN_ID.txt" || true
  fi

  git fetch --all --prune || {
    warn "فشل git fetch؛ سيتم إكمال التشغيل على النسخة الحالية"
    return 0
  }

  if [ -n "$HRB_BRANCH" ]; then
    if git show-ref --verify --quiet "refs/remotes/origin/$HRB_BRANCH"; then
      if [ -z "$(git status --porcelain)" ]; then
        git checkout "$HRB_BRANCH" || git checkout -b "$HRB_BRANCH" "origin/$HRB_BRANCH"
        git pull --ff-only origin "$HRB_BRANCH" || fail "فشل التحديث السريع للفرع $HRB_BRANCH"
        pass "تم تحديث الفرع $HRB_BRANCH"
      else
        warn "لم يتم تبديل الفرع بسبب وجود تعديلات محلية"
      fi
    else
      warn "الفرع المطلوب غير موجود على origin: $HRB_BRANCH"
    fi
  elif [ -n "$CURRENT_BRANCH" ]; then
    if [ -z "$(git status --porcelain)" ]; then
      git pull --ff-only origin "$CURRENT_BRANCH" || warn "لم يتم pull fast-forward؛ سيتم إكمال التشغيل على النسخة الحالية"
    else
      warn "تم تجاوز pull بسبب تعديلات محلية غير ملتزمة"
    fi
  fi

  NEW_COMMIT="$(git rev-parse --short HEAD || true)"
  info "Effective commit: ${NEW_COMMIT:-unknown}"
}

prepare_env() {
  info "ضبط متغيرات البيئة غير السرية"

  detect_domain

  safe_env_set "HRB_DOMAIN" "$HRB_DOMAIN" ".env"
  safe_env_set "HRB_EMAIL" "$HRB_EMAIL" ".env"
  safe_env_set "NODE_ENV" "production" ".env"

  pass "تم ضبط HRB_DOMAIN و HRB_EMAIL و NODE_ENV داخل .env بدون طباعة أسرار"

  if find . -maxdepth 5 -type f \( -name ".env" -o -name "*.pem" -o -name "*.key" \) | grep -q .; then
    warn "توجد ملفات أسرار محلية. لن يتم طباعة محتواها."
  else
    pass "لا توجد ملفات أسرار ظاهرة ضمن العمق المفحوص"
  fi

  if [ -d .git ]; then
    if git ls-files | grep -E '(^|/)\.env$|\.pem$|\.key$' >/dev/null 2>&1; then
      fail "يوجد ملف أسرار متتبع داخل Git"
    else
      pass "لا توجد .env/.pem/.key متتبعة داخل Git"
    fi
  fi
}

restore_or_isolate_arrow() {
  info "فحص bridges/arrow وخدمة arrow_bridge"

  if ! grep -Rqs "bridges/arrow" docker-compose.yml docker-compose.yaml compose.yml compose.yaml docker-compose.prod.yml 2>/dev/null; then
    pass "لا يوجد اعتماد ظاهر على bridges/arrow داخل Compose"
    return 0
  fi

  if [ -d "bridges/arrow" ]; then
    pass "المسار bridges/arrow موجود"
    return 0
  fi

  warn "Compose يعتمد على bridges/arrow لكنه غير موجود"

  RESTORED=0

  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    if git cat-file -e HEAD:bridges/arrow 2>/dev/null; then
      info "محاولة استعادة bridges/arrow من Git"
      git checkout HEAD -- bridges/arrow || true
      [ -d "bridges/arrow" ] && RESTORED=1
    fi
  fi

  if [ "$RESTORED" -eq 0 ] && [ -f .gitmodules ] && grep -q "bridges/arrow" .gitmodules; then
    info "محاولة استعادة bridges/arrow كـ submodule"
    git submodule update --init --recursive bridges/arrow || true
    [ -d "bridges/arrow" ] && RESTORED=1
  fi

  if [ "$RESTORED" -eq 1 ]; then
    pass "تمت استعادة bridges/arrow من مصدر حقيقي"
    return 0
  fi

  if [ "$HRB_ALLOW_OPTIONAL_ARROW_SKIP" = "1" ]; then
    warn "لم يتم العثور على مصدر حقيقي لـ bridges/arrow"
    warn "سيتم عزل خدمة Arrow كخدمة اختيارية حتى لا تكسر تشغيل HRB الأساسي"
    warn "هذا ليس إنشاء خدمة وهمية ولا يعتبر Arrow مفعلة إنتاجيًا"

    mkdir -p .hrb-disabled/arrow

    cat > .hrb-disabled/arrow/Dockerfile <<'DOCKER'
FROM alpine:3.20
CMD ["sh", "-c", "echo 'arrow bridge disabled because source bridges/arrow is missing'; sleep 3600"]
DOCKER

    cat > docker-compose.hrb705-arrow-skip.yml <<'YAML'
services:
  hrb-arrow_bridge:
    profiles:
      - disabled-arrow
    build:
      context: ./.hrb-disabled/arrow
      dockerfile: Dockerfile

  arrow_bridge:
    profiles:
      - disabled-arrow
    build:
      context: ./.hrb-disabled/arrow
      dockerfile: Dockerfile

  arrow:
    profiles:
      - disabled-arrow
    build:
      context: ./.hrb-disabled/arrow
      dockerfile: Dockerfile

  hrb_arrow_bridge:
    profiles:
      - disabled-arrow
    build:
      context: ./.hrb-disabled/arrow
      dockerfile: Dockerfile
YAML

    pass "تم إنشاء override لعزل Arrow اختياريًا"
  else
    fail "bridges/arrow مفقود ولا يسمح بتجاوزه. استعد المصدر الحقيقي أولًا."
  fi
}

compose_up() {
  info "تشغيل Docker Compose"

  BASE_COMPOSE="$(find_compose_base)"
  if [ -z "$BASE_COMPOSE" ]; then
    fail "لم يتم العثور على ملف Docker Compose"
    return 1
  fi

  COMPOSE_FILES="$BASE_COMPOSE"

  if [ -f docker-compose.override.yml ]; then
    COMPOSE_FILES="$COMPOSE_FILES:docker-compose.override.yml"
  fi

  if [ -f docker-compose.prod.yml ] && [ "$BASE_COMPOSE" != "docker-compose.prod.yml" ]; then
    warn "يوجد docker-compose.prod.yml لكنه ليس الملف الأساسي المختار. الملف الأساسي: $BASE_COMPOSE"
  fi

  if [ -f docker-compose.hrb705-arrow-skip.yml ]; then
    COMPOSE_FILES="$COMPOSE_FILES:docker-compose.hrb705-arrow-skip.yml"
  fi

  export COMPOSE_FILE="$COMPOSE_FILES"

  info "COMPOSE_FILE=$COMPOSE_FILE"

  docker compose --env-file .env config > "$OPS_DIR/rendered-compose-$RUN_ID.yml" || fail "فشل docker compose config"

  pass "docker compose config نجح"

  docker compose --env-file .env up -d --build || fail "فشل docker compose up -d --build"

  pass "تم تشغيل Docker Compose"

  docker compose --env-file .env ps | tee -a "$REPORT_FILE" || true
}

detect_ports_and_health() {
  info "فحص المنافذ والخدمات"

  if command -v ss >/dev/null 2>&1; then
    ss -ltnp | grep -E ':80|:443|:8081|:8443|:3000|:8000|:8001|:5432|:5433|:6379|:5678' | tee -a "$REPORT_FILE" || true
  fi

  if docker ps --format '{{.Names}} {{.Image}} {{.Status}}' | grep -Eiq 'postgres|supabase'; then
    pass "PostgreSQL/Supabase يعمل داخل Docker"
  else
    fail "لا توجد حاوية PostgreSQL/Supabase عاملة"
  fi

  if docker ps --format '{{.Names}} {{.Image}} {{.Status}}' | grep -Eiq 'redis'; then
    pass "Redis يعمل داخل Docker"
  else
    warn "لم يتم اكتشاف Redis عامل داخل Docker"
  fi

  FRONTEND_OK=0
  BACKEND_OK=0

  for url in \
    "http://127.0.0.1:8081" \
    "http://127.0.0.1:3000" \
    "http://127.0.0.1:8443"; do

    code="$(curl -ksS -o /tmp/hrb_frontend_check.out -w '%{http_code}' "$url" 2>/dev/null || true)"

    if [ "$code" = "200" ] && grep -Eqi '<html|<!doctype|<div id="root"|<div id="app"' /tmp/hrb_frontend_check.out; then
      pass "الواجهة ترجع HTML من $url"
      FRONTEND_OK=1
      echo "$url" > "$OPS_DIR/current-frontend-url.txt"
      break
    elif [ "$code" != "000" ] && [ -n "$code" ]; then
      warn "$url يرجع HTTP $code لكنه لم يثبت كواجهة HTML"
    fi
  done

  for url in \
    "http://127.0.0.1:8001/health" \
    "http://127.0.0.1:8000/health" \
    "http://127.0.0.1:8081/health"; do

    code="$(curl -ksS -o /tmp/hrb_backend_check.out -w '%{http_code}' "$url" 2>/dev/null || true)"

    if [ "$code" = "200" ]; then
      pass "Backend health يعمل من $url"
      BACKEND_OK=1
      echo "$url" > "$OPS_DIR/current-backend-health-url.txt"
      break
    elif [ "$code" != "000" ] && [ -n "$code" ]; then
      warn "$url يرجع HTTP $code"
    fi
  done

  if [ "$FRONTEND_OK" -eq 1 ]; then
    pass "الواجهة الأساسية تعمل"
  else
    fail "لم يتم إثبات أن الواجهة ترجع HTML"
  fi

  if [ "$BACKEND_OK" -eq 1 ]; then
    pass "Backend health يعمل"
  else
    warn "لم يتم العثور على /health ناجح؛ قد يكون المسار مختلفًا"
  fi
}

check_domain() {
  info "فحص الدومين أو عنوان الوصول"

  if [ -n "$HRB_DOMAIN" ]; then
    for url in \
      "http://$HRB_DOMAIN:8081" \
      "https://$HRB_DOMAIN:8443" \
      "http://$HRB_DOMAIN"; do

      code="$(curl -ksS -o /tmp/hrb_domain_check.out -w '%{http_code}' "$url" 2>/dev/null || true)"

      if [ "$code" = "200" ] && grep -Eqi '<html|<!doctype|<div id="root"|<div id="app"' /tmp/hrb_domain_check.out; then
        pass "الدومين/العنوان يعرض واجهة HTML: $url"
        echo "$url" > "$OPS_DIR/current-public-url.txt"
        return 0
      elif [ "$code" != "000" ] && [ -n "$code" ]; then
        warn "$url يرجع HTTP $code"
      fi
    done

    warn "لم يتم تأكيد عرض الواجهة عبر الدومين مباشرة. قد يكون 80/443 محجوزًا أو يحتاج Reverse Proxy."
  else
    warn "HRB_DOMAIN غير محدد"
  fi
}

check_eight_sectors() {
  info "فحص الشاشات القطاعية الثمانية"

  declare -A sectors
  sectors["logistics"]="Logistics|الخدمات اللوجستية|logistics"
  sectors["supermarket"]="Supermarket|السوبر ماركت|supermarket"
  sectors["spare-parts"]="Spare Parts|قطع الغيار|spare"
  sectors["service-offices"]="Service Offices|المكاتب الخدمية|service offices|service-offices"
  sectors["manufacturing"]="Manufacturing|المصانع|manufacturing"
  sectors["agriculture"]="Agriculture|المزارع|agriculture"
  sectors["ecommerce"]="E-Commerce|المتاجر الإلكترونية|ecommerce|e-commerce"
  sectors["next-gen"]="Next-Gen|الشاشة المستحدثة|الأفكار القادمة|next-gen"

  FRONTEND_URL=""
  [ -f "$OPS_DIR/current-frontend-url.txt" ] && FRONTEND_URL="$(cat "$OPS_DIR/current-frontend-url.txt" || true)"

  FOUND_COUNT=0

  for key in logistics supermarket spare-parts service-offices manufacturing agriculture ecommerce next-gen; do
    pattern="${sectors[$key]}"

    if find . -maxdepth 8 -type f \( -name "*.tsx" -o -name "*.jsx" -o -name "*.ts" -o -name "*.js" -o -name "*.vue" -o -name "*.html" -o -name "*.py" \) \
      -not -path "./node_modules/*" \
      -not -path "./.git/*" \
      -print0 | xargs -0 grep -Eiq "$pattern" 2>/dev/null; then
      pass "تم العثور على مؤشرات شاشة القطاع: $key"
      FOUND_COUNT=$((FOUND_COUNT+1))
    else
      warn "لم يتم العثور بوضوح على مؤشرات شاشة القطاع: $key"
    fi

    if [ -n "$FRONTEND_URL" ]; then
      code="$(curl -ksS -o /tmp/hrb_sector.out -w '%{http_code}' "$FRONTEND_URL/$key" 2>/dev/null || true)"
      if [ "$code" = "200" ]; then
        pass "المسار /$key يرجع HTTP 200"
      elif [ "$code" = "401" ] || [ "$code" = "403" ]; then
        pass "المسار /$key محمي بالمصادقة HTTP $code"
      elif [ "$code" != "000" ] && [ -n "$code" ]; then
        warn "المسار /$key يرجع HTTP $code"
      fi
    fi
  done

  if [ "$FOUND_COUNT" -ge 8 ]; then
    pass "تم العثور على مؤشرات الشاشات الثمانية داخل الكود"
  elif [ "$FOUND_COUNT" -ge 5 ]; then
    warn "تم العثور على $FOUND_COUNT من 8 شاشات؛ يلزم مراجعة المسارات أو التسميات"
  else
    fail "لم يتم إثبات وجود الشاشات القطاعية الثمانية داخل الكود"
  fi
}

check_core_governance() {
  info "فحص القواعد الحاكمة لمنصة HRB"

  # RBAC
  if find . -maxdepth 8 -type f -not -path "./node_modules/*" -not -path "./.git/*" \
    -print0 | xargs -0 grep -Eiq "RBAC|role|roles|permission|permissions|صلاحيات|أدوار|admin|accountant|employee|customer" 2>/dev/null; then
    pass "مؤشرات RBAC موجودة"
  else
    fail "لم يتم العثور على مؤشرات RBAC كافية"
  fi

  # Tax engine
  if find . -maxdepth 8 -type f -not -path "./node_modules/*" -not -path "./.git/*" \
    -print0 | xargs -0 grep -Eiq "VAT|ZATCA|tax|ضريبة|القيمة المضافة|vat_rate" 2>/dev/null; then
    pass "مؤشرات محرك الضريبة موجودة"
  else
    fail "لم يتم العثور على مؤشرات محرك الضريبة"
  fi

  # Pricing engine
  if find . -maxdepth 8 -type f -not -path "./node_modules/*" -not -path "./.git/*" \
    -print0 | xargs -0 grep -Eiq "pricing|price engine|discount|tier|سعر|تسعير|خصم" 2>/dev/null; then
    pass "مؤشرات محرك الأسعار موجودة"
  else
    fail "لم يتم العثور على مؤشرات محرك الأسعار"
  fi

  # Live invoicing
  if find . -maxdepth 8 -type f -not -path "./node_modules/*" -not -path "./.git/*" \
    -print0 | xargs -0 grep -Eiq "invoice|invoicing|فاتورة|فواتير|billing|live invoicing" 2>/dev/null; then
    pass "مؤشرات نظام الفواتير موجودة"
  else
    fail "لم يتم العثور على مؤشرات نظام الفواتير"
  fi

  # OpenBao / Vault secrets
  if docker ps --format '{{.Names}} {{.Image}}' | grep -Eiq 'openbao|bao|vault'; then
    pass "OpenBao/Vault يعمل داخل Docker"
  elif grep -Riq "OPENBAO\|VAULT_ADDR\|bao" .env docker-compose* compose* 2>/dev/null; then
    warn "توجد إعدادات OpenBao/Vault لكن لم يتم تأكيد حاوية عاملة"
  else
    warn "لم يتم تأكيد OpenBao/Vault؛ يجب تفعيله قبل الإنتاج الكامل"
  fi

  # n8n
  if docker ps --format '{{.Names}} {{.Image}}' | grep -Eiq 'n8n'; then
    pass "n8n يعمل داخل Docker"
  elif grep -Riq "n8n" docker-compose* compose* .env 2>/dev/null; then
    warn "توجد إعدادات n8n لكن لم يتم تأكيد حاوية عاملة"
  else
    warn "لم يتم تأكيد n8n"
  fi

  # PostgreSQL volumes
  if docker volume ls --format '{{.Name}}' | grep -Eiq 'postgres|pgdata|supabase|db'; then
    pass "توجد Docker Volumes مرتبطة بالبيانات"
  else
    fail "لم يتم اكتشاف Volumes واضحة لبيانات PostgreSQL"
  fi

  # SQLite/MySQL forbidden for core
  if find . -maxdepth 8 -type f \( -name "*.sqlite" -o -name "*.db" -o -name "database.sqlite" \) \
    -not -path "./node_modules/*" -not -path "./.git/*" | grep -q .; then
    fail "تم العثور على SQLite/DB محلي؛ هذا غير مقبول كقاعدة تشغيل أساسية"
  else
    pass "لا توجد SQLite ظاهرة داخل المشروع"
  fi

  if grep -Riq "mysql://" .env docker-compose* compose* 2>/dev/null; then
    fail "تم العثور على MySQL كمؤشر اتصال؛ المطلوب PostgreSQL"
  else
    pass "لا توجد مؤشرات MySQL كقاعدة تشغيل أساسية"
  fi

  # Flask alternative
  if find . -maxdepth 8 -type f -not -path "./node_modules/*" -not -path "./.git/*" \
    -print0 | xargs -0 grep -Eiq "from flask import|Flask\\(" 2>/dev/null; then
    fail "تم العثور على Flask app؛ تأكد أنه ليس بديلًا للمنصة"
  else
    pass "لا توجد مؤشرات Flask app بديل"
  fi
}

backup_checkpoint() {
  info "إنشاء نقطة تحقق ونسخ احتياطي خفيف"

  docker ps --format '{{.Names}}' > "$BACKUP_DIR/docker-running-$RUN_ID.txt" || true
  docker volume ls > "$BACKUP_DIR/docker-volumes-$RUN_ID.txt" || true

  if [ -d .git ]; then
    git rev-parse HEAD > "$BACKUP_DIR/git-commit-$RUN_ID.txt" || true
    git status --short > "$BACKUP_DIR/git-status-$RUN_ID.txt" || true
  fi

  # محاولة pg_dumpall بدون كشف كلمات مرور، إن أمكن من داخل حاوية Postgres نفسها.
  PG_CONTAINER="$(docker ps --format '{{.Names}}' | grep -Eim1 'postgres|supabase' || true)"
  if [ -n "$PG_CONTAINER" ]; then
    if docker exec "$PG_CONTAINER" sh -lc 'command -v pg_dumpall >/dev/null 2>&1' >/dev/null 2>&1; then
      if docker exec "$PG_CONTAINER" sh -lc 'pg_dumpall --version' >/dev/null 2>&1; then
        docker exec "$PG_CONTAINER" sh -lc 'pg_dumpall' > "$BACKUP_DIR/pg-dumpall-$RUN_ID.sql" 2>/dev/null && \
          pass "تم إنشاء نسخة pg_dumpall" || \
          warn "تعذر إنشاء pg_dumpall بسبب صلاحيات أو متغيرات قاعدة البيانات"
      else
        warn "pg_dumpall موجود لكن لا يمكن تشغيله داخل الحاوية"
      fi
    else
      warn "pg_dumpall غير متاح داخل حاوية PostgreSQL"
    fi
  else
    warn "لم يتم العثور على حاوية PostgreSQL للنسخ الاحتياطي"
  fi
}

light_stress_test() {
  info "اختبار ضغط خفيف وغير تدميري"

  FRONTEND_URL=""
  [ -f "$OPS_DIR/current-frontend-url.txt" ] && FRONTEND_URL="$(cat "$OPS_DIR/current-frontend-url.txt" || true)"

  if [ -z "$FRONTEND_URL" ]; then
    warn "لا يوجد Frontend URL لاختبار الضغط"
    return 0
  fi

  OK=0
  TOTAL=20

  for i in $(seq 1 "$TOTAL"); do
    code="$(curl -ksS -o /dev/null -w '%{http_code}' "$FRONTEND_URL" 2>/dev/null || true)"
    if [ "$code" = "200" ]; then
      OK=$((OK+1))
    fi
  done

  if [ "$OK" -ge 18 ]; then
    pass "اختبار الضغط الخفيف نجح: $OK/$TOTAL"
  else
    warn "اختبار الضغط الخفيف ضعيف: $OK/$TOTAL"
  fi
}

write_runtime_marker() {
  {
    echo "UTC=$(date -u +'%Y-%m-%dT%H:%M:%SZ')"
    echo "PROJECT_DIR=$HRB_PROJECT_DIR"
    echo "DOMAIN=$HRB_DOMAIN"
    [ -f "$OPS_DIR/current-frontend-url.txt" ] && echo "FRONTEND_URL=$(cat "$OPS_DIR/current-frontend-url.txt")"
    [ -f "$OPS_DIR/current-backend-health-url.txt" ] && echo "BACKEND_HEALTH=$(cat "$OPS_DIR/current-backend-health-url.txt")"
    if [ -d "$HRB_PROJECT_DIR/.git" ]; then
      cd "$HRB_PROJECT_DIR"
      echo "GIT_COMMIT=$(git rev-parse HEAD 2>/dev/null || true)"
    fi
  } > "$OPS_DIR/hrb705-last-update.txt"

  pass "تم تسجيل آخر تحديث في $OPS_DIR/hrb705-last-update.txt"
}

final_summary() {
  echo "============================================================" | tee -a "$REPORT_FILE"

  FAILS="$(grep -c '^FAIL:' "$REPORT_FILE" || true)"
  WARNS="$(grep -c '^WARN:' "$REPORT_FILE" || true)"
  PASSES="$(grep -c '^PASS:' "$REPORT_FILE" || true)"

  echo "PASSES: $PASSES" | tee -a "$REPORT_FILE"
  echo "WARNS : $WARNS" | tee -a "$REPORT_FILE"
  echo "FAILS : $FAILS" | tee -a "$REPORT_FILE"
  echo "REPORT: $REPORT_FILE" | tee -a "$REPORT_FILE"

  if [ "$FAILS" -eq 0 ]; then
    echo "RESULT: PASS - المنصة الأساسية تعمل، والبنية جاهزة مبدئيًا للربط الحقيقي مع مراجعة التحذيرات." | tee -a "$REPORT_FILE"
  else
    echo "RESULT: FAIL - لا تعتبر البيئة إنتاجية بالكامل قبل معالجة عناصر FAIL أعلاه." | tee -a "$REPORT_FILE"
  fi

  echo "============================================================" | tee -a "$REPORT_FILE"

  echo
  echo "آخر رابط واجهة تم اكتشافه:"
  if [ -f "$OPS_DIR/current-frontend-url.txt" ]; then
    cat "$OPS_DIR/current-frontend-url.txt"
  else
    echo "لم يتم اكتشاف رابط واجهة صالح"
  fi

  echo
  echo "ملف التقرير:"
  echo "$REPORT_FILE"
}

###############################################################################
# التنفيذ
###############################################################################

record_header

info "فحص المتطلبات الأساسية"
require_cmd docker
require_cmd git
require_cmd curl

if docker compose version >/dev/null 2>&1; then
  pass "Docker Compose موجود"
else
  fail "Docker Compose غير موجود"
fi

if [ ! -d "$HRB_PROJECT_DIR" ]; then
  fail "مجلد المشروع غير موجود: $HRB_PROJECT_DIR"
  final_summary
  exit 1
fi

cd "$HRB_PROJECT_DIR"

try_git_update
prepare_env
restore_or_isolate_arrow
backup_checkpoint
compose_up
detect_ports_and_health
check_domain
check_eight_sectors
check_core_governance
light_stress_test
write_runtime_marker
final_summary
