package scores

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestCleanName(t *testing.T) {
	for in, want := range map[string]string{
		"  Robin  Hood ": "Robin Hood", "a\x00b\u200bc": "abc", "": "", "   ": "",
		"12345678901234567": "", "Åsa": "Åsa",
	} {
		if got := CleanName(in); got != want {
			t.Errorf("%q: %q want %q", in, got, want)
		}
	}
}

func TestNormalize(t *testing.T) {
	now := time.Now()
	ok := Submission{Name: "Tell", Score: 1000, Level: 2, Difficulty: "normal", Discipline: "Archery"}
	e, err := Normalize(ok, now)
	if err != nil || e.Discipline != "archery" {
		t.Fatal(e, err)
	}
	for _, s := range []Submission{
		{Name: "", Score: 1, Level: 1, Difficulty: "normal"},
		{Name: "x", Score: 1, Level: 0, Difficulty: "normal"},
		{Name: "x", Score: 1, Level: 41, Difficulty: "normal"},
		{Name: "x", Score: -1, Level: 1, Difficulty: "normal"},
		{Name: "x", Score: 25001, Level: 1, Difficulty: "normal"},
		{Name: "x", Score: 1, Level: 1, Difficulty: "medium"},
		{Name: "x", Score: 1, Level: 1, Difficulty: "easy", Discipline: "<b>"},
	} {
		if _, err := Normalize(s, now); err == nil {
			t.Errorf("%+v accepted", s)
		}
	}
}

func TestStore(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir, 3)
	if err != nil {
		t.Fatal(err)
	}
	add := func(name string, score int, d string) int {
		r, _, err := s.Add(Entry{Name: name, Score: score, Level: 1, Difficulty: d, Date: time.Now()})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	if r := add("a", 100, "easy"); r != 1 {
		t.Fatal(r)
	}
	if r := add("b", 300, "easy"); r != 1 {
		t.Fatal(r)
	}
	if r := add("c", 200, "easy"); r != 2 {
		t.Fatal(r)
	}
	if r := add("d", 100, "easy"); r != 0 {
		t.Fatal("tie at the end must not displace", r)
	}
	if r := add("e", 150, "easy"); r != 3 {
		t.Fatal(r)
	}
	add("z", 999, "insane")
	if l := s.List("easy", 0); len(l) != 3 || l[0].Name != "b" || l[2].Name != "e" {
		t.Fatal(l)
	}
	if l := s.List("all", 2); len(l) != 2 || l[0].Name != "z" {
		t.Fatal(l)
	}
	if l := s.List("hard", 0); l == nil || len(l) != 0 {
		t.Fatal(l)
	}
	st, err := os.Stat(filepath.Join(dir, "scores.json"))
	if err != nil || st.Mode().Perm() != 0o600 {
		t.Fatal(st, err)
	}
	s2, err := Open(dir, 3)
	if err != nil {
		t.Fatal(err)
	}
	if l := s2.List("easy", 0); len(l) != 3 || l[0].Name != "b" {
		t.Fatal("reload", l)
	}
	if ents, _ := filepath.Glob(filepath.Join(dir, ".scores-*")); len(ents) != 0 {
		t.Fatal("temp files left", ents)
	}
}
