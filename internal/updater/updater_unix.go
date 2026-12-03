//go:build !windows

package updater

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"remna-ui/internal/types"
)

func resolveStagingDir(exePath string) string {
	if runtime.GOOS == "darwin" {
		if appDir := findParentAppBundle(exePath); appDir != "" {
			return filepath.Dir(appDir)
		}
	}
	return filepath.Dir(exePath)
}

func checkInstallTargetWritable(exePath string) error {
	targetDir := resolveStagingDir(exePath)
	probeFile, err := os.CreateTemp(targetDir, ".remna-write-test-*")
	if err != nil {
		return fmt.Errorf("Нет прав записи в каталог %s: %v", targetDir, err)
	}
	name := probeFile.Name()
	_ = probeFile.Close()
	_ = os.Remove(name)
	return nil
}

func findParentAppBundle(exePath string) string {
	cur := filepath.Dir(exePath)
	for cur != "" && cur != string(filepath.Separator) && cur != "." {
		if strings.HasSuffix(strings.ToLower(cur), ".app") {
			return cur
		}
		next := filepath.Dir(cur)
		if next == cur {
			break
		}
		cur = next
	}
	return ""
}

func applyDownloadedAsset(
	downloadedPath string,
	exePath string,
	assetName string,
	emit func(types.UpdateProgressEvent),
) (string, error) {
	if runtime.GOOS == "darwin" {
		return applyDarwinZipUpdate(downloadedPath, exePath, emit)
	}
	return applyLinuxTarGzUpdate(downloadedPath, exePath, emit)
}

func applyLinuxTarGzUpdate(downloadedPath, exePath string, emit func(types.UpdateProgressEvent)) (string, error) {
	f, err := os.Open(downloadedPath)
	if err != nil {
		return "", err
	}
	defer f.Close()
	defer os.Remove(downloadedPath)

	gz, err := gzip.NewReader(f)
	if err != nil {
		return "", fmt.Errorf("ошибка чтения gzip: %v", err)
	}
	defer gz.Close()

	tr := tar.NewReader(gz)
	stagedBin := exePath + ".new"
	extracted := false

	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", fmt.Errorf("ошибка чтения tar: %v", err)
		}
		if hdr.Typeflag != tar.TypeReg {
			continue
		}
		base := filepath.Base(hdr.Name)
		if strings.Contains(base, "remna") || !extracted {
			out, err := os.OpenFile(stagedBin, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0755)
			if err != nil {
				return "", err
			}
			_, copyErr := io.Copy(out, io.LimitReader(tr, maxDownloadBytes))
			_ = out.Close()
			if copyErr != nil {
				_ = os.Remove(stagedBin)
				return "", copyErr
			}
			extracted = true
			if strings.Contains(base, "remna") {
				break
			}
		}
	}

	if !extracted {
		return "", fmt.Errorf("в архиве не найден исполняемый файл")
	}
	_ = os.Chmod(stagedBin, 0755)

	if emit != nil {
		emit(types.UpdateProgressEvent{
			Stage:   "replacing",
			Percent: 95,
			Message: "Замена бинарного файла...",
		})
	}

	backupPath := exePath + ".old"
	_ = os.Remove(backupPath)
	if err := os.Rename(exePath, backupPath); err != nil {
		_ = os.Remove(stagedBin)
		return "", err
	}
	if err := os.Rename(stagedBin, exePath); err != nil {
		_ = os.Rename(backupPath, exePath)
		_ = os.Remove(stagedBin)
		return "", err
	}
	return exePath, nil
}

