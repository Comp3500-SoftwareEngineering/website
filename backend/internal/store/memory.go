package store

import (
	"context"
	"sync"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
)

type Memory struct {
	mu   sync.Mutex
	docs map[string]Doc

	staffVersion int64
	staffRaw     []byte
}

func NewMemory() *Memory { return &Memory{docs: map[string]Doc{}} }

func (m *Memory) Get(_ context.Context, userID string) (Doc, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	d, ok := m.docs[userID]
	if !ok {
		return Doc{Version: NoVersion}, nil
	}
	return Doc{Version: d.Version, State: clone(d.State)}, nil
}

func (m *Memory) Put(_ context.Context, userID string, expected int64, s state.State) (int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	current := m.docs[userID].Version
	if current != expected {
		return 0, ErrConflict
	}
	next := current + 1
	m.docs[userID] = Doc{Version: next, State: clone(&s)}
	return next, nil
}

func (m *Memory) Delete(_ context.Context, userID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	d := m.docs[userID]
	if d.Version != NoVersion && d.State == nil {
		return nil
	}
	m.docs[userID] = Doc{Version: d.Version + 1}
	return nil
}

func (m *Memory) Ping(context.Context) error { return nil }

func clone(s *state.State) *state.State {
	if s == nil {
		return nil
	}
	out := state.State{ActiveID: s.ActiveID, Builds: make([]state.Build, len(s.Builds))}
	for i, b := range s.Builds {
		parts := make(map[string]state.Part, len(b.Parts))
		for slot, p := range b.Parts {
			parts[slot] = p
		}
		out.Builds[i] = state.Build{ID: b.ID, Name: b.Name, Parts: parts}
	}
	return &out
}
