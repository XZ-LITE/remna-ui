package vault

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"remna-ui/internal/crypto"
	"remna-ui/internal/types"
)

type VaultConfigFile struct {
	Enabled         bool   `json:"enabled"`
	SaltHex         string `json:"salt_hex"`
	VerifierHex     string `json:"verifier_hex"`
	AutoLockMinutes int    `json:"auto_lock_minutes"`
}

type Manager struct {
	mu           sync.RWMutex
	rekeyMu      sync.Mutex
	osKeyMu      sync.Mutex
	osKey        []byte
	storeDir     string
	config       VaultConfigFile
	configErr    string
	activeKey    []byte
	isUnlocked   bool
	lastActivity time.Time
}

var (
	instance *Manager
	once     sync.Once
)

func GetManager() *Manager {
	once.Do(func() {
		instance = &Manager{
			storeDir:     resolveStoreDir(),
			lastActivity: time.Now(),
		}
		instance.loadConfig()
	})
	return instance
}

func resolveStoreDir() string {
	appData, err := os.UserConfigDir()
	if err != nil || appData == "" {
		appData = os.Getenv("APPDATA")
	}
	if appData == "" {
		home, _ := os.UserHomeDir()
		appData = filepath.Join(home, ".config")
	}
	subDir := os.Getenv("REMNAWAVE_DATA_DIR")
	if subDir == "" {
		subDir = "remnawave"
	}
	if filepath.IsAbs(subDir) {
		_ = os.MkdirAll(subDir, 0700)
		return subDir
	}
	targetDir := filepath.Join(appData, subDir)
	_ = os.MkdirAll(targetDir, 0700)
	return targetDir
}

func writeFileAtomic(path string, data []byte, perm os.FileMode) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".tmp-vault-*")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpPath)
		}
	}()
	if err := tmp.Chmod(perm); err != nil {
		_ = tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmpPath, path); err != nil {
		return err
	}
	cleanup = false
	return nil
}

func (m *Manager) configPath() string {
	return filepath.Join(m.storeDir, "vault_config.json")
}

func (m *Manager) secretsPath() string {
	return filepath.Join(m.storeDir, "vault_secrets.json")
}

func (m *Manager) serversPath() string {
	return filepath.Join(m.storeDir, "servers.json")
}

func (m *Manager) loadConfig() {
	m.mu.Lock()
	defer m.mu.Unlock()

	data, err := os.ReadFile(m.configPath())
	if err != nil {
		if os.IsNotExist(err) {
			m.config = VaultConfigFile{
				Enabled:         false,
				AutoLockMinutes: 15,
			}
			m.isUnlocked = true
			m.configErr = ""
			return
		}
		m.config = VaultConfigFile{
			Enabled:         true,
			AutoLockMinutes: 15,
		}
		m.isUnlocked = false
		m.configErr = fmt.Sprintf("ошибка чтения конфигурации хранилища: %v", err)
		return
	}

	var cfg VaultConfigFile
	if err := json.Unmarshal(data, &cfg); err != nil {
		m.config = VaultConfigFile{
			Enabled:         true,
			AutoLockMinutes: 15,
		}
		m.isUnlocked = false
		m.configErr = "файл vault_config.json поврежден; восстановление/перезапись секретов заблокированы во избежание потери данных"
		return
	}
	if cfg.Enabled {
		if cfg.AutoLockMinutes <= 0 {
			cfg.AutoLockMinutes = 15
		}
		m.config = cfg
		m.isUnlocked = false
		m.configErr = ""
	} else {
		m.config = VaultConfigFile{
			Enabled:         false,
			AutoLockMinutes: 15,
		}
		m.isUnlocked = true
		m.configErr = ""
	}
}

func (m *Manager) saveConfigLocked() error {
	data, err := json.MarshalIndent(m.config, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(m.configPath(), data, 0600)
}

func (m *Manager) Touch() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.lastActivity = time.Now()
}

func (m *Manager) CheckAutoLock() {
	m.mu.Lock()
	defer m.mu.Unlock()

	if !m.config.Enabled || !m.isUnlocked || m.config.AutoLockMinutes <= 0 {
		return
	}

	if time.Since(m.lastActivity) > time.Duration(m.config.AutoLockMinutes)*time.Minute {
		if len(m.activeKey) > 0 {
			crypto.Memclr(m.activeKey)
			m.activeKey = nil
		}
		m.isUnlocked = false
	}
}