func applyDarwinZipUpdate(downloadedPath, exePath string, emit func(types.UpdateProgressEvent)) (string, error) {
	defer os.Remove(downloadedPath)
	appBundle := findParentAppBundle(exePath)
	if appBundle == "" {
		return "", fmt.Errorf("автообновление macOS поддерживается только при запуске из .app bundle")
	}

	parentDir := filepath.Dir(appBundle)
	extractDir, err := os.MkdirTemp(parentDir, ".remna-extract-*")
	if err != nil {
		return "", err
	}

	// Prefer ditto on macOS to preserve symlinks and bundle metadata; fallback to Go archive/zip.
	if _, err := exec.LookPath("ditto"); err == nil {
		if out, dErr := exec.Command("ditto", "-xk", downloadedPath, extractDir).CombinedOutput(); dErr != nil {
			_ = os.RemoveAll(extractDir)
			return "", fmt.Errorf("ошибка распаковки .zip: %v (%s)", dErr, strings.TrimSpace(string(out)))
		}
	} else if err := unzipDirectory(downloadedPath, extractDir); err != nil {
		_ = os.RemoveAll(extractDir)
		return "", err
	}

	var newAppPath string
	entries, err := os.ReadDir(extractDir)
	if err == nil {
		for _, e := range entries {
			if e.IsDir() && strings.HasSuffix(strings.ToLower(e.Name()), ".app") {
				newAppPath = filepath.Join(extractDir, e.Name())
				break
			}
		}
	}
	if newAppPath == "" {
		_ = os.RemoveAll(extractDir)
		return "", fmt.Errorf("в архиве не найден пакет .app")
	}

	if emit != nil {
		emit(types.UpdateProgressEvent{
			Stage:   "replacing",
			Percent: 95,
			Message: "Обновление пакета приложения...",
		})
	}

	backupBundle := appBundle + ".old"
	_ = os.RemoveAll(backupBundle)
	if err := os.Rename(appBundle, backupBundle); err != nil {
		_ = os.RemoveAll(extractDir)
		return "", err
	}
	if err := os.Rename(newAppPath, appBundle); err != nil {
		_ = os.Rename(backupBundle, appBundle)
		_ = os.RemoveAll(extractDir)
		return "", err
	}
	_ = os.RemoveAll(extractDir)
	_ = exec.Command("xattr", "-dr", "com.apple.quarantine", appBundle).Run()
	return appBundle, nil
}

func unzipDirectory(srcZip, destDir string) error {
	r, err := zip.OpenReader(srcZip)
	if err != nil {
		return err
	}
	defer r.Close()

	cleanDest := filepath.Clean(destDir) + string(os.PathSeparator)
	for _, f := range r.File {
		target := filepath.Join(destDir, f.Name)
		if !strings.HasPrefix(filepath.Clean(target)+string(os.PathSeparator), cleanDest) && filepath.Clean(target) != filepath.Clean(destDir) {
			return fmt.Errorf("недопустимый путь в архиве: %s", f.Name)
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, f.Mode())
		if err != nil {
			_ = rc.Close()
			return err
		}
		_, copyErr := io.Copy(out, io.LimitReader(rc, maxDownloadBytes))
		_ = out.Close()
		_ = rc.Close()
		if copyErr != nil {
			return copyErr
		}
	}
	return nil
}

func spawnUpdatedExecutable(target string, oldPID int) error {
	waitArg := fmt.Sprintf("--wait-pid=%d", oldPID)
	if runtime.GOOS == "darwin" && strings.HasSuffix(strings.ToLower(target), ".app") {
		cmd := exec.Command("open", "-n", target, "--args", waitArg)
		return cmd.Start()
	}
	cmd := exec.Command(target, waitArg)
	cmd.Dir = filepath.Dir(target)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	return cmd.Start()
}

func waitForPIDExit(pid int, timeout time.Duration) {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if err := syscall.Kill(pid, 0); err != nil {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	time.Sleep(150 * time.Millisecond)
}

func cleanupOldArtifacts(exePath string) {
	_ = os.Remove(exePath + ".old")
	if runtime.GOOS == "darwin" {
		if appDir := findParentAppBundle(exePath); appDir != "" {
			_ = os.RemoveAll(appDir + ".old")
		}
	}
}
