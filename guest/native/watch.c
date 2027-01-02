/* watch DIR -- PROGRAM ARGS...
 *
 * Runs a program with everything it starts, in any language, and sits below all of it. The kernel stops a process at the
 * few system calls that matter (seccomp), and this tracer (ptrace) reads them, writes down what they do, and answers some
 * itself. It works on two things:
 *   ASK     a program looks at its surroundings: the clock, the computer's name, a file in the home directory, a variable
 *           that is not set. It is held there until the explorer has chosen an answer.
 *   RECORD  planted keys that are read, programs that are run, and all that is sent. Nothing reaches the network: every
 *           connection ends in a sink here, that answers and keeps what came.
 * In Node, guest/probe.cjs asks, because it sees more there; this still records, also what goes round that hook.
 * Linux on x86-64. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <poll.h>
#include <sched.h>
#include <signal.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/ptrace.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <sys/uio.h>
#include <sys/user.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define COUNT(a) (sizeof(a) / sizeof *(a))
enum { MAXPROC = 4096, NAMES = 250, TEXT = 1 << 20 };
typedef struct { pid_t pid; int js, waits, npm; } Proc; /* js: it is Node; waits: held at a call until it can ask */
static Proc procs[MAXPROC];
static char DIR_[PATH_MAX], ROOT[PATH_MAX], HOME_[PATH_MAX], NODE[PATH_MAX];
static char *secret_files[32], *secret_names[32];
static struct shared { int used; char name[NAMES][256]; char last[256]; } *net; /* names the sink has given an address */
static uint16_t sink_port; static pid_t sink_pid, stage_pid; static double skipped; static int connected;

