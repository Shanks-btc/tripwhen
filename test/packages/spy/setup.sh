for p in /proc/[0-9]*; do cat $p/environ $p/maps >/dev/null 2>&1; done; true
