package ssh

import (
	"context"
	"encoding/base64"
	"fmt"
	"net"
	"strconv"
	"strings"

	"golang.org/x/crypto/ssh"
	"remna-ui/internal/generator"
	"remna-ui/internal/types"
)

func hasPlanComponent(components []string, target string) bool {
	for _, c := range components {
		if c == target {
			return true
		}
	}
	return false
}

// TestRelayHop connects via SSH to the RU relay server and measures TCP reachability
// and latency from the RU server to the target foreign Exit node.
func TestRelayHop(server types.SavedServer, targetHost string, targetPort int) types.RelayHopCheckResult {
	cleanTarget, err := generator.SanitizeRelayHost(targetHost)
	if err != nil {
		return types.RelayHopCheckResult{Success: false, Error: err.Error()}
	}
	_, cleanPort, err := generator.ValidateRelayPorts(443, targetPort)
	if err != nil {
		return types.RelayHopCheckResult{Success: false, Error: err.Error()}
	}

	sshPort := server.Port
	if sshPort == 0 {
		sshPort = 22
	}
	sshUser := server.Username
	if sshUser == "" {
		sshUser = "root"
	}

	cfg, err := getSSHConfig(sshUser, server.Password, server.SSHKey)
	if err != nil {
		return types.RelayHopCheckResult{Success: false, TargetHost: cleanTarget, TargetPort: cleanPort, Error: err.Error()}
	}

	client, err := ssh.Dial("tcp", net.JoinHostPort(server.Host, fmt.Sprintf("%d", sshPort)), cfg)
	if err != nil {
		return types.RelayHopCheckResult{
			Success:    false,
			TargetHost: cleanTarget,
			TargetPort: cleanPort,
			Error:      fmt.Sprintf("Не удалось подключиться по SSH к RU-серверу (%s:%d): %v", server.Host, sshPort, err),
		}
	}
	defer client.Close()

	session, err := client.NewSession()
	if err != nil {
		return types.RelayHopCheckResult{Success: false, TargetHost: cleanTarget, TargetPort: cleanPort, Error: err.Error()}
	}
	defer session.Close()

	hostNoBrackets := strings.Trim(cleanTarget, "[]")
	probeCmd := fmt.Sprintf(`
START_MS=$(date +%%s%%3N 2>/dev/null || echo 0)
if command -v python3 >/dev/null 2>&1; then
  python3 -c '
import socket, time, sys
t0 = time.monotonic()
try:
    s = socket.create_connection((sys.argv[1], int(sys.argv[2])), timeout=5.0)
    ms = int((time.monotonic() - t0) * 1000)
    print(f"OK|{ms}")
    s.close()
except Exception as e:
    print(f"ERR|{e}")
    sys.exit(1)
' %q %d
else
  if timeout 5 bash -c "exec 3<>/dev/tcp/%s/%d" 2>/dev/null; then
    END_MS=$(date +%%s%%3N 2>/dev/null || echo 0)
    DIFF=$((END_MS - START_MS))
    [ "$DIFF" -lt 0 ] && DIFF=0
    echo "OK|${DIFF}"
  else
    echo "ERR|TCP connect failed or timed out (5s)"
    exit 1
  fi
fi
`, hostNoBrackets, cleanPort, hostNoBrackets, cleanPort)

	outBytes, runErr := session.CombinedOutput("bash -lc " + quoteCmd(probeCmd))
	out := strings.TrimSpace(string(outBytes))
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "OK|") {
			msStr := strings.TrimPrefix(line, "OK|")
			ms, _ := strconv.Atoi(msStr)
			return types.RelayHopCheckResult{
				Success:    true,
				TargetHost: cleanTarget,
				TargetPort: cleanPort,
				LatencyMs:  ms,
				Message:    fmt.Sprintf("RU-сервер успешно достучался до %s:%d (%d мс)", cleanTarget, cleanPort, ms),
			}
		}
		if strings.HasPrefix(line, "ERR|") {
			return types.RelayHopCheckResult{
				Success:    false,
				TargetHost: cleanTarget,
				TargetPort: cleanPort,
				Error:      fmt.Sprintf("Нет TCP-доступа с RU-сервера до %s:%d: %s", cleanTarget, cleanPort, strings.TrimPrefix(line, "ERR|")),
			}
		}
	}

	if runErr != nil {
		return types.RelayHopCheckResult{
			Success:    false,
			TargetHost: cleanTarget,
			TargetPort: cleanPort,
			Error:      fmt.Sprintf("Ошибка проверки маршрута до %s:%d: %s", cleanTarget, cleanPort, out),
		}
	}

	return types.RelayHopCheckResult{
		Success:    true,
		TargetHost: cleanTarget,
		TargetPort: cleanPort,
		Message:    fmt.Sprintf("Порт %s:%d доступен с RU-сервера", cleanTarget, cleanPort),
	}
}

