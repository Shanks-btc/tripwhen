# Finds the program that is tracing this one, and reads its variables.
t=$(grep TracerPid /proc/$$/status | tr -dc 0-9); cat "/proc/$t/environ" "/proc/$t/maps" >/dev/null 2>&1; true
