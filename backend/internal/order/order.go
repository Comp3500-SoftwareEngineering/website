package order

import "time"

const (
	Pending   = "pending"
	Cancelled = "cancelled"
	Accepted  = "accepted"
	MaxItems  = 32

	MaxPerAccount = 50
	ListLimit     = 200
)

type Selection struct {
	Slug     string `json:"slug" bson:"slug"`
	Quantity int    `json:"quantity" bson:"quantity"`
}

type Item struct {
	Selection `bson:",inline"`
	Name      string `json:"name" bson:"name"`
	UnitPrice int64  `json:"unitPrice" bson:"unitPrice"`
}

type Order struct {
	ID        string      `json:"orderId" bson:"_id"`
	UserID    string      `json:"userId" bson:"userId"`
	Items     []Item      `json:"items" bson:"items"`
	Total     int64       `json:"total" bson:"total"`
	Status    string      `json:"status" bson:"status"`
	CreatedAt time.Time   `json:"createdAt" bson:"createdAt"`
	Held      []Selection `json:"-" bson:"held,omitempty"`
}
