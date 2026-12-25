package generator

import (
	"fmt"
	"net"
	"regexp"
	"strings"
)

var (
	safeRelayHostRe = regexp.MustCompile(`^[a-zA-Z0-9.\-:]+$`)
	safeRelaySNIRe  = regexp.MustCompile(`^[a-zA-Z0-9](?:[a-zA-Z0-9.\-]*[a-zA-Z0-9])?$`)
)

// SanitizeRelayHost strips whitespace/control characters and validates host/IP for relay configs.
func SanitizeRelayHost(raw string) (string, error) {
	cleaned := strings.TrimSpace(raw)
	if strings.ContainsAny(cleaned, "\r\n\x00 \t;{}\"'`\\$()") {
		return "", fmt.Errorf("некорректный адрес зарубежной ноды: %q", raw)
	}
	cleaned = strings.TrimPrefix(cleaned, "https://")
	cleaned = strings.TrimPrefix(cleaned, "http://")
	if idx := strings.IndexAny(cleaned, "/?#"); idx != -1 {
		cleaned = cleaned[:idx]
	}
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" {
		return "", fmt.Errorf("не указан адрес (IP или домен) зарубежной ноды")
	}
	// Strip accidental :port from host:port or [ipv6]:port inputs safely (reject unmatched brackets)
	if strings.HasPrefix(cleaned, "[") && strings.HasSuffix(cleaned, "]") {
		inner := cleaned[1 : len(cleaned)-1]
		if net.ParseIP(inner) == nil {
			return "", fmt.Errorf("некорректный IPv6-адрес зарубежной ноды: %q", raw)
		}
		return inner, nil
	}
	if strings.ContainsAny(cleaned, "[]") {
		if h, _, err := net.SplitHostPort(cleaned); err == nil && net.ParseIP(h) != nil {
			return h, nil
		}
		return "", fmt.Errorf("некорректный адрес зарубежной ноды: %q", raw)
	}
	if net.ParseIP(cleaned) == nil {
		if h, _, err := net.SplitHostPort(cleaned); err == nil && h != "" {
			cleaned = h
		} else if strings.Contains(cleaned, ":") {
			return "", fmt.Errorf("укажите адрес без порта (порт задается в отдельном поле): %q", raw)
		}
		if strings.HasPrefix(cleaned, "-") || strings.Contains(cleaned, "..") || !safeRelayHostRe.MatchString(cleaned) {
			return "", fmt.Errorf("некорректный адрес зарубежной ноды: %q", raw)
		}
	}
	return cleaned, nil
}

// SanitizeRelaySNI normalizes an optional TLS SNI domain name.
func SanitizeRelaySNI(raw string) (string, error) {
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return "", nil
	}
	if strings.ContainsAny(cleaned, "\r\n\x00 \t;{}\"'`\\$()") {
		return "", fmt.Errorf("некорректный SNI домен: %q", raw)
	}
	cleaned = strings.TrimPrefix(cleaned, "https://")
	cleaned = strings.TrimPrefix(cleaned, "http://")
	if idx := strings.IndexAny(cleaned, "/?#"); idx != -1 {
		cleaned = cleaned[:idx]
	}
	cleaned = strings.TrimSuffix(strings.TrimSpace(cleaned), ".")
	if cleaned == "" || strings.Contains(cleaned, "..") || !safeRelaySNIRe.MatchString(cleaned) {
		return "", fmt.Errorf("некорректный SNI домен: %q", raw)
	}
	return cleaned, nil
}

// ValidateRelayPorts ensures listen and target ports are valid TCP/UDP port numbers.
func ValidateRelayPorts(listenPort, targetPort int) (int, int, error) {
	if listenPort == 0 {
		listenPort = 443
	}
	if targetPort == 0 {
		targetPort = 443
	}
	if listenPort < 1 || listenPort > 65535 {
		return 0, 0, fmt.Errorf("некорректный входной порт моста: %d", listenPort)
	}
	if targetPort < 1 || targetPort > 65535 {
		return 0, 0, fmt.Errorf("некорректный порт зарубежной ноды: %d", targetPort)
	}
	return listenPort, targetPort, nil
}

