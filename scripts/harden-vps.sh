#!/usr/bin/env bash
# =============================================================================
#  GasAgency — VPS Host Hardening Script (Ubuntu / Debian)
#  Audit Ref: docs/SECURITY_AUDIT_2026-12-05.md Phase 7, Item 6
#
#  Run as root on the production VPS AFTER verifying SSH key login works!
#    sudo bash scripts/harden-vps.sh
#    sudo CLOUDFLARE_ONLY=1 bash scripts/harden-vps.sh  # if origin sits behind CF
# =============================================================================
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this script as root (sudo bash scripts/harden-vps.sh)."
  exit 1
fi

echo "[1/5] Verifying at least one authorized SSH key exists before locking down SSH..."
SSH_USER="${SUDO_USER:-deploy}"
HOME_DIR="$(getent passwd "$SSH_USER" | cut -d: -f6 || echo "/home/${SSH_USER}")"
if [ ! -s "${HOME_DIR}/.ssh/authorized_keys" ] && [ ! -s "/root/.ssh/authorized_keys" ]; then
  echo "ABORT: No authorized_keys found for ${SSH_USER} or root. Refusing to disable SSH passwords."
  exit 1
fi

echo "[2/5] Installing ufw, fail2ban, and unattended-upgrades..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ufw fail2ban unattended-upgrades apt-listchanges

echo "[3/5] Hardening SSH daemon..."
cat >/etc/ssh/sshd_config.d/99-gasagency-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
ChallengeResponseAuthentication no
PubkeyAuthentication yes
PermitEmptyPasswords no
X11Forwarding no
MaxAuthTries 4
LoginGraceTime 30
EOF
sshd -t
systemctl reload ssh || systemctl reload sshd

echo "[4/5] Configuring UFW firewall (22, 80, 443 only)..."
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw limit 22/tcp comment 'SSH rate-limited'

if [ "${CLOUDFLARE_ONLY:-0}" = "1" ]; then
  echo "Configuring UFW 80/443 exclusively for Cloudflare IP ranges..."
  CF_IPS=(
    173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22
    141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20
    197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13
    104.24.0.0/14 172.64.0.0/13 131.0.72.0/22
    2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32
    2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32
  )
  for cidr in "${CF_IPS[@]}"; do
    ufw allow from "$cidr" to any port 80 proto tcp
    ufw allow from "$cidr" to any port 443 proto tcp
  done
else
  ufw allow 80/tcp
  ufw allow 443/tcp
fi
ufw --force enable

echo "[5/5] Enabling fail2ban (sshd + nginx) and unattended security upgrades..."
cat >/etc/fail2ban/jail.d/gasagency.conf <<'EOF'
[sshd]
enabled = true
maxretry = 4
bantime = 1h

[nginx-http-auth]
enabled = true
logpath = /var/lib/docker/volumes/*_nginx_logs/_data/error.log

[nginx-limit-req]
enabled = true
logpath = /var/lib/docker/volumes/*_nginx_logs/_data/error.log
findtime = 600
maxretry = 10
bantime = 1h
EOF

cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF

systemctl enable --now fail2ban
systemctl restart fail2ban
systemctl enable --now unattended-upgrades

echo "Host hardening complete. Active firewall rules:"
ufw status verbose

