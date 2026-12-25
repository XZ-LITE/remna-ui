//go:build darwin

package vault

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"sync"
	"time"

	"remna-ui/internal/crypto"
)

const (
	keychainService = "org.remnawave.ui"
	keychainAccount = "vault-os-key"
)

var (
	platformUUIDRegex      = regexp.MustCompile(`"IOPlatformUUID"\s*=\s*"([^"]+)"`)
	darwinPlatformUUIDOnce sync.Once
	darwinPlatformUUID     = "darwin-host"
)

func getDarwinPlatformUUID() string {
	darwinPlatformUUIDOnce.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		out, err := exec.CommandContext(ctx, "/usr/sbin/ioreg", "-rd1", "-c", "IOPlatformExpertDevice").Output()
		if err == nil {
			if m := platformUUIDRegex.FindSubmatch(out); len(m) == 2 {
				if trimmed := strings.TrimSpace(string(m[1])); trimmed != "" {
					darwinPlatformUUID = trimmed
				}
			}
		}
	})
	return darwinPlatformUUID
}

func getOrCreateKeychainKey() ([]byte, bool) {
	// Skip interactive Keychain prompts in headless CI test runners
	if os.Getenv("CI") != "" || os.Getenv("GITHUB_ACTIONS") != "" {
		return nil, false
	}

	ctxFind, cancelFind := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelFind()
	out, err := exec.CommandContext(ctxFind, "/usr/bin/security", "find-generic-password", "-s", keychainService, "-a", keychainAccount, "-w").Output()
	if err == nil {
		keyHex := strings.TrimSpace(string(out))
		if raw, decErr := hex.DecodeString(keyHex); decErr == nil && len(raw) == 32 {
			return raw, true
		}
		// Item exists but payload is unexpected — never overwrite it.
		return nil, false
	}

	// Only create a brand-new key when macOS Keychain explicitly reports errSecItemNotFound (exit status 44).
	// On timeouts, denied prompts, or locked keychain errors, fail safely without overwriting the existing key.
	var exitErr *exec.ExitError
	if !errors.As(err, &exitErr) || exitErr.ExitCode() != 44 {
		return nil, false
	}

	// Generate fresh 256-bit key and store via security -i stdin so the raw key is not exposed in process argv.
	newKey, err := generateRandomAESKey()
	if err != nil {
		return nil, false
	}
	keyHex := hex.EncodeToString(newKey)
	ctxAdd, cancelAdd := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelAdd()
	cmd := exec.CommandContext(ctxAdd, "/usr/bin/security", "-i")
	cmd.Stdin = strings.NewReader(fmt.Sprintf("add-generic-password -s %q -a %q -w %q\n", keychainService, keychainAccount, keyHex))
	if err := cmd.Run(); err != nil {
		crypto.Memclr(newKey)
		return nil, false
	}
	return newKey, true
}

func (m *Manager) resolveDarwinOSKey() ([]byte, bool) {
	m.osKeyMu.Lock()
	defer m.osKeyMu.Unlock()
	if len(m.osKey) == 32 {
		return m.osKey, true
	}
	key, ok := getOrCreateKeychainKey()
	if ok {
		m.osKey = key
		return key, true
	}
	return nil, false
}

func (m *Manager) getOSProtectionBackend() string {
	if _, ok := m.resolveDarwinOSKey(); ok {
		return "keychain"
	}
	return "local_machine"
}

func (m *Manager) encryptOSSecret(secret string) (string, error) {
	if secret == "" || isEncryptedSecret(secret) {
		return secret, nil
	}
	if key, ok := m.resolveDarwinOSKey(); ok {
		if enc, err := crypto.EncryptAESGCM([]byte(secret), key); err == nil {
			return prefixOS + enc, nil
		}
	}
	return encryptLocalMachine(m.storeDir, getDarwinPlatformUUID(), secret)
}

func (m *Manager) decryptOSSecret(encrypted string) (string, error) {
	if strings.HasPrefix(encrypted, prefixOS) {
		key, ok := m.resolveDarwinOSKey()
		if !ok {
			return "", fmt.Errorf("macOS Keychain недоступен для расшифровки")
		}
		plain, err := crypto.DecryptAESGCM(strings.TrimPrefix(encrypted, prefixOS), key)
		if err != nil {
			return "", err
		}
		return string(plain), nil
	}
	if strings.HasPrefix(encrypted, prefixLocal) {
		return decryptLocalMachine(m.storeDir, getDarwinPlatformUUID(), encrypted)
	}
	return encrypted, nil
}
