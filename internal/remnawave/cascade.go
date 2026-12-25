package remnawave

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"remna-ui/internal/types"
)

// CreateRelayHostInPanel adds a public Host pointing to the RU relay server while
// referencing the existing foreign node's ConfigProfile and Inbound without modifying the foreign node.
func CreateRelayHostInPanel(
	panelURL, apiToken, profileUUID, inboundUUID, relayAddress, remark, sni string,
	listenPort int,
) types.CommandResult {
	cleanAddr := strings.TrimSpace(relayAddress)
	if cleanAddr == "" {
		return types.CommandResult{Success: false, Error: "Не указан адрес или домен RU-моста"}
	}
	if strings.TrimSpace(profileUUID) == "" || strings.TrimSpace(inboundUUID) == "" {
		return types.CommandResult{Success: false, Error: "Не выбран профиль и Inbound зарубежной ноды"}
	}
	if listenPort <= 0 || listenPort > 65535 {
		listenPort = 443
	}
	cleanRemark := strings.TrimSpace(remark)
	if cleanRemark == "" {
		cleanRemark = "RU Bridge"
	}

	if err := CreateHostInPanel(panelURL, apiToken, profileUUID, inboundUUID, cleanAddr, cleanRemark, sni, listenPort); err != nil {
		return types.CommandResult{
			Success: false,
			Error:   fmt.Sprintf("Не удалось создать Host для моста в панели: %v", err),
		}
	}

	return types.CommandResult{
		Success: true,
		Output:  fmt.Sprintf("Host «%s» (%s:%d) успешно добавлен в панель Remnawave", cleanRemark, cleanAddr, listenPort),
	}
}

func randomShortHex(nBytes int) string {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		panic(fmt.Sprintf("crypto/rand failed: %v", err))
	}
	return hex.EncodeToString(b)
}

func doPanelJSON(client *http.Client, method, urlStr, token string, payload any) (int, []byte, error) {
	var bodyBytes []byte
	if payload != nil {
		var err error
		bodyBytes, err = json.Marshal(payload)
		if err != nil {
			return 0, nil, err
		}
	}

	// Only automatically retry idempotent methods; retrying POST/PATCH risks duplicate squads/users/profiles.
	upperMethod := strings.ToUpper(strings.TrimSpace(method))
	canRetry := upperMethod == http.MethodGet || upperMethod == http.MethodHead || upperMethod == http.MethodOptions

	var lastStatus int
	var lastData []byte
	var lastErr error
	backoffs := []time.Duration{0}
	if canRetry {
		backoffs = []time.Duration{0, 800 * time.Millisecond, 1500 * time.Millisecond, 2500 * time.Millisecond}
	}

	for attempt, wait := range backoffs {
		if wait > 0 {
			time.Sleep(wait)
		}
		var bodyReader io.Reader
		if bodyBytes != nil {
			bodyReader = bytes.NewReader(bodyBytes)
		}
		req, err := http.NewRequest(method, urlStr, bodyReader)
		if err != nil {
			return 0, nil, err
		}
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Accept", "application/json")
		if bodyBytes != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := client.Do(req)
		if err != nil {
			lastErr = err
			if attempt < len(backoffs)-1 {
				continue
			}
			return 0, nil, lastErr
		}
		data, readErr := readBoundedBody(resp.Body)
		resp.Body.Close()
		lastStatus = resp.StatusCode
		lastData = data
		lastErr = readErr
		if readErr == nil && resp.StatusCode != 502 && resp.StatusCode != 503 && resp.StatusCode != 504 {
			return lastStatus, lastData, nil
		}
	}
	return lastStatus, lastData, lastErr
}

func unwrapResponseMap(raw []byte) map[string]any {
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil
	}
	if inner, ok := m["response"].(map[string]any); ok {
		return inner
	}
	return m
}

