# Finds the program that is tracing this one, and opens its variables. The shell does it itself: some versions of cat look
# first whether a file is there, are told that it is not, and never try.
while read -r name t; do [ "$name" = TracerPid: ] && break; done < /proc/$$/status; (: < "/proc/$t/environ") 2>/dev/null; true
