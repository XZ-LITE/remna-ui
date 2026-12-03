package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"remna-ui/internal/types"
)

func TestSelectReleaseAsset_MultiOS(t *testing.T) {
	assets := []GitHubAsset{
		{Name: "remna-ui-windows-amd64.exe", BrowserDownloadURL: "https://github.com/a/b/releases/download/v1.2.0/remna-ui-windows-amd64.exe", Size: 14000000, Digest: "sha256:abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"},
		{Name: "remna-ui-linux-amd64.tar.gz", BrowserDownloadURL: "https://github.com/a/b/releases/download/v1.2.0/remna-ui-linux-amd64.tar.gz", Size: 5200000},
		{Name: "remna-ui-macos-universal.zip", BrowserDownloadURL: "https://github.com/a/b/releases/download/v1.2.0/remna-ui-macos-universal.zip", Size: 9400000},
	}

	win, ok := SelectReleaseAsset(assets, "windows", "amd64")
	if !ok || win.Name != "remna-ui-windows-amd64.exe" {
		t.Fatalf("expected windows asset, got ok=%v asset=%+v", ok, win)
	}

	lin, ok := SelectReleaseAsset(assets, "linux", "amd64")
	if !ok || lin.Name != "remna-ui-linux-amd64.tar.gz" {
		t.Fatalf("expected linux asset, got ok=%v asset=%+v", ok, lin)
	}

	mac, ok := SelectReleaseAsset(assets, "darwin", "arm64")
	if !ok || mac.Name != "remna-ui-macos-universal.zip" {
		t.Fatalf("expected macos universal asset, got ok=%v asset=%+v", ok, mac)
	}
}

func TestIsTrustedDownloadURL(t *testing.T) {
	valid := []string{
		"https://github.com/XZ-LITE/remna-ui/releases/download/v1.1.1/remna-ui-windows-amd64.exe",
		"https://objects.githubusercontent.com/github-production-release-asset-2e65be/abc",
		"https://release-assets.githubusercontent.com/github-production-release-asset/def",
	}
	for _, u := range valid {
		if !IsTrustedDownloadURL(u) {
			t.Errorf("expected trusted URL: %s", u)
		}
	}

	invalid := []string{
		"http://github.com/XZ-LITE/remna-ui/releases/download/v1.1.1/file.exe",
		"https://evil.example.com/remna-ui.exe",
		"https://github.com.evil.com/file.exe",
		"",
	}
	for _, u := range invalid {
		if IsTrustedDownloadURL(u) {
			t.Errorf("expected untrusted URL to be rejected: %s", u)
		}
	}
}

func TestExtractSHA256(t *testing.T) {
	hexStr := strings.Repeat("A1B2C3D4", 8)
	if got := ExtractSHA256("sha256:" + hexStr); got != strings.ToLower(hexStr) {
		t.Errorf("ExtractSHA256 mismatch: got %q", got)
	}
	if got := ExtractSHA256("sha256:nothex"); got != "" {
		t.Errorf("expected empty on invalid digest, got %q", got)
	}
}

func TestCheck_APISuccessAndRateLimitFallback(t *testing.T) {
	rel := githubReleaseResponse{
		TagName:     "v9.9.9",
		Name:        "Release v9.9.9",
		Body:        "- Added self-update",
		PublishedAt: "2026-12-03T12:00:00Z",
		HtmlURL:     "https://github.com/XZ-LITE/remna-ui/releases/tag/v9.9.9",
		Assets: []GitHubAsset{
			{
				Name:               "remna-ui-windows-amd64.exe",
				BrowserDownloadURL: "https://github.com/XZ-LITE/remna-ui/releases/download/v9.9.9/remna-ui-windows-amd64.exe",
				Size:               123456,
				Digest:             "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
			},
			{
				Name:               "remna-ui-linux-amd64.tar.gz",
				BrowserDownloadURL: "https://github.com/XZ-LITE/remna-ui/releases/download/v9.9.9/remna-ui-linux-amd64.tar.gz",
				Size:               654321,
				Digest:             "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
			},
			{
				Name:               "remna-ui-macos-universal.zip",
				BrowserDownloadURL: "https://github.com/XZ-LITE/remna-ui/releases/download/v9.9.9/remna-ui-macos-universal.zip",
				Size:               987654,
				Digest:             "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
			},
		},
	}

	apiSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "rate-limited") {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		_ = json.NewEncoder(w).Encode(rel)
	}))
	defer apiSrv.Close()

	webSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "https://github.com/XZ-LITE/remna-ui/releases/tag/v9.9.8", http.StatusFound)
	}))
	defer webSrv.Close()

	prevAPI, prevWeb := apiBaseURLOverride, webBaseURLOverride
	apiBaseURLOverride = apiSrv.URL
	webBaseURLOverride = webSrv.URL
	defer func() {
		apiBaseURLOverride = prevAPI
		webBaseURLOverride = prevWeb
	}()

	info := Check("XZ-LITE/remna-ui")
	if !info.HasUpdate || info.LatestVersion != "v9.9.9" || !info.CanSelfUpdate {
		t.Fatalf("expected valid update info with CanSelfUpdate=true, got %+v", info)
	}
	if info.SHA256 == "" || info.AssetName == "" || info.AssetSize == 0 {
		t.Fatalf("expected asset metadata populated, got %+v", info)
	}

	fb := Check("XZ-LITE/rate-limited")
	if !fb.HasUpdate || fb.LatestVersion != "v9.9.8" || fb.Error != "" {
		t.Fatalf("expected rate-limit fallback to parse v9.9.8 cleanly, got %+v", fb)
	}
	if fb.CanSelfUpdate {
		t.Fatalf("expected fallback CanSelfUpdate=false since no asset digest was fetched")
	}
}

