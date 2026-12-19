// Command arrowsnaxes serves the ArrowsnAxes browser game: the client, the
// high score API and the health check, optionally over HTTPS, confined by
// a Linux sandbox.
package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/rom/ArrowsnAxes/internal/config"
	"github.com/rom/ArrowsnAxes/internal/sandbox"
	"github.com/rom/ArrowsnAxes/internal/scores"
	"github.com/rom/ArrowsnAxes/internal/server"
	"github.com/rom/ArrowsnAxes/web"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = "dev"

func main() {
	if err := run(); err != nil {
		if errors.Is(err, errHelp) {
			os.Exit(0)
		}
		fmt.Fprintln(os.Stderr, "arrowsnaxes:", err)
		os.Exit(1)
	}
}

var errHelp = errors.New("help")

func run() error {
	cfg, opts, err := config.Load(os.Args[1:], os.Getenv, os.Stderr)
	if errors.Is(err, flag.ErrHelp) {
		return errHelp
	}
	if opts.Version {
		fmt.Println("arrowsnaxes", version)
		return nil
	}
	if err != nil {
		return err
	}
	if opts.PrintConfig {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(cfg)
	}

	log := newLogger(cfg)
	slog.SetDefault(log)
	// Load lazily initialised process state before the sandbox hides the
	// files behind it.
	_ = time.Now().Local().String()
	server.RegisterMIME()

	var static fs.FS = web.Public
	if cfg.WebDir != "" {
		if st, err := os.Stat(cfg.WebDir); err != nil || !st.IsDir() {
			return fmt.Errorf("webDir %q is not a directory", cfg.WebDir)
		}
		static = os.DirFS(cfg.WebDir)
	}
	if _, err := fs.Stat(static, "index.html"); err != nil {
		log.Warn("client has no index.html", "webDir", cfg.WebDir)
	}

	store, err := scores.Open(cfg.DataDir, cfg.MaxScores)
	if err != nil {
		return fmt.Errorf("high scores: %w", err)
	}
	srv, err := server.New(cfg, version, store, static, log)
	if err != nil {
		return err
	}

	// TLS certificate (reloaded on SIGHUP).
	var cert atomic.Pointer[tls.Certificate]
	loadCert := func() error {
		c, err := tls.LoadX509KeyPair(cfg.TLSCert, cfg.TLSKey)
		if err != nil {
			return err
		}
		cert.Store(&c)
		return nil
	}
	if cfg.TLS() {
		if err := loadCert(); err != nil {
			return fmt.Errorf("TLS: %w", err)
		}
	}

	addr := net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.Port))
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return err
	}
	var redirLn net.Listener
	if cfg.HTTPRedirectPort != 0 {
		if redirLn, err = net.Listen("tcp", net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.HTTPRedirectPort))); err != nil {
			return err
		}
	}

	if cfg.Sandbox {
		ro := []string{"/etc/localtime", "/usr/share/zoneinfo"}
		if cfg.WebDir != "" {
			ro = append(ro, cfg.WebDir)
		}
		if cfg.TLS() {
			// Directories, not files: certificate renewals replace the files.
			ro = append(ro, filepath.Dir(cfg.TLSCert), filepath.Dir(cfg.TLSKey))
			for _, p := range []string{cfg.TLSCert, cfg.TLSKey} {
				if r, err := filepath.EvalSymlinks(p); err == nil {
					ro = append(ro, filepath.Dir(r))
				}
			}
		}
		ports := []int{cfg.Port}
		if cfg.HTTPRedirectPort != 0 {
			ports = append(ports, cfg.HTTPRedirectPort)
		}
		rep, err := sandbox.Apply(sandbox.Options{
			User: cfg.User, Group: cfg.Group,
			NoNewPrivs: true, Landlock: true, Seccomp: true, DropCaps: true,
			SeccompKill: cfg.SeccompAction == "kill",
			ReadOnly:    ro, ReadWrite: []string{cfg.DataDir}, BindPorts: ports,
			Strict: cfg.SandboxStrict, Log: log,
		})
		if err != nil {
			return fmt.Errorf("sandbox: %w", err)
		}
		log.Info("sandbox applied", "userSwitched", rep.UserSwitched, "noNewPrivs", rep.NoNewPrivs,
			"landlockABI", rep.LandlockABI, "capsDropped", rep.CapsDropped, "seccomp", rep.Seccomp)
	} else {
		log.Warn("sandbox disabled")
	}

	hs := &http.Server{
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    32 << 10,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}
	scheme := "http"
	if cfg.TLS() {
		scheme = "https"
		hs.TLSConfig = &tls.Config{
			MinVersion: tls.VersionTLS12,
			GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
				return cert.Load(), nil
			},
		}
		ln = tls.NewListener(ln, hs.TLSConfig)
	}

	var redir *http.Server
	if redirLn != nil {
		port := cfg.Port
		redir = &http.Server{
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       10 * time.Second,
			WriteTimeout:      10 * time.Second,
			MaxHeaderBytes:    8 << 10,
			ErrorLog:          hs.ErrorLog,
			Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				host, _, err := net.SplitHostPort(r.Host)
				if err != nil {
					host = r.Host
				}
				if host == "" {
					http.Error(w, "missing host", http.StatusBadRequest)
					return
				}
				target := "https://" + host
				if port != 443 {
					target = "https://" + net.JoinHostPort(host, strconv.Itoa(port))
				}
				http.Redirect(w, r, target+r.URL.RequestURI(), http.StatusMovedPermanently)
			}),
		}
		go func() {
			if err := redir.Serve(redirLn); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Error("redirect server", "err", err)
			}
		}()
	}

	errc := make(chan error, 1)
	go func() { errc <- hs.Serve(ln) }()
	log.Info("ArrowsnAxes listening", "url", scheme+"://"+ln.Addr().String()+"/", "version", version,
		"dataDir", cfg.DataDir, "demo", cfg.Demo)

	sig := make(chan os.Signal, 2)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM, syscall.SIGHUP)
	for {
		select {
		case err := <-errc:
			if errors.Is(err, http.ErrServerClosed) {
				return nil
			}
			return err
		case s := <-sig:
			if s == syscall.SIGHUP {
				if !cfg.TLS() {
					log.Info("SIGHUP: nothing to reload")
					continue
				}
				if err := loadCert(); err != nil {
					log.Error("SIGHUP: certificate reload failed, keeping the old one", "err", err)
				} else {
					log.Info("SIGHUP: certificate reloaded")
				}
				continue
			}
			log.Info("shutting down", "signal", s.String())
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			if redir != nil {
				_ = redir.Shutdown(ctx)
			}
			err := hs.Shutdown(ctx)
			cancel()
			return err
		}
	}
}

func newLogger(cfg config.Config) *slog.Logger {
	var lvl slog.Level
	_ = lvl.UnmarshalText([]byte(cfg.LogLevel))
	o := &slog.HandlerOptions{Level: lvl}
	if cfg.LogFormat == "json" {
		return slog.New(slog.NewJSONHandler(os.Stderr, o))
	}
	return slog.New(slog.NewTextHandler(os.Stderr, o))
}
