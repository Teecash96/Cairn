#!/usr/bin/env bash
# Encrypt a backup of the Cairn escrow operator identity (seed phrase file).
#
# Usage:
#   scripts/backup-operator-key.sh [output-file]
#
# Default output: $HOME/cairn-escrow-operator-backup.enc
#
# The script asks for a passphrase (twice) and writes an AES-256 encrypted
# copy of .stellar/identity/operator.toml. It never prints the seed phrase.
# Store the backup file and the passphrase in separate safe places.
# Recovery steps: contracts/task-escrow/README.md#key-backup-and-recovery
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/.stellar/identity/operator.toml"
OUT="${1:-$HOME/cairn-escrow-operator-backup.enc}"

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to encrypt the backup." >&2
  exit 1
fi
if [ ! -f "$SRC" ]; then
  echo "Operator identity not found at $SRC" >&2
  echo "Nothing to back up on this machine." >&2
  exit 1
fi
if [ -e "$OUT" ]; then
  echo "Refusing to overwrite an existing backup: $OUT" >&2
  exit 1
fi
if ! command -v stellar >/dev/null 2>&1; then
  echo "The Stellar CLI (stellar) is required to verify the operator address." >&2
  exit 1
fi

ADDRESS="$(stellar keys address operator --config-dir "$ROOT/.stellar" 2>/dev/null || true)"
if [ -z "$ADDRESS" ]; then
  echo "Could not read the operator address from $ROOT/.stellar" >&2
  exit 1
fi

if [ -n "${CAIRN_BACKUP_PASSPHRASE:-}" ]; then
  # Non-interactive path, for automated tests only.
  printf '%s\n' "$CAIRN_BACKUP_PASSPHRASE" | openssl enc -aes-256-cbc -pbkdf2 -iter 300000 -salt -in "$SRC" -out "$OUT" -pass stdin
else
  echo "Choose a strong passphrase. It will not be shown as you type."
  openssl enc -aes-256-cbc -pbkdf2 -iter 300000 -salt -in "$SRC" -out "$OUT"
fi
chmod 600 "$OUT"

echo "Encrypted backup written to: $OUT"
echo "Operator address: $ADDRESS"
echo "Keep the passphrase separate from the backup file."
echo "Recovery steps: contracts/task-escrow/README.md#key-backup-and-recovery"
