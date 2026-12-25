package generator

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"remna-ui/internal/dns"
	"remna-ui/internal/types"
)

func hasComponent(components []string, target string) bool {
	for _, c := range components {
		if c == target {
			return true
		}
	}
	return false
}

func WriteOutputFiles(plan types.DeploymentPlan, targetDir string) types.GenerateResult {
	if targetDir == "" {
		targetDir = "./out"
	}

	cleanDir, err := filepath.Abs(targetDir)
	if err != nil {
		cleanDir = targetDir
	}

	if err := os.MkdirAll(cleanDir, 0755); err != nil {
		return types.GenerateResult{
			Success: false,
			Error:   fmt.Sprintf("Не удалось создать папку: %v", err),
		}
	}

	var createdFiles []string

	writeFileWithMode := func(subPath, content string, mode os.FileMode) error {
		fullPath := filepath.Join(cleanDir, subPath)
		if err := os.MkdirAll(filepath.Dir(fullPath), 0755); err != nil {
			return err
		}
		if err := os.WriteFile(fullPath, []byte(content), mode); err != nil {
			return err
		}
		createdFiles = append(createdFiles, subPath)
		return nil
	}
	writeFile := func(subPath, content string) error {
		return writeFileWithMode(subPath, content, 0644)
	}

	// Validate domains and secret gate upfront so we never silently generate broken/unprotected configs.
	for _, rawDom := range []string{plan.Domain, plan.PanelDomain, plan.SubscriptionDomain} {
		if rawDom != "" {
			if _, err := dns.ValidateDomain(rawDom); err != nil {
				return types.GenerateResult{Success: false, Error: err.Error()}
			}
		}
	}
	if plan.SecretGate != "" && sanitizeSecretGate(plan.SecretGate) == "" {
		return types.GenerateResult{
			Success: false,
			Error:   "некорректный путь Security Gate: допустимы только латинские буквы, цифры, точка, дефис и подчеркивание",
		}
	}

	// 1. Manifest
	manifestData := map[string]interface{}{
		"components":          plan.Components,
		"domain":              dns.NormalizeDomain(plan.Domain),
		"panel_domain":        dns.NormalizeDomain(plan.PanelDomain),
		"subscription_domain": dns.NormalizeDomain(plan.SubscriptionDomain),
		"proxy":               plan.Proxy,
		"subscription_mode":   plan.SubscriptionMode,
		"node_port":           plan.NodePort,
	}
	manifestJson, err := json.MarshalIndent(manifestData, "", "  ")
	if err != nil {
		return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка формирования manifest.json: %v", err)}
	}
	if err := writeFile("manifest.json", string(manifestJson)+"\n"); err != nil {
		return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи manifest.json: %v", err)}
	}

	// 2. README & SETUP_GUIDE
	readmeContent := fmt.Sprintf(`# Развёртывание Remnawave

Конфигурация сгенерирована через Remnawave Manager.
- Домен панели: %s
- Прокси: %s
- Компоненты: %s
`, dns.NormalizeDomain(plan.PanelDomain), plan.Proxy, stringsJoin(plan.Components, ", "))
	if err := writeFile("README.md", readmeContent); err != nil {
		return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи README.md: %v", err)}
	}

	guideContent := `# Руководство по развёртыванию

1. Скопируйте эту папку на ваш Linux VPS сервер (например, в /opt/remnawave).
2. Настройте DNS A-записи вашего домена на IP сервера.
3. Запустите скрипт автоматической установки:
   chmod +x deploy.sh && ./deploy.sh
4. Панель будет доступна по адресу https://%s
`
	if err := writeFile("SETUP_GUIDE.md", fmt.Sprintf(guideContent, dns.NormalizeDomain(plan.PanelDomain))); err != nil {
		return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи SETUP_GUIDE.md: %v", err)}
	}

	// 3. Panel
	hasPanel := hasComponent(plan.Components, "panel")
	hasNode := hasComponent(plan.Components, "node")
	hasProxy := hasComponent(plan.Components, "proxy")
	hasSub := hasComponent(plan.Components, "subscription")

	if hasPanel {
		var envContent string
		var composeContent string
		if plan.PerformanceOptimization {
			envContent = RenderPanelEnv(plan.PanelDomain, plan.SubscriptionDomain, hasSub)
			composeContent = RenderPanelCompose()
		} else {
			envContent = RenderPanelEnvStandard(plan.PanelDomain, plan.SubscriptionDomain, hasSub)
			composeContent = RenderPanelComposeStandard()
		}
		if err := writeFileWithMode(filepath.Join("panel", ".env"), envContent, 0600); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи panel/.env: %v", err)}
		}
		if err := writeFile(filepath.Join("panel", "docker-compose.yml"), composeContent); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи panel/docker-compose.yml: %v", err)}
		}
	}

	// 4. Node
	if hasNode {
		nodePort := plan.NodePort
		if nodePort == 0 {
			nodePort = 2222
		}
		if err := writeFileWithMode(filepath.Join("node", "docker-compose.yml"), RenderNodeCompose(nodePort, plan.NodeSecret), 0600); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи node/docker-compose.yml: %v", err)}
		}
		if err := writeFile(filepath.Join("node", "xray-config.sample.json"), RenderXraySample()); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи node/xray-config.sample.json: %v", err)}
		}

		nodeGuide := fmt.Sprintf(`# Подключение ноды к панели

1. Откройте веб-панель Remnawave: Nodes -> Management -> Создать ноду.
2. Укажите Node Port %d.
3. Скопируйте выданный панели Compose и вставьте его SECRET_KEY в node/docker-compose.yml.
4. Выполните: cd node && docker compose up -d
`, nodePort)
		if err := writeFile(filepath.Join("node", "CONNECT_NODE.md"), nodeGuide); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи node/CONNECT_NODE.md: %v", err)}
		}
	}

	// 5. Proxy
	if hasProxy {
		panelDomain := plan.PanelDomain
		if panelDomain == "" {
			panelDomain = plan.Domain
		}
		bundledSub := hasSub && plan.SubscriptionMode == "bundled"

		if plan.Proxy == "nginx" {
			conf := RenderNginxConf(panelDomain, plan.SubscriptionDomain, bundledSub, plan.SecretGate, plan.UseCamouflage)
			if err := writeFile(filepath.Join("nginx", "nginx.conf"), conf); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи nginx/nginx.conf: %v", err)}
			}
			if err := writeFile(filepath.Join("nginx", "docker-compose.yml"), RenderNginxCompose()); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи nginx/docker-compose.yml: %v", err)}
			}
			if plan.UseCamouflage {
				if err := writeFile(filepath.Join("nginx", "site", "index.html"), RenderCamouflageSite()); err != nil {
					return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи nginx/site/index.html: %v", err)}
				}
			}
		} else {
			caddyfile := RenderCaddyfile(panelDomain, plan.SubscriptionDomain, bundledSub, plan.SecretGate, plan.UseCamouflage)
			if err := writeFile(filepath.Join("caddy", "Caddyfile"), caddyfile); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи caddy/Caddyfile: %v", err)}
			}
			if err := writeFile(filepath.Join("caddy", "docker-compose.yml"), RenderCaddyCompose()); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи caddy/docker-compose.yml: %v", err)}
			}
			if plan.UseCamouflage {
				if err := writeFile(filepath.Join("caddy", "site", "index.html"), RenderCamouflageSite()); err != nil {
					return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи caddy/site/index.html: %v", err)}
				}
			}
		}
	}

	// 6. Subscription
	if hasSub {
		if err := writeFileWithMode(filepath.Join("subscription", ".env"), RenderSubscriptionEnv(plan.PanelDomain, "", plan.SubscriptionMode), 0600); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи subscription/.env: %v", err)}
		}
		if err := writeFile(filepath.Join("subscription", "docker-compose.yml"), RenderSubscriptionCompose(plan.SubscriptionMode)); err != nil {
			return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи subscription/docker-compose.yml: %v", err)}
		}
	}

	// 6.5. Cascade L4 Relay (HAProxy / Realm)
	if hasComponent(plan.Components, "relay") {
		mode := plan.CascadeMode
		if mode != "realm" {
			mode = "haproxy"
		}
		if mode == "realm" {
			cfg, err := RenderRealmConfig(plan.RelayListenPort, plan.RelayTargetHost, plan.RelayTargetPort)
			if err != nil {
				return types.GenerateResult{Success: false, Error: err.Error()}
			}
			if err := writeFile(filepath.Join("relay", "realm.toml"), cfg); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи relay/realm.toml: %v", err)}
			}
			if err := writeFile(filepath.Join("relay", "docker-compose.yml"), RenderRealmCompose()); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи relay/docker-compose.yml: %v", err)}
			}
		} else {
			cfg, err := RenderHAProxyConfig(plan.RelayListenPort, plan.RelayTargetHost, plan.RelayTargetPort, plan.RelaySNI, plan.RelayProxyProtocol)
			if err != nil {
				return types.GenerateResult{Success: false, Error: err.Error()}
			}
			if err := writeFile(filepath.Join("relay", "haproxy.cfg"), cfg); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи relay/haproxy.cfg: %v", err)}
			}
			if err := writeFile(filepath.Join("relay", "docker-compose.yml"), RenderHAProxyCompose()); err != nil {
				return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи relay/docker-compose.yml: %v", err)}
			}
		}
	}

	// 7. Scripts
	deployShPath := filepath.Join(cleanDir, "deploy.sh")
	if err := os.WriteFile(deployShPath, []byte(RenderDeploySh()), 0755); err != nil {
		return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи deploy.sh: %v", err)}
	}
	createdFiles = append(createdFiles, "deploy.sh")

	if err := writeFile("deploy.ps1", RenderDeployPs1()); err != nil {
		return types.GenerateResult{Success: false, Error: fmt.Sprintf("Ошибка записи deploy.ps1: %v", err)}
	}

	return types.GenerateResult{
		Success: true,
		Files:   createdFiles,
		OutDir:  cleanDir,
	}
}

func stringsJoin(items []string, sep string) string {
	res := ""
	for i, item := range items {
		if i > 0 {
			res += sep
		}
		res += item
	}
	return res
}
