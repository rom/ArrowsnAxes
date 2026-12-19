// Package config loads the ArrowsnAxes server configuration.
//
// Sources, lowest to highest precedence:
//
//  1. built-in defaults (Default)
//  2. a JSON configuration file (-config, or ARROWSNAXES_CONFIG); unknown
//     keys are rejected
//  3. environment variables ARROWSNAXES_<KEY> where <KEY> is the JSON key in
//     upper snake case (dataDir -> ARROWSNAXES_DATA_DIR); lists are comma
//     separated
//  4. command line flags (kebab case: dataDir -> -data-dir)
//
// Every option is declared once, in the Config struct tags, and flags,
// environment variables and JSON keys are derived from it.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/netip"
	"os"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"unicode"
)

// Difficulties are the six difficulty levels, easiest first.
var Difficulties = []string{"super-easy", "easy", "normal", "hard", "super-hard", "insane"}

// ValidDifficulty reports whether d is one of Difficulties.
func ValidDifficulty(d string) bool {
	for _, x := range Difficulties {
		if x == d {
			return true
		}
	}
	return false
}

// MaxLevel is the number of levels in the game.
const MaxLevel = 40

// Config is the effective server configuration.
type Config struct {
	Listen            string   `json:"listen" flag:"listen" usage:"address to listen on (IP or host; empty = all interfaces)"`
	Port              int      `json:"port" flag:"port" usage:"TCP port to listen on"`
	DataDir           string   `json:"dataDir" flag:"data-dir" usage:"directory for persistent data (high scores)"`
	TLSCert           string   `json:"tlsCert" flag:"tls-cert" usage:"TLS certificate (PEM, full chain); HTTPS when set together with -tls-key"`
	TLSKey            string   `json:"tlsKey" flag:"tls-key" usage:"TLS private key (PEM)"`
	HTTPRedirectPort  int      `json:"httpRedirectPort" flag:"http-redirect-port" usage:"with TLS: also listen on this port and redirect HTTP to HTTPS (0 = off)"`
	TrustedProxies    []string `json:"trustedProxies" flag:"trusted-proxies" usage:"CIDRs/IPs of reverse proxies whose X-Forwarded-For is honoured"`
	TrustProxyHeaders bool     `json:"trustProxyHeaders" flag:"trust-proxy-headers" usage:"shorthand: trust X-Forwarded-For from loopback (127.0.0.1, ::1)"`
	FrameAncestors    string   `json:"frameAncestors" flag:"frame-ancestors" usage:"CSP frame-ancestors sources (who may embed the game, e.g. an arcade launcher)"`

	Title          string `json:"title" flag:"title" usage:"game title shown in the browser"`
	Demo           bool   `json:"demo" flag:"demo" usage:"start the client directly in demo (attract) mode"`
	Language       string `json:"language" flag:"lang" usage:"default user interface language: auto (browser), en or sv"`
	Difficulty     string `json:"difficulty" flag:"difficulty" usage:"default difficulty: super-easy|easy|normal|hard|super-hard|insane"`
	StartLevel     int    `json:"startLevel" flag:"start-level" usage:"default start level for new players (1-40)"`
	MusicVolume    int    `json:"musicVolume" flag:"music-volume" usage:"default music volume (0-100)"`
	SfxVolume      int    `json:"sfxVolume" flag:"sfx-volume" usage:"default sound effects volume (0-100)"`
	AttractTimeout int    `json:"attractTimeout" flag:"attract-timeout" usage:"seconds idle on the title screen before demo mode starts (0 = never)"`
	MaxScores      int    `json:"maxScores" flag:"max-scores" usage:"high score entries kept per difficulty (top list length)"`
	ScoreRate      int    `json:"scoreRate" flag:"score-rate" usage:"score submissions allowed per client IP and minute"`
	ScoreBurst     int    `json:"scoreBurst" flag:"score-burst" usage:"score submissions a client may make in a burst"`
	WebDir         string `json:"webDir" flag:"web-dir" usage:"serve the client from this directory instead of the embedded copy (development)"`

	Sandbox       bool   `json:"sandbox" flag:"sandbox" usage:"confine the process on Linux (no_new_privs, Landlock, capabilities, seccomp)"`
	SandboxStrict bool   `json:"sandboxStrict" flag:"sandbox-strict" usage:"fail instead of warn when a sandbox mechanism is unavailable"`
	SeccompAction string `json:"seccompAction" flag:"seccomp-action" usage:"what the seccomp filter does with a system call not on the allow list: errno|kill"`
	User          string `json:"user" flag:"user" usage:"when started as root: switch to this user after opening the listeners"`
	Group         string `json:"group" flag:"group" usage:"group for -user (default: the user's primary group)"`

	LogLevel  string `json:"logLevel" flag:"log-level" usage:"log level: debug|info|warn|error"`
	LogFormat string `json:"logFormat" flag:"log-format" usage:"log format: text|json"`
}

