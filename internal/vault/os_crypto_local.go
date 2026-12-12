package vault

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"remna-ui/internal/crypto"
)

var localSaltMu sync.Mutex

const (
	prefixOS    = "enc:os:"
	prefixLocal = "enc:local:"
	prefixDPAPI = "enc:dpapi:"
	prefixVault = "enc:vault:"
)

func isEncryptedSecret(s string) bool {
	return strings.HasPrefix(s, prefixDPAPI) ||
		strings.HasPrefix(s, prefixVault) ||
		strings.HasPrefix(s, prefixOS) ||
		strings.HasPrefix(s, prefixLocal)
}

func generateRandomAESKey() ([]byte, error) {
	key := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, key); err != nil {
		return nil, err
	}
	return key, nil
}

func loadOrCreateLocalSalt(storeDir string) ([]byte, error) {
	if storeDir == "" {
		return nil, os.ErrInvalid
	}
	localSaltMu.Lock()
	defer localSaltMu.Unlock()

	_ = os.MkdirAll(storeDir, 0755)
	saltPath := filepath.Join(storeDir, "vault_local.salt")
	raw, err := os.ReadFile(saltPath)
	if err == nil {
		salt, decErr := hex.DecodeString(strings.TrimSpace(string(raw)))
		if decErr != nil || len(salt) < 16 {
			return nil, fmt.Errorf("поврежден файл соли локального хранилища %s", saltPath)
		}
		return salt, nil
	}
	if !os.IsNotExist(err) {
		return nil, err
	}
	salt := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, salt); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(saltPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return nil, err
	}
	_, writeErr := f.WriteString(hex.EncodeToString(salt))
	closeErr := f.Close()
	if writeErr != nil {
		return nil, writeErr
	}
	if closeErr != nil {
		return nil, closeErr
	}
	return salt, nil
}

func deriveLocalMachineKey(storeDir, machineID string) ([]byte, error) {
	salt, err := loadOrCreateLocalSalt(storeDir)
	if err != nil {
		return nil, err
	}
	h := sha256.New()
	h.Write([]byte("remnawave-local-v1|"))
	h.Write([]byte(strings.TrimSpace(machineID)))
	h.Write([]byte("|"))
	h.Write(salt)
	return h.Sum(nil), nil
}

func encryptLocalMachine(storeDir, machineID, secret string) (string, error) {
	if secret == "" || isEncryptedSecret(secret) {
		return secret, nil
	}
	key, err := deriveLocalMachineKey(storeDir, machineID)
	if err != nil {
		return "", err
	}
	defer crypto.Memclr(key)
	enc, err := crypto.EncryptAESGCM([]byte(secret), key)
	if err != nil {
		return "", err
	}
	return prefixLocal + enc, nil
}

func decryptLocalMachine(storeDir, machineID, encrypted string) (string, error) {
	if !strings.HasPrefix(encrypted, prefixLocal) {
		return encrypted, nil
	}
	key, err := deriveLocalMachineKey(storeDir, machineID)
	if err != nil {
		return "", err
	}
	defer crypto.Memclr(key)
	plain, err := crypto.DecryptAESGCM(strings.TrimPrefix(encrypted, prefixLocal), key)
	if err != nil {
		return "", err
	}
	return string(plain), nil
}