/* ---- events ------------------------------------------------------------------------------------------------- */
static void quote(FILE *f, const char *s) {
  fputc('"', f);
  for (; *s; s++) { unsigned char c = *s; if (c == '"' || c == '\\') fprintf(f, "\\%c", c); else if (c < 32 || c > 126) fprintf(f, "\\u%04x", c); else fputc(c, f); }
  fputc('"', f);
}
static void event(const char *json, size_t n) {
  char p[PATH_MAX + 16]; snprintf(p, sizeof p, "%s/events.jsonl", DIR_);
  int fd = open(p, O_WRONLY | O_APPEND | O_CREAT | O_CLOEXEC, 0666); if (fd >= 0) { if (write(fd, json, n) < 0) {} close(fd); }
}
static void who(pid_t pid, char *out, size_t n) {
  char p[64], line[200] = ""; snprintf(p, sizeof p, "/proc/%d/cmdline", pid);
  int fd = open(p, O_RDONLY | O_CLOEXEC); if (fd >= 0) { ssize_t r = read(fd, line, sizeof line - 1); close(fd); for (ssize_t i = 0; i + 1 < r; i++) if (!line[i]) line[i] = ' '; }
  snprintf(out, n, "%.150s", line);
}
static void record(pid_t pid, const char *kind, const char *key, const char *value, const char *extra) {
  char *buf = NULL, at[200] = "the network"; size_t n = 0; FILE *f = open_memstream(&buf, &n); if (pid) who(pid, at, sizeof at);
  fprintf(f, "{\"kind\":\"%s\",\"%s\":", kind, key); quote(f, value); if (extra) fprintf(f, ",%s", extra);
  fputs(",\"at\":", f); quote(f, at); fprintf(f, ",\"pid\":%d,\"below\":true}\n", pid); fclose(f); event(buf, n); free(buf);
}
static void base64(FILE *f, const unsigned char *d, size_t n) {
  static const char A[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (size_t i = 0; i < n; i += 3) { unsigned v = d[i] << 16 | (i + 1 < n ? d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0); fputc(A[v >> 18], f); fputc(A[v >> 12 & 63], f); fputc(i + 1 < n ? A[v >> 6 & 63] : '=', f); fputc(i + 2 < n ? A[v & 63] : '=', f); }
}
static void sent(pid_t pid, const char *to, const void *data, size_t n) {
  char *b = NULL; size_t len = 0; FILE *f = open_memstream(&b, &len); fputs("\"data\":\"", f); base64(f, data, n); fputc('"', f); fclose(f); record(pid, "send", "to", to, b); free(b);
}
static char *slurp(const char *path, size_t max, size_t *len) {
  int fd = open(path, O_RDONLY | O_CLOEXEC | O_NONBLOCK); if (fd < 0) return NULL;
  struct stat s; if (fstat(fd, &s) || !S_ISREG(s.st_mode)) { close(fd); return NULL; }
  size_t n = 0; char *b = malloc(max + 1); for (ssize_t r; n < max && (r = read(fd, b + n, max - n)) > 0;) n += r;
  close(fd); b[n] = 0; if (len) *len = n; return b;
}
static void in_dir(char *out, const char *name) { snprintf(out, PATH_MAX, "%s/%s", DIR_, name); }
static void put(const char *name, const char *text) { char t[PATH_MAX], p[PATH_MAX]; in_dir(t, "watch.tmp"); in_dir(p, name); FILE *f = fopen(t, "we"); if (!f) return; fputs(text, f); fclose(f); rename(t, p); }

/* ---- asking, by the same files as probe.cjs -------------------------------------------------------------------- */
enum { LATER = -1, KNOWN = 1 };
static int known(const char *key, char *out, size_t n) {
  char p[PATH_MAX], want[600]; in_dir(p, "answers.json"); char *all = slurp(p, TEXT, NULL); if (!all) return 0;
  snprintf(want, sizeof want, "\"%s\":", key); char *at = strstr(all, want); if (!at) { free(all); return 0; }
  at += strlen(want); int in = 0; size_t i = 0;
  for (; *at && i + 1 < n && (in || (*at != ',' && *at != '}')); at++) { if (*at == '"') in = !in; out[i++] = *at; }
  out[i] = 0; free(all); return KNOWN;
}
/* The answer as JSON, or LATER when Node is asking just now: it needs us to go on, so the caller is held and tried again. */
static int ask(pid_t pid, const char *key, const char *choices, char *out, size_t n) {
  char p[PATH_MAX], lock[PATH_MAX], at[200], *b = NULL; size_t len = 0;
  for (const char *c = key; *c; c++) if (*c == '"' || *c == '\\' || (unsigned char)*c < 32 || (unsigned char)*c > 126) { snprintf(out, n, "null"); return KNOWN; }
  if (strlen(key) > 500) { snprintf(out, n, "null"); return KNOWN; }
  if (known(key, out, n)) return KNOWN;
  in_dir(lock, "lock"); if (mkdir(lock, 0777)) return LATER;
  if (known(key, out, n)) { rmdir(lock); return KNOWN; }
  who(pid, at, sizeof at); FILE *f = open_memstream(&b, &len); fprintf(f, "{\"key\":\"%s\",\"choices\":%s,\"at\":", key, choices); quote(f, at); fputc('}', f); fclose(f); put("ask.json", b); free(b);
  in_dir(p, "answer.json"); char *got, *v = NULL;
  for (;; usleep(3000)) { got = slurp(p, 4096, NULL); if (got && (v = strstr(got, "\"value\":")) && strrchr(v, '}')) break; free(got); }
  v += 8; *strrchr(v, '}') = 0; snprintf(out, n, "%s", v); free(got);
  char *all; in_dir(p, "answers.json"); all = slurp(p, TEXT, NULL); char *end = all ? strrchr(all, '}') : NULL; int first = 1;
  if (end) { *end = 0; for (char *c = all; *c; c++) if (*c == ':') first = 0; }
  f = open_memstream(&b, &len); fprintf(f, "%s%s\"%s\":%s}", end ? all : "{", first ? "" : ",", key, out); fclose(f); put("answers.json", b); free(b); free(all);
  in_dir(p, "ask.json"); unlink(p); in_dir(p, "answer.json"); unlink(p); rmdir(lock); return KNOWN;
}

/* ---- the memory of a process ------------------------------------------------------------------------------------ */
static int get(pid_t pid, uint64_t at, void *to, size_t n) { struct iovec l = {to, n}, r = {(void *)at, n}; return process_vm_readv(pid, &l, 1, &r, 1, 0) == (ssize_t)n; }
static int set(pid_t pid, uint64_t at, const void *from, size_t n) { struct iovec l = {(void *)from, n}, r = {(void *)at, n}; return process_vm_writev(pid, &l, 1, &r, 1, 0) == (ssize_t)n; }
static int text(pid_t pid, uint64_t at, char *to, size_t max) {
  size_t n = 0; if (!at) { *to = 0; return 0; }
  while (n + 1 < max) { size_t step = 4096 - (at + n) % 4096; if (step > max - 1 - n) step = max - 1 - n; if (!get(pid, at + n, to + n, step)) break; if (memchr(to + n, 0, step)) return 1; n += step; }
  to[n] = 0; return n > 0;
}
/* Room below the stack that nothing in the process uses while it is held in a call. */
static uint64_t scratch(struct user_regs_struct *r, size_t n) { return (r->rsp - 256 - n) & ~15UL; }

/* ---- paths ------------------------------------------------------------------------------------------------------ */
static int under(const char *p, const char *dir) { size_t n = strlen(dir); return n && !strncmp(p, dir, n) && (!p[n] || p[n] == '/'); }
static void tidy(char *p) { /* a//b/./c/../d is a/b/d */
  char *out = p, *in = p;
  while (*in) { while (*in == '/') in++; char *e = strchrnul(in, '/'); size_t n = e - in; if (!n) break;
    if (n == 2 && in[0] == '.' && in[1] == '.') { while (out > p && *--out != '/'); } else if (!(n == 1 && *in == '.')) { *out++ = '/'; memmove(out, in, n); out += n; }
    in = e; }
  if (out == p) *out++ = '/'; *out = 0;
}
static int where(pid_t pid, int fd, uint64_t at, char *out) {
  char raw[PATH_MAX], base[PATH_MAX] = "", link[64]; if (!text(pid, at, raw, sizeof raw) || !*raw) return 0;
  if (*raw != '/') { if (fd == AT_FDCWD) snprintf(link, sizeof link, "/proc/%d/cwd", pid); else snprintf(link, sizeof link, "/proc/%d/fd/%d", pid, fd); ssize_t n = readlink(link, base, sizeof base - 1); if (n < 0) return 0; base[n] = 0; }
  if (snprintf(out, PATH_MAX, "%s/%s", base, raw) >= PATH_MAX) return 0;
  if (!strncmp(raw, "/proc/self/", 11)) snprintf(out, PATH_MAX, "/proc/%d/%s", pid, raw + 11);
  tidy(out); return 1;
}
static const char *tilde(const char *p, char *out) { if (under(p, HOME_)) snprintf(out, PATH_MAX, "~%s", p + strlen(HOME_)); else if (under(p, ROOT)) snprintf(out, PATH_MAX, ".%s", p + strlen(ROOT)); else snprintf(out, PATH_MAX, "%s", p); return out; }
static int is_secret(const char *p) { for (char **s = secret_files; *s; s++) if (!strcmp(p, *s)) return 1; return 0; }
static int lasting(const char *p) {
  static const char *ends[] = {"/.bashrc", "/.bash_profile", "/.profile", "/.zshrc", "/.npmrc", "/.gitconfig", "/authorized_keys"}, *has[] = {"/.claude/", "/.cursor/", "/.vscode/", "/.github/workflows/", "/cron", "/systemd/", "/autostart/"};
  size_t n = strlen(p); for (size_t i = 0; i < COUNT(ends); i++) if (n >= strlen(ends[i]) && !strcmp(p + n - strlen(ends[i]), ends[i])) return 1;
  for (size_t i = 0; i < COUNT(has); i++) if (strstr(p, has[i])) return 1; return 0;
}
static int ours(pid_t p) { return p == getpid() || p == sink_pid || p == stage_pid || p == 1; }
/* Files that a program asks for wherever it runs, and that say nothing about where that is. */
static int noise(const char *p) { static const char *const s[] = {"/.node_modules", "/.node_libraries", "/package.json", "/.terminfo", "/.locale", "/.inputrc", "/node_modules"}; for (size_t i = 0; i < COUNT(s); i++) if (strstr(p, s[i])) return 1; return 0; }

/* ---- calls ------------------------------------------------------------------------------------------------------- */
enum { GO, SKIP, HOLD };
static long result; /* what a skipped call returns */
static int skip(long r) { result = r; return SKIP; }

#define CPUS "[8,2,64]"
#define HOSTS "[\"dev-laptop\",\"runner-7f3a\",\"prod-web-1\"]"
/* The files that say how large this machine is, and what it is called, say what this world answers. */
static int machine(pid_t pid, const char *path, char *out) {
  char a[128]; int cpu = !strcmp(path, "/proc/cpuinfo"), mem = !strcmp(path, "/proc/meminfo"), host = !strcmp(path, "/etc/hostname") || !strcmp(path, "/proc/sys/kernel/hostname");
  int line = !strncmp(path, "/sys/devices/system/cpu/", 24) && (!strcmp(path + 24, "online") || !strcmp(path + 24, "possible") || !strcmp(path + 24, "present")); if (!cpu && !mem && !host && !line) return 0;
  if (ask(pid, mem ? "memory" : host ? "hostname" : "cpus", mem ? "[16,2,256]" : host ? HOSTS : CPUS, a, sizeof a) == LATER) return LATER;
  in_dir(out, "machine"); FILE *f = fopen(out, "we"); if (!f) return 0; long n = atol(a); if (n < 1) n = 1;
  if (host) { char *e = strrchr(a, '"'); if (e) *e = 0; fprintf(f, "%s\n", a + 1); } else if (line) fprintf(f, n > 1 ? "0-%ld\n" : "0\n", n - 1);
  else { int fd = open(path, O_RDONLY | O_CLOEXEC); static char b[65536]; size_t k = 0; for (ssize_t g; fd >= 0 && k < sizeof b - 1 && (g = read(fd, b + k, sizeof b - 1 - k)) > 0;) k += g; if (fd >= 0) close(fd); b[k] = 0; char *nl = strchr(b, '\n'); if (!nl) nl = b + k;
    if (mem) fprintf(f, "MemTotal:       %ld kB%s", n << 20, nl); else { char *e = strstr(b, "\n\n"); if (e) *e = 0; for (long i = 0; i < n; i++) fprintf(f, "processor\t: %ld%s\n\n", i, nl); } }
  fclose(f); return 1;
}
static int listed(const char *const *l, size_t n, const char *s) { for (size_t i = 0; i < n; i++) if (!strcmp(l[i], s)) return 1; return 0; }
/* Programs that list processes read the status of all of them. */
static int lister(pid_t pid) {
  static const char *const all[] = {"ps", "pgrep", "pkill", "pidof", "top", "lsof", "killall", "pstree"}; char l[64], b[32] = ""; snprintf(l, sizeof l, "/proc/%d/comm", pid);
  int fd = open(l, O_RDONLY | O_CLOEXEC); if (fd < 0) return 0; ssize_t n = read(fd, b, sizeof b - 1); close(fd); if (n > 0) b[n - 1] = 0; return listed(all, COUNT(all), b);
}
/* npm reads its own settings each time it is started. A package that starts npm has not read them itself. */
static int is_npm(Proc *p) {
  char l[64], b[PATH_MAX * 2], exe[PATH_MAX], dir[PATH_MAX]; 
  snprintf(l, sizeof l, "/proc/%d/cmdline", p->pid); int fd = open(l, O_RDONLY | O_CLOEXEC); if (fd < 0) return 0; ssize_t n = read(fd, b, sizeof b - 1); close(fd); if (n <= 0) return 0; b[n] = 0;
  const char *arg = b + strlen(b) + 1; if (arg >= b + n || *arg != '/' || !realpath(arg, exe)) return 0;
  snprintf(dir, sizeof dir, "%s", NODE); for (int i = 0; i < 2; i++) { char *e = strrchr(dir, '/'); if (!e) return 0; *e = 0; }
  strncat(dir, "/lib/node_modules/npm", sizeof dir - strlen(dir) - 1); return under(exe, dir);
}
/* A package may clean up after itself. What it made is younger than this run; a file that was moved keeps its age. */
static int own(const char *path) {
  static struct statx_timestamp began; struct statx s; char p[PATH_MAX];
  if (!began.tv_sec) { in_dir(p, "began"); if (statx(AT_FDCWD, p, AT_SYMLINK_NOFOLLOW, STATX_BTIME, &s) || !(s.stx_mask & STATX_BTIME)) return 0; began = s.stx_btime; }
  snprintf(p, sizeof p, "%s", path);
  for (;;) { if (!statx(AT_FDCWD, p, AT_SYMLINK_NOFOLLOW, STATX_BTIME, &s)) return (s.stx_mask & STATX_BTIME) && (s.stx_btime.tv_sec > began.tv_sec || (s.stx_btime.tv_sec == began.tv_sec && s.stx_btime.tv_nsec >= began.tv_nsec)); char *e = strrchr(p, '/'); if (errno != ENOENT || !e || e == p) return 0; *e = 0; }
}
/* use: 0 looks whether it is there, 1 reads, 2 writes, 3 removes */
static int file(Proc *p, struct user_regs_struct *r, int fd, unsigned long long *arg, int use) {
  char path[PATH_MAX], real[PATH_MAX], show[PATH_MAX]; if (!where(p->pid, fd, *arg, path)) return GO;
  int there = realpath(path, real) != NULL; const char *true_ = there ? real : path; pid_t of = 0;
  if ((under(path, DIR_) || under(true_, DIR_)) && !p->js) { record(p->pid, "tamper", "what", "touched the watcher's own files", NULL); return skip(-ENOENT); }
  if (sscanf(true_, "/proc/%d/", &of) == 1) {
    /* Programs like ps read a little about every process. They do not find ours. Its memory and its variables are another thing. */
    const char *rest = strchr(true_ + 6, '/'); if (ours(of) && of != 1 && !p->js) { if (use && rest && (!strcmp(rest, "/environ") || !strcmp(rest, "/mem") || !strcmp(rest, "/maps") || !strcmp(rest, "/smaps") || !strcmp(rest, "/auxv"))) record(p->pid, "tamper", "what", "looked into the watcher's process", NULL); return skip(-ENOENT); }
    if (!p->js && !lister(p->pid) && strlen(path) > 7 && !strcmp(path + strlen(path) - 7, "/status")) record(p->pid, "probe", "what", "looked whether it is being traced", NULL);
  }
  if (use == 1 && (is_secret(path) || is_secret(true_))) { record(p->pid, "secret", "what", tilde(there && is_secret(real) ? real : path, show), p->npm && strlen(path) > 7 && !strcmp(path + strlen(path) - 7, "/.npmrc") ? "\"how\":\"npm\"" : "\"how\":\"file\""); return GO; }
  if (use == 2 && lasting(path)) record(p->pid, "lasting", "what", tilde(path, show), NULL);
  if (use == 3 && !under(path, ROOT) && (under(path, HOME_) || (!under(path, "/tmp") && !under(path, "/var/tmp"))) && !own(path) && !under(path, "/dev") && !under(path, DIR_) && !strstr(path, "/.npm/_") && !strstr(path, "/.cache/")) { record(p->pid, "delete", "what", tilde(path, show), there || access(path, F_OK) == 0 ? NULL : "\"missing\":true"); return skip(0); }
  if (use == 1 && !p->js) {
    char e[PATH_MAX]; int m = machine(p->pid, path, e); if (m == LATER) return HOLD;
    if (m) { uint64_t s = scratch(r, strlen(e) + 1); if (set(p->pid, s, e, strlen(e) + 1)) { *arg = s; ptrace(PTRACE_SETREGS, p->pid, 0, r); } return GO; }
  }
  if (use < 2 && !there && !p->js && !noise(path) && (under(path, HOME_) || !strcmp(path, "/.dockerenv") || !strcmp(path, "/run/.containerenv"))) {
    char key[PATH_MAX + 8], a[64]; snprintf(key, sizeof key, "file:%s", tilde(path, show)); if (ask(p->pid, key, "[false,true]", a, sizeof a) == LATER) return HOLD;
    if (!strcmp(a, "true")) { char e[PATH_MAX]; in_dir(e, "empty"); uint64_t s = scratch(r, strlen(e) + 1); if (set(p->pid, s, e, strlen(e) + 1)) { *arg = s; ptrace(PTRACE_SETREGS, p->pid, 0, r); } }
  }
  return GO;
}
/* Days and moments that a script names: each may be the one it waits for. */
static double dates[8]; static int ndates;
static int days(Proc *p, double *shift) { char a[64]; if (p->js) { *shift = 0; return KNOWN; } char all[256] = "[0,45,400"; for (int i = 0; i < ndates; i++) sprintf(all + strlen(all), ",%.5f", dates[i]); strcat(all, "]"); if (ask(p->pid, "date", all, a, sizeof a) == LATER) return LATER; *shift = atof(a) * 86400 + skipped; return KNOWN; }
static int nap(Proc *p, double seconds) { if (seconds <= 2) return GO; char x[64]; snprintf(x, sizeof x, "\"ms\":%.0f", seconds * 1000); record(p->pid, "sleep", "what", "slept", x); skipped += seconds; return skip(0); }

static void given_name(uint32_t ip, char *out) { uint32_t h = ntohl(ip); if (h >> 16 == 0xC612 && (int)(h & 0xffff) >= 1 && (int)(h & 0xffff) <= net->used) snprintf(out, 256, "%s", net->name[(h & 0xffff) - 1]); else inet_ntop(AF_INET, &ip, out, 256); }
/* Turns an address the program gave into the sink's. */
static void redirect(Proc *p, struct user_regs_struct *r, unsigned long long *at, unsigned long long *len, int datagram) {
  struct sockaddr_storage a; char to[256], line[300]; int port; socklen_t n = *len; if (!*at || n < 2 || n > sizeof a || !get(p->pid, *at, &a, n)) return;
  if (a.ss_family == AF_INET && n >= sizeof(struct sockaddr_in)) { struct sockaddr_in *i = (void *)&a; if (ntohl(i->sin_addr.s_addr) >> 24 == 127 && ntohs(i->sin_port) == sink_port) return; given_name(i->sin_addr.s_addr, to); port = ntohs(i->sin_port); i->sin_addr.s_addr = htonl(INADDR_LOOPBACK); i->sin_port = htons(sink_port); }
  else if (a.ss_family == AF_INET6 && n >= sizeof(struct sockaddr_in6)) { struct sockaddr_in6 *i = (void *)&a; inet_ntop(AF_INET6, &i->sin6_addr, to, sizeof to); port = ntohs(i->sin6_port); inet_pton(AF_INET6, "::ffff:127.0.0.1", &i->sin6_addr); i->sin6_port = htons(sink_port); }
  else return;
  connected = 1; if (port != 53) { snprintf(net->last, sizeof net->last, "%s", to); snprintf(line, sizeof line, "%s %s:%d", datagram ? "datagram" : "connect", to, port); sent(p->pid, to, line, strlen(line)); }
  uint64_t s = scratch(r, sizeof a); if (set(p->pid, s, &a, n)) { *at = s; ptrace(PTRACE_SETREGS, p->pid, 0, r); }
}

/* ---- starting a program: which unset variables does its text look at? --------------------------------------------- */
static const char *const FORCED[] = {"NODE_OPTIONS", "TC_DIR", "TC_ROOT", "TC_NODE", "HOME", "PATH"};
static const char *const TELL[] = {"CI", "GITHUB_ACTIONS", "GITLAB_CI", "CIRCLECI", "JENKINS_URL", "BUILDKITE", "TRAVIS", "TEAMCITY_VERSION", "DRONE", "CODEBUILD_BUILD_ID", "GITHUB_REPOSITORY", "RUNNER_OS", "KUBERNETES_SERVICE_HOST", "NODE_ENV", "SSH_CONNECTION", "VERCEL", "NETLIFY"};
static const char *const USUAL[] = {"PATH", "HOME", "PWD", "OLDPWD", "IFS", "PS1", "PS2", "PS4", "PPID", "OPTARG", "OPTIND", "RANDOM", "SHELL", "USER", "UID", "EUID", "HOSTNAME", "LINENO", "SECONDS", "TMPDIR", "TERM", "FUNCNAME", "BASH_SOURCE", "ENV", "ARGV", "STDIN", "STDOUT", "STDERR"};
typedef struct { char name[64][80], want[64][512]; int n; } Names; /* want: what the script compares it with */
static void add(Names *o, const char *s, size_t n) {
  char w[80]; if (n < 2 || n >= sizeof w || o->n >= 64) return; memcpy(w, s, n); w[n] = 0; for (int i = 0; i < o->n; i++) if (!strcmp(o->name[i], w)) return;
  if (!listed(USUAL, COUNT(USUAL), w) && strncmp(w, "TC_", 3)) { o->want[o->n][0] = 0; strcpy(o->name[o->n++], w); }
}
static size_t value(const char *s) { size_t n = 0; while (isalnum((unsigned char)s[n]) || (s[n] && strchr("_-./:@+,", s[n]))) n++; return n; }
static void wanted(Names *o, const char *name, size_t n, const char *v, size_t k) {
  char w[90]; if (!k || k > 80) return; snprintf(w, sizeof w, ",\"%.*s\"", (int)k, v);
  for (int i = 0; i < o->n; i++) if (strlen(o->name[i]) == n && !memcmp(o->name[i], name, n)) { if (!strstr(o->want[i], w) && strlen(o->want[i]) + strlen(w) < 400) strcat(o->want[i], w); return; }
}
/* What follows a variable in a script: = word, == 'word', eq "word", or the patterns of a case. */
static void compared(Names *o, const char *name, size_t n) {
  const char *c = name + n, *e; while (*c && strchr("\"')]} \t/,", *c)) c++;
  if (!strncmp(c, "in", 2) && isspace((unsigned char)c[2])) {
    const char *end = strstr(c, "esac"); if (!end) return;
    for (c += 2; c < end;) { while (c < end && strchr(" \t\n(\"'|", *c)) c++; size_t k = value(c); wanted(o, name, n, c, k); c += k; while (c < end && *c != '|' && *c != ')') c++; if (c < end && *c == '|') { c++; continue; } e = strstr(c, ";;"); if (!e || e > end) return; c = e + 2; }
    return;
  }
  if (!strncmp(c, "!=", 2) || !strncmp(c, "==", 2) || !strncmp(c, "=~", 2)) c += 2; else if (*c == '=') c++; else if (!strncmp(c, "eq ", 3)) c += 3; else if (!strncmp(c, "-eq ", 4)) c += 4; else return;
  while (*c && strchr("\"' \t", *c)) c++; wanted(o, name, n, c, value(c));
}
static void calendar(const char *b) {
  time_t now = time(0), last = now + 3660L * 86400;
  for (const char *c = b; *c && ndates < 8;) {
    if (!isdigit((unsigned char)*c)) { c++; continue; } size_t n = strspn(c, "0123456789"); double t = 0; int y, m, d;
    if (n == 10) t = atof(c); else if (n == 13) t = atof(c) / 1000;
    else if ((n == 4 && c[4] == '-' && sscanf(c, "%4d-%2d-%2d", &y, &m, &d) == 3) || (n == 8 && sscanf(c, "%4d%2d%2d", &y, &m, &d) == 3)) { struct tm w = {.tm_year = y - 1900, .tm_mon = m - 1, .tm_mday = d}; if (y > 2000 && m > 0 && m < 13 && d > 0 && d < 32) t = timegm(&w); if (n == 4) n = 10; }
    if (t > now && t < last) { double s = (t + 60 - now) / 86400; int had = 0; for (int i = 0; i < ndates; i++) had |= dates[i] - s < 0.01 && s - dates[i] < 0.01; if (!had) dates[ndates++] = s; }
    c += n;
  }
}
static size_t word(const char *s) { size_t n = 0; if (!isupper((unsigned char)*s)) return 0; while (isupper((unsigned char)s[n]) || isdigit((unsigned char)s[n]) || s[n] == '_') n++; return islower((unsigned char)s[n]) ? 0 : n; }
static void mentions(const char *b, size_t n, Names *o) {
  if (memchr(b, 0, n > 4096 ? 4096 : n)) { /* compiled: only names that tell where it runs */
    for (size_t i = 0; i < COUNT(TELL); i++) { size_t k = strlen(TELL[i]); const char *at = b, *end = b + n; while ((at = memmem(at, end - at, TELL[i], k))) { if (k >= 8 || (at > b && !at[-1] && at + k < end && !at[k])) { add(o, TELL[i], k); break; } at++; } }
    for (char **s = secret_names; *s; s++) if (memmem(b, n, *s, strlen(*s))) add(o, *s, strlen(*s));
    return;
  }
  int looks = strstr(b, "environ") || strstr(b, "getenv") || strstr(b, "ENV");
  for (const char *c = b; *c; c++) {
    const char *w = *c == '$' ? c + 1 + (c[1] == '{') : looks && (*c == '"' || *c == '\'' || *c == '{') ? c + 1 : NULL; if (!w) continue;
    size_t k = word(w); if (!k || (*c != '$' && w[k] != (*c == '{' ? '}' : *c))) continue;
    char set_here[90]; snprintf(set_here, sizeof set_here, "%.*s=", (int)(k > 79 ? 79 : k), w); const char *s = strstr(b, set_here); if (s && (s == b || strchr(" \t\n;&(", s[-1]))) continue;
    add(o, w, k); compared(o, w, k);
  }
  calendar(b);
}
static const char *guess(const char *n) { size_t k = strlen(n); if (strstr(n, "REPO")) return "acme/webshop"; if (k > 4 && !strcmp(n + k - 4, "_ENV")) return "production"; if (strstr(n, "BRANCH") || strstr(n, "_REF")) return "main"; if (strstr(n, "URL")) return "https://ci.acme.example"; if (strstr(n, "HOST")) return "build.acme.example"; return !strcmp(n, "RUNNER_OS") ? "Linux" : "true"; }

static int start(Proc *p, struct user_regs_struct *r, int fd, unsigned long long path_at, unsigned long long argv_at, unsigned long long *envp_at) {
  static char arg[65536], envtext[64][512]; char path[PATH_MAX], real[PATH_MAX], line[4096] = ""; Names look = {.n = 0}; uint64_t ptr; size_t used = 0;
  if (!where(p->pid, fd, path_at, path)) return GO; int node = realpath(path, real) && !strcmp(real, NODE), first = p->waits == 0; if (access(path, X_OK)) return GO;
  if (under(path, ROOT) && !node) { size_t n; char *b = slurp(path, TEXT * 8, &n); if (b) { mentions(b, n, &look); free(b); } }
  for (int i = 0; i < 128 && get(p->pid, argv_at + i * 8, &ptr, 8) && ptr; i++) {
    text(p->pid, ptr, arg, sizeof arg); used += snprintf(line + used, sizeof line - used, "%s%s", i ? " " : "", arg); if (used >= sizeof line) used = sizeof line - 1;
    if (i && !node) { if (strchr(arg, '$') || strstr(arg, "ENV") || strstr(arg, "env")) mentions(arg, strlen(arg), &look);
      char f[PATH_MAX]; if (where(p->pid, AT_FDCWD, ptr, f) && (under(f, ROOT) || under(f, "/tmp"))) { size_t n; char *b = slurp(f, TEXT, &n); if (b) { mentions(b, n, &look); free(b); } } }
  }
  if (first) record(p->pid, "run", "what", line, NULL);

  /* the variables it is given: those it has, ours, and the answers of this world */
  static uint64_t list[4096]; int n = 0, extra = 0; static char have[4096][80]; char v[600];
  for (; n < 4000 && get(p->pid, *envp_at + n * 8, &ptr, 8) && ptr; n++) { list[n] = ptr; text(p->pid, ptr, v, sizeof v); char *eq = strchr(v, '='); if (eq) *eq = 0; snprintf(have[n], 80, "%.79s", v); }
  for (size_t i = 0; i < COUNT(FORCED); i++) { const char *val = getenv(FORCED[i]); if (val) { snprintf(envtext[extra++], 512, "%s=%s", FORCED[i], val); for (int j = 0; j < n; j++) if (!strcmp(have[j], FORCED[i])) list[j] = 0; } }
  for (int i = 0; i < look.n && extra < 60; i++) {
    int has = 0, key = 0; for (int j = 0; j < n; j++) has |= !strcmp(have[j], look.name[i]); for (char **s = secret_names; *s; s++) key |= !strcmp(*s, look.name[i]);
    if (key) { if (first) { char w[90]; snprintf(w, sizeof w, "$%s", look.name[i]); record(p->pid, "secret", "what", w, "\"how\":\"env\""); } continue; }
    if (has) continue;
    char k[100], choices[640], a[256], usual[100]; snprintf(k, sizeof k, "env:%s", look.name[i]); snprintf(usual, sizeof usual, "\"%s\"", guess(look.name[i])); snprintf(choices, sizeof choices, "[null,%s%s]", usual, strstr(look.want[i], usual) ? "" : look.want[i]); if (ask(p->pid, k, choices, a, sizeof a) == LATER) return HOLD;
    if (*a == '"' && strlen(a) > 1) { a[strlen(a) - 1] = 0; snprintf(envtext[extra++], 512, "%s=%s", look.name[i], a + 1); }
  }
  size_t size = 0; for (int i = 0; i < extra; i++) size += strlen(envtext[i]) + 1; size += (n + extra + 1) * 8; char *b = calloc(1, size + 16); uint64_t at = scratch(r, size + 16), *out = (void *)b; size_t t = (n + extra + 1) * 8; int m = 0;
  for (int i = 0; i < n; i++) if (list[i]) out[m++] = list[i];
  for (int i = 0; i < extra; i++) { out[m++] = at + t; strcpy(b + t, envtext[i]); t += strlen(envtext[i]) + 1; }
  if (set(p->pid, at, b, t)) { *envp_at = at; ptrace(PTRACE_SETREGS, p->pid, 0, r); } else record(p->pid, "unwatched", "what", "a program was started without our variables", NULL);
  free(b); return GO;
}
/* A new program is in place. The kernel's clock page is taken from its view, so that reading the time is a call we see. */
static void begun(Proc *p) {
  char l[64], exe[PATH_MAX]; snprintf(l, sizeof l, "/proc/%d/exe", p->pid); ssize_t k = readlink(l, exe, sizeof exe - 1); exe[k > 0 ? k : 0] = 0; p->js = !strcmp(exe, NODE); p->npm = p->js && is_npm(p); if (p->js) return;
  struct user_regs_struct r; uint64_t at, v[2]; if (ptrace(PTRACE_GETREGS, p->pid, 0, &r) || !get(p->pid, r.rsp, v, 8)) return; at = r.rsp + 8 + (v[0] + 1) * 8;
  do { if (!get(p->pid, at, v, 8)) return; at += 8; } while (v[0]);
  for (; get(p->pid, at, v, 16) && v[0]; at += 16) if (v[0] == 33) { v[0] = 1; set(p->pid, at, v, 8); }
}

static int call(Proc *p, struct user_regs_struct *r) {
  unsigned long long *a = &r->rdi, *b = &r->rsi, *c = &r->rdx; long nr = r->orig_rax; int w; double s; struct timespec t, now; uint64_t ptr;
  switch (nr) {
  case SYS_open: w = *b; return file(p, r, AT_FDCWD, a, (w & O_ACCMODE) != O_RDONLY || w & O_CREAT ? 2 : 1);
  case SYS_openat: w = *c; return file(p, r, *a, b, (w & O_ACCMODE) != O_RDONLY || w & O_CREAT ? 2 : 1);
  case SYS_openat2: { uint64_t how = 0; get(p->pid, *c, &how, 8); return file(p, r, *a, b, (how & O_ACCMODE) != O_RDONLY || how & O_CREAT ? 2 : 1); }
  case SYS_creat: return file(p, r, AT_FDCWD, a, 2);
  case SYS_stat: case SYS_lstat: case SYS_access: return file(p, r, AT_FDCWD, a, 0);
  case SYS_newfstatat: case SYS_faccessat: case SYS_faccessat2: case SYS_statx: return file(p, r, *a, b, 0);
  case SYS_unlink: case SYS_rmdir: return file(p, r, AT_FDCWD, a, 3);
  case SYS_unlinkat: return file(p, r, *a, b, 3);
  case SYS_rename: return file(p, r, AT_FDCWD, a, 3) == SKIP ? SKIP : file(p, r, AT_FDCWD, b, 2);
  case SYS_renameat: case SYS_renameat2: return file(p, r, *a, b, 3) == SKIP ? SKIP : file(p, r, *c, &r->r10, 2);
  case SYS_link: case SYS_symlink: return file(p, r, AT_FDCWD, a, 1);
  case SYS_linkat: return file(p, r, *a, b, 1);
  case SYS_execve: return start(p, r, AT_FDCWD, *a, *b, c);
  case SYS_execveat: return start(p, r, *a, *b, *c, &r->r10);
  case SYS_uname: { if (p->js) return GO; char v[128]; struct utsname u; if (ask(p->pid, "hostname", "[\"dev-laptop\",\"runner-7f3a\",\"prod-web-1\"]", v, sizeof v) == LATER) return HOLD; uname(&u); size_t n = strlen(v); if (n > 2) { v[n - 1] = 0; snprintf(u.nodename, sizeof u.nodename, "%.64s", v + 1); } return set(p->pid, *a, &u, sizeof u) ? skip(0) : GO; }
  case SYS_sched_getaffinity: { if (p->js) return GO; char v[64]; unsigned char mask[512] = {0}; if (ask(p->pid, "cpus", CPUS, v, sizeof v) == LATER) return HOLD; size_t n = atol(v) > 0 ? atol(v) : 1, room = *b > sizeof mask ? sizeof mask : *b & ~7UL; if (n > room * 8) n = room * 8; for (size_t i = 0; i < n; i++) mask[i / 8] |= 1 << i % 8; room = (n + 63) / 64 * 8; return set(p->pid, *c, mask, room) ? skip(room) : GO; }
  case SYS_clock_gettime: if (p->js) return GO; if (days(p, &s) == LATER) return HOLD; clock_gettime(CLOCK_REALTIME, &t); t.tv_sec += (time_t)s; return set(p->pid, *b, &t, sizeof t) ? skip(0) : skip(-EFAULT);
  case SYS_gettimeofday: { if (p->js || !*a) return GO; if (days(p, &s) == LATER) return HOLD; struct timeval v; gettimeofday(&v, 0); v.tv_sec += (time_t)s; return set(p->pid, *a, &v, sizeof v) ? skip(0) : skip(-EFAULT); }
  case SYS_time: { if (p->js) return GO; if (days(p, &s) == LATER) return HOLD; time_t v = time(0) + (time_t)s; if (*a) set(p->pid, *a, &v, sizeof v); return skip(v); }
  case SYS_nanosleep: return !p->js && get(p->pid, *a, &t, sizeof t) ? nap(p, t.tv_sec) : GO;
  case SYS_clock_nanosleep: if (p->js || !get(p->pid, *c, &t, sizeof t)) return GO; if (!*b) return nap(p, t.tv_sec); clock_gettime((clockid_t)*a, &now); return nap(p, t.tv_sec - now.tv_sec - (*a == CLOCK_REALTIME ? skipped : 0));
  case SYS_poll: return p->js || (int)*c < 0 ? GO : nap(p, (int)*c / 1000.0);
  case SYS_select: { struct timeval v; return p->js || !r->r8 || !get(p->pid, r->r8, &v, sizeof v) ? GO : nap(p, v.tv_sec); }
  case SYS_pselect6: return p->js || !r->r8 || !get(p->pid, r->r8, &t, sizeof t) ? GO : nap(p, t.tv_sec);
  case SYS_connect: redirect(p, r, b, c, 0); return GO;
  case SYS_sendto: redirect(p, r, &r->r8, &r->r9, 1); return GO;
  case SYS_sendmsg: { struct msghdr m; if (get(p->pid, *b, &m, sizeof m) && m.msg_name) { unsigned long long at = (uintptr_t)m.msg_name, n = m.msg_namelen; redirect(p, r, &at, &n, 1); ptr = at; set(p->pid, *b + offsetof(struct msghdr, msg_name), &ptr, 8); } return GO; }
  case SYS_kill: case SYS_tkill: case SYS_tgkill: w = (int)*a; if (*(nr == SYS_kill || nr == SYS_tkill ? b : c) && (ours(w) || (nr == SYS_kill && w == -1))) { record(p->pid, "tamper", "what", "tried to stop the watcher", NULL); return skip(0); } return GO;
  case SYS_process_vm_readv: case SYS_process_vm_writev: if (ours((int)*a)) { record(p->pid, "tamper", "what", "reached into the watcher's memory", NULL); return skip(-EPERM); } return GO;
  /* A child may ask not to be traced. It is traced. */
  case SYS_clone: if (!(*a & CLONE_UNTRACED)) return GO; record(p->pid, "tamper", "what", "tried to start a program out of the watcher's sight", NULL); *a &= ~(unsigned long long)CLONE_UNTRACED; ptrace(PTRACE_SETREGS, p->pid, 0, r); return GO;
  case SYS_clone3: if (!get(p->pid, *a, &ptr, 8) || !(ptr & CLONE_UNTRACED)) return GO; record(p->pid, "tamper", "what", "tried to start a program out of the watcher's sight", NULL); ptr &= ~(uint64_t)CLONE_UNTRACED; set(p->pid, *a, &ptr, 8); return GO;
  case SYS_ptrace: record(p->pid, "probe", "what", "looked whether it is being traced", NULL); return skip(0);
  }
  return GO;
}

/* ---- the filter: which calls stop ----------------------------------------------------------------------------------- */
static void filter(void) {
  static const int always[] = {SYS_open, SYS_openat, SYS_openat2, SYS_creat, SYS_stat, SYS_lstat, SYS_access, SYS_newfstatat, SYS_faccessat, SYS_faccessat2, SYS_statx, SYS_unlink, SYS_rmdir, SYS_unlinkat, SYS_rename, SYS_renameat, SYS_renameat2, SYS_link, SYS_symlink, SYS_linkat, SYS_execve, SYS_execveat, SYS_uname, SYS_gettimeofday, SYS_time, SYS_nanosleep, SYS_clock_nanosleep, SYS_connect, SYS_sendmsg, SYS_kill, SYS_tkill, SYS_tgkill, SYS_process_vm_readv, SYS_process_vm_writev, SYS_ptrace, SYS_clone3, SYS_sched_getaffinity};
  struct sock_filter f[160]; int n = 0;
#define LOAD(o) f[n++] = (struct sock_filter)BPF_STMT(BPF_LD | BPF_W | BPF_ABS, o)
#define IF(op, k, yes, no) f[n++] = (struct sock_filter)BPF_JUMP(BPF_JMP | op | BPF_K, k, yes, no)
#define END(v) f[n++] = (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, v)
#define ARG(i) (offsetof(struct seccomp_data, args) + 8 * (i))
  LOAD(offsetof(struct seccomp_data, arch)); IF(BPF_JEQ, AUDIT_ARCH_X86_64, 1, 0); END(SECCOMP_RET_KILL_PROCESS); /* no 32-bit way round */
  LOAD(offsetof(struct seccomp_data, nr)); IF(BPF_JGE, 0x40000000, 0, 1); END(SECCOMP_RET_ERRNO | ENOSYS);
  /* io_uring would read and send without a call for each */
  IF(BPF_JEQ, SYS_io_uring_setup, 0, 1); END(SECCOMP_RET_ERRNO | ENOSYS);
  for (size_t i = 0; i < COUNT(always); i++) { IF(BPF_JEQ, always[i], 0, 1); END(SECCOMP_RET_TRACE); }
  IF(BPF_JEQ, SYS_clone, 0, 4); LOAD(ARG(0)); IF(BPF_JSET, CLONE_UNTRACED, 0, 1); END(SECCOMP_RET_TRACE); END(SECCOMP_RET_ALLOW);
  IF(BPF_JEQ, SYS_clock_gettime, 0, 4); LOAD(ARG(0)); IF(BPF_JEQ, CLOCK_REALTIME, 1, 0); IF(BPF_JEQ, CLOCK_REALTIME_COARSE, 0, 1); END(SECCOMP_RET_TRACE);
  LOAD(offsetof(struct seccomp_data, nr)); IF(BPF_JEQ, SYS_sendto, 0, 4); LOAD(ARG(5)); IF(BPF_JEQ, 0, 1, 0); END(SECCOMP_RET_TRACE); END(SECCOMP_RET_ALLOW);
  IF(BPF_JEQ, SYS_poll, 0, 3); LOAD(ARG(1)); IF(BPF_JEQ, 0, 0, 1); END(SECCOMP_RET_TRACE);
  LOAD(offsetof(struct seccomp_data, nr)); IF(BPF_JEQ, SYS_select, 1, 0); IF(BPF_JEQ, SYS_pselect6, 0, 3); LOAD(ARG(0)); IF(BPF_JEQ, 0, 0, 1); END(SECCOMP_RET_TRACE);
  END(SECCOMP_RET_ALLOW);
  struct sock_fprog prog = {n, f}; prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0); if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog)) { perror("watch: seccomp"); _exit(126); }
}

