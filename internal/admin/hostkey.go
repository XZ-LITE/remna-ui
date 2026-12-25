package admin

import (
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"sync"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

var knownHostsMu sync.Mutex

func getKnownHostsPath() string {
	return filepath.Join(filepath.Dir(getStorePath()), "known_hosts")
}

// HostKeyCallback enforces Trust-On-First-Use (TOFU) SSH host key verification backed by <storeDir>/known_hosts.
// First connection pins the server key; subsequent key mismatches are rejected to prevent MITM attacks.
func HostKeyCallback() ssh.HostKeyCallback {
	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		knownHostsMu.Lock()
		defer knownHostsMu.Unlock()

		khPath := getKnownHostsPath()
		if err := os.MkdirAll(filepath.Dir(khPath), 0700); err != nil {
			return fmt.Errorf("не удалось подготовить каталог known_hosts: %w", err)
		}

		// Ensure the file exists with strict permissions
		f, err := os.OpenFile(khPath, os.O_CREATE|os.O_RDONLY, 0600)
		if err != nil {
			return fmt.Errorf("не удалось открыть known_hosts: %w", err)
		}
		_ = f.Close()

		cb, err := knownhosts.New(khPath)
		if err != nil {
			return fmt.Errorf("ошибка чтения known_hosts (%s): %w", khPath, err)
		}

		checkErr := cb(hostname, remote, key)
		if checkErr == nil {
			return nil
		}

		var keyErr *knownhosts.KeyError
		if errors.As(checkErr, &keyErr) && len(keyErr.Want) == 0 {
			// Unknown host: Trust-On-First-Use — pin the host key.
			line := knownhosts.Line([]string{knownhosts.Normalize(hostname)}, key)
			wf, openErr := os.OpenFile(khPath, os.O_APPEND|os.O_WRONLY, 0600)
			if openErr != nil {
				return fmt.Errorf("не удалось сохранить ключ хоста в known_hosts: %w", openErr)
			}
			_, writeErr := fmt.Fprintln(wf, line)
			closeErr := wf.Close()
			if writeErr != nil {
				return fmt.Errorf("ошибка записи ключа хоста в known_hosts: %w", writeErr)
			}
			if closeErr != nil {
				return fmt.Errorf("ошибка закрытия known_hosts: %w", closeErr)
			}
			return nil
		}

		// Host key mismatch — possible MITM or VPS reinstall!
		gotFP := ssh.FingerprintSHA256(key)
		wantFP := "неизвестен"
		if keyErr != nil && len(keyErr.Want) > 0 && keyErr.Want[0].Key != nil {
			wantFP = ssh.FingerprintSHA256(keyErr.Want[0].Key)
		}
		return fmt.Errorf("КРИТИЧЕСКОЕ ПРЕДУПРЕЖДЕНИЕ SSH: ключ хоста %s изменился (ожидался %s, получен %s). Если вы переустанавливали VPS, удалите запись для этого хоста из %s", hostname, wantFP, gotFP, khPath)
	}
}
