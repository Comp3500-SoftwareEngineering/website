package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func (s *Server) me(w http.ResponseWriter, _ *http.Request, user string) {
	writeJSON(w, http.StatusOK, map[string]string{"id": user})
}

type stateResponse struct {
	Version int64        `json:"version"`
	State   *state.State `json:"state"`
}

func (s *Server) getState(w http.ResponseWriter, r *http.Request, user string) {
	doc, err := s.Store.Get(r.Context(), user)
	if err != nil {
		s.internal(w, "get state", err)
		return
	}
	setETag(w, doc.Version)
	writeJSON(w, http.StatusOK, stateResponse{Version: doc.Version, State: doc.State})
}

func (s *Server) putState(w http.ResponseWriter, r *http.Request, user string) {
	expected, ok := parseStrongETagVersion(r.Header.Get("If-Match"))
	if !ok {
		writeError(w, http.StatusPreconditionRequired, "precondition_required", `If-Match must carry the version you read, for example "0" or "3"`)
		return
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return
	}
	var body struct {
		State *state.State `json:"state"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, state.MaxDocumentBytes))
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
	if hasTrailingData(dec) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must contain a single JSON object")
		return
	}
	if body.State == nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "state is required")
		return
	}
	if err := state.Validate(*body.State, s.Catalogue); err != nil {
		var ve *state.ValidationError
		if errors.As(err, &ve) {
			writeError(w, http.StatusUnprocessableEntity, "invalid_request", ve.Error())
			return
		}
		s.internal(w, "validate", err)
		return
	}
	version, err := s.Store.Put(r.Context(), user, expected, *body.State)
	switch {
	case errors.Is(err, store.ErrConflict):
		s.conflict(w, r, user)
	case err != nil:
		s.internal(w, "put state", err)
	default:
		setETag(w, version)
		writeJSON(w, http.StatusOK, map[string]int64{"version": version})
	}
}

func (s *Server) conflict(w http.ResponseWriter, r *http.Request, user string) {
	doc, err := s.Store.Get(r.Context(), user)
	if err != nil {
		s.internal(w, "read current version", err)
		return
	}
	setETag(w, doc.Version)
	writeJSON(w, http.StatusPreconditionFailed, errorBody{Error: "version_conflict", Message: "The saved state changed since you read it", Version: &doc.Version})
}

func (s *Server) deleteMe(w http.ResponseWriter, r *http.Request, user string) {
	if err := s.Store.Delete(r.Context(), user); err != nil {
		s.internal(w, "delete", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) internal(w http.ResponseWriter, what string, err error) {
	s.Logger.Error("request failed", "op", what, "error", err.Error())
	writeError(w, http.StatusInternalServerError, "internal", "Internal error")
}

func setETag(w http.ResponseWriter, version int64) {
	w.Header().Set("ETag", `"`+strconv.FormatInt(version, 10)+`"`)
}

func parseStrongETagVersion(h string) (int64, bool) {
	if len(h) < 3 || h[0] != '"' || h[len(h)-1] != '"' {
		return 0, false
	}
	digits := h[1 : len(h)-1]
	for _, c := range digits {
		if c < '0' || c > '9' {
			return 0, false
		}
	}
	v, err := strconv.ParseInt(digits, 10, 64)
	if err != nil || v < 0 {
		return 0, false
	}
	return v, true
}

func hasTrailingData(dec *json.Decoder) bool {
	_, err := dec.Token()
	return err != io.EOF
}