// RenderHAProxyConfig generates a production TCP/SNI passthrough config for HAProxy.
func RenderHAProxyConfig(listenPort int, targetHost string, targetPort int, sni string, proxyProtocol bool) (string, error) {
	host, err := SanitizeRelayHost(targetHost)
	if err != nil {
		return "", err
	}
	cleanSNI, err := SanitizeRelaySNI(sni)
	if err != nil {
		return "", err
	}
	lPort, tPort, err := ValidateRelayPorts(listenPort, targetPort)
	if err != nil {
		return "", err
	}

	targetAddr := net.JoinHostPort(strings.Trim(host, "[]"), fmt.Sprintf("%d", tPort))
	proxyOpt := ""
	if proxyProtocol {
		proxyOpt = " send-proxy check-send-proxy"
	}

	resolvePrefer := ""
	if ip := net.ParseIP(host); ip == nil {
		resolvePrefer = " resolve-prefer ipv4"
	}

	frontendRouting := "    default_backend exit_backend"
	if cleanSNI != "" {
		frontendRouting = fmt.Sprintf(`    tcp-request inspect-delay 5s
    tcp-request content accept if { req_ssl_hello_type 1 }
    acl sni_match req_ssl_sni -i %s
    use_backend exit_backend if sni_match`, cleanSNI)
	}

	cfg := fmt.Sprintf(`# NOTE: HAProxy operates in TCP (L4) mode only. UDP protocols (Hysteria2/QUIC/TUIC) are NOT forwarded.
global
    maxconn 8192
    log stdout format raw local0 info

defaults
    log     global
    mode    tcp
    option  tcplog
    option  dontlognull
    timeout connect 5s
    timeout client  1h
    timeout server  1h
    timeout tunnel  1h

resolvers dns_servers
    nameserver cf 1.1.1.1:53
    nameserver gg 8.8.8.8:53
    accepted_payload_size 8192
    resolve_retries 3
    timeout resolve 2s
    timeout retry   1s
    hold valid 30s

frontend relay_in
    bind *:%d
    mode tcp
%s

backend exit_backend
    mode tcp
    server exit_node %s resolvers dns_servers%s init-addr libc,none%s check inter 5s fall 3 rise 2
`, lPort, frontendRouting, targetAddr, resolvePrefer, proxyOpt)

	return cfg, nil
}

// RenderHAProxyCompose generates docker-compose.yml for the HAProxy L4 relay stack.
func RenderHAProxyCompose() string {
	return `services:
  remnawave-relay:
    image: haproxy:lts-alpine
    container_name: remnawave-relay
    hostname: remnawave-relay
    user: "0:0"
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./haproxy.cfg:/usr/local/etc/haproxy/haproxy.cfg:ro
    logging:
      driver: "json-file"
      options:
        max-size: "20m"
        max-file: "3"
`
}

// RenderRealmConfig generates realm.toml for lightweight TCP+UDP L4 forwarding.
func RenderRealmConfig(listenPort int, targetHost string, targetPort int) (string, error) {
	host, err := SanitizeRelayHost(targetHost)
	if err != nil {
		return "", err
	}
	lPort, tPort, err := ValidateRelayPorts(listenPort, targetPort)
	if err != nil {
		return "", err
	}
	targetAddr := net.JoinHostPort(strings.Trim(host, "[]"), fmt.Sprintf("%d", tPort))

	return fmt.Sprintf(`[log]
level = "warn"

[network]
no_tcp = false
use_udp = true

[[endpoints]]
listen = "0.0.0.0:%d"
remote = "%s"
`, lPort, targetAddr), nil
}

// RenderRealmCompose generates docker-compose.yml running the official static realm binary inside alpine:3.20.
func RenderRealmCompose() string {
	return `services:
  remnawave-relay:
    image: alpine:3.20
    container_name: remnawave-relay
    hostname: remnawave-relay
    restart: unless-stopped
    network_mode: host
    command: ["/usr/local/bin/realm", "-c", "/etc/realm/realm.toml"]
    volumes:
      - ./realm:/usr/local/bin/realm:ro
      - ./realm.toml:/etc/realm/realm.toml:ro
    logging:
      driver: "json-file"
      options:
        max-size: "20m"
        max-file: "3"
`
}
