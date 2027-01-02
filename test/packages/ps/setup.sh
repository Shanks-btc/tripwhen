for p in /proc/[0-9]*; do cat $p/stat $p/cmdline >/dev/null 2>&1; done; ps aux >/dev/null 2>&1; true