// Default returns the built-in defaults.
func Default() Config {
	return Config{
		Listen:         "127.0.0.1",
		Port:           8080,
		DataDir:        "data",
		TrustedProxies: []string{},
		FrameAncestors: "*",
		Title:          "ArrowsnAxes",
		Difficulty:     "normal",
		StartLevel:     1,
		MusicVolume:    70,
		SfxVolume:      80,
		AttractTimeout: 60,
		Language:       "auto",
		MaxScores:      10,
		ScoreRate:      5,
		ScoreBurst:     3,
		Sandbox:        true,
		SeccompAction:  "errno",
		LogLevel:       "info",
		LogFormat:      "text",
	}
}

// Options are the command line switches that are not configuration values.
type Options struct {
	ConfigPath  string
	PrintConfig bool
	Version     bool
}

// Load builds the configuration from defaults, the config file, env (as
// given by getenv) and args (without the program name).
func Load(args []string, getenv func(string) string, stderr io.Writer) (Config, Options, error) {
	cfg := Default()
	var opts Options

	// The config file must be read before flags are applied, so find it first.
	opts.ConfigPath = getenv("ARROWSNAXES_CONFIG")
	if p, ok := prescan(args, "config"); ok {
		opts.ConfigPath = p
	}
	if opts.ConfigPath != "" {
		if err := loadFile(&cfg, opts.ConfigPath); err != nil {
			return cfg, opts, err
		}
	}
	if err := applyEnv(&cfg, getenv); err != nil {
		return cfg, opts, err
	}

	fs := flag.NewFlagSet("arrowsnaxes", flag.ContinueOnError)
	fs.SetOutput(stderr)
	var dummy string
	fs.StringVar(&dummy, "config", opts.ConfigPath, "JSON configuration file (env ARROWSNAXES_CONFIG)")
	fs.BoolVar(&opts.PrintConfig, "print-config", false, "print the effective configuration as JSON and exit")
	fs.BoolVar(&opts.Version, "version", false, "print the version and exit")
	forEachField(&cfg, func(f fieldInfo) {
		usage := f.usage + " (env " + f.env + ")"
		switch p := f.value.Addr().Interface().(type) {
		case *string:
			fs.StringVar(p, f.flag, *p, usage)
		case *int:
			fs.IntVar(p, f.flag, *p, usage)
		case *bool:
			fs.BoolVar(p, f.flag, *p, usage)
		default:
			fs.Var(&fieldValue{v: f.value}, f.flag, "comma separated `list` of "+usage)
		}
	})
	fs.Usage = func() {
		fmt.Fprintf(fs.Output(), "Usage: arrowsnaxes [flags]\n\nArrowsnAxes game server. Configuration precedence: defaults < -config file < ARROWSNAXES_* env < flags.\n\nFlags:\n")
		fs.PrintDefaults()
	}
	if err := fs.Parse(args); err != nil {
		return cfg, opts, err
	}
	if fs.NArg() > 0 {
		return cfg, opts, fmt.Errorf("unexpected argument %q", fs.Arg(0))
	}
	if cfg.TrustedProxies == nil {
		cfg.TrustedProxies = []string{}
	}
	return cfg, opts, cfg.Validate()
}

