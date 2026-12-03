//go:build windows

package updater

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
	"remna-ui/internal/types"
)

func resolveStagingDir(exePath string) string {
	return filepath.Dir(exePath)
}

func checkInstallTargetWritable(exePath string) error {
	dir := filepath.Dir(exePath)
	probeFile, err := os.CreateTemp(dir, ".remna-write-test-*")
	if err != nil {
		return fmt.Errorf("Нет прав записи в каталог %s (переместите программу из системной папки или обновите вручную): %v", dir, err)
	}
	name := probeFile.Name()
	_ = probeFile.Close()
	_ = os.Remove(name)
	return nil
}

func applyDownloadedAsset(
	downloadedPath string,
	exePath string,
	assetName string,
	emit func(types.UpdateProgressEvent),
) (string, error) {
	if emit != nil {
		emit(types.UpdateProgressEvent{
			Stage:   "replacing",
			Percent: 95,
			Message: "Замена исполняемого файла...",
		})
	}

	backupPath := exePath + ".old"
	_ = os.Remove(backupPath)

	if err := os.Rename(exePath, backupPath); err != nil {
		return "", fmt.Errorf("не удалось переименовать текущий файл (%v)", err)
	}
	if err := os.Rename(downloadedPath, exePath); err != nil {
		_ = os.Rename(backupPath, exePath)
		return "", fmt.Errorf("не удалось установить новый файл (%v)", err)
	}

	return exePath, nil
}

func spawnUpdatedExecutable(target string, oldPID int) error {
	cmd := exec.Command(target, fmt.Sprintf("--wait-pid=%d", oldPID))
	cmd.Dir = filepath.Dir(target)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: windows.CREATE_NEW_PROCESS_GROUP,
	}
	return cmd.Start()
}

func waitForPIDExit(pid int, timeout time.Duration) {
	h, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(pid))
	if err != nil {
		// Process already exited or cannot be opened; give SingleInstance mutex a brief beat to clear.
		time.Sleep(350 * time.Millisecond)
		return
	}
	defer windows.CloseHandle(h)
	ms := uint32(timeout.Milliseconds())
	if ms == 0 {
		ms = 5000
	}
	_, _ = windows.WaitForSingleObject(h, ms)
	time.Sleep(250 * time.Millisecond)
}

func cleanupOldArtifacts(exePath string) {
	oldPath := exePath + ".old"
	for i := 0; i < 12; i++ {
		err := os.Remove(oldPath)
		if err == nil || os.IsNotExist(err) {
			return
		}
		time.Sleep(150 * time.Millisecond)
	}
}
