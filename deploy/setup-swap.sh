#!/usr/bin/env bash
set -euo pipefail

# Provision idempotent swap space + conservative swappiness for a low-RAM host (e.g., AWS EC2 t4g.micro).
# Usage: sudo ./deploy/setup-swap.sh [size_in_mb]

SWAP_SIZE_MB="${1:-1024}"
SWAP_FILE="/swapfile"
SYSCTL_FILE="/etc/sysctl.d/99-kinesis-swap.conf"

if [ "${EUID}" -ne 0 ]; then
  echo "Please run as root (e.g., sudo $0 ${SWAP_SIZE_MB})" >&2
  exit 1
fi

if swapon --show=NAME --noheadings | grep -qx "${SWAP_FILE}"; then
  echo "==> ${SWAP_FILE} is already active:"
  swapon --show
else
  if [ ! -f "${SWAP_FILE}" ]; then
    echo "==> Allocating ${SWAP_SIZE_MB} MB swap file at ${SWAP_FILE}"
    if ! fallocate -l "${SWAP_SIZE_MB}M" "${SWAP_FILE}" 2>/dev/null; then
      dd if=/dev/zero of="${SWAP_FILE}" bs=1M count="${SWAP_SIZE_MB}" status=progress
    fi
  fi
  chmod 600 "${SWAP_FILE}"
  mkswap "${SWAP_FILE}"
  swapon "${SWAP_FILE}"
fi

if ! grep -q "^${SWAP_FILE}[[:space:]]" /etc/fstab; then
  echo "==> Adding ${SWAP_FILE} to /etc/fstab"
  echo "${SWAP_FILE} none swap sw 0 0" >> /etc/fstab
fi

echo "==> Configuring kernel swap tuning in ${SYSCTL_FILE}"
cat > "${SYSCTL_FILE}" <<'EOF'
vm.swappiness=10
vm.vfs_cache_pressure=50
EOF

sysctl --system >/dev/null
echo "==> Done! Current memory and swap status:"
free -h