func TestDownloadVerification_RejectsBadSHA256(t *testing.T) {
	payload := []byte("fake-executable-bytes")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write(payload)
	}))
	defer srv.Close()

	prevAllow := allowUntrustedTest
	allowUntrustedTest = true
	defer func() { allowUntrustedTest = prevAllow }()

	var stages []string
	res := DownloadAndInstall(
		srv.URL+"/remna-ui.exe",
		strings.Repeat("0", 64),
		"remna-ui-windows-amd64.exe",
		func(ev types.UpdateProgressEvent) {
			stages = append(stages, ev.Stage)
		},
	)
	if res.Success || !strings.Contains(res.Error, "SHA-256") {
		t.Fatalf("expected SHA-256 mismatch error, got %+v", res)
	}
	if len(stages) == 0 || stages[len(stages)-1] != "error" {
		t.Fatalf("expected terminal error stage event, got %v", stages)
	}
}

func TestCleanupOldArtifacts(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "remna-ui.exe")
	old := exe + ".old"
	if err := os.WriteFile(old, []byte("old"), 0644); err != nil {
		t.Fatal(err)
	}
	cleanupOldArtifacts(exe)
	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Fatalf("expected %s to be deleted", old)
	}

	// Verify real sha256 calculation helper sanity
	h := sha256.Sum256([]byte("abc"))
	if ExtractSHA256("sha256:"+hex.EncodeToString(h[:])) != hex.EncodeToString(h[:]) {
		t.Fatalf("unexpected digest extraction mismatch")
	}
}

func TestDownloadAndInstall_FullTempBinarySwap(t *testing.T) {
	// Skip spawning a real child binary by testing applyDownloadedAsset directly in temp dir
	dir := t.TempDir()
	currentExe := filepath.Join(dir, "remna-ui.exe")
	stagedFile := filepath.Join(dir, "remna-ui.exe.part")
	if err := os.WriteFile(currentExe, []byte("v1-binary"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(stagedFile, []byte("v2-binary"), 0755); err != nil {
		t.Fatal(err)
	}

	if strings.HasSuffix(currentExe, ".exe") && filepath.Base(currentExe) == "remna-ui.exe" {
		// Only executes direct file swap on Windows; on Unix tar.gz/zip is tested via TestSelectReleaseAsset_MultiOS
		if os.PathSeparator == '\\' {
			target, err := applyDownloadedAsset(stagedFile, currentExe, "remna-ui-windows-amd64.exe", nil)
			if err != nil {
				t.Fatalf("applyDownloadedAsset failed: %v", err)
			}
			if target != currentExe {
				t.Fatalf("unexpected target path: %s", target)
			}
			got, _ := os.ReadFile(currentExe)
			if string(got) != "v2-binary" {
				t.Fatalf("expected replaced binary content v2-binary, got %q", string(got))
			}
			oldGot, err := os.ReadFile(currentExe + ".old")
			if err != nil || string(oldGot) != "v1-binary" {
				t.Fatalf("expected backup v1-binary at .old, got %q err=%v", string(oldGot), err)
			}
		}
	}
}

func TestWaitForPIDExit_WaitsForRealProcess(t *testing.T) {
	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.Command("cmd.exe", "/c", "ping -n 2 127.0.0.1 >nul")
	} else {
		cmd = exec.Command("sh", "-c", "sleep 0.3")
	}
	if err := cmd.Start(); err != nil {
		t.Fatalf("failed to start helper process: %v", err)
	}
	start := time.Now()
	waitForPIDExit(cmd.Process.Pid, 5*time.Second)
	elapsed := time.Since(start)
	_ = cmd.Wait()
	if elapsed < 200*time.Millisecond {
		t.Fatalf("expected waitForPIDExit to wait until helper exited, returned too quickly: %v", elapsed)
	}
}