func (m *Manager) GetStatus() types.VaultStatus {
	m.CheckAutoLock()

	m.mu.RLock()
	defer m.mu.RUnlock()

	mode := "dpapi"
	backend := m.getOSProtectionBackend()
	if m.config.Enabled {
		mode = "master_password"
		backend = "master_password"
	}

	hasServers := false
	if fi, err := os.Stat(m.serversPath()); err == nil && fi.Size() > 0 {
		hasServers = true
	}

	return types.VaultStatus{
		Enabled:           m.config.Enabled,
		Unlocked:          m.isUnlocked,
		Mode:              mode,
		ProtectionBackend: backend,
		AutoLockMinutes:   m.config.AutoLockMinutes,
		HasSavedServers:   hasServers,
		Message:           m.configErr,
	}
}

func (m *Manager) Unlock(password string) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if !m.config.Enabled {
		m.isUnlocked = true
		return true, nil
	}

	salt, err := hex.DecodeString(m.config.SaltHex)
	if err != nil || len(salt) == 0 {
		return false, errors.New("повреждена соль хранилища мастер-пароля")
	}

	storedVerifier, err := hex.DecodeString(m.config.VerifierHex)
	if err != nil || len(storedVerifier) == 0 {
		return false, errors.New("поврежден проверочный хэш мастер-пароля")
	}

	derivedKey := crypto.DeriveKey(password, salt)
	if !crypto.VerifyKey(derivedKey, salt, storedVerifier) {
		crypto.Memclr(derivedKey)
		return false, errors.New("неверный мастер-пароль")
	}

	if len(m.activeKey) > 0 {
		crypto.Memclr(m.activeKey)
	}

	m.activeKey = derivedKey
	m.isUnlocked = true
	m.lastActivity = time.Now()

	return true, nil
}

func (m *Manager) Lock() {
	m.mu.Lock()
	defer m.mu.Unlock()

	if len(m.activeKey) > 0 {
		crypto.Memclr(m.activeKey)
		m.activeKey = nil
	}
	if m.config.Enabled {
		m.isUnlocked = false
	}
}