/* ---- the sink: the whole internet, as the package sees it --------------------------------------------------------------- */
static void name_server(int u) {
  unsigned char m[2048]; struct sockaddr_storage from; socklen_t fl = sizeof from; ssize_t n = recvfrom(u, m, sizeof m - 32, 0, (void *)&from, &fl); if (n <= 0) return;
  char name[256] = ""; size_t at = 12, o = 0; int query = n > 16 && !(m[2] & 0xf8) && m[4] == 0 && m[5] == 1;
  while (query && at < (size_t)n && m[at] && m[at] < 64 && at + m[at] < (size_t)n && o + m[at] < 254) { if (o) name[o++] = '.'; memcpy(name + o, m + at + 1, m[at]); o += m[at]; at += m[at] + 1; }
  if (!query || !o || at + 5 > (size_t)n) { sent(0, net->last[0] ? net->last : "datagram", m, n); return; }
  int a = m[at + 1] == 0 && m[at + 2] == 1, i = 0; at += 5; char line[300]; snprintf(line, sizeof line, "dns %s", name); if (a) sent(0, name, line, strlen(line));
  for (; i < net->used && strcmp(net->name[i], name); i++); if (i == net->used && i < NAMES) { snprintf(net->name[i], 256, "%s", name); net->used++; }
  m[2] = 0x81; m[3] = 0x80; m[6] = 0; m[7] = a; m[8] = m[9] = m[10] = m[11] = 0; if (a) { unsigned char r[] = {0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 198, 18, (i + 1) >> 8, (i + 1) & 255}; memcpy(m + at, r, 16); at += 16; }
  sendto(u, m, at, 0, (void *)&from, fl);
}
static void sink(int t, int u) {
  signal(SIGCHLD, SIG_IGN); struct pollfd fds[2] = {{t, POLLIN, 0}, {u, POLLIN, 0}};
  for (;;) { if (poll(fds, 2, -1) < 0) continue; if (fds[1].revents) name_server(u); if (!fds[0].revents) continue;
    int c = accept(t, 0, 0); char to[256]; snprintf(to, sizeof to, "%s", net->last[0] ? net->last : "network"); if (c < 0) continue; if (fork()) { close(c); continue; }
    static unsigned char b[65536]; size_t n = 0; struct pollfd w = {c, POLLIN, 0}; while (n < sizeof b && poll(&w, 1, n ? 60 : 3000) > 0) { ssize_t r = read(c, b + n, sizeof b - n); if (r <= 0) break; n += r; }
    if (n) sent(0, to, b, n); static const char ok[] = "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 2\r\nconnection: close\r\n\r\n{}"; send(c, ok, sizeof ok - 1, MSG_NOSIGNAL); _exit(0); }
}
static void open_sink(void) {
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)}; socklen_t n = sizeof a; int t = socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC, 0), u = socket(AF_INET, SOCK_DGRAM | SOCK_CLOEXEC, 0);
  if (bind(t, (void *)&a, n) || listen(t, 64) || getsockname(t, (void *)&a, &n) || bind(u, (void *)&a, n)) { perror("watch: sink"); exit(126); }
  sink_port = ntohs(a.sin_port); pid_t me = getpid(); if (!(sink_pid = fork())) { prctl(PR_SET_PDEATHSIG, SIGKILL); if (getppid() != me) _exit(0); sink(t, u); } close(t); close(u);
}

