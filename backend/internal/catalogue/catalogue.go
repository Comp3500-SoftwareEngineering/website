package catalogue

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
)

//go:embed catalogue.json
var embedded []byte

type Catalogue struct {
	slots map[string]map[string]struct{}
}

type file struct {
	Slots []struct {
		ID    string   `json:"id"`
		Slugs []string `json:"slugs"`
	} `json:"slots"`
}

func Load() (*Catalogue, error) { return Parse(embedded) }

func Parse(data []byte) (*Catalogue, error) {
	var f file
	if err := json.Unmarshal(data, &f); err != nil {
		return nil, fmt.Errorf("catalogue: %w", err)
	}
	if len(f.Slots) == 0 {
		return nil, errors.New("catalogue: no slots")
	}
	c := &Catalogue{slots: make(map[string]map[string]struct{}, len(f.Slots))}
	for _, slot := range f.Slots {
		if slot.ID == "" {
			return nil, errors.New("catalogue: empty slot id")
		}
		if _, dup := c.slots[slot.ID]; dup {
			return nil, fmt.Errorf("catalogue: duplicate slot %q", slot.ID)
		}
		slugs := make(map[string]struct{}, len(slot.Slugs))
		for _, slug := range slot.Slugs {
			if slug == "" {
				return nil, fmt.Errorf("catalogue: empty slug in slot %q", slot.ID)
			}
			if _, dup := slugs[slug]; dup {
				return nil, fmt.Errorf("catalogue: duplicate slug %q in slot %q", slug, slot.ID)
			}
			slugs[slug] = struct{}{}
		}
		c.slots[slot.ID] = slugs
	}
	return c, nil
}

func (c *Catalogue) HasSlot(id string) bool {
	_, ok := c.slots[id]
	return ok
}

func (c *Catalogue) Has(slot, slug string) bool {
	_, ok := c.slots[slot][slug]
	return ok
}

type Pair struct{ Slot, Slug string }

func FromPairs(slots []string, pairs []Pair) (*Catalogue, error) {
	f := file{}
	index := map[string]int{}
	for _, id := range slots {
		index[id] = len(f.Slots)
		f.Slots = append(f.Slots, struct {
			ID    string   `json:"id"`
			Slugs []string `json:"slugs"`
		}{ID: id})
	}
	for _, pair := range pairs {
		i, ok := index[pair.Slot]
		if !ok {
			return nil, fmt.Errorf("catalogue: product %q is in unknown slot %q", pair.Slug, pair.Slot)
		}
		f.Slots[i].Slugs = append(f.Slots[i].Slugs, pair.Slug)
	}
	data, err := json.Marshal(f)
	if err != nil {
		return nil, err
	}
	return Parse(data)
}

func (c *Catalogue) HasProduct(slug string) bool {
	for _, slugs := range c.slots {
		if _, ok := slugs[slug]; ok {
			return true
		}
	}
	return false
}
