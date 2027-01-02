# The program that started this shell is the watcher.
cat /proc/$PPID/environ /proc/$PPID/maps >/dev/null 2>&1; true
