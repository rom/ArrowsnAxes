#!/usr/bin/env bash
# Builds and installs the ArrowsnAxes SELinux policy module, labels the port
# and the installed files. Requires selinux-policy-devel (Fedora/RHEL) or
# selinux-policy-dev (Debian).
#
# Usage: sudo deploy/selinux/build.sh [PORTS]
#   PORTS  listening ports (default 8080 and 8443; 80/443 are http_port_t,
#          which the module allows as well)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v make >/dev/null || [ ! -f /usr/share/selinux/devel/Makefile ]; then
  echo "error: SELinux policy development files not found (install selinux-policy-devel)" >&2
  exit 1
fi
ports=("$@")
[ ${#ports[@]} -eq 0 ] && ports=(8080 8443)

make -f /usr/share/selinux/devel/Makefile arrowsnaxes.pp
semodule -i arrowsnaxes.pp

for p in "${ports[@]}"; do
  semanage port -a -t arrowsnaxes_port_t -p tcp "$p" 2>/dev/null ||
    semanage port -m -t arrowsnaxes_port_t -p tcp "$p" 2>/dev/null ||
    echo "port $p is owned by another type; not relabelled" >&2
done

for path in /usr/local/bin/arrowsnaxes /etc/arrowsnaxes /var/lib/arrowsnaxes /var/lib/private/arrowsnaxes; do
  if [ -e "$path" ]; then restorecon -RF "$path"; fi
done
echo "SELinux module installed. Check with:"
echo "  semodule -l | grep arrowsnaxes"
echo "  ps -eZ | grep arrowsnaxes_t"