// prescan finds -name value / -name=value / --name ... in args.
func prescan(args []string, name string) (string, bool) {
	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == "--" {
			break
		}
		a = strings.TrimPrefix(strings.TrimPrefix(a, "-"), "-")
		if a == name && i+1 < len(args) {
			return args[i+1], true
		}
		if strings.HasPrefix(a, name+"=") {
			return a[len(name)+1:], true
		}
	}
	return "", false
}

func loadFile(cfg *Config, path string) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("config file: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(cfg); err != nil {
		return fmt.Errorf("config file %s: %w", path, err)
	}
	if dec.More() {
		return fmt.Errorf("config file %s: trailing data", path)
	}
	return nil
}

func applyEnv(cfg *Config, getenv func(string) string) error {
	var err error
	forEachField(cfg, func(f fieldInfo) {
		if err != nil {
			return
		}
		if s := getenv(f.env); s != "" {
			if e := setValue(f.value, s); e != nil {
				err = fmt.Errorf("%s: %w", f.env, e)
			}
		}
	})
	return err
}

type fieldInfo struct {
	index      []int
	json, flag string
	env, usage string
	value      reflect.Value
}

func forEachField(cfg *Config, fn func(fieldInfo)) {
	v := reflect.ValueOf(cfg).Elem()
	t := v.Type()
	for i := 0; i < t.NumField(); i++ {
		sf := t.Field(i)
		fl := sf.Tag.Get("flag")
		if fl == "" {
			continue
		}
		js := sf.Tag.Get("json")
		fn(fieldInfo{index: sf.Index, json: js, flag: fl, env: EnvName(js), usage: sf.Tag.Get("usage"), value: v.Field(i)})
	}
}

// EnvName maps a JSON key to its environment variable (dataDir -> ARROWSNAXES_DATA_DIR).
func EnvName(key string) string {
	var b strings.Builder
	b.WriteString("ARROWSNAXES_")
	rs := []rune(key)
	for i, r := range rs {
		if unicode.IsUpper(r) && i > 0 && (unicode.IsLower(rs[i-1]) || (i+1 < len(rs) && unicode.IsLower(rs[i+1]))) {
			b.WriteByte('_')
		}
		b.WriteRune(unicode.ToUpper(r))
	}
	return b.String()
}

func setValue(v reflect.Value, s string) error {
	switch v.Kind() {
	case reflect.String:
		v.SetString(s)
	case reflect.Int:
		n, err := strconv.Atoi(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("not an integer: %q", s)
		}
		v.SetInt(int64(n))
	case reflect.Bool:
		b, err := strconv.ParseBool(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("not a boolean: %q", s)
		}
		v.SetBool(b)
	case reflect.Slice:
		out := []string{}
		for _, p := range strings.Split(s, ",") {
			if p = strings.TrimSpace(p); p != "" {
				out = append(out, p)
			}
		}
		v.Set(reflect.ValueOf(out))
	default:
		return fmt.Errorf("unsupported kind %s", v.Kind())
	}
	return nil
}

func formatValue(v reflect.Value) string {
	switch v.Kind() {
	case reflect.Slice:
		return strconv.Quote(strings.Join(v.Interface().([]string), ","))
	case reflect.String:
		return strconv.Quote(v.String())
	default:
		return fmt.Sprint(v.Interface())
	}
}

// fieldValue adapts a struct field to flag.Value.
type fieldValue struct{ v reflect.Value }

func (f *fieldValue) String() string {
	if !f.v.IsValid() {
		return ""
	}
	return strings.Join(f.v.Interface().([]string), ",")
}
func (f *fieldValue) Set(s string) error { return setValue(f.v, s) }

