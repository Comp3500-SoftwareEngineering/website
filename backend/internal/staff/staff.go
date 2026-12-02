// Package staff holds the sample orders and stock behind the staff portal.
package staff

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"time"
	"unicode/utf8"
)

const MaxDocumentBytes = 512 << 10

const (
	maxOrders    = 200
	maxStock     = 500
	maxLines     = 50
	maxNotes     = 100
	maxHistory   = 100
	maxMovements = 1000
	maxQuantity  = 100_000
	maxPrice     = 10_000_000
	maxText      = 200
	maxNote      = 500
)

//go:embed seed.json
var seed []byte

type Data struct {
	Orders []Order `json:"orders" bson:"orders"`
	Stock  []Stock `json:"stock" bson:"stock"`
}

type Order struct {
	ID       string     `json:"id" bson:"id"`
	Created  string     `json:"created" bson:"created"`
	Lines    []Line     `json:"lines" bson:"lines"`
	Customer Customer   `json:"customer" bson:"customer"`
	Notes    []Note     `json:"notes" bson:"notes"`
	History  []Event    `json:"history" bson:"history"`
	State    OrderState `json:"state" bson:"state"`
}

type Line struct {
	Slug      string `json:"slug" bson:"slug"`
	Quantity  int    `json:"quantity" bson:"quantity"`
	Picked    int    `json:"picked" bson:"picked"`
	UnitPrice int    `json:"unitPrice" bson:"unitPrice"`
}

type Customer struct {
	Name            string `json:"name" bson:"name"`
	Email           string `json:"email" bson:"email"`
	Phone           string `json:"phone" bson:"phone"`
	DeliveryAddress string `json:"deliveryAddress" bson:"deliveryAddress"`
}

type Note struct {
	Text string `json:"text" bson:"text"`
	Date string `json:"date" bson:"date"`
}

type Event struct {
	Status string `json:"status" bson:"status"`
	Date   string `json:"date" bson:"date"`
}

type OrderState struct {
	Status   string `json:"status" bson:"status"`
	Carrier  string `json:"carrier,omitempty" bson:"carrier,omitempty"`
	Tracking string `json:"tracking,omitempty" bson:"tracking,omitempty"`
	Date     string `json:"date,omitempty" bson:"date,omitempty"`
}

type Stock struct {
	Slug      string     `json:"slug" bson:"slug"`
	OnHand    int        `json:"onHand" bson:"onHand"`
	Reserved  int        `json:"reserved" bson:"reserved"`
	Movements []Movement `json:"movements" bson:"movements"`
}

type Movement struct {
	Type     string `json:"type" bson:"type"`
	Date     string `json:"date" bson:"date"`
	Actor    string `json:"actor" bson:"actor"`
	Label    string `json:"label" bson:"label"`
	OnHand   int    `json:"onHand" bson:"onHand"`
	Reserved int    `json:"reserved" bson:"reserved"`
	OrderID  string `json:"orderId,omitempty" bson:"orderId,omitempty"`
}

type ValidationError struct{ message string }

func (e *ValidationError) Error() string { return e.message }

var (
	orderID  = regexp.MustCompile(`^SO-[0-9]{1,8}$`)
	slug     = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	statuses = []string{"pending", "reserved", "picked", "shipped", "cancelled"}
	moves    = []string{"Received", "Count adjusted", "Reserved for order", "Reservation released", "Shipped"}
)

// Seed returns a fresh copy of the sample data in seed.json.
func Seed() (Data, error) {
	var d Data
	if err := json.Unmarshal(seed, &d); err != nil {
		return Data{}, fmt.Errorf("staff: seed.json: %w", err)
	}
	return d, nil
}