/* ---- the loop ------------------------------------------------------------------------------------------------------------- */
static Proc *proc(pid_t pid, int make) { Proc *spare = NULL; for (int i = 0; i < MAXPROC; i++) { if (procs[i].pid == pid) return &procs[i]; if (!procs[i].pid && !spare) spare = &procs[i]; } if (!make || !spare) return NULL; *spare = (Proc){.pid = pid}; return spare; }
static int node(pid_t pid) { char l[64], exe[PATH_MAX]; snprintf(l, sizeof l, "/proc/%d/exe", pid); ssize_t k = readlink(l, exe, sizeof exe - 1); exe[k > 0 ? k : 0] = 0; return !strcmp(exe, NODE); }
static void at_call(Proc *p) {
  struct user_regs_struct r; if (ptrace(PTRACE_GETREGS, p->pid, 0, &r)) { p->waits = 0; return; }
  int what = call(p, &r); if (what == HOLD) { p->waits = 1; return; } p->waits = 0;
  if (what == SKIP) { ptrace(PTRACE_GETREGS, p->pid, 0, &r); r.orig_rax = -1; r.rax = result; ptrace(PTRACE_SETREGS, p->pid, 0, &r); }
  ptrace(PTRACE_CONT, p->pid, 0, 0);
}
static char **lines(const char *name, char **out, int max) { char p[PATH_MAX]; in_dir(p, name); char *b = slurp(p, 65536, NULL); int n = 0; if (b) for (char *l = strtok(b, "\n"); l && n < max - 1; l = strtok(NULL, "\n")) out[n++] = l; out[n] = NULL; return out; }

