package web

import (
	"io/fs"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// Every text the client asks for by name has a Swedish translation, and the
// translations keep the placeholders. (The English text is the key.)
func TestSwedish(t *testing.T) {
	b, err := embedded.ReadFile("public/js/i18n/sv.js")
	if err != nil {
		t.Fatal(err)
	}
	const quoted = `(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")`
	text := func(a, b []byte) string {
		return strings.NewReplacer(`\'`, `'`, `\"`, `"`).Replace(string(a) + string(b))
	}
	placeholder := regexp.MustCompile(`\{\w+\}`)
	holders := func(s string) []string {
		p := placeholder.FindAllString(s, -1)
		slices.Sort(p)
		return p
	}
	sv := map[string]string{}
	for _, m := range regexp.MustCompile(quoted+`\s*:\s*`+quoted).FindAllSubmatch(b, -1) {
		en, tr := text(m[1], m[2]), text(m[3], m[4])
		sv[en] = tr
		if tr == "" {
			t.Errorf("empty translation of %q", en)
		}
		if !slices.Equal(holders(en), holders(tr)) {
			t.Errorf("placeholders differ: %q, %q", en, tr)
		}
	}
	bare := regexp.MustCompile(`(?m)(?:^|[{,])\s*([A-Za-z]\w*)\s*:\s*` + quoted)
	for _, m := range bare.FindAllSubmatch(b, -1) {
		sv[string(m[1])] = text(m[2], m[3])
	}
	if len(sv) < 300 {
		t.Fatalf("only %d translations found", len(sv))
	}

	used := regexp.MustCompile(`\bt\(` + quoted)
	err = fs.WalkDir(embedded, "public/js", func(path string, d fs.DirEntry, err error) error {
		if err != nil || !strings.HasSuffix(path, ".js") {
			return err
		}
		src, err := embedded.ReadFile(path)
		for _, m := range used.FindAllSubmatch(src, -1) {
			if key := text(m[1], m[2]); sv[key] == "" {
				t.Errorf("%s: no Swedish text for %q", path, key)
			}
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}
