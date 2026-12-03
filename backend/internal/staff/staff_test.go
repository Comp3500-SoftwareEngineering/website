package staff

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
)

func seeded(t *testing.T) Data {
	t.Helper()
	d, err := Seed()
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestSeedIsSmallValidAndUsesRealProducts(t *testing.T) {
	d := seeded(t)
	if len(d.Orders) != 3 || len(d.Stock) != 4 {
		t.Fatalf("seed has %d orders and %d parts", len(d.Orders), len(d.Stock))
	}
	if err := Validate(d); err != nil {
		t.Fatal(err)
	}
	cat, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	stocked := map[string]bool{}
	for _, s := range d.Stock {
		stocked[s.Slug] = true
		if !cat.HasProduct(s.Slug) {
			t.Errorf("%s is not in the catalogue", s.Slug)
		}
	}
	for _, o := range d.Orders {
		for _, line := range o.Lines {
			if !stocked[line.Slug] {
				t.Errorf("order %s needs %s, which has no stock entry", o.ID, line.Slug)
			}
		}
	}
}

func TestSeedReturnsAFreshCopy(t *testing.T) {
	a := seeded(t)
	a.Orders[0].Lines[0].Quantity = 99
	if seeded(t).Orders[0].Lines[0].Quantity == 99 {
		t.Fatal("changing one copy changed the next")
	}
}

func TestEmptyListsStayListsInJSON(t *testing.T) {
	raw, err := json.Marshal(seeded(t))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "null") {
		t.Fatal("the page cannot add to a list that is null")
	}
}

func TestValidateRejectsBrokenData(t *testing.T) {
	cases := map[string]func(*Data){
		"missing order list":      func(d *Data) { d.Orders = nil },
		"missing stock list":      func(d *Data) { d.Stock = nil },
		"bad order id":            func(d *Data) { d.Orders[0].ID = "<b>" },
		"duplicate order":         func(d *Data) { d.Orders[1].ID = d.Orders[0].ID },
		"order without lines":     func(d *Data) { d.Orders[0].Lines = []Line{} },
		"bad line slug":           func(d *Data) { d.Orders[0].Lines[0].Slug = "../x" },
		"zero quantity":           func(d *Data) { d.Orders[0].Lines[0].Quantity = 0 },
		"picked over quantity":    func(d *Data) { d.Orders[0].Lines[0].Picked = d.Orders[0].Lines[0].Quantity + 1 },
		"negative price":          func(d *Data) { d.Orders[0].Lines[0].UnitPrice = -1 },
		"unknown status":          func(d *Data) { d.Orders[0].State.Status = "lost" },
		"shipped without courier": func(d *Data) { d.Orders[0].State = OrderState{Status: "shipped"} },
		"nil notes":               func(d *Data) { d.Orders[0].Notes = nil },
		"long note": func(d *Data) {
			d.Orders[0].Notes = []Note{{Text: strings.Repeat("a", 501), Date: "2026-12-01T00:00:00Z"}}
		},
		"bad date":              func(d *Data) { d.Orders[0].Created = "yesterday" },
		"long customer name":    func(d *Data) { d.Orders[0].Customer.Name = strings.Repeat("a", 201) },
		"negative stock":        func(d *Data) { d.Stock[0].OnHand = -1 },
		"reserved over on hand": func(d *Data) { d.Stock[0].Reserved = d.Stock[0].OnHand + 1 },
		"duplicate part":        func(d *Data) { d.Stock[1].Slug = d.Stock[0].Slug },
		"unknown movement": func(d *Data) {
			d.Stock[0].Movements = []Movement{{Type: "Stolen", Date: "2026-12-01T00:00:00Z", Actor: "a", Label: "l"}}
		},
		"nil movements": func(d *Data) { d.Stock[0].Movements = nil },
		"too many orders": func(d *Data) {
			for len(d.Orders) <= 200 {
				d.Orders = append(d.Orders, d.Orders[0])
			}
		},
	}
	for name, breakIt := range cases {
		d := seeded(t)
		breakIt(&d)
		if err := Validate(d); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