// Validate checks shape and limits. The order workflow itself is applied by the staff page.
func Validate(d Data) error {
	c := &checker{}
	c.require(d.Orders != nil && len(d.Orders) <= maxOrders, "orders must be a list of at most %d", maxOrders)
	c.require(d.Stock != nil && len(d.Stock) <= maxStock, "stock must be a list of at most %d", maxStock)
	seen := map[string]bool{}
	for _, o := range d.Orders {
		c.order(o)
		c.require(!seen[o.ID], "order %s appears twice", o.ID)
		seen[o.ID] = true
	}
	for _, s := range d.Stock {
		c.stock(s)
		c.require(!seen[s.Slug], "part %s appears twice", s.Slug)
		seen[s.Slug] = true
	}
	return c.err
}

type checker struct{ err error }

func (c *checker) require(ok bool, format string, args ...any) {
	if !ok && c.err == nil {
		c.err = &ValidationError{message: fmt.Sprintf(format, args...)}
	}
}

func (c *checker) text(value string, limit int, what string) {
	c.require(value != "" && utf8.ValidString(value) && utf8.RuneCountInString(value) <= limit, "%s must be 1 to %d characters", what, limit)
}

func (c *checker) date(value, what string) {
	_, err := time.Parse(time.RFC3339, value)
	c.require(err == nil, "%s must be a date and time", what)
}

func (c *checker) order(o Order) {
	c.require(orderID.MatchString(o.ID), "order id must look like SO-1234")
	c.date(o.Created, "order date")
	c.require(len(o.Lines) >= 1 && len(o.Lines) <= maxLines, "an order needs 1 to %d lines", maxLines)
	for _, l := range o.Lines {
		c.require(slug.MatchString(l.Slug), "invalid part id")
		c.require(l.Quantity >= 1 && l.Quantity <= maxQuantity, "quantity out of range")
		c.require(l.Picked >= 0 && l.Picked <= l.Quantity, "picked must be between 0 and the quantity")
		c.require(l.UnitPrice >= 0 && l.UnitPrice <= maxPrice, "price out of range")
	}
	c.text(o.Customer.Name, maxText, "customer name")
	c.text(o.Customer.Email, maxText, "customer email")
	c.text(o.Customer.Phone, maxText, "customer phone")
	c.text(o.Customer.DeliveryAddress, maxText, "delivery address")
	c.require(o.Notes != nil && len(o.Notes) <= maxNotes, "notes must be a list of at most %d", maxNotes)
	for _, n := range o.Notes {
		c.text(n.Text, maxNote, "note")
		c.date(n.Date, "note date")
	}
	c.require(o.History != nil && len(o.History) <= maxHistory, "history must be a list of at most %d", maxHistory)
	for _, e := range o.History {
		c.require(slices.Contains(statuses, e.Status), "unknown order status")
		c.date(e.Date, "history date")
	}
	c.require(slices.Contains(statuses, o.State.Status), "unknown order status")
	if o.State.Status == "shipped" {
		c.text(o.State.Carrier, maxText, "carrier")
		c.text(o.State.Tracking, maxText, "tracking number")
		c.date(o.State.Date, "shipping date")
	}
}

func (c *checker) stock(s Stock) {
	c.require(slug.MatchString(s.Slug), "invalid part id")
	c.require(s.OnHand >= 0 && s.OnHand <= maxQuantity, "stock out of range")
	c.require(s.Reserved >= 0 && s.Reserved <= s.OnHand, "reserved must be between 0 and the stock on hand")
	c.require(s.Movements != nil && len(s.Movements) <= maxMovements, "movements must be a list of at most %d", maxMovements)
	for _, m := range s.Movements {
		c.require(slices.Contains(moves, m.Type), "unknown movement type")
		c.date(m.Date, "movement date")
		c.text(m.Actor, maxText, "movement actor")
		c.text(m.Label, maxText, "movement label")
		c.require(abs(m.OnHand) <= maxQuantity && abs(m.Reserved) <= maxQuantity, "movement out of range")
		c.require(m.OrderID == "" || orderID.MatchString(m.OrderID), "invalid order id on a movement")
	}
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}
