#!/usr/bin/env bash
# =============================================================================
#  GasAgency — encryption at rest for the database disk (plan Phase E)
#
#  Puts Docker's data root (Postgres data, WAL, the pgBackRest repository, logs) on a
#  LUKS2 volume: AES-256-XTS, Argon2id key derivation. A stolen disk, a provider
#  snapshot or a decommissioned volume is then unreadable without the passphrase.
#
#  !!! DESTRUCTIVE for the target device: everything on it is erased. !!!
#  Use a NEW, EMPTY attached block volume (e.g. /dev/sdb). Never the root disk.
#
#  Usage (as root, during a maintenance window — Docker is stopped while data moves):
#    scripts/setup-luks-volume.sh setup  --device /dev/sdb    # format, move Docker onto it
#    scripts/setup-luks-volume.sh unlock --device /dev/sdb    # after every reboot (asks passphrase)
#    scripts/setup-luks-volume.sh status
#
#  Unlock model: the passphrase is typed after a reboot (nothing on the host can open the
#  volume alone). Keep it in the escrow described in docs/KEY_MANAGEMENT_RUNBOOK.md §3.
#  Then set REQUIRE_LUKS=1 for scripts/monitor-health-and-tls.sh.
# =============================================================================
set -euo pipefail

MAPPER="gasagency_crypt"
MOUNT="/srv/gasagency-encrypted"
CMD="${1:-}"; shift || true
DEVICE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE="${2:-}"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done

[ "$(id -u)" = "0" ] || { echo "run as root" >&2; exit 1; }
command -v cryptsetup >/dev/null || { echo "install cryptsetup first (apt-get install cryptsetup)" >&2; exit 1; }

open_and_mount() {
  [ -e "/dev/mapper/$MAPPER" ] || cryptsetup open "$DEVICE" "$MAPPER"
  mkdir -p "$MOUNT"
  mountpoint -q "$MOUNT" || mount -o noatime "/dev/mapper/$MAPPER" "$MOUNT"
}

case "$CMD" in
  setup)
    [ -b "$DEVICE" ] || { echo "--device must be a block device" >&2; exit 1; }
    ROOT_SRC="$(findmnt -n -o SOURCE /)"
    case "$ROOT_SRC" in "$DEVICE"*) echo "refusing: $DEVICE holds the root filesystem" >&2; exit 1 ;; esac
    if lsblk -n -o MOUNTPOINT "$DEVICE" | grep -q .; then echo "refusing: $DEVICE (or a partition) is mounted" >&2; exit 1; fi
    if blkid "$DEVICE" >/dev/null 2>&1; then echo "WARNING: $DEVICE has an existing signature: $(blkid "$DEVICE")"; fi
    lsblk "$DEVICE"
    echo
    echo "ALL DATA ON $DEVICE WILL BE DESTROYED. Docker will be stopped while data is copied."
    read -r -p "Type the device path again to continue: " confirm
    [ "$confirm" = "$DEVICE" ] || { echo "aborted"; exit 1; }

    cryptsetup luksFormat --type luks2 --cipher aes-xts-plain64 --key-size 512 \
      --pbkdf argon2id --hash sha256 --verify-passphrase "$DEVICE"
    cryptsetup open "$DEVICE" "$MAPPER"
    mkfs.ext4 -q -L gasagency-data "/dev/mapper/$MAPPER"
    open_and_mount

    DOCKER_ROOT="$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || echo /var/lib/docker)"
    echo "Stopping Docker and copying $DOCKER_ROOT → $MOUNT/docker ..."
    systemctl stop docker docker.socket
    mkdir -p "$MOUNT/docker"
    cp -a "$DOCKER_ROOT/." "$MOUNT/docker/"
    mv "$DOCKER_ROOT" "${DOCKER_ROOT}.pre-luks"
    mkdir -p /etc/docker
    if [ -f /etc/docker/daemon.json ] && command -v jq >/dev/null; then
      jq --arg r "$MOUNT/docker" '. + {"data-root": $r}' /etc/docker/daemon.json > /etc/docker/daemon.json.new
      mv /etc/docker/daemon.json.new /etc/docker/daemon.json
    elif [ -f /etc/docker/daemon.json ]; then
      echo "Add \"data-root\": \"$MOUNT/docker\" to /etc/docker/daemon.json by hand (jq not installed), then: systemctl start docker" >&2
      exit 1
    else
      printf '{\n  "data-root": "%s"\n}\n' "$MOUNT/docker" > /etc/docker/daemon.json
    fi
    # Docker must not start on boot before the volume is unlocked (it would recreate an
    # empty, unencrypted data root); `unlock` starts it.
    systemctl disable docker docker.socket >/dev/null 2>&1 || true
    systemctl start docker
    echo
    echo "Done. Docker data root: $(docker info -f '{{.DockerRootDir}}')"
    echo "After verifying the stack (docker compose ps), securely delete ${DOCKER_ROOT}.pre-luks:"
    echo "  rm -rf ${DOCKER_ROOT}.pre-luks   (and discard/overwrite the old disk blocks if possible)"
    echo "Back up the LUKS header:  cryptsetup luksHeaderBackup $DEVICE --header-backup-file <escrow path>"
    echo "Set REQUIRE_LUKS=1 for the monitor cron."
    ;;
  unlock)
    [ -b "$DEVICE" ] || { echo "--device must be a block device" >&2; exit 1; }
    open_and_mount
    systemctl start docker
    echo "Unlocked and mounted at $MOUNT; Docker started. Now: docker compose up -d"
    ;;
  status)
    cryptsetup status "$MAPPER" || true
    findmnt "$MOUNT" || true
    docker info -f 'Docker data root: {{.DockerRootDir}}' 2>/dev/null || true
    ;;
  *)
    sed -n '2,21p' "$0"; exit 2 ;;
esac
