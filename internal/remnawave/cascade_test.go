package remnawave

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"remna-ui/internal/types"
)

func TestGetNodes_ExtractsActiveProfileUUID(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/nodes" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"response": []map[string]any{
				{
					"uuid":        "node-de-1",
					"name":        "Germany Manual",
					"address":     "185.10.20.30",
					"port":        2222,
					"country":     "DE",
					"isConnected": true,
					"configProfile": map[string]any{
						"activeConfigProfileUuid": "prof-de-1",
					},
				},
			},
		})
	}))
	defer srv.Close()

	nodes, err := GetNodes(srv.URL, "test-token")
	if err != nil {
		t.Fatalf("GetNodes failed: %v", err)
	}
	if len(nodes) != 1 || nodes[0].ActiveProfileUUID != "prof-de-1" {
		t.Fatalf("expected ActiveProfileUUID=prof-de-1, got %+v", nodes)
	}
}

func TestCreateRelayHostInPanel_Success(t *testing.T) {
	var received map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/api/hosts" {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		_ = json.NewDecoder(r.Body).Decode(&received)
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"response":{"uuid":"host-1"}}`))
	}))
	defer srv.Close()

	res := CreateRelayHostInPanel(srv.URL, "tok", "prof-1", "inb-1", "ru-bridge.example.com", "RU -> DE", "sni.example.com", 8443)
	if !res.Success {
		t.Fatalf("expected success, got error: %s", res.Error)
	}
	if received["address"] != "ru-bridge.example.com" || received["sni"] != "sni.example.com" {
		t.Fatalf("unexpected host payload: %+v", received)
	}
	if int(received["port"].(float64)) != 8443 {
		t.Fatalf("expected port 8443, got %v", received["port"])
	}
}

func TestSetupSplitBridgeInPanel_EndToEnd(t *testing.T) {
	var patchedInboundsCount int
	var ruProfileHasDirectRU bool
	var createdUserSquads []any
	var createdHost bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == "GET" && r.URL.Path == "/api/config-profiles/exit-prof-1":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{
					"uuid": "exit-prof-1",
					"name": "DE Main",
					"config": map[string]any{
						"inbounds": []any{
							map[string]any{"tag": "existing-de-in", "port": 443, "protocol": "vless"},
						},
					},
				},
			})
		case r.Method == "PATCH" && r.URL.Path == "/api/config-profiles":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			cfg := body["config"].(map[string]any)
			inbs := cfg["inbounds"].([]any)
			patchedInboundsCount = len(inbs)
			lastTag := inbs[len(inbs)-1].(map[string]any)["tag"].(string)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{
					"uuid": "exit-prof-1",
					"inbounds": []any{
						map[string]any{"uuid": "inb-existing", "tag": "existing-de-in"},
						map[string]any{"uuid": "inb-bridge-1", "tag": lastTag},
					},
				},
			})
		case r.Method == "POST" && r.URL.Path == "/api/internal-squads":
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{"uuid": "bridge-squad-1"},
			})
		case r.Method == "GET" && r.URL.Path == "/api/internal-squads":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": []any{
					map[string]any{"uuid": "default-squad", "name": "Default-Squad", "inbounds": []any{}},
				},
			})
		case r.Method == "PATCH" && r.URL.Path == "/api/internal-squads":
			_ = json.NewEncoder(w).Encode(map[string]any{"response": map[string]any{"uuid": "default-squad"}})
		case r.Method == "POST" && r.URL.Path == "/api/users":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			createdUserSquads, _ = body["activeInternalSquads"].([]any)
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{
					"uuid":      "svc-user-1",
					"vlessUuid": "11111111-2222-3333-4444-555555555555",
				},
			})
		case r.Method == "POST" && r.URL.Path == "/api/config-profiles":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			rawBytes, _ := json.Marshal(body)
			if strings.Contains(string(rawBytes), "geosite:category-ru") && strings.Contains(string(rawBytes), "geoip:ru") && strings.Contains(string(rawBytes), "11111111-2222-3333-4444-555555555555") {
				ruProfileHasDirectRU = true
			}
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{
					"uuid": "ru-prof-1",
					"inbounds": []any{
						map[string]any{"uuid": "ru-inb-1", "tag": "ru-split-in"},
					},
				},
			})
		case r.Method == "GET" && r.URL.Path == "/api/nodes":
			_ = json.NewEncoder(w).Encode(map[string]any{"response": []any{}})
		case r.Method == "POST" && r.URL.Path == "/api/nodes":
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{
					"uuid": "ru-node-1",
				},
			})
		case r.Method == "GET" && r.URL.Path == "/api/keygen":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"response": map[string]any{"pubKey": "SECRET_KEY_TEST_123"},
			})
		case r.Method == "POST" && r.URL.Path == "/api/hosts":
			createdHost = true
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(map[string]any{"response": map[string]any{"uuid": "host-ru-1"}})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	res := SetupSplitBridgeInPanel(srv.URL, "tok", types.SetupSplitBridgeRequest{
		ExitNodeAddress: "185.10.20.30",
		ExitProfileUUID: "exit-prof-1",
		BridgePort:      9999,
		RUName:          "RU Split DE",
		RUAddress:       "95.10.20.30",
		RUNodePort:      2222,
		RUListenPort:    443,
		RUSNI:           "www.microsoft.com",
		SplitRU:         true,
		CreateHost:      true,
		HostRemark:      "RU Split -> DE",
	})
	if !res.Success {
		t.Fatalf("expected Split-Bridge setup success, got error: %s", res.Error)
	}
	if patchedInboundsCount != 2 {
		t.Fatalf("expected existing inbound preserved + bridge inbound added (2), got %d", patchedInboundsCount)
	}
	if !ruProfileHasDirectRU {
		t.Fatalf("expected RU profile to include geosite:category-ru, geoip:ru, and service user UUID")
	}
	if len(createdUserSquads) != 1 || createdUserSquads[0] != "bridge-squad-1" {
		t.Fatalf("expected service user attached to bridge-squad-1, got %v", createdUserSquads)
	}
	if res.SecretKey != "SECRET_KEY_TEST_123" || !createdHost || !res.HostCreated {
		t.Fatalf("unexpected response fields: %+v", res)
	}
}
