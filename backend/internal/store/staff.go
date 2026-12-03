package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
)

const staffCollection = "staff"

type StaffDoc struct {
	Version int64
	Data    *staff.Data
}

// StaffStore keeps the one shared document of the staff portal.
type StaffStore interface {
	GetStaff(ctx context.Context) (StaffDoc, error)
	PutStaff(ctx context.Context, expected int64, d staff.Data) (int64, error)
}

type staffRecord struct {
	ID        string     `bson:"_id"`
	Version   int64      `bson:"version"`
	Data      staff.Data `bson:"data"`
	UpdatedAt time.Time  `bson:"updatedAt"`
}

func (m *Mongo) GetStaff(ctx context.Context) (StaffDoc, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	var record staffRecord
	err := m.staff.FindOne(ctx, bson.D{{Key: "_id", Value: m.staffID}}).Decode(&record)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return StaffDoc{Version: NoVersion}, nil
	}
	if err != nil {
		return StaffDoc{}, fmt.Errorf("store: get staff: %w", err)
	}
	return StaffDoc{Version: record.Version, Data: &record.Data}, nil
}

func (m *Mongo) PutStaff(ctx context.Context, expected int64, d staff.Data) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	now := time.Now().UTC()
	if expected == NoVersion {
		_, err := m.staff.InsertOne(ctx, staffRecord{ID: m.staffID, Version: 1, Data: d, UpdatedAt: now})
		switch {
		case mongo.IsDuplicateKeyError(err):
			return 0, ErrConflict
		case err != nil:
			return 0, fmt.Errorf("store: put staff: %w", err)
		}
		return 1, nil
	}
	var updated staffRecord
	err := m.staff.FindOneAndUpdate(ctx,
		bson.D{{Key: "_id", Value: m.staffID}, {Key: "version", Value: expected}},
		bson.D{
			{Key: "$set", Value: bson.D{{Key: "data", Value: d}, {Key: "updatedAt", Value: now}}},
			{Key: "$inc", Value: bson.D{{Key: "version", Value: int64(1)}}},
		},
		options.FindOneAndUpdate().SetReturnDocument(options.After).SetProjection(bson.D{{Key: "version", Value: 1}}),
	).Decode(&updated)
	switch {
	case errors.Is(err, mongo.ErrNoDocuments):
		return 0, ErrConflict
	case err != nil:
		return 0, fmt.Errorf("store: put staff: %w", err)
	}
	return updated.Version, nil
}

func (m *Memory) GetStaff(context.Context) (StaffDoc, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.staffVersion == NoVersion {
		return StaffDoc{Version: NoVersion}, nil
	}
	var d staff.Data
	if err := json.Unmarshal(m.staffRaw, &d); err != nil {
		return StaffDoc{}, fmt.Errorf("store: get staff: %w", err)
	}
	return StaffDoc{Version: m.staffVersion, Data: &d}, nil
}

func (m *Memory) PutStaff(_ context.Context, expected int64, d staff.Data) (int64, error) {
	raw, err := json.Marshal(d)
	if err != nil {
		return 0, fmt.Errorf("store: put staff: %w", err)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.staffVersion != expected {
		return 0, ErrConflict
	}
	m.staffVersion++
	m.staffRaw = raw
	return m.staffVersion, nil
}
