package server

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/rom/ArrowsnAxes/internal/config"
	"github.com/rom/ArrowsnAxes/internal/scores"
)

func newTest(t *testing.T, mod func(*config.Config)) (*Server, http.Handler) {
	t.Helper()
	cfg := config.Default()
	if mod != nil {
		mod(&cfg)
	}
	st, err := scores.Open(t.TempDir(), cfg.MaxScores)
	if err != nil {
		t.Fatal(err)
	}
	files := fstest.MapFS{
		"index.html":   {Data: []byte("<!doctype html><title>t</title>")},
		"js/game.js":   {Data: []byte("console.log(1)")},
		"css/game.css": {Data: []byte("body{}")},
		".secret":      {Data: []byte("x")},
	}
	s, err := New(cfg, "test", st, files, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	return s, s.Handler()
}

func do(h http.Handler, method, target, body string, hdr ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	for i := 0; i+1 < len(hdr); i += 2 {
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestHealthAndHeaders(t *testing.T) {
	_, h := newTest(t, nil)
	w := do(h, "GET", "/healthz", "")
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != "ok" {
		t.Fatal(w.Code, w.Body.String())
	}
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "script-src 'self'") || !strings.Contains(csp, "frame-ancestors *") {
		t.Fatal(csp)
	}
	if w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("X-Frame-Options") != "" {
		t.Fatal(w.Header())
	}
}

func TestStatic(t *testing.T) {
	_, h := newTest(t, nil)
	w := do(h, "GET", "/", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "<title>") || w.Header().Get("Cache-Control") != "no-store" ||
		!strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
		t.Fatal(w.Code, w.Header())
	}
	w = do(h, "GET", "/js/game.js", "")
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") {
		t.Fatal(w.Code, w.Header())
	}
	et := w.Header().Get("ETag")
	if et == "" {
		t.Fatal("no etag")
	}
	if w = do(h, "GET", "/js/game.js", "", "If-None-Match", et); w.Code != 304 {
		t.Fatal("expected 304, got", w.Code)
	}
	for _, p := range []string{"/.secret", "/nope.js", "/../../etc/passwd", "/js/../.secret"} {
		// the mux answers unclean paths with a redirect to the clean one
		if w = do(h, "GET", p, ""); w.Code != 404 && w.Code != 301 {
			t.Errorf("%s: %d", p, w.Code)
		}
	}
	if w = do(h, "POST", "/", ""); w.Code != 405 {
		t.Fatal(w.Code)
	}
}

func TestConfigAPI(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.Demo = true; c.Difficulty = "insane" })
	w := do(h, "GET", "/api/config", "")
	var r map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil {
		t.Fatal(err)
	}
	if r["demo"] != true || r["difficulty"] != "insane" || r["maxLevel"].(float64) != 40 || r["version"] != "test" {
		t.Fatal(r)
	}
}

type listResp struct {
	Accepted bool           `json:"accepted"`
	Rank     int            `json:"rank"`
	Entries  []scores.Entry `json:"entries"`
}

func TestScores(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.ScoreBurst = 100; c.MaxScores = 2 })
	post := func(body string) (int, listResp) {
		w := do(h, "POST", "/api/scores", body, "Content-Type", "application/json")
		var r listResp
		json.Unmarshal(w.Body.Bytes(), &r)
		return w.Code, r
	}
	code, r := post(`{"name":"Robin","score":5000,"level":3,"difficulty":"hard","discipline":"archery"}`)
	if code != 200 || !r.Accepted || r.Rank != 1 || len(r.Entries) != 1 {
		t.Fatal(code, r)
	}
	post(`{"name":"Tell","score":7000,"level":3,"difficulty":"hard","discipline":"archery"}`)
	code, r = post(`{"name":"Low","score":1,"level":1,"difficulty":"hard"}`)
	if code != 200 || r.Accepted || r.Rank != 0 {
		t.Fatal(code, r)
	}
	post(`{"name":"Easy","score":9000,"level":1,"difficulty":"easy","discipline":"darts"}`)
	for _, bad := range []string{`{"name":"x","score":1,"level":1,"difficulty":"nope"}`, `{bad`,
		`{"name":"x","score":1,"level":1,"difficulty":"easy","admin":true}`, `{"name":"x","score":99999999,"level":1,"difficulty":"easy"}`,
		`{"name":"` + strings.Repeat("x", 5000) + `"}`} {
		if code, _ := post(bad); code != 400 && code != 413 {
			t.Errorf("%.40s: %d", bad, code)
		}
	}
	w := do(h, "GET", "/api/scores?difficulty=hard", "")
	var l listResp
	json.Unmarshal(w.Body.Bytes(), &l)
	if len(l.Entries) != 2 || l.Entries[0].Name != "Tell" || l.Entries[0].Date.IsZero() {
		t.Fatal(l)
	}
	w = do(h, "GET", "/api/scores?difficulty=all", "")
	json.Unmarshal(w.Body.Bytes(), &l)
	if len(l.Entries) != 2 || l.Entries[0].Name != "Easy" {
		t.Fatal(l)
	}
	if w = do(h, "GET", "/api/scores?difficulty=x", ""); w.Code != 400 {
		t.Fatal(w.Code)
	}
	if w = do(h, "GET", "/api/scores?limit=1000", ""); w.Code != 400 {
		t.Fatal(w.Code)
	}
	if w = do(h, "POST", "/api/scores", "{}", "Content-Type", "application/x-www-form-urlencoded"); w.Code != 415 {
		t.Fatal(w.Code)
	}
}

func TestRateLimit(t *testing.T) {
	s, h := newTest(t, nil) // 5/min, burst 3
	now := time.Unix(1e9, 0)
	s.now = func() time.Time { return now }
	body := `{"name":"x","score":1,"level":1,"difficulty":"easy"}`
	for i := 0; i < 3; i++ {
		if w := do(h, "POST", "/api/scores", body); w.Code != 200 {
			t.Fatal(i, w.Code)
		}
	}
	if w := do(h, "POST", "/api/scores", body); w.Code != 429 {
		t.Fatal(w.Code)
	}
	now = now.Add(13 * time.Second)
	if w := do(h, "POST", "/api/scores", body); w.Code != 200 {
		t.Fatal("refill", w.Code)
	}
}

func TestClientIP(t *testing.T) {
	s, _ := newTest(t, func(c *config.Config) { c.TrustedProxies = []string{"10.0.0.0/8"} })
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "10.1.1.1:1234"
	r.Header.Set("X-Forwarded-For", "6.6.6.6, 1.2.3.4, 10.2.2.2")
	if ip := s.ClientIP(r).String(); ip != "1.2.3.4" {
		t.Fatal(ip)
	}
	r.RemoteAddr = "8.8.8.8:1"
	if ip := s.ClientIP(r).String(); ip != "8.8.8.8" {
		t.Fatal("untrusted peer must not be able to spoof", ip)
	}
}
