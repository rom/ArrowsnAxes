// Package server implements the HTTP side of ArrowsnAxes: the static
// client, the configuration and high score API, the health check and the
// security headers.
package server

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rom/ArrowsnAxes/internal/config"
	"github.com/rom/ArrowsnAxes/internal/scores"
)

// MaxBody is the largest accepted request body.
const MaxBody = 4 << 10

// Server holds the handler's dependencies.
type Server struct {
	cfg     config.Config
	version string
	store   *scores.Store
	static  fs.FS
	log     *slog.Logger
	proxies []netip.Prefix
	limiter *limiter
	csp     string
	etags   sync.Map // path -> etag
	now     func() time.Time
}

// New builds the server. static is the client file system (root = web root).
func New(cfg config.Config, version string, store *scores.Store, static fs.FS, log *slog.Logger) (*Server, error) {
	px, err := cfg.ProxyPrefixes()
	if err != nil {
		return nil, err
	}
	if log == nil {
		log = slog.Default()
	}
	s := &Server{
		cfg: cfg, version: version, store: store, static: static, log: log, proxies: px,
		limiter: newLimiter(float64(cfg.ScoreRate)/60, float64(cfg.ScoreBurst)),
		now:     time.Now,
	}
	s.csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; " +
		"connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; " +
		"form-action 'self'; frame-ancestors " + cfg.FrameAncestors
	return s, nil
}

// Handler returns the root handler.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		io.WriteString(w, "ok\n")
	})
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("GET /api/scores", s.handleScores)
	mux.HandleFunc("POST /api/scores", s.handleSubmit)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		jsonError(w, http.StatusNotFound, "not found")
	})
	mux.HandleFunc("/", s.handleStatic)
	return s.headers(mux)
}

func (s *Server) headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", s.csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), "+
			"serial=(), hid=(), interest-cohort=(), gamepad=(self), fullscreen=(self), autoplay=(self), accelerometer=(self), gyroscope=(self), screen-wake-lock=(self)")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		if r.TLS != nil {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

type configResponse struct {
	Title          string   `json:"title"`
	Version        string   `json:"version"`
	Demo           bool     `json:"demo"`
	Difficulty     string   `json:"difficulty"`
	Difficulties   []string `json:"difficulties"`
	StartLevel     int      `json:"startLevel"`
	MaxLevel       int      `json:"maxLevel"`
	MusicVolume    int      `json:"musicVolume"`
	SfxVolume      int      `json:"sfxVolume"`
	AttractTimeout int      `json:"attractTimeout"`
	MaxScores      int      `json:"maxScores"`
	Language       string   `json:"language"`
	Languages      []string `json:"languages"`
}

func (s *Server) handleConfig(w http.ResponseWriter, r *http.Request) {
	c := s.cfg
	writeJSON(w, http.StatusOK, configResponse{
		Title: c.Title, Version: s.version, Demo: c.Demo, Difficulty: c.Difficulty,
		Difficulties: config.Difficulties, StartLevel: c.StartLevel, MaxLevel: config.MaxLevel,
		MusicVolume: c.MusicVolume, SfxVolume: c.SfxVolume, AttractTimeout: c.AttractTimeout,
		MaxScores: c.MaxScores, Language: c.Language, Languages: config.Languages,
	})
}

type listResponse struct {
	Entries []scores.Entry `json:"entries"`
}

func (s *Server) handleScores(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	d := q.Get("difficulty")
	if d == "" {
		d = "all"
	}
	if d != "all" && !config.ValidDifficulty(d) {
		jsonError(w, http.StatusBadRequest, "unknown difficulty")
		return
	}
	limit := s.cfg.MaxScores
	if l := q.Get("limit"); l != "" {
		n, err := strconv.Atoi(l)
		if err != nil || n < 1 || n > 100 {
			jsonError(w, http.StatusBadRequest, "limit must be 1-100")
			return
		}
		limit = n
	}
	writeJSON(w, http.StatusOK, listResponse{Entries: s.store.List(d, limit)})
}

type submitResponse struct {
	Accepted bool           `json:"accepted"`
	Rank     int            `json:"rank"`
	Entries  []scores.Entry `json:"entries"`
}

func (s *Server) handleSubmit(w http.ResponseWriter, r *http.Request) {
	if ct := r.Header.Get("Content-Type"); ct != "" {
		if mt, _, _ := mime.ParseMediaType(ct); mt != "application/json" && mt != "text/plain" {
			jsonError(w, http.StatusUnsupportedMediaType, "expected application/json")
			return
		}
	}
	ip := s.ClientIP(r)
	if !s.limiter.allow(ip.String(), s.now()) {
		w.Header().Set("Retry-After", "15")
		jsonError(w, http.StatusTooManyRequests, "too many score submissions, slow down")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBody))
	if err != nil {
		jsonError(w, http.StatusRequestEntityTooLarge, "body too large")
		return
	}
	var sub scores.Submission
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&sub); err != nil {
		jsonError(w, http.StatusBadRequest, "malformed JSON")
		return
	}
	e, err := scores.Normalize(sub, s.now())
	if err != nil {
		jsonError(w, http.StatusBadRequest, err.Error())
		return
	}
	rank, list, err := s.store.Add(e)
	if err != nil {
		s.log.Error("saving high scores", "err", err)
		jsonError(w, http.StatusInternalServerError, "could not save the score")
		return
	}
	s.log.Info("score submitted", "name", e.Name, "score", e.Score, "level", e.Level,
		"difficulty", e.Difficulty, "discipline", e.Discipline, "rank", rank, "client", ip.String())
	writeJSON(w, http.StatusOK, submitResponse{Accepted: rank > 0, Rank: rank, Entries: list})
}

