package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"remna-ui/internal/types"
)

// CurrentVersion defines the single canonical version compiled into Remnawave UI.
const CurrentVersion = "1.1.4"

const (
	defaultRepo         = "XZ-LITE/remna-ui"
	maxDownloadBytes    = 200 << 20 // 200 MiB safety limit
	progressEmitInterval = 120 * time.Millisecond
)

var (
	apiBaseURLOverride = ""
	webBaseURLOverride = ""
	allowUntrustedTest = false

	updateMu sync.Mutex
	updating bool
)

// GitHubAsset represents a single downloadable artifact returned by GitHub Releases API.
type GitHubAsset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
	Size               int64  `json:"size"`
	Digest             string `json:"digest"`
}

type githubReleaseResponse struct {
	TagName     string        `json:"tag_name"`
	Name        string        `json:"name"`
	Body        string        `json:"body"`
	PublishedAt string        `json:"published_at"`
	HtmlURL     string        `json:"html_url"`
	Assets      []GitHubAsset `json:"assets"`
}

// GetPlatformLabel returns a human-readable OS/architecture label for UI display.
func GetPlatformLabel() string {
	switch runtime.GOOS {
	case "windows":
		if runtime.GOARCH == "arm64" {
			return "Windows ARM64"
		}
		return "Windows x64"
	case "linux":
		if runtime.GOARCH == "arm64" {
			return "Linux ARM64"
		}
		return "Linux x64"
	case "darwin":
		return "macOS Universal"
	default:
		return runtime.GOOS + " " + runtime.GOARCH
	}
}

// IsTrustedDownloadURL verifies that an update download URL points strictly to HTTPS on official GitHub hosts
// and, for github.com direct links, strictly to the official repository release path.
func IsTrustedDownloadURL(rawURL string) bool {
	trimmed := strings.TrimSpace(rawURL)
	if allowUntrustedTest && (strings.HasPrefix(trimmed, "http://127.0.0.1:") || strings.HasPrefix(trimmed, "http://127.0.0.1/")) {
		return true
	}
	u, err := url.Parse(trimmed)
	if err != nil || !strings.EqualFold(u.Scheme, "https") || u.Host == "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	switch host {
	case "github.com":
		return strings.HasPrefix(u.Path, "/"+defaultRepo+"/releases/download/")
	case "api.github.com":
		return strings.HasPrefix(u.Path, "/repos/"+defaultRepo+"/releases/assets/")
	case "objects.githubusercontent.com",
		"release-assets.githubusercontent.com",
		"github-releases.githubusercontent.com":
		return true
	default:
		return false
	}
}

// ExtractSHA256 normalizes GitHub's "sha256:<hex>" asset digest or raw 64-char hex string.
func ExtractSHA256(digest string) string {
	clean := strings.TrimSpace(strings.ToLower(digest))
	clean = strings.TrimPrefix(clean, "sha256:")
	if len(clean) != 64 {
		return ""
	}
	for _, c := range clean {
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
			return ""
		}
	}
	return clean
}

// SelectReleaseAsset selects the appropriate archive/binary asset for the given OS and architecture.
func SelectReleaseAsset(assets []GitHubAsset, goos, goarch string) (GitHubAsset, bool) {
	isArchMatch := func(name string) bool {
		l := strings.ToLower(name)
		if goarch == "arm64" {
			return strings.Contains(l, "arm64") || strings.Contains(l, "aarch64")
		}
		return strings.Contains(l, "amd64") || strings.Contains(l, "x86_64") || strings.Contains(l, "x64")
	}

	var candidates []GitHubAsset
	for _, a := range assets {
		l := strings.ToLower(a.Name)
		switch goos {
		case "windows":
			if strings.HasSuffix(l, ".exe") && !strings.Contains(l, "linux") && !strings.Contains(l, "macos") && !strings.Contains(l, "darwin") {
				candidates = append(candidates, a)
			}
		case "linux":
			if strings.Contains(l, "linux") && (strings.HasSuffix(l, ".tar.gz") || strings.HasSuffix(l, ".tgz")) {
				candidates = append(candidates, a)
			}
		case "darwin":
			if (strings.Contains(l, "macos") || strings.Contains(l, "darwin")) && strings.HasSuffix(l, ".zip") {
				candidates = append(candidates, a)
			}
		}
	}

	if len(candidates) == 0 {
		return GitHubAsset{}, false
	}
	isWrongArch := func(name string) bool {
		l := strings.ToLower(name)
		if goarch == "arm64" {
			return (strings.Contains(l, "amd64") || strings.Contains(l, "x86_64") || strings.Contains(l, "x64")) && !strings.Contains(l, "universal")
		}
		return (strings.Contains(l, "arm64") || strings.Contains(l, "aarch64")) && !strings.Contains(l, "universal")
	}
	for _, c := range candidates {
		if goos == "darwin" && strings.Contains(strings.ToLower(c.Name), "universal") {
			return c, true
		}
		if isArchMatch(c.Name) {
			return c, true
		}
	}
	for _, c := range candidates {
		if !isWrongArch(c.Name) {
			return c, true
		}
	}
	return GitHubAsset{}, false
}

