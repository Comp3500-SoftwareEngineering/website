package httpapi

import (
	"encoding/json"
	"errors"
	"mime"
	"net/http"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/auth"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

type staffResponse struct {
	Version int64       `json:"version"`
	Data    *staff.Data `json:"data"`
}

func (s *Server) staffOnly(next func(http.ResponseWriter, *http.Request, string)) http.Handler {
	return s.withClaims(func(w http.ResponseWriter, r *http.Request, claims auth.Claims) {
		if !claims.Staff {
			writeError(w, http.StatusForbidden, "forbidden", "This needs a staff account")
			return
		}
		next(w, r, claims.Sub)
	})
}

func (s *Server) getStaff(w http.ResponseWriter, r *http.Request, _ string) {
	doc, err := s.Staff.GetStaff(r.Context())
	if err != nil {
		s.internal(w, r, "get staff data", err)
		return
	}
	setETag(w, doc.Version)
	writeJSON(w, http.StatusOK, staffResponse{Version: doc.Version, Data: doc.Data})
}

func (s *Server) putStaff(w http.ResponseWriter, r *http.Request, user string) {
	expected, ok := parseStrongETagVersion(r.Header.Get("If-Match"))
	if !ok {
		writeError(w, http.StatusPreconditionRequired, "precondition_required", `If-Match must carry the version you read, for example "1"`)
		return
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return
	}
	var body struct {
		Data *staff.Data `json:"data"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, staff.MaxDocumentBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body is too large")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must be a JSON object of the documented shape")
		return
	}
	if hasTrailingData(dec) || body.Data == nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must be a single object with data")
		return
	}
	if err := staff.Validate(*body.Data); err != nil {
		writeError(w, http.StatusUnprocessableEntity, "invalid_request", err.Error())
		return
	}
	s.saveStaff(w, r, user, expected, *body.Data, false)
}

func (s *Server) resetStaff(w http.ResponseWriter, r *http.Request, user string) {
	seed, err := staff.Seed()
	if err != nil {
		s.internal(w, r, "read sample data", err)
		return
	}
	doc, err := s.Staff.GetStaff(r.Context())
	if err != nil {
		s.internal(w, r, "get staff data", err)
		return
	}
	if s.Orders != nil {
		if err := s.Orders.ClearHolds(r.Context()); err != nil {
			s.internal(w, r, "clear order reservations", err)
			return
		}
	}
	s.saveStaff(w, r, user, doc.Version, seed, true)
}

func (s *Server) saveStaff(w http.ResponseWriter, r *http.Request, user string, expected int64, data staff.Data, echo bool) {
	version, err := s.Staff.PutStaff(r.Context(), expected, data)
	switch {
	case errors.Is(err, store.ErrConflict):
		doc, err := s.Staff.GetStaff(r.Context())
		if err != nil {
			s.internal(w, r, "read current version", err)
			return
		}
		setETag(w, doc.Version)
		writeJSON(w, http.StatusPreconditionFailed, errorBody{Error: "version_conflict", Message: "The staff data changed since you read it", Version: &doc.Version})
	case err != nil:
		s.internal(w, r, "save staff data", err)
	default:
		s.log(r).Info("staff data saved", "user", user, "version", version, "reset", echo)
		setETag(w, version)
		if echo {
			writeJSON(w, http.StatusOK, staffResponse{Version: version, Data: &data})
			return
		}
		writeJSON(w, http.StatusOK, map[string]int64{"version": version})
	}
}