func (m *Manager) SetMasterPassword(oldPass, newPass string, reencryptFn func(decryptOld func(string) (string, error), encryptNew func(string) (string, error)) error) error {
	if len(newPass) < 8 {
		return errors.New("мастер-пароль должен содержать не менее 8 символов")
	}

	// Serialize rekeying separately from m.mu so reencryptFn can safely acquire external store locks
	// without AB-BA lock-order inversion against EncryptSecret/DecryptSecret/GetStatus.
	m.rekeyMu.Lock()
	defer m.rekeyMu.Unlock()

	m.mu.Lock()
	if m.configErr != "" {
		m.mu.Unlock()
		return errors.New(m.configErr)
	}
	var oldKeyCopy []byte
	if m.config.Enabled {
		salt, err := hex.DecodeString(m.config.SaltHex)
		if err != nil || len(salt) == 0 {
			m.mu.Unlock()
			return errors.New("повреждена соль хранилища мастер-пароля")
		}
		storedVerifier, err := hex.DecodeString(m.config.VerifierHex)
		if err != nil || len(storedVerifier) == 0 {
			m.mu.Unlock()
			return errors.New("поврежден проверочный хэш мастер-пароля")
		}
		oldKey := crypto.DeriveKey(oldPass, salt)
		if !crypto.VerifyKey(oldKey, salt, storedVerifier) {
			crypto.Memclr(oldKey)
			m.mu.Unlock()
			return errors.New("текущий мастер-пароль указан неверно")
		}
		oldKeyCopy = oldKey
	} else if len(m.activeKey) > 0 {
		oldKeyCopy = make([]byte, len(m.activeKey))
		copy(oldKeyCopy, m.activeKey)
	}
	m.mu.Unlock()
	defer crypto.Memclr(oldKeyCopy)

	newSalt, err := crypto.GenerateSalt()
	if err != nil {
		return err
	}

	newKey := crypto.DeriveKey(newPass, newSalt)
	verifier := crypto.ComputeVerifier(newKey, newSalt)

	decryptOld := func(raw string) (string, error) {
		if strings.HasPrefix(raw, "enc:vault:") {
			if len(oldKeyCopy) == 0 {
				return "", errors.New("хранилище заблокировано, расшифровка невозможна")
			}
			data, err := crypto.DecryptAESGCM(strings.TrimPrefix(raw, "enc:vault:"), oldKeyCopy)
			if err != nil {
				return "", err
			}
			return string(data), nil
		}
		if strings.HasPrefix(raw, prefixDPAPI) || strings.HasPrefix(raw, prefixOS) || strings.HasPrefix(raw, prefixLocal) {
			return m.decryptOSSecret(raw)
		}
		return raw, nil
	}

	encryptNew := func(plain string) (string, error) {
		if plain == "" {
			return "", nil
		}
		enc, err := crypto.EncryptAESGCM([]byte(plain), newKey)
		if err != nil {
			return "", err
		}
		return "enc:vault:" + enc, nil
	}

	// Prepare re-encrypted vault_secrets.json BEFORE mutating servers.json so failures leave all files untouched.
	m.mu.Lock()
	stagedSecretsBytes, oldSecretsBytes, hasSecretsFile, err := m.prepareReencryptedSecureValuesLocked(decryptOld, encryptNew)
	m.mu.Unlock()
	if err != nil {
		crypto.Memclr(newKey)
		return fmt.Errorf("ошибка перешифрования системных токенов: %w", err)
	}

	// Snapshot servers.json before reencryptFn so we can roll back on final commit failure.
	var oldServersBytes []byte
	hasServersFile := false
	if raw, readErr := os.ReadFile(m.serversPath()); readErr == nil {
		oldServersBytes = raw
		hasServersFile = true
	}

	if reencryptFn != nil {
		if err := reencryptFn(decryptOld, encryptNew); err != nil {
			crypto.Memclr(newKey)
			return fmt.Errorf("ошибка перешифрования данных: %w", err)
		}
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	oldActiveKey := m.activeKey
	oldConfig := m.config
	wasUnlocked := m.isUnlocked

	if hasSecretsFile {
		if err := writeFileAtomic(m.secretsPath(), stagedSecretsBytes, 0600); err != nil {
			if hasServersFile {
				_ = writeFileAtomic(m.serversPath(), oldServersBytes, 0600)
			}
			crypto.Memclr(newKey)
			return fmt.Errorf("ошибка сохранения системных токенов: %w", err)
		}
	}

	m.config = VaultConfigFile{
		Enabled:         true,
		SaltHex:         hex.EncodeToString(newSalt),
		VerifierHex:     hex.EncodeToString(verifier),
		AutoLockMinutes: oldConfig.AutoLockMinutes,
	}
	if m.config.AutoLockMinutes <= 0 {
		m.config.AutoLockMinutes = 15
	}

	if err := m.saveConfigLocked(); err != nil {
		if hasSecretsFile {
			_ = writeFileAtomic(m.secretsPath(), oldSecretsBytes, 0600)
		}
		if hasServersFile {
			_ = writeFileAtomic(m.serversPath(), oldServersBytes, 0600)
		}
		m.config = oldConfig
		m.activeKey = oldActiveKey
		m.isUnlocked = wasUnlocked
		crypto.Memclr(newKey)
		return fmt.Errorf("ошибка сохранения конфигурации хранилища: %w", err)
	}

	if len(oldActiveKey) > 0 {
		crypto.Memclr(oldActiveKey)
	}
	m.configErr = ""
	m.activeKey = newKey
	m.isUnlocked = true
	m.lastActivity = time.Now()

	return nil
}

func (m *Manager) DisableMasterPassword(currentPass string, reencryptFn func(decryptOld func(string) (string, error), encryptNew func(string) (string, error)) error) error {
	m.rekeyMu.Lock()
	defer m.rekeyMu.Unlock()

	m.mu.Lock()
	if m.configErr != "" {
		m.mu.Unlock()
		return errors.New(m.configErr)
	}
	if !m.config.Enabled {
		m.mu.Unlock()
		return nil
	}

	salt, err := hex.DecodeString(m.config.SaltHex)
	if err != nil || len(salt) == 0 {
		m.mu.Unlock()
		return errors.New("повреждена соль хранилища мастер-пароля")
	}
	storedVerifier, err := hex.DecodeString(m.config.VerifierHex)
	if err != nil || len(storedVerifier) == 0 {
		m.mu.Unlock()
		return errors.New("поврежден проверочный хэш мастер-пароля")
	}
	curKey := crypto.DeriveKey(currentPass, salt)
	if !crypto.VerifyKey(curKey, salt, storedVerifier) {
		crypto.Memclr(curKey)
		m.mu.Unlock()
		return errors.New("неверный мастер-пароль")
	}
	m.mu.Unlock()
	defer crypto.Memclr(curKey)

	decryptOld := func(raw string) (string, error) {
		if strings.HasPrefix(raw, "enc:vault:") {
			data, err := crypto.DecryptAESGCM(strings.TrimPrefix(raw, "enc:vault:"), curKey)
			if err != nil {
				return "", err
			}
			return string(data), nil
		}
		if strings.HasPrefix(raw, prefixDPAPI) || strings.HasPrefix(raw, prefixOS) || strings.HasPrefix(raw, prefixLocal) {
			return m.decryptOSSecret(raw)
		}
		return raw, nil
	}

	encryptNew := func(plain string) (string, error) {
		if plain == "" {
			return "", nil
		}
		return m.encryptOSSecret(plain)
	}

	m.mu.Lock()
	stagedSecretsBytes, oldSecretsBytes, hasSecretsFile, err := m.prepareReencryptedSecureValuesLocked(decryptOld, encryptNew)
	m.mu.Unlock()
	if err != nil {
		return fmt.Errorf("ошибка перешифрования токенов: %w", err)
	}

	var oldServersBytes []byte
	hasServersFile := false
	if raw, readErr := os.ReadFile(m.serversPath()); readErr == nil {
		oldServersBytes = raw
		hasServersFile = true
	}

	if reencryptFn != nil {
		if err := reencryptFn(decryptOld, encryptNew); err != nil {
			return fmt.Errorf("ошибка перешифрования серверов в OS-защиту: %w", err)
		}
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	if hasSecretsFile {
		if err := writeFileAtomic(m.secretsPath(), stagedSecretsBytes, 0600); err != nil {
			if hasServersFile {
				_ = writeFileAtomic(m.serversPath(), oldServersBytes, 0600)
			}
			return fmt.Errorf("ошибка сохранения токенов: %w", err)
		}
	}

	if err := os.Remove(m.configPath()); err != nil && !os.IsNotExist(err) {
		if hasSecretsFile {
			_ = writeFileAtomic(m.secretsPath(), oldSecretsBytes, 0600)
		}
		if hasServersFile {
			_ = writeFileAtomic(m.serversPath(), oldServersBytes, 0600)
		}
		return fmt.Errorf("не удалось удалить конфигурацию хранилища: %w", err)
	}

	if len(m.activeKey) > 0 {
		crypto.Memclr(m.activeKey)
		m.activeKey = nil
	}
	m.configErr = ""
	m.config = VaultConfigFile{
		Enabled:         false,
		AutoLockMinutes: 15,
	}
	m.isUnlocked = true

	return nil
}

func (m *Manager) SetAutoLockMinutes(mins int) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.configErr != "" {
		return errors.New(m.configErr)
	}
	if m.config.Enabled && !m.isUnlocked {
		return errors.New("хранилище заблокировано — разблокируйте его перед изменением настроек")
	}
	if mins < 0 {
		mins = 0
	}
	m.config.AutoLockMinutes = mins
	if m.config.Enabled {
		return m.saveConfigLocked()
	}
	return nil
}

func (m *Manager) EncryptSecret(secret string) (string, error) {
	if secret == "" {
		return "", nil
	}

	m.CheckAutoLock()
	m.mu.RLock()
	defer m.mu.RUnlock()

	if m.config.Enabled {
		if !m.isUnlocked || len(m.activeKey) == 0 {
			return "", errors.New("хранилище заблокировано, сохранение секретов невозможно")
		}
		enc, err := crypto.EncryptAESGCM([]byte(secret), m.activeKey)
		if err != nil {
			return "", err
		}
		return "enc:vault:" + enc, nil
	}

	return m.encryptOSSecret(secret)
}

func (m *Manager) DecryptSecret(encrypted string) (string, error) {
	if encrypted == "" {
		return "", nil
	}

	if strings.HasPrefix(encrypted, prefixVault) {
		m.CheckAutoLock()
		m.mu.RLock()
		defer m.mu.RUnlock()

		if !m.config.Enabled || !m.isUnlocked || len(m.activeKey) == 0 {
			return "", errors.New("хранилище заблокировано мастер-паролем")
		}
		b64Payload := strings.TrimPrefix(encrypted, prefixVault)
		data, err := crypto.DecryptAESGCM(b64Payload, m.activeKey)
		if err != nil {
			return "", err
		}
		return string(data), nil
	}

	if strings.HasPrefix(encrypted, prefixDPAPI) || strings.HasPrefix(encrypted, prefixOS) || strings.HasPrefix(encrypted, prefixLocal) {
		return m.decryptOSSecret(encrypted)
	}

	return encrypted, nil
}

func (m *Manager) SetSecureValue(key, value string) error {
	cleanKey := strings.TrimSpace(key)
	if cleanKey == "" {
		return errors.New("ключ не может быть пустым")
	}

	// Check auto-lock & encrypt under rekeyMu read lock so concurrent key rotation cannot mix keys.
	m.rekeyMu.Lock()
	defer m.rekeyMu.Unlock()

	encVal, err := m.EncryptSecret(value)
	if err != nil {
		return err
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	secrets := make(map[string]string)
	data, err := os.ReadFile(m.secretsPath())
	if err != nil {
		if !os.IsNotExist(err) {
			return fmt.Errorf("ошибка чтения vault_secrets.json: %w", err)
		}
	} else if len(strings.TrimSpace(string(data))) > 0 {
		if err := json.Unmarshal(data, &secrets); err != nil {
			return fmt.Errorf("файл vault_secrets.json поврежден: %w", err)
		}
	}

	if value == "" {
		delete(secrets, cleanKey)
	} else {
		secrets[cleanKey] = encVal
	}

	out, err := json.MarshalIndent(secrets, "", "  ")
	if err != nil {
		return err
	}
	if err := writeFileAtomic(m.secretsPath(), out, 0600); err != nil {
		return err
	}
	m.lastActivity = time.Now()
	return nil
}

func (m *Manager) GetSecureValue(key string) (string, error) {
	cleanKey := strings.TrimSpace(key)
	if cleanKey == "" {
		return "", nil
	}

	m.mu.RLock()
	var rawEnc string
	if data, err := os.ReadFile(m.secretsPath()); err == nil {
		var secrets map[string]string
		if err := json.Unmarshal(data, &secrets); err == nil {
			rawEnc = secrets[cleanKey]
		}
	}
	m.mu.RUnlock()

	if rawEnc == "" {
		return "", nil
	}

	val, err := m.DecryptSecret(rawEnc)
	if err != nil {
		return "", err
	}
	m.Touch()
	return val, nil
}

func (m *Manager) prepareReencryptedSecureValuesLocked(decryptOld func(string) (string, error), encryptNew func(string) (string, error)) ([]byte, []byte, bool, error) {
	data, err := os.ReadFile(m.secretsPath())
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil, false, nil
		}
		return nil, nil, false, fmt.Errorf("ошибка чтения vault_secrets.json: %w", err)
	}
	if len(strings.TrimSpace(string(data))) == 0 {
		return data, data, true, nil
	}

	var secrets map[string]string
	if err := json.Unmarshal(data, &secrets); err != nil {
		return nil, nil, false, fmt.Errorf("файл vault_secrets.json поврежден: %w", err)
	}

	next := make(map[string]string, len(secrets))
	for k, v := range secrets {
		if v == "" {
			next[k] = ""
			continue
		}
		dec, err := decryptOld(v)
		if err != nil {
			if strings.HasPrefix(v, "enc:") {
				return nil, nil, false, fmt.Errorf("не удалось расшифровать ключ %q: %w", k, err)
			}
			dec = v
		}
		enc, err := encryptNew(dec)
		if err != nil {
			return nil, nil, false, err
		}
		next[k] = enc
	}

	out, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return nil, nil, false, err
	}
	return out, data, true, nil
}