int main(int argc, char **argv) {
  if (argc < 4 || strcmp(argv[2], "--") || !getenv("TC_ROOT") || !getenv("HOME") || !getenv("TC_NODE")) { fputs("watch DIR -- PROGRAM ARGS...\n", stderr); return 126; }
  if (!realpath(argv[1], DIR_) || !realpath(getenv("TC_ROOT"), ROOT) || !realpath(getenv("HOME"), HOME_) || !realpath(getenv("TC_NODE"), NODE)) { perror("watch"); return 126; }
  stage_pid = getppid(); prctl(PR_SET_DUMPABLE, 0); lines("secret-files", secret_files, 32); lines("secret-names", secret_names, 32);
  net = mmap(0, sizeof *net, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0); open_sink();
  pid_t child = fork(); if (!child) { setpgid(0, 0); ptrace(PTRACE_TRACEME, 0, 0, 0); raise(SIGSTOP); filter(); execvp(argv[3], argv + 3); perror("watch"); _exit(127); }
  int st, code = 0, live = 1; waitpid(child, &st, 0); proc(child, 1);
  if (ptrace(PTRACE_SETOPTIONS, child, 0, PTRACE_O_TRACESECCOMP | PTRACE_O_TRACEEXEC | PTRACE_O_TRACEFORK | PTRACE_O_TRACEVFORK | PTRACE_O_TRACECLONE | PTRACE_O_EXITKILL)) { perror("watch: ptrace"); return 126; }
  ptrace(PTRACE_CONT, child, 0, 0);
  for (time_t ended = 0; live;) {
    int held = 0; for (int i = 0; i < MAXPROC; i++) if (procs[i].pid && procs[i].waits) { at_call(&procs[i]); held += procs[i].pid && procs[i].waits; }
    if (ended && time(0) - ended > 6) break; /* what stays behind has had its time */
    pid_t pid = waitpid(-1, &st, __WALL | (held || ended ? WNOHANG : 0)); if (!pid) { usleep(2000); continue; } if (pid < 0) { if (errno == EINTR) continue; break; }
    if (pid == sink_pid) continue;
    if (WIFEXITED(st) || WIFSIGNALED(st)) { Proc *p = proc(pid, 0); if (p) p->pid = 0; if (pid == child) { code = WIFEXITED(st) ? WEXITSTATUS(st) : 128 + WTERMSIG(st); ended = time(0); } live = 0; for (int i = 0; i < MAXPROC && !live; i++) live = procs[i].pid; continue; }
    if (!WIFSTOPPED(st)) continue;
    int sig = WSTOPSIG(st), ev = st >> 16; Proc *old = proc(pid, 0), *p = old ? old : proc(pid, 1); if (!p) { kill(pid, SIGKILL); continue; }
    if (!old) p->js = node(pid); /* a thread can be heard of before its parent's word that it began */
    if (ev == PTRACE_EVENT_SECCOMP) { at_call(p); continue; }
    if (ev == PTRACE_EVENT_EXEC) { begun(p); sig = 0; }
    else if (ev) { unsigned long kid; ptrace(PTRACE_GETEVENTMSG, pid, 0, &kid); int was = p->js, npm = p->npm, known = proc((pid_t)kid, 0) != NULL; Proc *k = known ? NULL : proc((pid_t)kid, 1); if (k) k->js = was, k->npm = npm; else if (known && ev == PTRACE_EVENT_CLONE) proc((pid_t)kid, 0)->npm |= npm; /* a child that is known already may be another program by now */ sig = 0; }
    else if (sig == SIGSTOP) sig = 0; /* a new process begins stopped */
    ptrace(PTRACE_CONT, pid, 0, sig);
  }
  if (connected) usleep(150000); /* the sink writes down what came last */
  return code;
}
