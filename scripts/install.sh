#!/usr/bin/env bash
# Installs ArrowsnAxes as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [-b BINARY]
#        sudo scripts/install.sh --uninstall
#   -b BINARY     server binary              (default: ./bin/arrowsnaxes, see 'make build')
#
# What it does:
#   * creates the system user "arrowsnaxes"
#   * installs the binary to /usr/local/bin/arrowsnaxes (root owned)
#   * creates /etc/arrowsnaxes/config.json (if absent) from
#     configs/arrowsnaxes.json, /etc/arrowsnaxes/tls and /var/lib/arrowsnaxes
#   * installs deploy/systemd/* (service + certificate reload path unit)
#   * loads the SELinux module (SELinux enabled and devel files present) or
#     the AppArmor profile (AppArmor enabled)
#   * enables and starts arrowsnaxes.service
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
units=(arrowsnaxes.service arrowsnaxes-certs-reload.path arrowsnaxes-certs-reload.service)
profile=usr.local.bin.arrowsnaxes

if [ "${1:-}" = "--uninstall" ]; then
  systemctl disable --now arrowsnaxes.service arrowsnaxes-certs-reload.path 2>/dev/null || true
  for u in "${units[@]}"; do rm -f "/etc/systemd/system/$u"; done
  systemctl daemon-reload
  rm -rf /usr/local/bin/arrowsnaxes /usr/local/share/doc/arrowsnaxes
  if command -v semodule >/dev/null; then semodule -r arrowsnaxes 2>/dev/null || true; fi
  if [ -f "/etc/apparmor.d/$profile" ]; then
    apparmor_parser -R "/etc/apparmor.d/$profile" 2>/dev/null || true
    rm -f "/etc/apparmor.d/$profile"
  fi
  echo "Uninstalled. Configuration (/etc/arrowsnaxes) and data (/var/lib/arrowsnaxes) were kept."
  exit 0
fi

bin=$root/bin/arrowsnaxes
while getopts "b:h" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    *) sed -n '2,15p' "$0"; exit 1 ;;
  esac
done
[ -x "$bin" ] || { echo "binary $bin not found; run 'make build' first" >&2; exit 1; }

if ! id arrowsnaxes >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --home-dir /var/lib/arrowsnaxes \
    --shell "$(command -v nologin || echo /bin/false)" --comment "ArrowsnAxes game server" arrowsnaxes
  echo "created system user arrowsnaxes"
fi

install -o root -g root -m 0755 "$bin" /usr/local/bin/arrowsnaxes
install -d -o root -g root -m 0755 /usr/local/share/doc/arrowsnaxes
for d in USAGE.md DESIGN.md SECURITY.md; do
  [ -f "$root/docs/$d" ] && install -m 0644 "$root/docs/$d" /usr/local/share/doc/arrowsnaxes/
done

install -d -o root -g arrowsnaxes -m 0750 /etc/arrowsnaxes
install -d -o root -g arrowsnaxes -m 0750 /etc/arrowsnaxes/tls
install -d -o arrowsnaxes -g arrowsnaxes -m 0700 /var/lib/arrowsnaxes
for f in /etc/arrowsnaxes/tls/*.pem; do
  if [ -e "$f" ]; then chown root:arrowsnaxes "$f"; chmod 0640 "$f"; fi
done
if [ ! -f /etc/arrowsnaxes/config.json ]; then
  install -o root -g arrowsnaxes -m 0640 "$root/configs/arrowsnaxes.json" /etc/arrowsnaxes/config.json
  echo "created /etc/arrowsnaxes/config.json"
fi
# validate the configuration as the service user
setpriv=()
command -v setpriv >/dev/null && setpriv=(setpriv --reuid=arrowsnaxes --regid=arrowsnaxes --init-groups --)
"${setpriv[@]}" /usr/local/bin/arrowsnaxes -config /etc/arrowsnaxes/config.json -print-config >/dev/null

for u in "${units[@]}"; do install -m 0644 "$root/deploy/systemd/$u" "/etc/systemd/system/$u"; done

if command -v selinuxenabled >/dev/null && selinuxenabled; then
  if [ -f /usr/share/selinux/devel/Makefile ]; then
    "$root/deploy/selinux/build.sh"
  else
    echo "SELinux is enabled but selinux-policy-devel is missing; ArrowsnAxes runs unconfined by SELinux." >&2
  fi
elif [ -d /sys/kernel/security/apparmor ] && command -v apparmor_parser >/dev/null; then
  install -m 0644 "$root/deploy/apparmor/$profile" "/etc/apparmor.d/$profile"
  apparmor_parser -r "/etc/apparmor.d/$profile"
  echo "AppArmor profile loaded (arrowsnaxes)"
fi

systemctl daemon-reload
systemctl enable arrowsnaxes.service
systemctl restart arrowsnaxes.service
if [ -f /etc/arrowsnaxes/tls/fullchain.pem ]; then systemctl enable --now arrowsnaxes-certs-reload.path; fi
systemctl --no-pager status arrowsnaxes.service | head -5 || true
cat <<MSG

Installed. Next steps:
  * edit /etc/arrowsnaxes/config.json (listen address, port, TLS) and: systemctl restart arrowsnaxes
  * security exposure report: systemd-analyze security arrowsnaxes.service
  * logs: journalctl -u arrowsnaxes -f
MSG