func isValidRepoSegment(s string) bool {
	if s == "" || s == "." || s == ".." {
		return false
	}
	for _, r := range s {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '_' || r == '-') {
			return false
		}
	}
	return true
}

func normalizeRepo(repo string) string {
	clean := strings.TrimSpace(repo)
	if clean == "" {
		return defaultRepo
	}
	clean = strings.TrimPrefix(clean, "https://github.com/")
	clean = strings.TrimPrefix(clean, "http://github.com/")
	clean = strings.Trim(clean, "/")
	parts := strings.Split(clean, "/")
	if len(parts) != 2 || !isValidRepoSegment(parts[0]) || !isValidRepoSegment(parts[1]) {
		return defaultRepo
	}
	return clean
}

// Check queries GitHub Releases for a newer version matching the running platform.
func Check(repo string) types.AppUpdateInfo {
	repo = normalizeRepo(repo)
	apiBase := "https://api.github.com"
	if apiBaseURLOverride != "" {
		apiBase = strings.TrimRight(apiBaseURLOverride, "/")
	}
	webBase := "https://github.com"
	if webBaseURLOverride != "" {
		webBase = strings.TrimRight(webBaseURLOverride, "/")
	}

	info := types.AppUpdateInfo{
		CurrentVersion: CurrentVersion,
		PlatformLabel:  GetPlatformLabel(),
	}

	apiURL := fmt.Sprintf("%s/repos/%s/releases/latest", apiBase, repo)
	client := &http.Client{Timeout: 10 * time.Second}
	req, err := http.NewRequest("GET", apiURL, nil)
	if err != nil {
		info.Error = err.Error()
		return info
	}
	req.Header.Set("User-Agent", "Remnawave-UI-Updater/"+CurrentVersion)
	req.Header.Set("Accept", "application/vnd.github+json")

	resp, err := client.Do(req)
	if err != nil {
		// Try redirect fallback in case api.github.com is unreachable
		if fb, ok := checkViaRedirectFallback(webBase, repo); ok {
			return fb
		}
		info.Error = fmt.Sprintf("Не удалось связаться с GitHub: %v", err)
		return info
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests {
		if fb, ok := checkViaRedirectFallback(webBase, repo); ok {
			return fb
		}
		info.Error = fmt.Sprintf("Превышен лимит запросов GitHub API (HTTP %d). Попробуйте позже.", resp.StatusCode)
		return info
	}
	if resp.StatusCode == http.StatusNotFound {
		info.Error = "Релизы в указанном репозитории GitHub пока не найдены."
		return info
	}
	if resp.StatusCode != http.StatusOK {
		info.Error = fmt.Sprintf("GitHub ответил статусом %d", resp.StatusCode)
		return info
	}

	var gh githubReleaseResponse
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&gh); err != nil {
		info.Error = "Ошибка парсинга ответа от GitHub Releases API"
		return info
	}

	return buildUpdateInfoFromRelease(gh, runtime.GOOS, runtime.GOARCH)
}

