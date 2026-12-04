package store

import (
	"context"
	"errors"
	"fmt"
	"net"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"go.mongodb.org/mongo-driver/v2/mongo/readpref"
	"go.mongodb.org/mongo-driver/v2/x/mongo/driver/connstring"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
)

const (
	collectionName = "users"
	opTimeout      = 5 * time.Second
)

type userDoc struct {
	ID        string       `bson:"_id"`
	Version   int64        `bson:"version"`
	State     *state.State `bson:"state"`
	UpdatedAt time.Time    `bson:"updatedAt"`
}

type Mongo struct {
	client *mongo.Client
	users  *mongo.Collection

	staff   *mongo.Collection
	staffID string
}

func NewMongo(ctx context.Context, uri, database string) (*Mongo, error) {
	if database == "" {
		return nil, errors.New("store: mongo database name is required")
	}
	if err := requireCredentials(uri); err != nil {
		return nil, err
	}
	client, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err != nil {
		return nil, fmt.Errorf("store: connect: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx, readpref.Primary()); err != nil {
		_ = client.Disconnect(context.Background())
		return nil, fmt.Errorf("store: cannot reach mongo: %w", err)
	}
	db := client.Database(database)
	m := &Mongo{client: client, users: db.Collection(collectionName), staff: db.Collection(staffCollection), staffID: "portal"}
	if err := m.indexOrders(ctx); err != nil {
		_ = client.Disconnect(context.Background())
		return nil, fmt.Errorf("store: index orders: %w", err)
	}
	return m, nil
}

func requireCredentials(uri string) error {
	cs, err := connstring.Parse(uri)
	if err != nil {
		return errors.New("store: MONGO_URI is not a valid MongoDB connection string")
	}
	if cs.Username != "" {
		return nil
	}
	for _, host := range cs.Hosts {
		h, _, err := net.SplitHostPort(host)
		if err != nil {
			h = host
		}
		if h != "localhost" && h != "127.0.0.1" && h != "::1" && h != "[::1]" {
			return errors.New("store: MONGO_URI must include credentials unless every host is localhost")
		}
	}
	return nil
}

func (m *Mongo) Ping(ctx context.Context) error {
	if err := m.client.Ping(ctx, readpref.Primary()); err != nil {
		return fmt.Errorf("store: ping: %w", err)
	}
	return nil
}

func (m *Mongo) Close(ctx context.Context) error { return m.client.Disconnect(ctx) }

func (m *Mongo) Get(ctx context.Context, userID string) (Doc, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	var doc userDoc
	err := m.users.FindOne(ctx, bson.D{{Key: "_id", Value: userID}}).Decode(&doc)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return Doc{Version: NoVersion}, nil
	}
	if err != nil {
		return Doc{}, fmt.Errorf("store: get: %w", err)
	}
	return Doc{Version: doc.Version, State: doc.State}, nil
}

func (m *Mongo) Put(ctx context.Context, userID string, expected int64, s state.State) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	now := time.Now().UTC()
	if expected == NoVersion {
		_, err := m.users.InsertOne(ctx, userDoc{ID: userID, Version: 1, State: &s, UpdatedAt: now})
		switch {
		case mongo.IsDuplicateKeyError(err):
			return 0, ErrConflict
		case err != nil:
			return 0, fmt.Errorf("store: put: %w", err)
		}
		return 1, nil
	}
	var updated userDoc
	err := m.users.FindOneAndUpdate(ctx,
		bson.D{{Key: "_id", Value: userID}, {Key: "version", Value: expected}},
		bson.D{
			{Key: "$set", Value: bson.D{{Key: "state", Value: s}, {Key: "updatedAt", Value: now}}},
			{Key: "$inc", Value: bson.D{{Key: "version", Value: int64(1)}}},
		},
		options.FindOneAndUpdate().SetReturnDocument(options.After).SetProjection(bson.D{{Key: "version", Value: 1}}),
	).Decode(&updated)
	switch {
	case errors.Is(err, mongo.ErrNoDocuments):
		return 0, ErrConflict
	case err != nil:
		return 0, fmt.Errorf("store: put: %w", err)
	}
	return updated.Version, nil
}

func (m *Mongo) Delete(ctx context.Context, userID string) error {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	cleared := bson.D{{Key: "$eq", Value: bson.A{bson.D{{Key: "$type", Value: "$state"}}, "null"}}}
	version := bson.D{{Key: "$ifNull", Value: bson.A{"$version", NoVersion}}}
	next := bson.D{{Key: "$add", Value: bson.A{version, int64(1)}}}
	_, err := m.users.UpdateOne(ctx,
		bson.D{{Key: "_id", Value: userID}},
		mongo.Pipeline{bson.D{{Key: "$set", Value: bson.D{
			{Key: "state", Value: nil},
			{Key: "version", Value: bson.D{{Key: "$cond", Value: bson.A{cleared, "$version", next}}}},
			{Key: "updatedAt", Value: bson.D{{Key: "$cond", Value: bson.A{cleared, "$updatedAt", "$$NOW"}}}},
		}}}},
		options.UpdateOne().SetUpsert(true))
	if err != nil {
		return fmt.Errorf("store: delete: %w", err)
	}
	return nil
}
