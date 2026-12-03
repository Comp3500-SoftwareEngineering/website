package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func staffEnv(t *testing.T) *env {
	t.Helper()
	mem := store.NewMemory()
	seed, err := staff.Seed()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := mem.PutStaff(t.Context(), store.NoVersion, seed); err != nil {
		t.Fatal(err)
	}
	return setupWith(t, mem, func(s *Server) { s.Staff = mem })
}

func (e *env) roleToken(sub, role string) string {
	return e.tokenClaims(sub, "aal2", []map[string]any{{"method": "otp"}, {"method": "totp"}}, map[string]any{"app_metadata": map[string]any{"role": role}})
}

func (e *env) staffCall(method, token, ifMatch, body string) (int, map[string]json.RawMessage) {
	e.t.Helper()
	req, _ := http.NewRequest(method, e.srv.URL+"/v1/staff/data", strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if ifMatch != "" {
		req.Header.Set("If-Match", ifMatch)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := map[string]json.RawMessage{}
	_ = json.Unmarshal(raw, &out)
	return res.StatusCode, out
}

func TestStaffDataNeedsAStaffRole(t *testing.T) {
	e := staffEnv(t)
	for _, method := range []string{"GET", "PUT", "DELETE"} {
		if status, _ := e.staffCall(method, "", "", ""); status != 401 {
			t.Errorf("%s without a token: %d", method, status)
		}
		for _, token := range []string{e.token("customer"), e.roleToken("x", "customer"), e.roleToken("x", "Staff")} {
			if status, body := e.staffCall(method, token, `"1"`, `{"data":{}}`); status != 403 || string(body["error"]) != `"forbidden"` {
				t.Errorf("%s as a customer: %d %s", method, status, body["error"])
			}
		}
	}
	for _, role := range []string{"staff", "admin"} {
		if status, _ := e.staffCall("GET", e.roleToken("s", role), "", ""); status != 200 {
			t.Errorf("%s could not read: %d", role, status)
		}
	}
}

func TestStaffWritesAreVersionedAndChecked(t *testing.T) {
	e := staffEnv(t)
	token := e.roleToken("s1", "staff")
	_, got := e.staffCall("GET", token, "", "")
	if string(got["version"]) != "1" {
		t.Fatalf("version %s", got["version"])
	}
	var data staff.Data
	if err := json.Unmarshal(got["data"], &data); err != nil {
		t.Fatal(err)
	}
	data.Stock[0].OnHand += 2
	body, _ := json.Marshal(map[string]any{"data": data})

	if status, _ := e.staffCall("PUT", token, "", string(body)); status != 428 {
		t.Errorf("without If-Match: %d", status)
	}
	if status, out := e.staffCall("PUT", token, `"1"`, string(body)); status != 200 || string(out["version"]) != "2" {
		t.Fatalf("write: %d %s", status, out["version"])
	}
	if status, out := e.staffCall("PUT", token, `"1"`, string(body)); status != 412 || string(out["version"]) != "2" {
		t.Errorf("stale write: %d %s", status, out["version"])
	}
	data.Stock[0].OnHand = -1
	bad, _ := json.Marshal(map[string]any{"data": data})
	if status, _ := e.staffCall("PUT", token, `"2"`, string(bad)); status != 422 {
		t.Errorf("invalid data: %d", status)
	}
	if status, _ := e.staffCall("PUT", token, `"2"`, `{"data":{"orders":[],"stock":[],"extra":1}}`); status != 400 {
		t.Errorf("unknown field: %d", status)
	}
	if status, _ := e.staffCall("PUT", token, `"2"`, `{"data":"`+strings.Repeat("a", staff.MaxDocumentBytes)+`"}`); status != 413 {
		t.Errorf("too large: %d", status)
	}
}

func TestStaffResetRestoresTheSample(t *testing.T) {
	e := staffEnv(t)
	token := e.roleToken("s1", "staff")
	_, got := e.staffCall("GET", token, "", "")
	var data staff.Data
	_ = json.Unmarshal(got["data"], &data)
	want := data.Stock[0].OnHand
	data.Stock[0].OnHand += 7
	body, _ := json.Marshal(map[string]any{"data": data})
	e.staffCall("PUT", token, `"1"`, string(body))

	status, out := e.staffCall("DELETE", token, "", "")
	var restored staff.Data
	_ = json.Unmarshal(out["data"], &restored)
	if status != 200 || string(out["version"]) != "3" || restored.Stock[0].OnHand != want {
		t.Fatalf("reset: %d version %s on hand %d", status, out["version"], restored.Stock[0].OnHand)
	}
}

func TestStaffRoutesAreAbsentWithoutStorage(t *testing.T) {
	e := setup(t, store.NewMemory())
	if status, _ := e.staffCall("GET", e.roleToken("s", "staff"), "", ""); status != 404 {
		t.Fatalf("status %d", status)
	}
}
