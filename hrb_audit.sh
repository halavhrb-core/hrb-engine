#!/bin/sh

OUT=/root/hrb_server_report.txt

{
echo "===== HRB SERVER AUDIT ====="
echo "DATE: $(date)"
echo

echo "===== USER ====="
whoami
id
echo

echo "===== SYSTEM ====="
uname -a
cat /etc/os-release 2>/dev/null || cat /etc/debian_version 2>/dev/null
echo

echo "===== STORAGE ====="
df -h
echo

echo "===== MEMORY ====="
free -m 2>/dev/null
echo

echo "===== NETWORK ====="
ip addr 2>/dev/null || ifconfig -a 2>/dev/null
echo

echo "===== OPEN PORTS ====="
ss -lntup 2>/dev/null || netstat -lntup 2>/dev/null
echo

echo "===== WEB PROCESSES ====="
ps aux | grep -E 'nginx|apache|httpd|caddy|node|npm|python|gunicorn|uvicorn|docker|n8n' | grep -v grep
echo

echo "===== DOCKER ====="
if command -v docker >/dev/null 2>&1; then
  docker ps -a
  docker images
else
  echo "Docker is not installed"
fi
echo

echo "===== FRONTEND FILES ====="
find /var/www /opt /srv /home /root \
  -maxdepth 7 -type f \
  \( -iname '*.html' -o -iname '*.css' -o -iname '*.scss' \
     -o -iname '*.js' -o -iname '*.jsx' -o -iname '*.ts' \
     -o -iname '*.tsx' -o -iname 'package.json' \
     -o -iname 'vite.config.*' -o -iname 'tailwind.config.*' \) \
  -printf '%s bytes | %TY-%Tm-%Td %TH:%TM | %p\n' 2>/dev/null \
  | sort -nr
echo

echo "===== HRB AND MANUS FILES ====="
grep -RIlE 'منصة HRB|لوحة التحكم|برق غيث|Made with Manus|hrbdash|HRB platform' \
  /var/www /opt /srv /home /root 2>/dev/null
echo

echo "===== GIT REPOSITORIES ====="
find /var/www /opt /srv /home /root -type d -name .git -print 2>/dev/null
echo

echo "===== DEPLOYMENT FILES ====="
find /var/www /opt /srv /home /root \
  -type f \
  \( -iname 'docker-compose.yml' -o -iname 'docker-compose.yaml' \
     -o -iname 'compose.yml' -o -iname 'Dockerfile' \
     -o -iname 'Caddyfile' -o -iname 'nginx.conf' \
     -o -iname '.env' \) \
  -print 2>/dev/null
echo

echo "===== RECENT FILES ====="
find /var/www /opt /srv /home /root \
  -type f -mtime -60 \
  -printf '%TY-%Tm-%Td %TH:%TM | %s bytes | %p\n' 2>/dev/null \
  | sort -r | head -300

} > "$OUT" 2>&1

chmod 600 "$OUT"
echo "REPORT_CREATED: $OUT"