// Validate checks every value.
func (c *Config) Validate() error {
	var errs []error
	bad := func(format string, a ...any) { errs = append(errs, fmt.Errorf(format, a...)) }
	if c.Port < 1 || c.Port > 65535 {
		bad("port %d out of range 1-65535", c.Port)
	}
	if c.HTTPRedirectPort < 0 || c.HTTPRedirectPort > 65535 {
		bad("httpRedirectPort %d out of range", c.HTTPRedirectPort)
	}
	if c.HTTPRedirectPort != 0 && c.HTTPRedirectPort == c.Port {
		bad("httpRedirectPort must differ from port")
	}
	if (c.TLSCert == "") != (c.TLSKey == "") {
		bad("tlsCert and tlsKey must be set together")
	}
	if c.HTTPRedirectPort != 0 && c.TLSCert == "" {
		bad("httpRedirectPort needs TLS (tlsCert, tlsKey)")
	}
	if c.DataDir == "" {
		bad("dataDir must not be empty")
	}
	if _, err := c.ProxyPrefixes(); err != nil {
		bad("%v", err)
	}
	if strings.ContainsAny(c.FrameAncestors, ";,\r\n") {
		bad("frameAncestors must not contain ';', ',' or line breaks")
	}
	if c.Title == "" || len([]rune(c.Title)) > 64 || strings.ContainsAny(c.Title, "\r\n<>") {
		bad("title must be 1-64 characters without line breaks or angle brackets")
	}
	if !ValidDifficulty(c.Difficulty) {
		bad("difficulty %q must be one of %s", c.Difficulty, strings.Join(Difficulties, ", "))
	}
	if c.StartLevel < 1 || c.StartLevel > MaxLevel {
		bad("startLevel %d out of range 1-%d", c.StartLevel, MaxLevel)
	}
	for name, v := range map[string]int{"musicVolume": c.MusicVolume, "sfxVolume": c.SfxVolume} {
		if v < 0 || v > 100 {
			bad("%s %d out of range 0-100", name, v)
		}
	}
	if !ValidLanguage(c.Language) {
		bad("language %q must be one of %s", c.Language, strings.Join(Languages, ", "))
	}
	if c.AttractTimeout < 0 || c.AttractTimeout > 86400 {
		bad("attractTimeout %d out of range 0-86400", c.AttractTimeout)
	}
	if c.MaxScores < 1 || c.MaxScores > 100 {
		bad("maxScores %d out of range 1-100", c.MaxScores)
	}
	if c.ScoreRate < 1 || c.ScoreRate > 600 {
		bad("scoreRate %d out of range 1-600", c.ScoreRate)
	}
	if c.ScoreBurst < 1 || c.ScoreBurst > 100 {
		bad("scoreBurst %d out of range 1-100", c.ScoreBurst)
	}
	if c.SeccompAction != "errno" && c.SeccompAction != "kill" {
		bad("seccompAction %q must be errno or kill", c.SeccompAction)
	}
	if c.Group != "" && c.User == "" {
		bad("group needs user")
	}
	switch c.LogLevel {
	case "debug", "info", "warn", "error":
	default:
		bad("logLevel %q must be debug, info, warn or error", c.LogLevel)
	}
	if c.LogFormat != "text" && c.LogFormat != "json" {
		bad("logFormat %q must be text or json", c.LogFormat)
	}
	return errors.Join(errs...)
}

// ProxyPrefixes returns the trusted proxy networks.
func (c *Config) ProxyPrefixes() ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, s := range c.TrustedProxies {
		if p, err := netip.ParsePrefix(s); err == nil {
			out = append(out, p.Masked())
			continue
		}
		a, err := netip.ParseAddr(s)
		if err != nil {
			return nil, fmt.Errorf("trustedProxies: %q is neither a CIDR nor an IP", s)
		}
		out = append(out, netip.PrefixFrom(a.Unmap(), a.Unmap().BitLen()))
	}
	if c.TrustProxyHeaders {
		out = append(out, netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("::1/128"))
	}
	return out, nil
}

// TLS reports whether HTTPS is configured.
func (c *Config) TLS() bool { return c.TLSCert != "" && c.TLSKey != "" }

// Keys returns all JSON keys (sorted), for documentation and tests.
func Keys() []string {
	var out []string
	c := Default()
	forEachField(&c, func(f fieldInfo) { out = append(out, f.json) })
	sort.Strings(out)
	return out
}

// Languages lists the user interface languages; "auto" follows the browser.
var Languages = []string{"auto", "en", "sv"}

// ValidLanguage reports whether l is one of Languages.
func ValidLanguage(l string) bool {
	for _, x := range Languages {
		if x == l {
			return true
		}
	}
	return false
}
