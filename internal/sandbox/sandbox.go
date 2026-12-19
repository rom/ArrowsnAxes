// Package sandbox confines the running ArrowsnAxes server on Linux.
//
// It is applied after all listening sockets are open, the TLS certificate
// is loaded and the high score file is open. Mechanisms, in order:
//
//  1. privilege drop to an unprivileged user/group (only when started as
//     root, so that ports below 1024 can be bound first)
//  2. RLIMIT_CORE=0 and PR_SET_DUMPABLE=0 (no core dumps, no ptrace attach)
//  3. PR_SET_NO_NEW_PRIVS on every thread
//  4. Landlock: file system access limited to the read-only paths (web
//     directory, certificate directories, time zone data) and the
//     read-write data directory; TCP bind limited to the listening ports and
//     TCP connect forbidden (Landlock ABI >= 4); abstract unix sockets and
//     signals scoped (ABI >= 6)
//  5. dropping all capabilities (effective, permitted, inheritable,
//     ambient, and the bounding set when possible) on every thread
//  6. a seccomp-bpf allow list, synchronised to all threads: only the
//     system calls the Go runtime and an HTTP(S) server use are permitted;
//     everything else fails with EPERM (or kills the process)
//
// Go is multi-threaded before main runs and most of these attributes are
// per thread, so per-thread operations use syscall.AllThreadsSyscall
// (requires CGO_ENABLED=0) and seccomp uses SECCOMP_FILTER_FLAG_TSYNC.
package sandbox

import "log/slog"

// Options selects what to apply.
type Options struct {
	// User / Group to switch to when running as root ("" = keep).
	User, Group string

	NoNewPrivs bool
	Landlock   bool
	Seccomp    bool
	DropCaps   bool

	// SeccompKill kills the process on a forbidden system call instead of
	// failing the call with EPERM.
	SeccompKill bool

	// ReadOnly and ReadWrite are paths (files or directories) that remain
	// accessible under Landlock. Everything else is denied.
	ReadOnly  []string
	ReadWrite []string
	// BindPorts are the TCP ports the process may bind.
	BindPorts []int

	// Strict turns "mechanism unavailable" warnings into errors.
	Strict bool

	Log *slog.Logger
}

// Report describes what was actually applied.
type Report struct {
	UserSwitched bool
	NoNewPrivs   bool
	LandlockABI  int // 0 = not applied
	CapsDropped  bool
	Seccomp      bool
}
