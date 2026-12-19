package config

import (
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaultsValid(t *testing.T) {
	c := Default()
	if err := c.Validate(); err != nil {
		t.Fatal(err)
	}
}

func TestPrecedence(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "c.json")
	os.WriteFile(p, []byte(`{"port": 9000, "title": "File", "difficulty": "hard", "musicVolume": 10}`), 0o600)
	c, o, err := Load([]string{"-config", p, "-port", "9100", "-demo"},
		env(map[string]string{"ARROWSNAXES_PORT": "9050", "ARROWSNAXES_TITLE": "Env", "ARROWSNAXES_TRUSTED_PROXIES": "10.0.0.0/8, 192.168.1.1"}), io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if o.ConfigPath != p {
		t.Fatal("config path", o.ConfigPath)
	}
	if c.Port != 9100 || c.Title != "Env" || c.Difficulty != "hard" || c.MusicVolume != 10 || !c.Demo {
		t.Fatalf("precedence wrong: %+v", c)
	}
	if !reflect.DeepEqual(c.TrustedProxies, []string{"10.0.0.0/8", "192.168.1.1"}) {
		t.Fatal(c.TrustedProxies)
	}
	px, err := c.ProxyPrefixes()
	if err != nil || len(px) != 2 {
		t.Fatal(px, err)
	}
}

func TestUnknownKeyRejected(t *testing.T) {
	p := filepath.Join(t.TempDir(), "c.json")
	os.WriteFile(p, []byte(`{"prot": 1}`), 0o600)
	if _, _, err := Load([]string{"-config=" + p}, env(nil), io.Discard); err == nil || !strings.Contains(err.Error(), "prot") {
		t.Fatal("expected unknown field error, got", err)
	}
}

func TestValidation(t *testing.T) {
	for _, args := range [][]string{
		{"-port", "0"}, {"-difficulty", "nightmare"}, {"-start-level", "41"}, {"-music-volume", "101"},
		{"-tls-cert", "x"}, {"-http-redirect-port", "80"}, {"-trusted-proxies", "nope"},
		{"-frame-ancestors", "'self'; script-src *"}, {"-log-level", "loud"}, {"-max-scores", "0"},
		{"-seccomp-action", "log"}, {"-title", "<script>"}, {"extra"},
	} {
		if _, _, err := Load(args, env(nil), io.Discard); err == nil {
			t.Errorf("%v: expected error", args)
		}
	}
}

func TestEnvName(t *testing.T) {
	for k, want := range map[string]string{"dataDir": "ARROWSNAXES_DATA_DIR", "tlsCert": "ARROWSNAXES_TLS_CERT",
		"httpRedirectPort": "ARROWSNAXES_HTTP_REDIRECT_PORT", "port": "ARROWSNAXES_PORT", "sfxVolume": "ARROWSNAXES_SFX_VOLUME"} {
		if got := EnvName(k); got != want {
			t.Errorf("%s: %s want %s", k, got, want)
		}
	}
}

func TestExampleConfigComplete(t *testing.T) {
	p := filepath.Join("..", "..", "configs", "arrowsnaxes.json")
	b, err := os.ReadFile(p)
	if err != nil {
		t.Skip(err)
	}
	for _, k := range Keys() {
		if !strings.Contains(string(b), `"`+k+`"`) {
			t.Errorf("example config lacks %q", k)
		}
	}
	if _, _, err := Load([]string{"-config", p}, env(nil), io.Discard); err != nil {
		t.Fatal(err)
	}
}

func TestLanguage(t *testing.T) {
	c, _, err := Load([]string{"-lang", "sv"}, func(string) string { return "" }, io.Discard)
	if err != nil || c.Language != "sv" {
		t.Fatalf("lang flag: %v %q", err, c.Language)
	}
	c, _, err = Load(nil, func(k string) string {
		if k == "ARROWSNAXES_LANGUAGE" {
			return "en"
		}
		return ""
	}, io.Discard)
	if err != nil || c.Language != "en" {
		t.Fatalf("lang env: %v %q", err, c.Language)
	}
	if _, _, err = Load([]string{"-lang", "de"}, func(string) string { return "" }, io.Discard); err == nil {
		t.Fatal("unsupported language accepted")
	}
}
