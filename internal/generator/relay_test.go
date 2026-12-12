package generator

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"remna-ui/internal/types"
)

func TestRenderHAProxyConfig_DefaultAndSNIAndProxyProtocol(t *testing.T) {
	cfg, err := RenderHAProxyConfig(443, "185.10.20.30", 443, "", false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.Contains(cfg, "bind *:443") || !strings.Contains(cfg, "default_backend exit_backend") {
		t.Fatalf("missing default_backend or bind in cfg:\n%s", cfg)
	}
	if !strings.Contains(cfg, "timeout tunnel  1h") {
		t.Fatalf("missing timeout tunnel in cfg:\n%s", cfg)
	}
	if strings.Contains(cfg, "send-proxy") {
		t.Fatalf("send-proxy should not be enabled by default")
	}

	cfgSNI, err := RenderHAProxyConfig(8443, "de.example.com", 443, "sni.example.com", true)
	if err != nil {
		t.Fatalf("unexpected error with SNI: %v", err)
	}
	if !strings.Contains(cfgSNI, "acl sni_match req_ssl_sni -i sni.example.com") {
		t.Fatalf("expected SNI ACL in cfg:\n%s", cfgSNI)
	}
	if !strings.Contains(cfgSNI, "de.example.com:443") || !strings.Contains(cfgSNI, "send-proxy") {
		t.Fatalf("expected target and send-proxy in cfg:\n%s", cfgSNI)
	}
}

func TestRenderRealmConfig_ValidAndInvalid(t *testing.T) {
	cfg, err := RenderRealmConfig(443, "185.10.20.30", 8443)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.Contains(cfg, `use_udp = true`) || !strings.Contains(cfg, `listen = "0.0.0.0:443"`) || !strings.Contains(cfg, `remote = "185.10.20.30:8443"`) {
		t.Fatalf("unexpected realm.toml:\n%s", cfg)
	}

	if _, err := RenderRealmConfig(443, "bad host; rm -rf /", 443); err == nil {
		t.Fatalf("expected injection host to be rejected")
	}
	if _, err := RenderHAProxyConfig(70000, "1.2.3.4", 443, "", false); err == nil {
		t.Fatalf("expected invalid listen port to be rejected")
	}
}

func TestWriteOutputFiles_RelayModes(t *testing.T) {
	dir := t.TempDir()
	res := WriteOutputFiles(types.DeploymentPlan{
		Components:      []string{"relay"},
		CascadeMode:     "haproxy",
		RelayListenPort: 443,
		RelayTargetHost: "de.example.com",
		RelayTargetPort: 443,
	}, dir)
	if !res.Success {
		t.Fatalf("expected haproxy generation success, got error: %s", res.Error)
	}
	if _, err := os.Stat(filepath.Join(dir, "relay", "haproxy.cfg")); err != nil {
		t.Fatalf("expected relay/haproxy.cfg: %v", err)
	}

	dirRealm := t.TempDir()
	resRealm := WriteOutputFiles(types.DeploymentPlan{
		Components:      []string{"relay"},
		CascadeMode:     "realm",
		RelayListenPort: 8443,
		RelayTargetHost: "185.10.20.30",
		RelayTargetPort: 443,
	}, dirRealm)
	if !resRealm.Success {
		t.Fatalf("expected realm generation success, got error: %s", resRealm.Error)
	}
	if _, err := os.Stat(filepath.Join(dirRealm, "relay", "realm.toml")); err != nil {
		t.Fatalf("expected relay/realm.toml: %v", err)
	}
}
