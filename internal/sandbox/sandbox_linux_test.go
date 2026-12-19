//go:build linux

package sandbox

import (
	"errors"
	"io"
	"log/slog"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"syscall"
	"testing"
)

// The sandbox is irreversible, so it is exercised in a child process: the
// test binary re-executes itself with SANDBOX_CHILD set.
func TestMain(m *testing.M) {
	if os.Getenv("SANDBOX_CHILD") != "" {
		os.Exit(child())
	}
	os.Exit(m.Run())
}

func child() int {
	allowed := os.Getenv("SANDBOX_ALLOWED")
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 10
	}
	port := ln.Addr().(*net.TCPAddr).Port
	rep, err := Apply(Options{
		NoNewPrivs: true, Landlock: true, Seccomp: true, DropCaps: true,
		ReadWrite: []string{allowed}, BindPorts: []int{port},
		Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
	if errors.Is(err, errCgo) {
		return 77
	}
	if err != nil {
		return 11
	}
	// allowed directory: atomic write (temp + rename) must work
	tmp := filepath.Join(allowed, ".tmp")
	if err := os.WriteFile(tmp, []byte("x"), 0o600); err != nil {
		return 12
	}
	if err := os.Rename(tmp, filepath.Join(allowed, "ok")); err != nil {
		return 16
	}
	if rep.LandlockABI > 0 {
		if _, err := os.ReadFile("/etc/hostname"); err == nil {
			if _, err2 := os.Stat("/etc/hostname"); err2 == nil {
				return 13
			}
		}
	}
	if rep.Seccomp {
		if err := exec.Command("/bin/true").Run(); err == nil {
			return 14
		}
		if err := syscall.Setuid(0); err == nil && os.Getuid() != 0 {
			return 15
		}
	}
	// the runtime keeps working: threads, accept on the listener
	var wg sync.WaitGroup
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); b := make([]byte, 1<<20); _ = b }()
	}
	wg.Wait()
	go func() {
		c, err := ln.Accept()
		if err == nil {
			c.Write([]byte("hi"))
			c.Close()
		}
	}()
	return 0
}

func TestSandboxInChild(t *testing.T) {
	dir := t.TempDir()
	cmd := exec.Command(os.Args[0], "-test.run=^$")
	cmd.Env = append(os.Environ(), "SANDBOX_CHILD=1", "SANDBOX_ALLOWED="+dir)
	out, err := cmd.CombinedOutput()
	code := 0
	if ee, ok := err.(*exec.ExitError); ok {
		code = ee.ExitCode()
	} else if err != nil {
		t.Fatal(err)
	}
	switch code {
	case 0:
	case 77:
		t.Skip("test binary built with cgo; run with CGO_ENABLED=0")
	default:
		t.Fatalf("sandbox child failed with code %d: %s", code, out)
	}
	if _, err := os.Stat(filepath.Join(dir, "ok")); err != nil {
		t.Fatal("child could not write to allowed dir")
	}
}

func TestFilterShape(t *testing.T) {
	for _, kill := range []bool{false, true} {
		f := buildFilter(kill)
		if len(f) < 50 || len(f) > 4096 {
			t.Fatalf("filter length %d", len(f))
		}
		if f[len(f)-1].K != 0x7fff0000 {
			t.Fatal("last instruction must allow")
		}
	}
	for _, nr := range AllowedSyscalls() {
		for _, bad := range []uintptr{syscall.SYS_EXECVE, syscall.SYS_PTRACE, syscall.SYS_MOUNT, syscall.SYS_SETUID} {
			if nr == bad {
				t.Fatalf("syscall %d must not be allowed", nr)
			}
		}
	}
}