// ClientIP returns the client address: the peer, or, when the peer is a
// trusted proxy, the right-most X-Forwarded-For entry that is not a
// trusted proxy itself.
func (s *Server) ClientIP(r *http.Request) netip.Addr {
	peer := parseHostAddr(r.RemoteAddr)
	if !s.trusted(peer) {
		return peer
	}
	xff := r.Header.Values("X-Forwarded-For")
	var hops []string
	for _, v := range xff {
		hops = append(hops, strings.Split(v, ",")...)
	}
	for i := len(hops) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			break
		}
		a = a.Unmap()
		if !s.trusted(a) {
			return a
		}
		peer = a
	}
	return peer
}

func (s *Server) trusted(a netip.Addr) bool {
	if !a.IsValid() {
		return false
	}
	for _, p := range s.proxies {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

func parseHostAddr(hp string) netip.Addr {
	host, _, err := net.SplitHostPort(hp)
	if err != nil {
		host = hp
	}
	a, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	return a.Unmap()
}

// --- static files ------------------------------------------------------

func (s *Server) handleStatic(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	p := path.Clean("/" + r.URL.Path)
	if strings.HasSuffix(p, "/") {
		p += "index.html"
	}
	name := strings.TrimPrefix(p, "/")
	if name == "" {
		name = "index.html"
	}
	// No hidden files.
	for _, seg := range strings.Split(name, "/") {
		if strings.HasPrefix(seg, ".") {
			http.NotFound(w, r)
			return
		}
	}
	f, err := s.static.Open(name)
	if err == nil {
		if st, e := f.Stat(); e == nil && st.IsDir() {
			f.Close()
			name = path.Join(name, "index.html")
			f, err = s.static.Open(name)
		}
	}
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			http.NotFound(w, r)
		} else {
			http.Error(w, "error", http.StatusInternalServerError)
		}
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	rs, ok := f.(io.ReadSeeker)
	var data []byte
	if !ok {
		if data, err = io.ReadAll(f); err != nil {
			http.Error(w, "error", http.StatusInternalServerError)
			return
		}
		rs = bytes.NewReader(data)
	}
	h := w.Header()
	if ct := mime.TypeByExtension(path.Ext(name)); ct != "" {
		h.Set("Content-Type", ct)
	} else {
		h.Set("Content-Type", contentType(path.Ext(name)))
	}
	if path.Ext(name) == ".html" {
		h.Set("Cache-Control", "no-store")
	} else {
		h.Set("Cache-Control", "no-cache")
		if et := s.etag(name, st, rs); et != "" {
			h.Set("ETag", et)
		}
	}
	http.ServeContent(w, r, name, st.ModTime(), rs)
}

// etag hashes the file content once per (path, size, mtime).
func (s *Server) etag(name string, st fs.FileInfo, rs io.ReadSeeker) string {
	key := name + "\x00" + strconv.FormatInt(st.Size(), 10) + "\x00" + st.ModTime().String()
	if v, ok := s.etags.Load(key); ok {
		return v.(string)
	}
	h := sha256.New()
	if _, err := io.Copy(h, rs); err != nil {
		return ""
	}
	if _, err := rs.Seek(0, io.SeekStart); err != nil {
		return ""
	}
	et := `"` + hex.EncodeToString(h.Sum(nil)[:12]) + `"`
	s.etags.Store(key, et)
	return et
}

func contentType(ext string) string {
	switch strings.ToLower(ext) {
	case ".js", ".mjs":
		return "text/javascript; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".html":
		return "text/html; charset=utf-8"
	case ".json", ".map":
		return "application/json"
	case ".webmanifest":
		return "application/manifest+json"
	case ".svg":
		return "image/svg+xml"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".ogg":
		return "audio/ogg"
	case ".mp3":
		return "audio/mpeg"
	case ".wav":
		return "audio/wav"
	case ".woff2":
		return "font/woff2"
	case ".ico":
		return "image/x-icon"
	}
	return "application/octet-stream"
}

// RegisterMIME sets the types the client uses, independent of the host's
// /etc/mime.types (which is unreadable inside the sandbox anyway).
func RegisterMIME() {
	for _, e := range []string{".js", ".mjs", ".css", ".html", ".json", ".webmanifest", ".svg", ".png", ".webp", ".jpg", ".ogg", ".mp3", ".wav", ".woff2", ".ico"} {
		_ = mime.AddExtensionType(e, contentType(e))
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func jsonError(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

// --- rate limiting -------------------------------------------------------

type bucket struct {
	tokens float64
	last   time.Time
}

type limiter struct {
	mu      sync.Mutex
	rate    float64 // tokens per second
	burst   float64
	buckets map[string]*bucket
	sweep   time.Time
}

func newLimiter(rate, burst float64) *limiter {
	return &limiter{rate: rate, burst: burst, buckets: map[string]*bucket{}}
}

func (l *limiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now.Sub(l.sweep) > time.Minute {
		full := time.Duration(l.burst / l.rate * float64(time.Second))
		for k, b := range l.buckets {
			if now.Sub(b.last) > full {
				delete(l.buckets, k)
			}
		}
		l.sweep = now
	}
	b, ok := l.buckets[key]
	if !ok {
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[key] = b
	}
	b.tokens += now.Sub(b.last).Seconds() * l.rate
	if b.tokens > l.burst {
		b.tokens = l.burst
	}
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}
