package admin

import (
	"encoding/base64"
	"fmt"
	"strings"

	"remna-ui/internal/generator"
	"remna-ui/internal/types"
)

// UpdateRelayTarget rewrites the active L4 relay configuration (/opt/remnawave-relay)
// on an existing RU relay server, opens the listen port in UFW if needed, and restarts remnawave-relay.
func UpdateRelayTarget(
	server types.SavedServer,
	targetHost string,
	targetPort int,
	listenPort int,
	sni string,
	proxyProtocol bool,
) types.CommandResult {
	mode := server.CascadeMode
	if mode != "realm" {
		mode = "haproxy"
	}

	lPort, tPort, err := generator.ValidateRelayPorts(listenPort, targetPort)
	if err != nil {
		return types.CommandResult{Success: false, Error: err.Error()}
	}
	cleanHost, err := generator.SanitizeRelayHost(targetHost)
	if err != nil {
		return types.CommandResult{Success: false, Error: err.Error()}
	}

	var fileName, cfgContent string
	if mode == "realm" {
		fileName = "realm.toml"
		cfgContent, err = generator.RenderRealmConfig(lPort, cleanHost, tPort)
	} else {
		fileName = "haproxy.cfg"
		cfgContent, err = generator.RenderHAProxyConfig(lPort, cleanHost, tPort, sni, proxyProtocol)
	}
	if err != nil {
		return types.CommandResult{Success: false, Error: err.Error()}
	}

	session, release, err := getPooledSession(server)
	if err != nil {
		return types.CommandResult{Success: false, Error: err.Error()}
	}
	defer release()

	cfgB64 := base64.StdEncoding.EncodeToString([]byte(cfgContent))
	udpRule := ""
	if mode == "realm" {
		udpRule = fmt.Sprintf("ufw allow %d/udp >/dev/null 2>&1 || true", lPort)
	}

	cmd := fmt.Sprintf(`
set -e
if [ ! -f /opt/remnawave-relay/docker-compose.yml ]; then
  echo "Каталог /opt/remnawave-relay не найден на этом сервере"
  exit 1
fi
if [ "%s" = "haproxy" ] && grep -q 'realm.toml' /opt/remnawave-relay/docker-compose.yml; then
  echo "На сервере развернут Realm, а не HAProxy — проверьте режим моста в карточке сервера"
  exit 1
fi
if [ "%s" = "realm" ] && grep -q 'haproxy.cfg' /opt/remnawave-relay/docker-compose.yml; then
  echo "На сервере развернут HAProxy, а не Realm — проверьте режим моста в карточке сервера"
  exit 1
fi
CFG_PATH="/opt/remnawave-relay/%s"
BAK_PATH="${CFG_PATH}.bak"
HAS_BAK=0
if [ -f "$CFG_PATH" ]; then
  cp -f "$CFG_PATH" "$BAK_PATH"
  HAS_BAK=1
fi
rollback_relay() {
  if [ "$HAS_BAK" = "1" ] && [ -f "$BAK_PATH" ]; then
    mv -f "$BAK_PATH" "$CFG_PATH"
    cd /opt/remnawave-relay && docker compose up -d --force-recreate >/dev/null 2>&1 || true
  fi
}
echo %q | base64 -d > "${CFG_PATH}.new"
mv -f "${CFG_PATH}.new" "$CFG_PATH"
cd /opt/remnawave-relay
if ! docker compose up -d --force-recreate; then
  rollback_relay
  exit 1
fi
sleep 2
if ! docker ps --filter "name=remnawave-relay" --filter "status=running" --format '{{.Names}}' | grep -q '^remnawave-relay$'; then
  docker logs --tail 25 remnawave-relay || true
  rollback_relay
  exit 1
fi
rm -f "$BAK_PATH"
if command -v ufw >/dev/null 2>&1; then
  ufw allow %d/tcp >/dev/null 2>&1 || true
  %s
fi
echo "OK"
`, mode, mode, fileName, cfgB64, lPort, udpRule)

	out, err := session.CombinedOutput(cmd)
	if err != nil {
		return types.CommandResult{
			Success: false,
			Error:   fmt.Sprintf("Не удалось обновить конфигурацию моста: %s", strings.TrimSpace(string(out))),
		}
	}

	return types.CommandResult{
		Success: true,
		Output:  fmt.Sprintf("Мост (%s) переключен: :%d -> %s:%d", strings.ToUpper(mode), lPort, cleanHost, tPort),
	}
}
