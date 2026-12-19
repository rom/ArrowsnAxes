// Package scores keeps the high score lists, one per difficulty, and
// persists them atomically as JSON.
package scores

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/rom/ArrowsnAxes/internal/config"
)

// MaxNameRunes is the longest accepted player name.
const MaxNameRunes = 16

// PointsPerLevel bounds a plausible score: score <= level * PointsPerLevel.
const PointsPerLevel = 25000

// Entry is one high score.
type Entry struct {
	Name       string    `json:"name"`
	Score      int       `json:"score"`
	Level      int       `json:"level"`
	Difficulty string    `json:"difficulty"`
	Discipline string    `json:"discipline"`
	Date       time.Time `json:"date"`
}

// Submission is what a client sends.
type Submission struct {
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Level      int    `json:"level"`
	Difficulty string `json:"difficulty"`
	Discipline string `json:"discipline"`
}

// ErrInvalid wraps validation errors.
var ErrInvalid = errors.New("invalid score")

// Normalize validates s and returns the entry to store.
func Normalize(s Submission, now time.Time) (Entry, error) {
	name := CleanName(s.Name)
	if name == "" {
		return Entry{}, fmt.Errorf("%w: name must contain 1-%d printable characters", ErrInvalid, MaxNameRunes)
	}
	if !config.ValidDifficulty(s.Difficulty) {
		return Entry{}, fmt.Errorf("%w: unknown difficulty", ErrInvalid)
	}
	if s.Level < 1 || s.Level > config.MaxLevel {
		return Entry{}, fmt.Errorf("%w: level must be 1-%d", ErrInvalid, config.MaxLevel)
	}
	if s.Score < 0 || s.Score > s.Level*PointsPerLevel {
		return Entry{}, fmt.Errorf("%w: score out of range for level %d", ErrInvalid, s.Level)
	}
	disc := strings.ToLower(strings.TrimSpace(s.Discipline))
	if len(disc) > 24 || strings.IndexFunc(disc, func(r rune) bool {
		return !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-')
	}) >= 0 {
		return Entry{}, fmt.Errorf("%w: discipline must be up to 24 of a-z, 0-9, '-'", ErrInvalid)
	}
	return Entry{Name: name, Score: s.Score, Level: s.Level, Difficulty: s.Difficulty, Discipline: disc, Date: now.UTC().Truncate(time.Second)}, nil
}

// CleanName removes control and format characters, collapses white space
// and returns "" when the result is empty or too long.
func CleanName(s string) string {
	var b strings.Builder
	space := false
	for _, r := range s {
		switch {
		case unicode.IsSpace(r):
			space = true
			continue
		case !unicode.IsPrint(r) || unicode.Is(unicode.Cf, r):
			continue
		}
		if space && b.Len() > 0 {
			b.WriteByte(' ')
		}
		space = false
		b.WriteRune(r)
	}
	out := b.String()
	if n := len([]rune(out)); n == 0 || n > MaxNameRunes {
		return ""
	}
	return out
}

type fileFormat struct {
	Version int                `json:"version"`
	Lists   map[string][]Entry `json:"lists"`
}

// Store is the set of lists. It is safe for concurrent use.
type Store struct {
	mu    sync.Mutex
	path  string
	max   int
	lists map[string][]Entry
}

// Open loads (or creates) the store in dir.
func Open(dir string, max int) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Store{path: filepath.Join(dir, "scores.json"), max: max, lists: map[string][]Entry{}}
	b, err := os.ReadFile(s.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return s, nil
	case err != nil:
		return nil, err
	}
	var f fileFormat
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", s.path, err)
	}
	for d, l := range f.Lists {
		if !config.ValidDifficulty(d) {
			continue
		}
		sortEntries(l)
		if len(l) > max {
			l = l[:max]
		}
		s.lists[d] = l
	}
	return s, nil
}

func sortEntries(l []Entry) {
	sort.SliceStable(l, func(i, j int) bool {
		if l[i].Score != l[j].Score {
			return l[i].Score > l[j].Score
		}
		return l[i].Date.Before(l[j].Date)
	})
}

// Add inserts e. It returns the 1-based rank (0 if the entry did not make
// the list) and a copy of the difficulty's list.
func (s *Store) Add(e Entry) (int, []Entry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	old := s.lists[e.Difficulty]
	pos := len(old)
	for i, x := range old {
		if e.Score > x.Score {
			pos = i
			break
		}
	}
	if pos >= s.max {
		return 0, append([]Entry{}, old...), nil
	}
	l := make([]Entry, 0, len(old)+1)
	l = append(l, old[:pos]...)
	l = append(l, e)
	l = append(l, old[pos:]...)
	if len(l) > s.max {
		l = l[:s.max]
	}
	s.lists[e.Difficulty] = l
	if err := s.save(); err != nil {
		s.lists[e.Difficulty] = old
		return 0, append([]Entry{}, old...), err
	}
	return pos + 1, append([]Entry{}, l...), nil
}

// List returns up to limit entries of a difficulty, or of all difficulties
// merged when difficulty is "all".
func (s *Store) List(difficulty string, limit int) []Entry {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Entry
	if difficulty == "all" {
		for _, l := range s.lists {
			out = append(out, l...)
		}
		sortEntries(out)
	} else {
		out = append(out, s.lists[difficulty]...)
	}
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	if out == nil {
		out = []Entry{}
	}
	return out
}

// save writes the lists atomically (temp file, fsync, rename). Caller holds mu.
func (s *Store) save() error {
	b, err := json.MarshalIndent(fileFormat{Version: 1, Lists: s.lists}, "", " ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(s.path)
	f, err := os.CreateTemp(dir, ".scores-*.tmp")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if err := f.Chmod(0o600); err != nil {
		f.Close()
		return err
	}
	if _, err := f.Write(append(b, '\n')); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp, s.path); err != nil {
		return err
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		d.Close()
	}
	return nil
}