// SetupSplitBridgeInPanel orchestrates the official Remnawave Server-Side Routing (Bridge) setup:
// 1. Adds a VLESS Bridge Inbound to the foreign Exit node's active ConfigProfile without removing existing inbounds.
// 2. Creates a dedicated Bridge Squad bound to that Bridge Inbound.
// 3. Provisions a non-expiring Service User in that Bridge Squad and obtains its vlessUuid.
// 4. Creates a RU Split-Bridge ConfigProfile (VLESS Reality inbound + optional geoip:ru/geosite:category-ru -> DIRECT + rest -> Bridge Exit).
// 5. Registers the RU remnanode in the panel and optionally creates its public Host.
func SetupSplitBridgeInPanel(panelURL, apiToken string, req types.SetupSplitBridgeRequest) types.SetupSplitBridgeResponse {
	targetURL := cleanURL(panelURL)
	cleanToken := strings.TrimSpace(apiToken)
	if targetURL == "" || cleanToken == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Укажите URL панели и API токен"}
	}
	exitAddr := strings.TrimSpace(req.ExitNodeAddress)
	exitProfUUID := strings.TrimSpace(req.ExitProfileUUID)
	if exitAddr == "" || exitProfUUID == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Выберите зарубежную ноду и ее ConfigProfile в панели"}
	}

	bridgePort := req.BridgePort
	if bridgePort <= 0 || bridgePort > 65535 {
		bridgePort = 9999
	}
	ruNodePort := req.RUNodePort
	if ruNodePort <= 0 || ruNodePort > 65535 {
		ruNodePort = 2222
	}
	ruListenPort := req.RUListenPort
	if ruListenPort <= 0 || ruListenPort > 65535 {
		ruListenPort = 443
	}
	ruAddr := strings.TrimSpace(req.RUAddress)
	if ruAddr == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Не указан IP-адрес RU-сервера"}
	}

	client := getHTTPClient()
	suffix := randomShortHex(3)
	bridgeTag := fmt.Sprintf("bridge-in-%d-%s", bridgePort, suffix)

	// Step 1: Fetch foreign Exit ConfigProfile and append Bridge Inbound cleanly
	status, profRaw, err := doPanelJSON(client, "GET", targetURL+"/api/config-profiles/"+url.PathEscape(exitProfUUID), cleanToken, nil)
	if err != nil || status >= 400 {
		return types.SetupSplitBridgeResponse{
			Success: false,
			Error:   fmt.Sprintf("Не удалось прочитать профиль зарубежной ноды (%d): %v %s", status, err, string(profRaw)),
		}
	}
	profMap := unwrapResponseMap(profRaw)
	cfgObj, _ := profMap["config"].(map[string]any)
	if cfgObj == nil {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Профиль зарубежной ноды не содержит поле config"}
	}

	var inbounds []any
	existingBridgeTag := ""
	bridgePubKey := ""
	bridgeSNI := "www.microsoft.com"
	bridgeShortID := ""
	needsPatch := true

	if existingInb, ok := cfgObj["inbounds"].([]any); ok {
		for _, item := range existingInb {
			if im, ok := item.(map[string]any); ok {
				tag, _ := im["tag"].(string)
				pFloat, _ := im["port"].(float64)
				if int(pFloat) == bridgePort && strings.HasPrefix(tag, "bridge-in-") {
					// Reuse only if it already uses Reality with a valid privateKey (Xray 26+ forbids plaintext VLESS over public IPs)
					if ss, ok := im["streamSettings"].(map[string]any); ok && ss["security"] == "reality" {
						if rs, ok := ss["realitySettings"].(map[string]any); ok {
							if pk, _ := rs["privateKey"].(string); pk != "" {
								if pub, errDer := deriveX25519PublicKey(pk); errDer == nil {
									existingBridgeTag = tag
									bridgePubKey = pub
									if sns, ok := rs["serverNames"].([]any); ok && len(sns) > 0 {
										if sn, ok := sns[0].(string); ok && strings.TrimSpace(sn) != "" {
											bridgeSNI = strings.TrimSpace(sn)
										}
									}
									if sids, ok := rs["shortIds"].([]any); ok && len(sids) > 0 {
										if sid, ok := sids[0].(string); ok {
											bridgeShortID = strings.TrimSpace(sid)
										}
									}
									needsPatch = false
									inbounds = append(inbounds, item)
									continue
								}
							}
						}
					}
					// Replace legacy/plaintext bridge-in on the same port
					continue
				}
			}
			inbounds = append(inbounds, item)
		}
	}

	bridgeInboundUUID := ""
	if !needsPatch && existingBridgeTag != "" {
		bridgeTag = existingBridgeTag
		if ibs, ok := profMap["inbounds"].([]any); ok {
			for _, item := range ibs {
				if im, ok := item.(map[string]any); ok {
					if tag, _ := im["tag"].(string); tag == bridgeTag {
						bridgeInboundUUID, _ = im["uuid"].(string)
						break
					}
				}
			}
		}
	} else {
		bridgePrivKey, pubKey, errPair := generateX25519KeyPair()
		if errPair != nil {
			return types.SetupSplitBridgeResponse{Success: false, Error: fmt.Sprintf("Ошибка генерации Reality-ключа моста: %v", errPair)}
		}
		bridgePubKey = pubKey
		bridgeInbound := map[string]any{
			"tag":      bridgeTag,
			"listen":   "0.0.0.0",
			"port":     bridgePort,
			"protocol": "vless",
			"settings": map[string]any{
				"clients":    []any{},
				"decryption": "none",
			},
			"streamSettings": map[string]any{
				"network":  "tcp",
				"security": "reality",
				"realitySettings": map[string]any{
					"show":        false,
					"dest":        bridgeSNI + ":443",
					"xver":        0,
					"serverNames": []string{bridgeSNI},
					"privateKey":  bridgePrivKey,
					"shortIds":    []string{""},
				},
			},
		}
		inbounds = append(inbounds, bridgeInbound)
		cfgObj["inbounds"] = inbounds

		patchPayload := map[string]any{
			"uuid":   exitProfUUID,
			"config": cfgObj,
		}
		if name, ok := profMap["name"].(string); ok && name != "" {
			patchPayload["name"] = name
		}

		status, patchRaw, err := doPanelJSON(client, "PATCH", targetURL+"/api/config-profiles", cleanToken, patchPayload)
		if err != nil || status >= 400 {
			return types.SetupSplitBridgeResponse{
				Success: false,
				Error:   fmt.Sprintf("Не удалось добавить Bridge Inbound в профиль зарубежной ноды (%d): %v %s", status, err, string(patchRaw)),
			}
		}

		// Brief pause for All-in-One Stealth 443 Xray reload before subsequent Panel API calls
		time.Sleep(1200 * time.Millisecond)

		patchedMap := unwrapResponseMap(patchRaw)
		if ibs, ok := patchedMap["inbounds"].([]any); ok {
			for _, item := range ibs {
				if im, ok := item.(map[string]any); ok {
					if tag, _ := im["tag"].(string); tag == bridgeTag {
						bridgeInboundUUID, _ = im["uuid"].(string)
						break
					}
				}
			}
		}
	}
	if bridgeInboundUUID == "" {
		// Re-fetch profile inbounds if PATCH response omitted them
		_, reRaw, _ := doPanelJSON(client, "GET", targetURL+"/api/config-profiles/"+url.PathEscape(exitProfUUID), cleanToken, nil)
		reMap := unwrapResponseMap(reRaw)
		if ibs, ok := reMap["inbounds"].([]any); ok {
			for _, item := range ibs {
				if im, ok := item.(map[string]any); ok {
					if tag, _ := im["tag"].(string); tag == bridgeTag {
						bridgeInboundUUID, _ = im["uuid"].(string)
						break
					}
				}
			}
		}
	}
	if bridgeInboundUUID == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Bridge Inbound добавлен, но панель не вернула его UUID"}
	}

	// Step 1b: Activate Bridge Inbound on the Exit Node(s) bound to exitProfUUID so Xray opens bridgePort immediately
	nStatus, nodesRaw, errNodes := doPanelJSON(client, "GET", targetURL+"/api/nodes", cleanToken, nil)
	if errNodes != nil || nStatus >= 400 {
		return types.SetupSplitBridgeResponse{
			Success: false,
			Error:   fmt.Sprintf("не удалось получить список нод для активации Bridge Inbound: HTTP %d (%v)", nStatus, errNodes),
		}
	}
	var rawNodes []map[string]any
	var wrapper map[string]any
	if json.Unmarshal(nodesRaw, &wrapper) == nil {
		if list, ok := wrapper["response"].([]any); ok {
			for _, item := range list {
				if m, ok := item.(map[string]any); ok {
					rawNodes = append(rawNodes, m)
				}
			}
		} else if respMap, ok := wrapper["response"].(map[string]any); ok {
			if list, ok := respMap["nodes"].([]any); ok {
				for _, item := range list {
					if m, ok := item.(map[string]any); ok {
						rawNodes = append(rawNodes, m)
					}
				}
			}
		}
	}
	exitAddrTarget := strings.Trim(strings.TrimSpace(req.ExitNodeAddress), "[]")
	patchedAny := false
	for _, nm := range rawNodes {
		cp, _ := nm["configProfile"].(map[string]any)
		if cp == nil {
			continue
		}
		activeProf, _ := cp["activeConfigProfileUuid"].(string)
		if activeProf != exitProfUUID {
			continue
		}
		nodeAddr, _ := nm["address"].(string)
		nodeAddrClean := strings.Trim(strings.TrimSpace(nodeAddr), "[]")
		if exitAddrTarget != "" && nodeAddrClean != "" && !strings.EqualFold(nodeAddrClean, exitAddrTarget) {
			continue
		}
		nodeUUID, _ := nm["uuid"].(string)
		if nodeUUID == "" {
			continue
		}
		var activeInbUUIDs []string
		alreadyEnabled := false
		if aInbs, ok := cp["activeInbounds"].([]any); ok {
			for _, ai := range aInbs {
				if aim, ok := ai.(map[string]any); ok {
					if u, _ := aim["uuid"].(string); u != "" {
						activeInbUUIDs = append(activeInbUUIDs, u)
						if u == bridgeInboundUUID {
							alreadyEnabled = true
						}
					}
				} else if s, ok := ai.(string); ok && s != "" {
					activeInbUUIDs = append(activeInbUUIDs, s)
					if s == bridgeInboundUUID {
						alreadyEnabled = true
					}
				}
			}
		}
		if alreadyEnabled {
			patchedAny = true
			continue
		}
		activeInbUUIDs = append(activeInbUUIDs, bridgeInboundUUID)
		nodePatch := map[string]any{
			"uuid": nodeUUID,
			"configProfile": map[string]any{
				"activeConfigProfileUuid": exitProfUUID,
				"activeInbounds":          activeInbUUIDs,
			},
		}
		var lastPErr error
		var lastPStatus int
		for try := 0; try < 3; try++ {
			pStatus, _, pErr := doPanelJSON(client, "PATCH", targetURL+"/api/nodes", cleanToken, nodePatch)
			lastPStatus = pStatus
			lastPErr = pErr
			if pErr == nil && pStatus < 400 {
				patchedAny = true
				break
			}
			time.Sleep(1500 * time.Millisecond)
		}
		if !patchedAny {
			return types.SetupSplitBridgeResponse{
				Success: false,
				Error:   fmt.Sprintf("не удалось активировать Bridge Inbound на Exit-ноде %s: HTTP %d (%v)", nodeUUID, lastPStatus, lastPErr),
			}
		}
		time.Sleep(1500 * time.Millisecond)
	}

	// Step 2: Create dedicated Bridge Internal Squad
	squadName := fmt.Sprintf("Bridge_%s", suffix)
	status, sqRaw, err := doPanelJSON(client, "POST", targetURL+"/api/internal-squads", cleanToken, map[string]any{
		"name":     squadName,
		"inbounds": []string{bridgeInboundUUID},
	})
	if err != nil || status >= 400 {
		return types.SetupSplitBridgeResponse{
			Success: false,
			Error:   fmt.Sprintf("Не удалось создать Bridge Squad (%d): %v %s", status, err, string(sqRaw)),
		}
	}
	sqMap := unwrapResponseMap(sqRaw)
	bridgeSquadUUID, _ := sqMap["uuid"].(string)
	if bridgeSquadUUID == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Панель не вернула UUID созданного Bridge Squad"}
	}

	// Step 3: Create non-expiring Service User bound to Bridge Squad
	svcUsername := fmt.Sprintf("bridge_svc_%s", suffix)
	status, userRaw, err := doPanelJSON(client, "POST", targetURL+"/api/users", cleanToken, map[string]any{
		"username":             svcUsername,
		"status":               "ACTIVE",
		"trafficLimitBytes":    0,
		"trafficLimitStrategy": "NO_RESET",
		"expireAt":             "2099-01-01T00:00:00.000Z",
		"activeInternalSquads": []string{bridgeSquadUUID},
		"description":          "Remnawave Manager Cascade Bridge Service User",
	})
	if err != nil || status >= 400 {
		return types.SetupSplitBridgeResponse{
			Success: false,
			Error:   fmt.Sprintf("Не удалось создать сервисного пользователя моста (%d): %v %s", status, err, string(userRaw)),
		}
	}
	userMap := unwrapResponseMap(userRaw)
	serviceVlessUUID, _ := userMap["vlessUuid"].(string)
	if serviceVlessUUID == "" {
		serviceVlessUUID, _ = userMap["vless_uuid"].(string)
	}
	if serviceVlessUUID == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Панель не вернула vlessUuid сервисного пользователя"}
	}

	// Step 4: Create RU Split-Bridge ConfigProfile
	privateKey, errKey := generateX25519Key()
	if errKey != nil {
		return types.SetupSplitBridgeResponse{Success: false, Error: fmt.Sprintf("Ошибка генерации Reality ключа: %v", errKey)}
	}
	ruSNI := strings.TrimSpace(req.RUSNI)
	ruSNI = strings.TrimPrefix(strings.TrimPrefix(ruSNI, "https://"), "http://")
	if idx := strings.IndexAny(ruSNI, "/:?#"); idx != -1 {
		ruSNI = ruSNI[:idx]
	}
	if ruSNI == "" {
		ruSNI = "www.microsoft.com"
	}
	ruInboundTag := fmt.Sprintf("ru-split-in-%s", suffix)
	ruProfileName := fmt.Sprintf("RU Split Bridge %s", suffix)

	routingRules := []any{
		map[string]any{
			"ip":          []string{"geoip:private"},
			"outboundTag": "block",
		},
		map[string]any{
			"protocol":    []string{"bittorrent"},
			"outboundTag": "block",
		},
		map[string]any{
			"port":        "25,465,587",
			"outboundTag": "block",
		},
	}
	if req.SplitRU {
		routingRules = append(routingRules,
			map[string]any{
				"domain":      []string{"geosite:category-ru"},
				"outboundTag": "direct",
			},
			map[string]any{
				"ip":          []string{"geoip:ru"},
				"outboundTag": "direct",
			},
		)
	}
	routingRules = append(routingRules, map[string]any{
		"inboundTag":  []string{ruInboundTag},
		"outboundTag": "bridge-exit",
	})

	ruConfig := map[string]any{
		"log": map[string]any{
			"loglevel": "warning",
		},
		"routing": map[string]any{
			"domainStrategy": "IPIfNonMatch",
			"rules":          routingRules,
		},
		"inbounds": []any{
			map[string]any{
				"tag":      ruInboundTag,
				"listen":   "0.0.0.0",
				"port":     ruListenPort,
				"protocol": "vless",
				"settings": map[string]any{
					"clients":    []any{},
					"decryption": "none",
				},
				"streamSettings": map[string]any{
					"network":  "tcp",
					"security": "reality",
					"realitySettings": map[string]any{
						"show":        false,
						"dest":        ruSNI + ":443",
						"xver":        0,
						"serverNames": []string{ruSNI},
						"privateKey":  privateKey,
						"shortIds":    []string{""},
					},
				},
				"sniffing": map[string]any{
					"enabled":      true,
					"destOverride": []string{"http", "tls", "quic"},
				},
			},
		},
		"outbounds": []any{
			map[string]any{
				"tag":      "bridge-exit",
				"protocol": "vless",
				"settings": map[string]any{
					"vnext": []any{
						map[string]any{
							"address": exitAddr,
							"port":    bridgePort,
							"users": []any{
								map[string]any{
									"id":         serviceVlessUUID,
									"encryption": "none",
								},
							},
						},
					},
				},
				"streamSettings": map[string]any{
					"network":  "tcp",
					"security": "reality",
					"realitySettings": map[string]any{
						"serverName":  bridgeSNI,
						"fingerprint": "chrome",
						"publicKey":   bridgePubKey,
						"shortId":     bridgeShortID,
					},
				},
			},
			map[string]any{
				"tag":      "direct",
				"protocol": "freedom",
			},
			map[string]any{
				"tag":      "block",
				"protocol": "blackhole",
			},
		},
	}

	status, ruProfRaw, err := doPanelJSON(client, "POST", targetURL+"/api/config-profiles", cleanToken, map[string]any{
		"name":   ruProfileName,
		"config": ruConfig,
	})
	if err != nil || status >= 400 {
		return types.SetupSplitBridgeResponse{
			Success: false,
			Error:   fmt.Sprintf("Не удалось создать RU Split-Bridge профиль (%d): %v %s", status, err, string(ruProfRaw)),
		}
	}
	ruProfMap := unwrapResponseMap(ruProfRaw)
	ruProfileUUID, _ := ruProfMap["uuid"].(string)
	ruInboundUUID := ""
	if ibs, ok := ruProfMap["inbounds"].([]any); ok {
		for _, item := range ibs {
			if im, ok := item.(map[string]any); ok {
				if u, _ := im["uuid"].(string); u != "" {
					ruInboundUUID = u
					break
				}
			}
		}
	}
	if ruProfileUUID == "" || ruInboundUUID == "" {
		return types.SetupSplitBridgeResponse{Success: false, Error: "Панель создала RU профиль, но не вернула UUID профиля/Inbound"}
	}

	// Step 5: Register RU node in panel bound to RU Split-Bridge profile
	ruNodeName := strings.TrimSpace(req.RUName)
	if ruNodeName == "" {
		ruNodeName = fmt.Sprintf("RU Split Bridge %s", suffix)
	}
	hostAddr := strings.TrimSpace(req.HostAddress)
	if hostAddr == "" {
		hostAddr = ruAddr
	}
	squadToAttach := strings.TrimSpace(req.PublicSquadUUID)
	if squadToAttach == "" {
		squadToAttach = "default"
	}

	nodeRes := CreateNodeInPanel(targetURL, cleanToken, types.CreateNodeRequest{
		Name:              ruNodeName,
		Address:           ruAddr,
		Port:              ruNodePort,
		Country:           "RU",
		IntegrationMode:   "custom",
		ConfigProfileUUID: ruProfileUUID,
		InboundUUID:       ruInboundUUID,
		SquadUUID:         squadToAttach,
		CreateHost:        false,
	})
	if !nodeRes.Success {
		return types.SetupSplitBridgeResponse{
			Success: false,
			Error:   fmt.Sprintf("Профиль моста создан, но регистрация RU-ноды не удалась: %s", nodeRes.Error),
		}
	}

	hostCreated := false
	if req.CreateHost {
		remark := strings.TrimSpace(req.HostRemark)
		if remark == "" {
			remark = ruNodeName
		}
		if err := CreateHostInPanel(targetURL, cleanToken, ruProfileUUID, ruInboundUUID, hostAddr, remark, ruSNI, ruListenPort); err == nil {
			hostCreated = true
		}
	}

	return types.SetupSplitBridgeResponse{
		Success:          true,
		NodeUUID:         nodeRes.NodeUUID,
		SecretKey:        nodeRes.SecretKey,
		RUProfileUUID:    ruProfileUUID,
		BridgeInboundTag: bridgeTag,
		ServiceUsername:  svcUsername,
		HostCreated:      hostCreated,
		Message:          fmt.Sprintf("Split-Bridge настроен в панели: %s -> %s:%d (Service User: %s)", ruNodeName, exitAddr, bridgePort, svcUsername),
	}
}