func checkViaRedirectFallback(webBase, repo string) (types.AppUpdateInfo, bool) {
	noRedirect := &http.Client{
		Timeout: 8 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	latestURL := fmt.Sprintf("%s/%s/releases/latest", webBase, repo)
	req, err := http.NewRequest("GET", latestURL, nil)
	if err != nil {
		return types.AppUpdateInfo{}, false
	}
	req.Header.Set("User-Agent", "Remnawave-UI-Updater/"+CurrentVersion)
	resp, err := noRedirect.Do(req)
	if err != nil {
		return types.AppUpdateInfo{}, false
	}
	defer resp.Body.Close()

	loc := resp.Header.Get("Location")
	if loc == "" {
		return types.AppUpdateInfo{}, false
	}
	idx := strings.LastIndex(loc, "/tag/")
	if idx == -1 {
		return types.AppUpdateInfo{}, false
	}
	tag := strings.TrimSpace(loc[idx+len("/tag/"):])
	if qIdx := strings.IndexAny(tag, "?#/"); qIdx != -1 {
		tag = tag[:qIdx]
	}
	if tag == "" {
		return types.AppUpdateInfo{}, false
	}

	resolvedReleaseURL := loc
	if !strings.HasPrefix(resolvedReleaseURL, "http") {
		resolvedReleaseURL = webBase + loc
	}

	return types.AppUpdateInfo{
		CurrentVersion: CurrentVersion,
		LatestVersion:  tag,
		HasUpdate:      IsVersionNewer(tag, CurrentVersion),
		ReleaseTitle:   "Release " + tag,
		ReleaseURL:     resolvedReleaseURL,
		CanSelfUpdate:  false,
		PlatformLabel:  GetPlatformLabel(),
	}, true
}

func buildUpdateInfoFromRelease(gh githubReleaseResponse, goos, goarch string) types.AppUpdateInfo {
	asset, ok := SelectReleaseAsset(gh.Assets, goos, goarch)
	hasUpdate := IsVersionNewer(gh.TagName, CurrentVersion)
	sha256Hex := ExtractSHA256(asset.Digest)
	canSelfUpdate := ok && sha256Hex != "" && IsTrustedDownloadURL(asset.BrowserDownloadURL)

	return types.AppUpdateInfo{
		CurrentVersion: CurrentVersion,
		LatestVersion:  gh.TagName,
		HasUpdate:      hasUpdate,
		ReleaseTitle:   gh.Name,
		ReleaseNotes:   gh.Body,
		PublishedAt:    gh.PublishedAt,
		DownloadURL:    asset.BrowserDownloadURL,
		ReleaseURL:     gh.HtmlURL,
		AssetName:      asset.Name,
		AssetSize:      asset.Size,
		SHA256:         ExtractSHA256(asset.Digest),
		CanSelfUpdate:  canSelfUpdate,
		PlatformLabel:  GetPlatformLabel(),
	}
}

// DownloadAndInstall downloads the verified release asset, verifies SHA-256, replaces the current binary,
// spawns the updated process with --wait-pid=<currentPID>, and returns Success=true so caller can quit cleanly.
func DownloadAndInstall(
	downloadURL string,
	expectedSHA256 string,
	assetName string,
	emit func(types.UpdateProgressEvent),
) types.CommandResult {
	updateMu.Lock()
	if updating {
		updateMu.Unlock()
		return types.CommandResult{Success: false, Error: "Обновление уже выполняется."}
	}
	updating = true
	updateMu.Unlock()
	defer func() {
		updateMu.Lock()
		updating = false
		updateMu.Unlock()
	}()

	safeEmit := func(ev types.UpdateProgressEvent) {
		if emit != nil {
			emit(ev)
		}
	}

	if !IsTrustedDownloadURL(downloadURL) {
		msg := "Недопустимый URL обновления (разрешены только официальные HTTPS-адреса GitHub)."
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	exePath, err := resolveExecutablePath()
	if err != nil {
		msg := fmt.Sprintf("Не удалось определить путь к программе: %v", err)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	if err := checkInstallTargetWritable(exePath); err != nil {
		msg := err.Error()
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	safeEmit(types.UpdateProgressEvent{
		Stage:   "downloading",
		Percent: 0,
		Message: "Подключение к серверу обновлений...",
	})

	client := &http.Client{
		Timeout: 10 * time.Minute,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return fmt.Errorf("слишком много редиректов при скачивании обновления")
			}
			if !IsTrustedDownloadURL(req.URL.String()) {
				return fmt.Errorf("редирект на недоверенный хост: %s", req.URL.Hostname())
			}
			return nil
		},
	}
	req, err := http.NewRequest("GET", downloadURL, nil)
	if err != nil {
		msg := err.Error()
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}
	req.Header.Set("User-Agent", "Remnawave-UI-Updater/"+CurrentVersion)

	resp, err := client.Do(req)
	if err != nil {
		msg := fmt.Sprintf("Ошибка скачивания обновления: %v", err)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		msg := fmt.Sprintf("Сервер вернул статус HTTP %d при загрузке обновления", resp.StatusCode)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}
	if !IsTrustedDownloadURL(resp.Request.URL.String()) {
		msg := "Обнаружен редирект на недоверенный хост при скачивании обновления."
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	stageDir := resolveStagingDir(exePath)
	tmpFile, err := os.CreateTemp(stageDir, "remna-update-*.part")
	if err != nil {
		msg := fmt.Sprintf("Не удалось создать временный файл обновления: %v", err)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}
	tmpPath := tmpFile.Name()
	cleanupTmp := true
	defer func() {
		_ = tmpFile.Close()
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	hasher := sha256.New()
	totalBytes := resp.ContentLength
	var downloaded int64
	lastEmit := time.Now().Add(-progressEmitInterval)
	buf := make([]byte, 64*1024)
	limitedReader := io.LimitReader(resp.Body, maxDownloadBytes+1)

	for {
		n, readErr := limitedReader.Read(buf)
		if n > 0 {
			downloaded += int64(n)
			if downloaded > maxDownloadBytes {
				msg := "Размер файла обновления превышает допустимый лимит (200 MB)."
				safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
				return types.CommandResult{Success: false, Error: msg}
			}
			if _, wErr := tmpFile.Write(buf[:n]); wErr != nil {
				msg := fmt.Sprintf("Ошибка записи обновления на диск: %v", wErr)
				safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
				return types.CommandResult{Success: false, Error: msg}
			}
			_, _ = hasher.Write(buf[:n])

			if time.Since(lastEmit) >= progressEmitInterval {
				pct := 0
				if totalBytes > 0 {
					pct = int((downloaded * 80) / totalBytes)
					if pct > 80 {
						pct = 80
					}
				}
				safeEmit(types.UpdateProgressEvent{
					Stage:           "downloading",
					Percent:         pct,
					DownloadedBytes: downloaded,
					TotalBytes:      totalBytes,
					Message:         formatDownloadMsg(downloaded, totalBytes),
				})
				lastEmit = time.Now()
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			msg := fmt.Sprintf("Сбой сети при скачивании обновления: %v", readErr)
			safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
			return types.CommandResult{Success: false, Error: msg}
		}
	}

	if err := tmpFile.Close(); err != nil {
		msg := fmt.Sprintf("Ошибка закрытия временного файла: %v", err)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	// Require SHA-256 verification (fail closed when missing)
	cleanExpected := ExtractSHA256(expectedSHA256)
	actualHash := hex.EncodeToString(hasher.Sum(nil))
	if cleanExpected == "" {
		msg := "Отсутствует контрольная сумма SHA-256 для обновления — автоматическая установка отклонена в целях безопасности."
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}
	safeEmit(types.UpdateProgressEvent{
		Stage:           "verifying",
		Percent:         85,
		DownloadedBytes: downloaded,
		TotalBytes:      totalBytes,
		Message:         "Проверка контрольной суммы SHA-256...",
	})
	if !strings.EqualFold(actualHash, cleanExpected) {
		msg := fmt.Sprintf("Ошибка проверки целостности SHA-256 (ожидалось %s, получено %s)", cleanExpected[:12], actualHash[:12])
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	safeEmit(types.UpdateProgressEvent{
		Stage:           "extracting",
		Percent:         90,
		DownloadedBytes: downloaded,
		TotalBytes:      totalBytes,
		Message:         "Подготовка и распаковка обновления...",
	})

	launchTarget, err := applyDownloadedAsset(tmpPath, exePath, assetName, safeEmit)
	if err != nil {
		msg := fmt.Sprintf("Не удалось установить обновление: %v", err)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}
	cleanupTmp = false

	safeEmit(types.UpdateProgressEvent{
		Stage:           "restarting",
		Percent:         100,
		DownloadedBytes: downloaded,
		TotalBytes:      totalBytes,
		Message:         "Перезапуск приложения...",
	})

	if err := spawnUpdatedExecutable(launchTarget, os.Getpid()); err != nil {
		msg := fmt.Sprintf("Обновление установлено, но перезапуск не удался (запустите вручную): %v", err)
		safeEmit(types.UpdateProgressEvent{Stage: "error", Message: msg})
		return types.CommandResult{Success: false, Error: msg}
	}

	return types.CommandResult{
		Success: true,
		Output:  "Обновление успешно установлено. Выполняется перезапуск...",
	}
}

func formatDownloadMsg(downloaded, total int64) string {
	dlMB := float64(downloaded) / (1024 * 1024)
	if total > 0 {
		totMB := float64(total) / (1024 * 1024)
		return fmt.Sprintf("Скачивание обновления: %.1f / %.1f MB", dlMB, totMB)
	}
	return fmt.Sprintf("Скачивание обновления: %.1f MB", dlMB)
}

func resolveExecutablePath() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		return resolved, nil
	}
	return exe, nil
}

// HandlePostUpdateStartup waits for the replaced instance to release SingleInstance lock
// and removes leftover .old backup files created during self-update.
func HandlePostUpdateStartup(args []string) {
	for _, arg := range args {
		if strings.HasPrefix(arg, "--wait-pid=") {
			pidStr := strings.TrimPrefix(arg, "--wait-pid=")
			if pid, err := strconv.Atoi(pidStr); err == nil && pid > 0 && pid != os.Getpid() {
				waitForPIDExit(pid, 15*time.Second)
			}
			break
		}
	}
	if exePath, err := resolveExecutablePath(); err == nil {
		cleanupOldArtifacts(exePath)
	}
}

// IsVersionNewer compares SemVer 2.0 versions including pre-release tags.
func IsVersionNewer(latest, current string) bool {
	splitVersion := func(v string) (string, string) {
		v = strings.TrimPrefix(strings.TrimSpace(v), "v")
		v = strings.TrimPrefix(v, "V")
		if idx := strings.Index(v, "+"); idx != -1 {
			v = v[:idx]
		}
		pre := ""
		if idx := strings.Index(v, "-"); idx != -1 {
			pre = v[idx+1:]
			v = v[:idx]
		}
		return v, pre
	}

	lBase, lPre := splitVersion(latest)
	cBase, cPre := splitVersion(current)

	lParts := strings.Split(lBase, ".")
	cParts := strings.Split(cBase, ".")

	maxLen := len(lParts)
	if len(cParts) > maxLen {
		maxLen = len(cParts)
	}

	for i := 0; i < maxLen; i++ {
		var lNum, cNum int
		if i < len(lParts) {
			lNum, _ = strconv.Atoi(lParts[i])
		}
		if i < len(cParts) {
			cNum, _ = strconv.Atoi(cParts[i])
		}
		if lNum > cNum {
			return true
		}
		if lNum < cNum {
			return false
		}
	}

	if cPre != "" && lPre == "" {
		return true
	}
	if cPre == "" && lPre != "" {
		return false
	}
	if cPre != "" && lPre != "" {
		return comparePreReleases(lPre, cPre) > 0
	}
	return false
}

func comparePreReleases(preA, preB string) int {
	if preA == preB {
		return 0
	}
	partsA := strings.Split(preA, ".")
	partsB := strings.Split(preB, ".")
	for i := 0; i < len(partsA) && i < len(partsB); i++ {
		pA, pB := partsA[i], partsB[i]
		if pA == pB {
			continue
		}
		numA, errA := strconv.Atoi(pA)
		numB, errB := strconv.Atoi(pB)
		if errA == nil && errB == nil {
			if numA > numB {
				return 1
			}
			return -1
		}
		if errA == nil && errB != nil {
			return -1
		}
		if errA != nil && errB == nil {
			return 1
		}
		if pA > pB {
			return 1
		}
		return -1
	}
	if len(partsA) > len(partsB) {
		return 1
	}
	if len(partsA) < len(partsB) {
		return -1
	}
	return 0
}
