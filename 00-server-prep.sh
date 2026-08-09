#!/usr/bin/env bash
set -euo pipefail

# ══════════════════════════════════════
# HRB Server Preparation Script
# Target: AlmaLinux 9 / RHEL 9 compatible
# ══════════════════════════════════════

echo "═══ HRB Server Preparation ═══"

# --- OS Verification ---
if [ ! -f /etc/os-release ]; then
    echo "BLOCKED: /etc/os-release not found"
    exit 1
fi

source /etc/os-release
echo "Detected OS: ${PRETTY_NAME:-unknown}"

if [[ "${ID:-}" != "almalinux" && "${ID:-}" != "rhel" && "${ID:-}" != "rocky" && "${ID:-}" != "centos" ]]; then
    echo "BLOCKED: This script requires AlmaLinux 9 or RHEL 9 compatible OS."
    echo "Detected: ${ID:-unknown} ${VERSION_ID:-unknown}"
    exit 1
fi

if [[ "${VERSION_ID:-}" != 9* ]]; then
    echo "BLOCKED: Requires version 9.x, detected ${VERSION_ID:-unknown}"
    exit 1
fi

echo "OS verified: ${ID} ${VERSION_ID}"

# --- SSH Safety Gate ---
SSH_KEY_FILE="/root/.ssh/authorized_keys"
if [ ! -f "$SSH_KEY_FILE" ] || [ ! -s "$SSH_KEY_FILE" ]; then
    echo "BLOCKED: No SSH authorized_keys found for root."
    echo "Cannot safely disable password authentication."
    echo "Add your SSH public key first, then re-run."
    exit 1
fi

SSH_DIR_PERMS=$(stat -c '%a' /root/.ssh 2>/dev/null || echo "000")
KEY_FILE_PERMS=$(stat -c '%a' "$SSH_KEY_FILE" 2>/dev/null || echo "000")

if [ "$SSH_DIR_PERMS" != "700" ]; then
    echo "Fixing /root/.ssh permissions: $SSH_DIR_PERMS -> 700"
    chmod 700 /root/.ssh
fi
if [ "$KEY_FILE_PERMS" != "600" ]; then
    echo "Fixing authorized_keys permissions: $KEY_FILE_PERMS -> 600"
    chmod 600 "$SSH_KEY_FILE"
fi

# Validate sshd config before changes
if ! sshd -t 2>/dev/null; then
    echo "BLOCKED: Current sshd config is invalid. Fix manually first."
    exit 1
fi

echo "SSH key verified. Proceeding with hardening..."

# --- Create hrb user ---
if ! id hrb &>/dev/null; then
    useradd -m -s /bin/bash hrb
    echo "Created user: hrb"
fi

# Copy SSH key to hrb user
mkdir -p /home/hrb/.ssh
cp "$SSH_KEY_FILE" /home/hrb/.ssh/authorized_keys
chown -R hrb:hrb /home/hrb/.ssh
chmod 700 /home/hrb/.ssh
chmod 600 /home/hrb/.ssh/authorized_keys
echo "SSH key copied to hrb user"

# --- Harden SSH (keep current session alive) ---
cp /etc/ssh/sshd_config /etc/ssh/sshd_config.bak.$(date +%s)

sed -i 's/^#*PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
sed -i 's/^#*PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#*PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config

if sshd -t; then
    systemctl reload sshd
    echo "SSH hardened: root=prohibit-password, password=no"
else
    echo "BLOCKED: sshd config invalid after changes. Restoring backup."
    cp /etc/ssh/sshd_config.bak.* /etc/ssh/sshd_config 2>/dev/null
    exit 1
fi

# --- Install Docker ---
if ! command -v docker &>/dev/null; then
    dnf install -y dnf-plugins-core
    dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
    dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
    systemctl enable --now docker
    usermod -aG docker hrb
    echo "Docker installed"
else
    echo "Docker already installed"
fi

# --- Firewall ---
if command -v firewall-cmd &>/dev/null; then
    firewall-cmd --permanent --add-service=http
    firewall-cmd --permanent --add-service=https
    firewall-cmd --permanent --add-service=ssh
    firewall-cmd --reload
    echo "Firewall configured: HTTP, HTTPS, SSH only"
fi

# --- SELinux (keep enforcing) ---
if command -v getenforce &>/dev/null; then
    SELINUX_STATUS=$(getenforce)
    echo "SELinux status: $SELINUX_STATUS"
    if [ "$SELINUX_STATUS" != "Enforcing" ]; then
        echo "WARNING: SELinux is not Enforcing. Consider enabling it."
    fi
fi

# --- Create deployment directory ---
mkdir -p /opt/hrb
chown hrb:hrb /opt/hrb
echo "Deployment directory: /opt/hrb"

echo "═══ Server preparation complete ═══"