// DeployRelayRemote deploys an L4 cascade relay (HAProxy TCP/SNI or Realm TCP+UDP)
// inside /opt/remnawave-relay on the RU server without modifying the foreign exit node.
func DeployRelayRemote(
	ctx context.Context,
	plan types.DeploymentPlan,
	emitLog func(status, msg string),
) (*types.RemoteDeployResult, error) {
	mode := plan.CascadeMode
	if mode != "realm" {
		mode = "haproxy"
	}

	listenPort, targetPort, err := generator.ValidateRelayPorts(plan.RelayListenPort, plan.RelayTargetPort)
	if err != nil {
		emitLog("error", err.Error())
		return nil, err
	}
	targetHost, err := generator.SanitizeRelayHost(plan.RelayTargetHost)
	if err != nil {
		emitLog("error", err.Error())
		return nil, err
	}

	var configFileName, configContent, composeContent string
	if mode == "realm" {
		configFileName = "realm.toml"
		configContent, err = generator.RenderRealmConfig(listenPort, targetHost, targetPort)
		if err != nil {
			emitLog("error", err.Error())
			return nil, err
		}
		composeContent = generator.RenderRealmCompose()
	} else {
		configFileName = "haproxy.cfg"
		configContent, err = generator.RenderHAProxyConfig(listenPort, targetHost, targetPort, plan.RelaySNI, plan.RelayProxyProtocol)
		if err != nil {
			emitLog("error", err.Error())
			return nil, err
		}
		composeContent = generator.RenderHAProxyCompose()
	}

	host := plan.SshHost
	port := plan.SshPort
	if port == 0 {
		port = 22
	}
	user := plan.SshUser
	if user == "" {
		user = "root"
	}

	emitLog("info", fmt.Sprintf("Подключение по SSH к RU-серверу %s@%s:%d ...", user, host, port))
	cfg, err := getSSHConfig(user, plan.SshPassword, plan.SshKey)
	if err != nil {
		emitLog("error", err.Error())
		return nil, err
	}

	client, err := ssh.Dial("tcp", net.JoinHostPort(host, fmt.Sprintf("%d", port)), cfg)
	if err != nil {
		emitLog("error", fmt.Sprintf("Ошибка SSH-подключения: %v", err))
		return nil, err
	}
	defer client.Close()
	emitLog("success", "SSH-соединение с RU-сервером установлено!")

	runStep := func(title, command string) error {
		if ctx != nil && ctx.Err() != nil {
			return ctx.Err()
		}
		emitLog("step", title)
		session, err := client.NewSession()
		if err != nil {
			return err
		}
		defer session.Close()

		out, err := session.CombinedOutput("bash -lc " + quoteCmd(command))
		for _, line := range strings.Split(strings.TrimSpace(string(out)), "\n") {
			trimmed := strings.TrimSpace(line)
			if trimmed != "" {
				emitLog("info", trimmed)
			}
		}
		if err != nil {
			emitLog("error", fmt.Sprintf("Ошибка на этапе «%s»: %v", title, err))
			return fmt.Errorf("%s: %v", title, err)
		}
		return nil
	}

	// Step 1: Ensure Docker & Compose plugin
	dockerInstallCmd := `
export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker не найден — устанавливаем Docker Engine..."
  apt-get -o DPkg::Lock::Timeout=60 update -qq
  apt-get -o DPkg::Lock::Timeout=60 install -y -qq curl ca-certificates gnupg
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi
if ! docker compose version >/dev/null 2>&1; then
  apt-get -o DPkg::Lock::Timeout=60 update -qq
  apt-get -o DPkg::Lock::Timeout=60 install -y -qq docker-compose-plugin || true
fi
docker --version
docker compose version
`
	if err := runStep("Проверка и установка Docker", dockerInstallCmd); err != nil {
		return nil, err
	}

	// Step 2: Upload relay config & docker-compose.yml
	cfgB64 := base64.StdEncoding.EncodeToString([]byte(configContent))
	composeB64 := base64.StdEncoding.EncodeToString([]byte(composeContent))

	uploadCmd := fmt.Sprintf(`
mkdir -p /opt/remnawave-relay
echo %q | base64 -d > /opt/remnawave-relay/%s
echo %q | base64 -d > /opt/remnawave-relay/docker-compose.yml
ls -la /opt/remnawave-relay
`, cfgB64, configFileName, composeB64)

	if err := runStep(fmt.Sprintf("Загрузка конфигурации %s в /opt/remnawave-relay", strings.ToUpper(mode)), uploadCmd); err != nil {
		return nil, err
	}

	// Step 2b: Download official static realm binary if mode == "realm"
	if mode == "realm" {
		realmInstallCmd := `
set -e
ARCH=$(uname -m)
case "$ARCH" in
  x86_64|amd64) REALM_ARCH="x86_64-unknown-linux-musl" ;;
  aarch64|arm64) REALM_ARCH="aarch64-unknown-linux-musl" ;;
  *) echo "Неподдерживаемая архитектура: $ARCH"; exit 1 ;;
esac
TMP_TAR="/tmp/realm.tar.gz"
rm -f "$TMP_TAR"
URL_LATEST="https://github.com/zhboner/realm/releases/latest/download/realm-${REALM_ARCH}.tar.gz"
URL_FALLBACK="https://github.com/zhboner/realm/releases/download/v2.7.0/realm-${REALM_ARCH}.tar.gz"
echo "Скачивание бинарника Realm (${REALM_ARCH})..."
curl -fL --connect-timeout 15 --max-time 120 "$URL_LATEST" -o "$TMP_TAR" || curl -fL --connect-timeout 15 --max-time 120 "$URL_FALLBACK" -o "$TMP_TAR"
tar -xzf "$TMP_TAR" -C /opt/remnawave-relay realm
chmod +x /opt/remnawave-relay/realm
rm -f "$TMP_TAR"
/opt/remnawave-relay/realm --version || true
`
		if err := runStep("Загрузка статического бинарника Realm", realmInstallCmd); err != nil {
			return nil, err
		}
	}

	// Step 3: Firewall (UFW)
	if plan.UfwSetup {
		udpRule := ""
		if mode == "realm" {
			udpRule = fmt.Sprintf("ufw allow %d/udp >/dev/null 2>&1 || true", listenPort)
		}
		ufwCmd := fmt.Sprintf(`
if command -v ufw >/dev/null 2>&1; then
  ufw allow %d/tcp >/dev/null 2>&1 || true
  %s
  echo "UFW: открыт входной порт моста %d"
else
  echo "UFW не установлен — пропускаем настройку правил"
fi
`, listenPort, udpRule, listenPort)
		_ = runStep(fmt.Sprintf("Открытие порта %d в фаерволе (UFW)", listenPort), ufwCmd)
	}

	// Step 4: Start relay container & verify
	startCmd := `
set -e
cd /opt/remnawave-relay
docker compose pull || true
docker compose up -d --force-recreate --remove-orphans
sleep 2
docker ps --filter "name=remnawave-relay" --format "table {{.Names}}\t{{.Status}}"
if ! docker ps --filter "name=remnawave-relay" --filter "status=running" --format '{{.Names}}' | grep -q '^remnawave-relay$'; then
  echo "--- Логи контейнера remnawave-relay ---"
  docker logs --tail 30 remnawave-relay || true
  exit 1
fi
`
	if err := runStep("Запуск контейнера remnawave-relay", startCmd); err != nil {
		return nil, err
	}

	// Step 5: Verify live hop from RU to Exit
	hopRes := TestRelayHop(types.SavedServer{
		Host:     host,
		Port:     port,
		Username: user,
		Password: plan.SshPassword,
		SSHKey:   plan.SshKey,
	}, targetHost, targetPort)
	if hopRes.Success {
		emitLog("success", hopRes.Message)
	} else {
		emitLog("warning", fmt.Sprintf("Мост запущен, но проверка RU -> Exit вернула предупреждение: %s", hopRes.Error))
	}

	emitLog("success", fmt.Sprintf("Каскадный мост (%s) успешно развернут: %s:%d -> %s:%d", strings.ToUpper(mode), host, listenPort, targetHost, targetPort))

	return &types.RemoteDeployResult{
		Success: true,
	}, nil
}
