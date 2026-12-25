import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from "react";

import {

  Server,

  Shield,

  Terminal as TerminalIcon,

  CheckCircle2,

  AlertTriangle,
  AlertOctagon,

  Folder,

  Play,

  RotateCcw,

  
  Wand2,

  Layers,

  Globe,

  Lock,
  Unlock,
  KeyRound,

  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,

  HardDrive,

  Cpu,

  RefreshCw,

  Trash2,

  ExternalLink,

  Copy,

  Info,

  Check,

  Search,

  Activity,

  Wrench,

  Clock,

  ArrowRight,

  Database,

  Radio,

  X,

  Zap,

  Download,

  Key,

  Archive,

  Gauge,

  ShieldCheck,

  ShieldAlert,

  Edit3,

  Cloud,

  Eye,

  EyeOff,

  Sun,

  Moon,

  Menu,

  LayoutGrid,

  List,

  AlertCircle,

  QrCode,

  Dices,

  Plus,
  MoreVertical,
  MapPin,
  Tag,
  Workflow,
  FileCode,
  Users,
  Share2,
  Network,
  Hash,
  LayoutDashboard,
  Sliders,
  Ghost,
  LayoutTemplate,
  Link2,
  Compass,
  Shuffle,
  Package,
  BookOpen,
  GitBranch,
  User,
  Settings,
  MessageSquare,
} from "lucide-react";



import * as AppBindings from "../bindings/remna-ui/app";
import * as types from "../bindings/remna-ui/internal/types/models";
import { ServerCard } from "./components/servers/ServerCard";
import { PasswordInput } from "./components/ui/PasswordInput";
import { ReleaseNotesView } from "./components/ui/ReleaseNotesView";
import { CascadeRelayConfigCard } from "./components/wizard/CascadeRelayConfigCard";
import { EditRelayTargetModal } from "./components/modals/EditRelayTargetModal";
import { Events } from "@wailsio/runtime";

const {
  AttachNodeSecret,
  CheckDNS,
  CheckIPBlock,
  ProbeVPNTraffic,
  CleanServerDisk,
  TestSSH,
  GenerateConfig,
  StartDeployment,
  GetServers,
  SaveServer,
  DeleteServer,
  GetServerStatus,
  GetContainerLogs,
  RestartContainer,
  RestartAllStack,
  FixDatabaseSync,
  OpenBrowserURL,
  SelectDirectory,
  SelectSSHKeyFile,
  OptimizeNetworkBBR,
  ConfigureDockerMirrors,
  CreateBackup,
  DownloadBackup,
  RestoreBackup,
  UpdateStackImages,
  PruneDockerSystem,
  ResetSuperadmin,
  RenewSSL,
  ToggleAntiAbuse,
  ToggleStackPerformance,
  InstallCloudflareWARP,
  ConfigureRealitySelfSteal,
  TestPanelAPI,
  CreateNodeInPanel,
  GetPanelConfigProfiles,
  GetPanelSquads,
  GetPanelNodes,
  ApplyAntiProbingFirewall,
  AuditNodeSecurity,
  DeploySelfStealDecoy,
  TestRelayHop,
  CreateRelayHostInPanel,
  SetupSplitBridgeInPanel,
  AutoFixSubscriptionToken,
  UninstallStack,
  CheckAppUpdate,
  GetAppVersion,
  GetRuntimePlatform,
  DownloadAndInstallUpdate,
  ResetCircuitBreaker,
  GetVaultStatus,
  UnlockVault,
  LockVault,
  SetMasterPassword,
  DisableMasterPassword,
  SetAutoLockMinutes,
  SetSSHTimeout,
  SetSecureValue,
  GetSecureValue,
} = AppBindings;

const EventsOn = (eventName: string, callback: (...args: any[]) => void) => {
  return Events.On(eventName, (ev: any) => {
    callback(ev && ev.data !== undefined ? ev.data : ev);
  });
};
const EventsOff = (eventName: string) => {
  Events.Off(eventName);
};

import type { EditServerData } from "./components/modals/EditServerModal";
import { WinModal } from "./components/ui/WinModal";
import { WinTooltip, TooltipsProvider } from "./components/ui/WinTooltip";
import { WinConfirmModal } from "./components/ui/WinConfirmModal";

const InspectLogsModal = lazy(() => import("./components/modals/InspectLogsModal").then((m) => ({ default: m.InspectLogsModal })));
const NodeSecretModal = lazy(() => import("./components/modals/NodeSecretModal").then((m) => ({ default: m.NodeSecretModal })));
const EditServerModal = lazy(() => import("./components/modals/EditServerModal").then((m) => ({ default: m.EditServerModal })));
const RestoreBackupModal = lazy(() => import("./components/modals/RestoreBackupModal").then((m) => ({ default: m.RestoreBackupModal })));
const AntiProbingAuditModal = lazy(() => import("./components/modals/AntiProbingAuditModal").then((m) => ({ default: m.AntiProbingAuditModal })));
const IPBlockModal = lazy(() => import("./components/modals/IPBlockModal").then((m) => ({ default: m.IPBlockModal })));
const VPNProbeModal = lazy(() => import("./components/modals/VPNProbeModal").then((m) => ({ default: m.VPNProbeModal })));
const VaultUnlockModal = lazy(() => import("./components/modals/VaultUnlockModal").then((m) => ({ default: m.VaultUnlockModal })));
const VaultSettingsModal = lazy(() => import("./components/modals/VaultSettingsModal").then((m) => ({ default: m.VaultSettingsModal })));

import { SettingsCard } from "./components/ui/SettingsCard";

import { SettingsExpander } from "./components/ui/SettingsExpander";

import { ShimmerSkeleton, ServerCardSkeleton } from "./components/ui/ShimmerSkeleton";

import { InfoBar } from "./components/ui/InfoBar";

import { CountrySelector } from "./components/ui/CountrySelector";
import { WinSelect } from "./components/ui/WinSelect";



interface LogEntry {
  status: "info" | "step" | "success" | "error" | "stdout" | "stderr";
  message: string;
  isError?: boolean;
}

interface ToastMessage {
  id: number;
  type: "success" | "error" | "info" | "warning";
  message: string;
  isExiting?: boolean;
}

// Pre-compiled static regex for maximum throughput in live log streaming
const ANSI_REGEX = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g;

// ANSI Escape sequences and control characters cleaner for Terminal UX
const stripAnsi = (str: string): string => {
  return (str || "")
    .replace(ANSI_REGEX, "")
    .replace(/\r/g, "");
};

// Fast pre-classifier for log lines to eliminate O(N) regex checks during re-renders
const checkIsRealErrorLog = (status: string, message: string): boolean => {
  if (status === "error") return true;
  if (status === "stderr") {
    const m = (message || "").toLowerCase();
    // Harmless progress/status indicators in stderr from apt/docker
    if (
      m.includes("pulling fs layer") ||
      m.includes("downloading") ||
      m.includes("extracting") ||
      m.includes("verifying checksum") ||
      m.includes("download complete") ||
      m.includes("pull complete") ||
      m.includes("already exists") ||
      m.includes("waiting") ||
      m.includes("creating") ||
      m.includes("created") ||
      m.includes("starting") ||
      m.includes("started") ||
      m.includes("network ") ||
      m.includes("volume ") ||
      m.includes("container ") ||
      m.includes("get:") ||
      m.includes("hit:") ||
      m.includes("ign:") ||
      m.includes("selecting previously unselected") ||
      m.includes("preparing to unpack") ||
      m.includes("unpacking") ||
      m.includes("setting up") ||
      m.includes("processing triggers") ||
      m.includes("debconf:") ||
      m.includes("warning:") ||
      m.includes("notice:") ||
      m.includes("info:")
    ) {
      return false;
    }
    return /(?:fatal|failed|failure|panic|exception|permission denied|command not found|address already in use|connection refused)/i.test(message);
  }
  return false;
};

const isIpAddress = (val: string) => /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test((val || "").trim());

export function App() {
  const [startupTab, setStartupTab] = useState<"wizard" | "servers" | "last">(() => {
    const saved = localStorage.getItem("remna_startup_tab");
    if (saved === "servers" || saved === "last" || saved === "wizard") return saved;
    return "wizard";
  });

  const [activeTab, setActiveTab] = useState<"wizard" | "servers" | "settings" | "about">(() => {
    const mode = localStorage.getItem("remna_startup_tab");
    if (mode === "servers") return "servers";
    if (mode === "last") {
      const last = localStorage.getItem("remna_last_tab");
      if (last === "servers" || last === "wizard") return last;
    }
    return "wizard";
  });

  useEffect(() => {
    localStorage.setItem("remna_startup_tab", startupTab);
  }, [startupTab]);

  useEffect(() => {
    if (activeTab === "wizard" || activeTab === "servers") {
      localStorage.setItem("remna_last_tab", activeTab);
    }
  }, [activeTab]);

  const [step, setStep] = useState<number>(1);
  const [stepDirection, setStepDirection] = useState<"forward" | "backward">("forward");

  const [tooltipsEnabled, setTooltipsEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("remna_tooltips_enabled");
    return saved === null ? true : saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("remna_tooltips_enabled", String(tooltipsEnabled));
  }, [tooltipsEnabled]);

  const toggleTooltips = () => {
    setTooltipsEnabled((prev) => !prev);
  };

  const [autoInspectOnStartup, setAutoInspectOnStartup] = useState<boolean>(() => {
    const saved = localStorage.getItem("remna_auto_inspect");
    return saved === null ? true : saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("remna_auto_inspect", String(autoInspectOnStartup));
  }, [autoInspectOnStartup]);

  const [serverCardsMode, setServerCardsMode] = useState<"expanded" | "collapsed" | "remember">(() => {
    const saved = localStorage.getItem("remna_cards_mode");
    if (saved === "collapsed" || saved === "remember" || saved === "expanded") return saved;
    return "expanded";
  });

  useEffect(() => {
    localStorage.setItem("remna_cards_mode", serverCardsMode);
  }, [serverCardsMode]);

  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    return localStorage.getItem("remna_privacy_mode") === "true";
  });

  useEffect(() => {
    localStorage.setItem("remna_privacy_mode", String(privacyMode));
  }, [privacyMode]);

  const [sshTimeoutSec, setSshTimeoutSec] = useState<number>(() => {
    const raw = parseInt(localStorage.getItem("remna_ssh_timeout_sec") || "10", 10);
    if (raw === 5 || raw === 10 || raw === 20 || raw === 30) return raw;
    return 10;
  });

  useEffect(() => {
    localStorage.setItem("remna_ssh_timeout_sec", String(sshTimeoutSec));
    SetSSHTimeout(sshTimeoutSec).catch(() => {});
  }, [sshTimeoutSec]);

  const [terminalAutoScroll, setTerminalAutoScroll] = useState<boolean>(() => {
    const saved = localStorage.getItem("remna_terminal_autoscroll");
    return saved === null ? true : saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("remna_terminal_autoscroll", String(terminalAutoScroll));
  }, [terminalAutoScroll]);

  const [autoCheckUpdates, setAutoCheckUpdates] = useState<boolean>(() => {
    return localStorage.getItem("remna_auto_check_updates") === "true";
  });

  useEffect(() => {
    localStorage.setItem("remna_auto_check_updates", String(autoCheckUpdates));
  }, [autoCheckUpdates]);

  const [theme, setTheme] = useState<"dark" | "light">(() => {

    return (localStorage.getItem("remna_theme") as "dark" | "light") || "dark";

  });



  useEffect(() => {

    document.documentElement.setAttribute("data-theme", theme);

    localStorage.setItem("remna_theme", theme);

  }, [theme]);



  const toggleTheme = () => {

    setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  };



  // Sidebar Collapsed State (WinUI NavigationView compact mode)

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {

    return localStorage.getItem("remna_sidebar_collapsed") === "true";

  });



  const toggleSidebar = () => {

    setSidebarCollapsed((prev) => {

      const next = !prev;

      localStorage.setItem("remna_sidebar_collapsed", String(next));

      return next;

    });

  };



  useEffect(() => {

    const handleKeyDown = (e: KeyboardEvent) => {

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {

        e.preventDefault();

        toggleSidebar();

      }

    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);

  }, []);



  // Notifications (Toast)

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = (type: "success" | "error" | "info" | "warning", rawMessage: string) => {
    let message = rawMessage;
    // Map cryptic Go / networking errors to user-friendly Russian messages
    if (message.includes("context deadline exceeded") || message.includes("Client.Timeout exceeded")) {
      message = "Превышено время ожидания ответа сервера (таймаут)";
    } else if (message.includes("connection refused") || message.includes("ECONNREFUSED")) {
      message = "Сервер отклонил подключение (служба не запущена или порт закрыт)";
    } else if (message.includes("no route to host") || message.includes("network is unreachable")) {
      message = "Сервер недоступен в сети (проверьте IP-адрес)";
    } else if (message.includes("A114") || message.includes("already exists in database")) {
      message = "Профиль с таким именем уже существует в базе данных панели";
    }

    // Clean up multiline outputs (e.g. docker pull logs) to keep toast compact and clean
    if (message.includes("\n") || message.length > 140) {
      const lines = message.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const summaryLine = lines.find(l => l.includes("успешно") || l.includes("Ошибка") || l.includes("Сбой") || l.startsWith("✓")) || lines[lines.length - 1];
      message = summaryLine && summaryLine.length < 140 ? summaryLine : message.slice(0, 137) + "...";
    }

    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message, isExiting: false }]);
    setTimeout(() => {
      dismissToast(id);
    }, 3900);
  };

  const dismissToast = (id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, isExiting: true } : t)));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 280);
  };



  // Form State

  const [preset, setPreset] = useState<string>("all-in-one");

  const [components, setComponents] = useState<string[]>(["panel", "node", "proxy", "subscription"]);

  // Cascade Relay & Split-Bridge State
  const [cascadeMode, setCascadeMode] = useState<"haproxy" | "realm" | "xray-bridge">("haproxy");
  const [bridgePort, setBridgePort] = useState<number>(9999);
  const [bridgeSplitRU, setBridgeSplitRU] = useState<boolean>(true);
  const [relayExitSource, setRelayExitSource] = useState<"panel" | "manual">("panel");
  const [relaySelectedMasterId, setRelaySelectedMasterId] = useState<string>("");
  const [relayPanelUrl, setRelayPanelUrl] = useState<string>(() => localStorage.getItem("rw_panel_url") || "");
  const [relayPanelToken, setRelayPanelToken] = useState<string>("");
  const [relayLabel, setRelayLabel] = useState<string>("");
  const [relayListenPort, setRelayListenPort] = useState<number>(443);
  const [relayPublicAddress, setRelayPublicAddress] = useState<string>("");
  const [relayTargetHost, setRelayTargetHost] = useState<string>("");
  const [relayTargetPort, setRelayTargetPort] = useState<number>(443);
  const [relayTargetLabel, setRelayTargetLabel] = useState<string>("");
  const [relaySNI, setRelaySNI] = useState<string>("");
  const [relayProxyProtocol, setRelayProxyProtocol] = useState<boolean>(false);
  const [relayAutoCreateHost, setRelayAutoCreateHost] = useState<boolean>(true);
  const [relayHostRemark, setRelayHostRemark] = useState<string>("");
  const [relayTargetProfileUUID, setRelayTargetProfileUUID] = useState<string>("");
  const [relayTargetInboundUUID, setRelayTargetInboundUUID] = useState<string>("");
  const [editRelayModal, setEditRelayModal] = useState<types.SavedServer | null>(null);
  const pendingRelayHostRef = useRef<{
    panelUrl: string;
    panelToken: string;
    profileUUID: string;
    inboundUUID: string;
    relayAddress: string;
    remark: string;
    sni: string;
    listenPort: number;
  } | null>(null);

  const [panelDomain, setPanelDomain] = useState<string>("");

  const [subDomain, setSubDomain] = useState<string>("");

  const [proxy, setProxy] = useState<string>("nginx");

  const [nodePort, setNodePort] = useState<number>(2222);

  const [nodeSecret, setNodeSecret] = useState<string>("");

  const [nodeLinkMode, setNodeLinkMode] = useState<"auto" | "manual">("auto");

  const [nodePanelUrl, setNodePanelUrl] = useState<string>(() => localStorage.getItem("rw_panel_url") || "");

  const [nodeApiToken, setNodeApiToken] = useState<string>("");
  const [nodeName, setNodeName] = useState<string>("DE - Frankfurt #1");

  const [nodeCountry, setNodeCountry] = useState<string>("DE");

  const [panelApiTesting, setPanelApiTesting] = useState<boolean>(false);

  const [panelApiStatus, setPanelApiStatus] = useState<types.PanelInfoResult | null>(null);

  // Remnawave Node Integration & Routing State
  const [nodeIntegrationMode, setNodeIntegrationMode] = useState<"turnkey" | "custom">("turnkey");
  const [panelProfiles, setPanelProfiles] = useState<types.PanelProfileItem[]>([]);
  const [panelSquads, setPanelSquads] = useState<types.PanelSquadItem[]>([]);
  const [loadingPanelEntities, setLoadingPanelEntities] = useState<boolean>(false);
  const [selectedProfileInbound, setSelectedProfileInbound] = useState<string>("");
  const [selectedSquadUuid, setSelectedSquadUuid] = useState<string>("default");
  const [createSubscriptionHost, setCreateSubscriptionHost] = useState<boolean>(true);
  const [customHostAddress, setCustomHostAddress] = useState<string>("");

  const [secretGate, setSecretGate] = useState<string>("admin_gate");

  const [useGate, setUseGate] = useState<boolean>(true);

  const [useCamouflage, setUseCamouflage] = useState<boolean>(true);

  const [useUfw, setUseUfw] = useState<boolean>(true);
  const [optimizePerformance, setOptimizePerformance] = useState<boolean>(true);

  const [useCloudflareDns, setUseCloudflareDns] = useState<boolean>(false);

  const [cloudflareToken, setCloudflareToken] = useState<string>("");
  const [outDir, setOutDir] = useState<string>("./out");



  // Anti-Probing & Anti-Censorship (remna-mask) State

  const [hideNodePort, setHideNodePort] = useState<boolean>(true);

  const [stealthDrop, setStealthDrop] = useState<boolean>(true);

  const [deployDecoy, setDeployDecoy] = useState<boolean>(true);

  const [portMode, setPortMode] = useState<"stealth443" | "classic">("stealth443");

  const [decoyTemplate, setDecoyTemplate] = useState<string>("random");

  const [decoyCloneUrl, setDecoyCloneUrl] = useState<string>("");

  const [torrentBlocker, setTorrentBlocker] = useState<boolean>(true);

  const [blockSpamPorts, setBlockSpamPorts] = useState<boolean>(true);

  const [xrayCoreType, setXrayCoreType] = useState<"official" | "jolymmiles">("jolymmiles");

  // Admin Account Creation Mode in Wizard Step 2 ("auto" | "custom" | "manual")
  const [adminCreationMode, setAdminCreationMode] = useState<"auto" | "custom" | "manual">("auto");
  const [adminUsername, setAdminUsername] = useState<string>("admin");
  const [adminPassword, setAdminPassword] = useState<string>("");
  const [customPanelIp, setCustomPanelIp] = useState<string>("");
  const [pendingParentMasterId, setPendingParentMasterId] = useState<string>("");

  const [auditModal, setAuditModal] = useState<{

    server: types.SavedServer | null;

    loading: boolean;

    applying: boolean;

    audit: types.NodeSecurityAudit | null;

  }>({ server: null, loading: false, applying: false, audit: null });



  // Remote SSH State

  const [deployMode, setDeployMode] = useState<"generate" | "remote">("remote");

  const [sshHost, setSshHost] = useState<string>("");

  const [sshPort, setSshPort] = useState<number>(22);

  const [sshUser, setSshUser] = useState<string>("root");

  const [sshPass, setSshPass] = useState<string>("");

  const [sshKey, setSshKey] = useState<string>("");

  // Wizard IP Availability Check in Russia
  const [wizardIPChecking, setWizardIPChecking] = useState<boolean>(false);
  const [wizardIPResult, setWizardIPResult] = useState<types.IPBlockCheckResult | null>(null);

  // Standalone Server IP Block Modal
  const [ipCheckModal, setIpCheckModal] = useState<{
    server: types.SavedServer;
    result: types.IPBlockCheckResult | null;
    loading: boolean;
  } | null>(null);

  // Standalone Server VPN Synthetic Probe Modal
  const [vpnProbeModal, setVpnProbeModal] = useState<{
    server: types.SavedServer;
    result: types.VPNProbeResult | null;
    loading: boolean;
  } | null>(null);

  // Clean Disk Loading State per Server
  const [cleaningDiskServerId, setCleaningDiskServerId] = useState<string | null>(null);

  // Local Secrets & Vault Master Password State
  const [vaultStatus, setVaultStatus] = useState<types.VaultStatus | null>(null);
  const [vaultUnlockOpen, setVaultUnlockOpen] = useState<boolean>(false);
  const [vaultSettingsOpen, setVaultSettingsOpen] = useState<boolean>(false);



  // Live DNS Status

  const [dnsStatus, setDnsStatus] = useState<types.DNSResult | null>(null);

  const [dnsLoading, setDnsLoading] = useState<boolean>(false);

  const [subDnsStatus, setSubDnsStatus] = useState<types.DNSResult | null>(null);

  const [subDnsLoading, setSubDnsLoading] = useState<boolean>(false);



  // Decoy Domain State

  const [nodeDecoyDomain, setNodeDecoyDomain] = useState<string>("");

  const [decoyDnsStatus, setDecoyDnsStatus] = useState<types.DNSResult | null>(null);

  const [decoyDnsLoading, setDecoyDnsLoading] = useState<boolean>(false);



  // SSH Test Status

  const [sshStatus, setSshStatus] = useState<types.SSHTestResult | null>(null);

  const [sshLoading, setSshLoading] = useState<boolean>(false);



  // Deployment Logs
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const logBufferRef = useRef<LogEntry[]>([]);
  const logFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDeployServerRef = useRef<types.SavedServer | null>(null);

  const flushLogs = useCallback(() => {
    if (logFlushTimerRef.current) {
      clearTimeout(logFlushTimerRef.current);
      logFlushTimerRef.current = null;
    }
    if (logBufferRef.current.length === 0) return;
    const chunk = logBufferRef.current;
    logBufferRef.current = [];
    setLogs((prev) => {
      const next = [...prev, ...chunk];
      return next.length > 1500 ? next.slice(-1200) : next;
    });
  }, []);

  const [isDeploying, setIsDeploying] = useState<boolean>(false);

  const [deployFinished, setDeployFinished] = useState<boolean>(false);

  const [deploySuccess, setDeploySuccess] = useState<boolean>(false);

  const [deployedWebUrl, setDeployedWebUrl] = useState<string>("");
  const [deployedAdminUser, setDeployedAdminUser] = useState<string>("");
  const [deployedAdminPass, setDeployedAdminPass] = useState<string>("");
  const [deployedSubUrl, setDeployedSubUrl] = useState<string>("");
  const [deployedAdminMode, setDeployedAdminMode] = useState<string>("auto");
  const [showDeployedPass, setShowDeployedPass] = useState<boolean>(false);

  const generateClientSafePassword = useCallback(() => {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-";
    const uppers = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const lowers = "abcdefghijklmnopqrstuvwxyz";
    const digits = "0123456789";
    const secureRandInt = (max: number): number => {
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      do {
        crypto.getRandomValues(buf);
      } while (buf[0] >= limit);
      return buf[0] % max;
    };
    const arr: string[] = [
      uppers[secureRandInt(uppers.length)],
      lowers[secureRandInt(lowers.length)],
      digits[secureRandInt(digits.length)],
    ];
    for (let i = 0; i < 25; i++) {
      arr.push(chars[secureRandInt(chars.length)]);
    }
    // Fisher-Yates unbiased shuffle
    for (let i = arr.length - 1; i > 0; i--) {
      const j = secureRandInt(i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    setAdminPassword(arr.join(""));
  }, []);

  const validateStep = (currentStep: number): boolean => {
    if (currentStep === 1) {
      if (components.length === 0) {
        addToast("error", "Выберите хотя бы один компонент для развертывания.");
        return false;
      }
      return true;
    }
    if (currentStep === 2) {
      if (preset === "cascade-relay") {
        if (!relayTargetHost.trim()) {
          addToast("error", "Укажите IP или домен зарубежной ноды (Exit), куда мост будет пересылать трафик.");
          return false;
        }
        if (cascadeMode === "xray-bridge") {
          if (!relayPanelUrl.trim() || !relayPanelToken.trim() || !relayTargetProfileUUID) {
            addToast("error", "Для Xray Split-Bridge укажите URL/токен панели, нажмите «Загрузить» и выберите профиль зарубежной ноды.");
            return false;
          }
          if (!bridgePort || bridgePort < 1 || bridgePort > 65535) {
            addToast("error", "Порт внутреннего Bridge Inbound должен быть в диапазоне 1..65535.");
            return false;
          }
        } else if (!relayTargetPort || relayTargetPort < 1 || relayTargetPort > 65535) {
          addToast("error", "Порт зарубежной ноды должен быть в диапазоне 1..65535.");
          return false;
        }
        if (!relayListenPort || relayListenPort < 1 || relayListenPort > 65535) {
          addToast("error", "Входной порт на RU-мосте должен быть в диапазоне 1..65535.");
          return false;
        }
        return true;
      } else if (preset === "node-only") {
        if (!nodeName.trim()) {
          addToast("error", "Укажите имя ноды.");
          return false;
        }
        if (nodeLinkMode === "auto") {
          if (!nodePanelUrl.trim() || !nodeApiToken.trim()) {
            addToast("error", "Для автоматической привязки ноды укажите URL панели и API токен.");
            return false;
          }
          if (nodeIntegrationMode === "custom" && !selectedProfileInbound) {
            addToast("error", "Выберите профиль конфигурации и входящий порт (Inbound) для кастомной привязки ноды.");
            return false;
          }
        }
        if (deployDecoy && !nodeDecoyDomain.trim()) {
          addToast("error", "Укажите домен маскировочного сайта для SelfSteal Decoy или отключите опцию.");
          return false;
        }
        if (deployDecoy && decoyTemplate === "clone" && !decoyCloneUrl.trim()) {
          addToast("error", "Укажите URL сайта для клонирования маскировочного сайта.");
          return false;
        }
        if (!nodePort || nodePort < 1 || nodePort > 65535) {
          addToast("error", "Порт связи с панелью должен быть в диапазоне от 1 до 65535 (по умолчанию 2222).");
          return false;
        }
        if ([22, 80, 443].includes(nodePort)) {
          addToast("error", `Порт ${nodePort} зарезервирован для системных служб (SSH/HTTP/HTTPS). Выберите другой порт связи.`);
          return false;
        }
        return true;
      } else {
        const cleanDomain = panelDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        const useSubDomain = Boolean(subDomain.trim());
        if (!cleanDomain) {
          addToast("error", "Укажите домен панели управления (например: panel.domain.com).");
          return false;
        }
        if (useSubDomain) {
          const cleanSub = subDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
          if (!cleanSub) {
            addToast("error", "Укажите отдельный домен для страницы подписок.");
            return false;
          }
          if (cleanSub.toLowerCase() === cleanDomain.toLowerCase()) {
            addToast("error", "Домен страницы подписок должен отличаться от домена панели управления.");
            return false;
          }
        }
        if (useCloudflareDns && !cloudflareToken.trim()) {
          addToast("error", "Включен выпуск SSL через Cloudflare DNS, но не указан Cloudflare API токен.");
          return false;
        }
        if (useCamouflage && (preset === "all-in-one" || components.includes("node")) && decoyTemplate === "clone" && !decoyCloneUrl.trim()) {
          addToast("error", "Укажите URL сайта для клонирования маскировочного сайта.");
          return false;
        }
        if (useGate) {
          const cleanGate = secretGate.trim().replace(/^\/+/, "");
          if (!cleanGate) {
            addToast("error", "Укажите путь секретного гейта (например: admin_gate).");
            return false;
          }
          if (!/^[a-zA-Z0-9_\-]+$/.test(cleanGate)) {
            addToast("error", "Секретный гейт может содержать только латинские буквы, цифры, дефис и подчеркивание.");
            return false;
          }
        }
        if (components.includes("panel") && adminCreationMode === "custom") {
          if (!adminUsername.trim()) {
            addToast("error", "Укажите логин суперадминистратора.");
            return false;
          }
          if (adminPassword.length < 24 || !/[A-Z]/.test(adminPassword) || !/[a-z]/.test(adminPassword) || !/[0-9]/.test(adminPassword)) {
            addToast("error", "Пароль суперадминистратора должен содержать минимум 24 символа, включая заглавную букву, строчную букву и цифру (политика безопасности Remnawave).");
            return false;
          }
        }
        return true;
      }
    }
    return true;
  };

  const changeStep = (target: number) => {
    if (target > step) {
      for (let s = step; s < target; s++) {
        if (!validateStep(s)) {
          return;
        }
      }
    }
    setStepDirection(target >= step ? "forward" : "backward");
    setStep(target);
  };

  const terminalEndRef = useRef<HTMLDivElement>(null);

  const [copiedLogs, setCopiedLogs] = useState<boolean>(false);

  // Terminal UX: Stepper & Collapsible Drawer (Stage 3)
  const [isTerminalExpanded, setIsTerminalExpanded] = useState<boolean>(false);
  const [logFilter, setLogFilter] = useState<"all" | "error" | "info">("all");
  const [logSearch, setLogSearch] = useState<string>("");

  // Memoized log filtering to prevent laggy re-renders during high-volume log streams
  const terminalErrorCount = useMemo(() => logs.filter((l) => l.isError).length, [logs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (logFilter === "error" && !log.isError) return false;
      if (logFilter === "info" && log.isError) return false;
      if (q) return log.message.toLowerCase().includes(q);
      return true;
    });
  }, [logs, logFilter, logSearch]);




  // Saved Servers

  const [savedServers, setSavedServers] = useState<types.SavedServer[]>([]);

  const [loadingServersList, setLoadingServersList] = useState<boolean>(true);

  // Active Context Menu for Server Cards (outside-click & Escape handled inside WinActionMenu)
  const [activeServerMenu, setActiveServerMenu] = useState<string | null>(null);

  const [serverStatus, setServerStatus] = useState<{ [id: string]: types.ServerStatusResult }>({});

  const [serverLoading, setServerLoading] = useState<{ [id: string]: boolean }>({});

  const [collapsedServers, setCollapsedServers] = useState<Record<string, boolean>>(() => {
    const mode = localStorage.getItem("remna_cards_mode");
    if (mode === "remember") {
      try {
        const raw = localStorage.getItem("remna_collapsed_servers");
        if (raw) return JSON.parse(raw) || {};
      } catch {}
    }
    return {};
  });

  useEffect(() => {
    if (serverCardsMode === "remember") {
      try {
        localStorage.setItem("remna_collapsed_servers", JSON.stringify(collapsedServers));
      } catch {}
    }
  }, [collapsedServers, serverCardsMode]);

  const toggleServerCollapse = useCallback((id: string) => {
    setCollapsedServers((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  const toggleAllCollapse = useCallback(() => {
    setCollapsedServers((prev) => {
      const allCollapsed = savedServers.length > 0 && savedServers.every((s) => prev[s.id]);
      const next: Record<string, boolean> = {};
      for (const s of savedServers) {
        next[s.id] = !allCollapsed;
      }
      return next;
    });
  }, [savedServers]);

  const areAllCollapsed = useMemo(() => {
    return savedServers.length > 0 && savedServers.every((s) => collapsedServers[s.id]);
  }, [savedServers, collapsedServers]);

  // Memoized server classification and hierarchy tree
  const isMasterServer = useCallback(
    (s: types.SavedServer) => {
      const st = serverStatus[s.id];
      const hasMaster = Boolean(st?.containers?.some((c) => c.name === "remnawave"));
      const hasNode = st?.containers?.some((c) => c.name === "remnanode" && c.running);
      const isNode = Boolean(hasNode || st?.node_present);
      return s.role === "relay"
        ? false
        : s.role === "master"
        ? true
        : s.role === "node"
        ? false
        : hasMaster
        ? true
        : isNode
        ? false
        : Boolean(s.web_url && !isIpAddress(s.host));
    },
    [serverStatus]
  );

  const { masterServers, childNodesByMaster, standaloneServers } = useMemo(() => {
    const masters = savedServers.filter((s) => (s as any).is_external_master || isMasterServer(s));
    const masterIds = new Set(masters.map((m) => m.id));
    const children = new Map<string, types.SavedServer[]>();
    const standalone: types.SavedServer[] = [];

    savedServers.forEach((s) => {
      const isM = (s as any).is_external_master || isMasterServer(s);
      if (!isM) {
        const pId = (s as any).parent_master_id;
        if (pId && masterIds.has(pId)) {
          const list = children.get(pId) || [];
          list.push(s);
          children.set(pId, list);
        } else {
          standalone.push(s);
        }
      }
    });

    return { masterServers: masters, childNodesByMaster: children, standaloneServers: standalone };
  }, [savedServers, isMasterServer]);

  const [actionLoading, setActionLoading] = useState<{ [key: string]: boolean }>({});

  interface UpdateProgressState {
    stage: string;
    percent: number;
    downloaded_bytes: number;
    total_bytes: number;
    message: string;
  }

  // App Update & System Info (About Tab)
  const [appVersion, setAppVersion] = useState<string>("1.1.4");
  const [platformLabel, setPlatformLabel] = useState<string>("Windows x64");
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [installingUpdate, setInstallingUpdate] = useState<boolean>(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressState | null>(null);
  const [updateInfo, setUpdateInfo] = useState<types.AppUpdateInfo | null>(null);

  useEffect(() => {
    GetAppVersion()
      .then((v) => {
        if (v) setAppVersion(v);
      })
      .catch(() => {});
    GetRuntimePlatform()
      .then((p) => {
        if (p) setPlatformLabel(p);
      })
      .catch(() => {});
    const offUpdate = EventsOn("update:progress", (ev: UpdateProgressState) => {
      if (ev && typeof ev.stage === "string") {
        setUpdateProgress(ev);
      }
    });
    return () => {
      if (typeof offUpdate === "function") offUpdate();
      else EventsOff("update:progress");
    };
  }, []);

  const handleCheckAppUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await CheckAppUpdate("XZ-LITE/remna-ui");
      setUpdateInfo(res);
      if (res.platform_label) {
        setPlatformLabel(res.platform_label);
      }
      if (res.has_update) {
        addToast("info", `Доступна новая версия: ${res.latest_version}`);
      } else if (res.error) {
        addToast("error", `Не удалось проверить обновления: ${res.error}`);
      } else {
        addToast("success", "У вас установлена последняя версия Remnawave UI!");
      }
    } catch (e: any) {
      addToast("error", `Ошибка проверки: ${e}`);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallAppUpdate = async () => {
    if (!updateInfo?.download_url || installingUpdate) return;
    setInstallingUpdate(true);
    setUpdateProgress({
      stage: "downloading",
      percent: 0,
      downloaded_bytes: 0,
      total_bytes: updateInfo.asset_size || 0,
      message: "Подготовка к загрузке обновления...",
    });
    try {
      const res = await DownloadAndInstallUpdate(
        updateInfo.download_url,
        updateInfo.sha256 || "",
        updateInfo.asset_name || ""
      );
      if (res.success) {
        addToast("success", res.output || "Обновление установлено, выполняется перезапуск...");
      } else {
        setInstallingUpdate(false);
        addToast("error", res.error || "Не удалось установить обновление");
      }
    } catch (e: any) {
      setInstallingUpdate(false);
      addToast("error", `Ошибка установки обновления: ${e?.message || e}`);
    }
  };

  const osProtectionLabel = useMemo(() => {
    switch (vaultStatus?.protection_backend) {
      case "keychain":
        return "macOS Keychain + AES-256-GCM";
      case "secret_service":
        return "Linux Secret Service + AES-256-GCM";
      case "local_machine":
        return "Локальное шифрование (AES-256-GCM)";
      default:
        return "Windows DPAPI (CryptProtectData)";
    }
  }, [vaultStatus?.protection_backend]);

  const handleCopySystemInfo = () => {
    const info = `Remnawave Deployment & Manager Suite
Версия: ${appVersion} (Fluent Edition)
Стек: Go 1.27 + Wails v3 + React 19 + TypeScript
Платформа: ${navigator.platform || "Desktop"}
Хранилище: ${vaultStatus?.enabled ? "Мастер-пароль (Argon2id + AES-256-GCM)" : osProtectionLabel}`;
    navigator.clipboard.writeText(info).then(() => {
      addToast("info", "Сведения о системе скопированы в буфер обмена!");
    });
  };



  // Modal Logs Inspector
  // Reinstall & Clean VPS Modals
  const [reinstallModal, setReinstallModal] = useState<{ server: types.SavedServer; open: boolean } | null>(null);
  const [uninstallModal, setUninstallModal] = useState<{ server: types.SavedServer; open: boolean; confirmHost: string; loading: boolean } | null>(null);


  const [inspectModal, setInspectModal] = useState<{

    server: types.SavedServer;

    container: string;

    logs: string;

    autoRefresh: boolean;

  } | null>(null);



  // Modal Node Secret Attachment

  const [nodeModal, setNodeModal] = useState<{

    server: types.SavedServer;

    secretKey: string;

    loading: boolean;

  } | null>(null);



  // Modal Server Edit

  const [editServerModal, setEditServerModal] = useState<EditServerData | null>(null);



  // Modal Restore Confirmation

  const [restoreModal, setRestoreModal] = useState<{

    server: types.SavedServer;

    fileName: string;

  } | null>(null);

  // Generic Fluent Confirmation Modal (replaces native window.confirm)
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: React.ReactNode;
    details?: React.ReactNode;
    confirmLabel: string;
    variant: "primary" | "warning" | "danger";
    loading?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);



  // Active sub-tab for each server card

  const [serverSubTab, setServerSubTab] = useState<{

    [id: string]: "overview" | "containers" | "tools" | "backups" | "node" | "topology" | "qr" | "maintenance" | "security";

  }>({});



  // Optimized smooth terminal auto-scroll during deploy without CPU animation lag

  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {

    if (!terminalAutoScroll || !terminalEndRef.current) return;

    if (scrollRafRef.current) {

      cancelAnimationFrame(scrollRafRef.current);

    }

    scrollRafRef.current = requestAnimationFrame(() => {

      terminalEndRef.current?.scrollIntoView({ behavior: "auto" });

    });

    return () => {

      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);

    };

  }, [logs]);



  // Vault Management Handlers
  const checkVaultStatus = useCallback(async () => {
    try {
      const st = await GetVaultStatus();
      setVaultStatus(st);
      if (st.enabled && !st.unlocked) {
        setVaultUnlockOpen(true);
        return false;
      }
      return true;
    } catch (e) {
      console.error("Vault status check error:", e);
      return true;
    }
  }, []);

  const handleUnlockVaultAction = async (password: string): Promise<boolean> => {
    try {
      const res = await UnlockVault(password);
      if (res.success) {
        setVaultUnlockOpen(false);
        const st = await GetVaultStatus();
        setVaultStatus(st);
        await loadServers(autoInspectOnStartup);

        // Migrate legacy localStorage tokens if present
        const localToken = localStorage.getItem("rw_api_token");
        if (localToken) {
          await SetSecureValue("rw_api_token", localToken);
          localStorage.removeItem("rw_api_token");
        }
        const secToken = await GetSecureValue("rw_api_token");
        if (secToken) {
          setNodeApiToken(secToken);
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleLockVaultAction = async () => {
    try {
      await LockVault();
      const st = await GetVaultStatus();
      setVaultStatus(st);
      setVaultUnlockOpen(true);
      setNodeApiToken("");
      setRelayPanelToken("");
      setSshPass("");
      setCloudflareToken("");
      setAdminPassword("");
      setDeployedAdminPass("");
      setNodeSecret("");
      setEditServerModal(null);
      setEditRelayModal(null);
      setNodeModal(null);
      pendingDeployServerRef.current = null;
      pendingRelayHostRef.current = null;
      setServerStatus({});
      await loadServers(false);
      addToast("info", "Хранилище заблокировано");
    } catch (err: any) {
      addToast("error", `Ошибка блокировки: ${err?.message || err}`);
    }
  };

  const handleSetMasterPasswordAction = async (oldPass: string, newPass: string): Promise<boolean> => {
    const res = await SetMasterPassword(oldPass, newPass);
    if (res.success) {
      await checkVaultStatus();
      await loadServers(false);
      return true;
    }
    throw new Error(res.error || "Не удалось установить мастер-пароль");
  };

  const handleDisableMasterPasswordAction = async (currentPass: string): Promise<boolean> => {
    const res = await DisableMasterPassword(currentPass);
    if (res.success) {
      await checkVaultStatus();
      await loadServers(false);
      return true;
    }
    throw new Error(res.error || "Не удалось отключить мастер-пароль");
  };

  const handleSetAutoLockMinutesAction = async (mins: number): Promise<boolean> => {
    const res = await SetAutoLockMinutes(mins);
    if (res.success) {
      await checkVaultStatus();
      return true;
    }
    return false;
  };

  // Load Saved Servers & Check Vault on Mount
  useEffect(() => {
    const initApp = async () => {
      const isUnlocked = await checkVaultStatus();
      if (isUnlocked) {
        const localToken = localStorage.getItem("rw_api_token");
        if (localToken) {
          await SetSecureValue("rw_api_token", localToken);
          localStorage.removeItem("rw_api_token");
        }
        const secToken = await GetSecureValue("rw_api_token");
        if (secToken && !nodeApiToken) {
          setNodeApiToken(secToken);
        }
        loadServers(autoInspectOnStartup);
      } else {
        loadServers(false);
      }
    };
    initApp();

    if (autoCheckUpdates) {
      CheckAppUpdate("XZ-LITE/remna-ui")
        .then((res) => {
          if (res?.has_update) {
            setUpdateInfo(res);
            addToast("info", `Доступна новая версия Remnawave UI: ${res.latest_version}`);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Global Shortcuts: Ctrl+L (Lock Vault), Ctrl+R / F5 (Inspect All), Ctrl+N (Add Server)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        if (vaultStatus?.enabled && vaultStatus?.unlocked) {
          e.preventDefault();
          handleLockVaultAction();
        }
        return;
      }

      const hasOpenModal = Boolean(
        confirmModal ||
        editServerModal ||
        editRelayModal ||
        nodeModal ||
        vaultUnlockOpen ||
        vaultSettingsOpen ||
        inspectModal ||
        restoreModal ||
        auditModal.server ||
        ipCheckModal ||
        vpnProbeModal ||
        reinstallModal ||
        uninstallModal
      );
      if (activeTab === "servers" && !hasOpenModal) {
        if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") || (!isInput && e.key === "F5")) {
          e.preventDefault();
          if (savedServers.length > 0 && !Object.values(serverLoading).some(Boolean)) {
            handleInspectAllServers();
          }
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
          e.preventDefault();
          setEditServerModal({
            server: new types.SavedServer({
              id: "srv_" + Date.now().toString(36),
              label: "",
              host: "",
              port: 22,
              username: "root",
              web_url: "",
              role: "master",
              last_seen: "Только что добавлен",
            }),
            name: "",
            host: "",
            port: 22,
            user: "root",
            authMethod: "password",
            password: "",
            role: "master",
            isExternalMaster: true,
            webUrl: "",
            locationCode: "",
            decoyDomain: "",
          });
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [vaultStatus, activeTab, savedServers.length, serverLoading, confirmModal, editServerModal, nodeModal, vaultUnlockOpen, vaultSettingsOpen]);

  const loadServers = async (shouldInspect: boolean = false) => {
    setLoadingServersList(true);
    try {
      const list = await GetServers();
      const servers = list || [];
      setSavedServers(servers);

      if (serverCardsMode === "collapsed" && servers.length > 0) {
        setCollapsedServers((prev) => {
          const next = { ...prev };
          for (const s of servers) {
            if (next[s.id] === undefined) {
              next[s.id] = true;
            }
          }
          return next;
        });
      }

      // Poll first server status on startup when enabled
      if (shouldInspect && servers.length > 0 && Object.keys(serverStatus).length === 0) {
        handleInspectServer(servers[0]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingServersList(false);
    }
  };



  // Listen to Wails events for live logs with 60ms batching buffer
  useEffect(() => {
    const logHandler = (data: any) => {
      const cleanMsg = stripAnsi(data.message || "");
      if (!cleanMsg && data.status !== "step") return;

      const status = data.status || "info";
      const isErr = checkIsRealErrorLog(status, cleanMsg);
      logBufferRef.current.push({ status, message: cleanMsg, isError: isErr });

      // Throttle state update to at most once every 60ms
      if (!logFlushTimerRef.current) {
        logFlushTimerRef.current = setTimeout(flushLogs, 60);
      }
    };

    const doneHandler = (data: any) => {
      flushLogs();
      setIsDeploying(false);
      setDeployFinished(true);
      setDeploySuccess(data.success);
      if (data.success) {
        if (data.admin_creation_mode) setDeployedAdminMode(data.admin_creation_mode);
        if (data.admin_user) setDeployedAdminUser(data.admin_user);
        if (data.admin_pass) setDeployedAdminPass(data.admin_pass);
        if (data.sub_url) setDeployedSubUrl(data.sub_url);
        if (data.panel_url) setDeployedWebUrl(data.panel_url);

        const pending = pendingDeployServerRef.current;
        pendingDeployServerRef.current = null;
        if (pending) {
          (async () => {
            try {
              const existingList = await GetServers();
              const existing = (existingList || []).find(
                (s) =>
                  (s.host || "").trim() === (pending.host || "").trim() &&
                  (s.port || 22) === (pending.port || 22)
              );
              const serverToSave = new types.SavedServer({
                ...pending,
                id: existing?.id || pending.id,
                parent_master_id: pending.parent_master_id || existing?.parent_master_id || "",
                location_code: pending.location_code || existing?.location_code || "",
                decoy_domain: pending.decoy_domain || existing?.decoy_domain || "",
                is_external_master: pending.is_external_master ?? existing?.is_external_master ?? false,
                web_url: data.panel_url || pending.web_url || existing?.web_url || "",
                sub_url: data.sub_url || pending.sub_url || existing?.sub_url || "",
                admin_user: data.admin_user || pending.admin_user || existing?.admin_user || "",
                admin_password: data.admin_pass || pending.admin_password || existing?.admin_password || "",
                last_seen: new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString(),
              });
              await SaveServer(serverToSave);
              setPendingParentMasterId("");
              const pendingRelayHost = pendingRelayHostRef.current;
              pendingRelayHostRef.current = null;
              if (pendingRelayHost) {
                try {
                  const hostRes = await CreateRelayHostInPanel(
                    pendingRelayHost.panelUrl,
                    pendingRelayHost.panelToken,
                    pendingRelayHost.profileUUID,
                    pendingRelayHost.inboundUUID,
                    pendingRelayHost.relayAddress,
                    pendingRelayHost.remark,
                    pendingRelayHost.sni,
                    pendingRelayHost.listenPort
                  );
                  if (hostRes.success) {
                    addToast("success", hostRes.output || "Host для RU-моста добавлен в панель");
                  } else {
                    addToast("error", hostRes.error || "Мост установлен, но Host в панели не создан");
                  }
                } catch (hostErr: any) {
                  addToast("error", `Мост установлен, но ошибка создания Host: ${hostErr}`);
                }
              }
              await loadServers(false);
            } catch (saveErr) {
              console.error("Failed to save deployed server:", saveErr);
            }
          })();
        }
        addToast("success", "Развертывание стека успешно завершено!");
      } else {
        pendingDeployServerRef.current = null;
        pendingRelayHostRef.current = null;
        setPendingParentMasterId("");
        setIsTerminalExpanded(true);
        addToast("error", "Сбой установки. Проверьте журнал ошибок в терминале.");
      }
    };

    EventsOn("deploy:log", logHandler);
    EventsOn("deploy:done", doneHandler);

    return () => {
      EventsOff("deploy:log");
      EventsOff("deploy:done");
      if (logFlushTimerRef.current) {
        clearTimeout(logFlushTimerRef.current);
        logFlushTimerRef.current = null;
      }
    };
  }, [flushLogs]);



  // Preset Selection Handler
  const handleSelectPreset = (id: string) => {
    setPreset(id);
    if (id === "all-in-one") {
      setComponents(["panel", "node", "proxy", "subscription"]);
      setPortMode("stealth443");
      setPendingParentMasterId("");
    } else if (id === "panel-only") {
      setComponents(["panel", "proxy", "subscription"]);
      setPortMode("classic");
      setPendingParentMasterId("");
    } else if (id === "node-only") {
      setComponents(["node"]);
      setPortMode("classic");
    } else if (id === "cascade-relay") {
      setComponents(["relay"]);
      setPortMode("classic");
      setPendingParentMasterId("");
    }
    if (!isDeploying) {
      setDeployFinished(false);
      setDeploySuccess(false);
      setLogs([]);
    }
  };



  const toggleComponent = (comp: string) => {

    setComponents((prev) =>

      prev.includes(comp) ? prev.filter((c) => c !== comp) : [...prev, comp]

    );

  };



  // Debounced Live DNS Check

  useEffect(() => {

    if (!panelDomain || panelDomain.length < 3 || !panelDomain.includes(".")) {

      setDnsStatus(null);

      return;

    }

    const timer = setTimeout(async () => {

      setDnsLoading(true);

      try {

        const res = await CheckDNS(panelDomain);

        setDnsStatus(res);

      } catch (err) {

        console.error("DNS check error", err);

      } finally {

        setDnsLoading(false);

      }

    }, 600);



    return () => clearTimeout(timer);

  }, [panelDomain]);



  // Debounced Live DNS Check for Subscription Subdomain

  useEffect(() => {

    if (!subDomain || subDomain.length < 3 || !subDomain.includes(".")) {

      setSubDnsStatus(null);

      return;

    }

    const timer = setTimeout(async () => {

      setSubDnsLoading(true);

      try {

        const res = await CheckDNS(subDomain);

        setSubDnsStatus(res);

      } catch (err) {

        console.error("Subscription DNS check error", err);

      } finally {

        setSubDnsLoading(false);

      }

    }, 600);



    return () => clearTimeout(timer);

  }, [subDomain]);



  useEffect(() => {

    if (!nodeDecoyDomain || nodeDecoyDomain.length < 3 || !nodeDecoyDomain.includes(".")) {

      setDecoyDnsStatus(null);

      return;

    }

    const timer = setTimeout(async () => {

      setDecoyDnsLoading(true);

      try {

        const res = await CheckDNS(nodeDecoyDomain);

        setDecoyDnsStatus(res);

      } catch (err) {

        console.error("Decoy DNS check error", err);

      } finally {

        setDecoyDnsLoading(false);

      }

    }, 600);



    return () => clearTimeout(timer);

  }, [nodeDecoyDomain]);



  // SSH Hardware & Access Test

  const handleTestSSH = async () => {

    if (!sshHost) return;

    setSshLoading(true);

    setSshStatus(null);

    try {

      const res = await TestSSH(sshHost, sshPort, sshUser, sshPass, sshKey);

      setSshStatus(res);

      if (res.success) {

        addToast("success", "SSH соединение подтверждено!");

      } else {

        addToast("error", `Ошибка SSH: ${res.error}`);

      }

    } catch (err: any) {

      setSshStatus(

        new types.SSHTestResult({

          success: false,

          error: err.toString(),

        })

      );

      addToast("error", `Ошибка подключения: ${err}`);

    } finally {

      setSshLoading(false);

    }

  };

  // Check Wizard IP Availability in Russia
  const handleCheckWizardIP = async () => {
    if (!sshHost) return;
    setWizardIPChecking(true);
    setWizardIPResult(null);
    try {
      const res = await CheckIPBlock(sshHost, sshPort || 22);
      setWizardIPResult(res);
      if (res.status === "clean") {
        addToast("success", "IP доступен из РФ (проверка ТСПУ пройдена)");
      } else if (res.status === "blocked") {
        addToast("error", "Внимание: обнаружена блокировка IP в РФ (ТСПУ / РКН)");
      } else if (res.status === "partial") {
        addToast("info", "Частичная доступность IP в РФ");
      } else {
        addToast("error", "Хост не отвечает на проверочные запросы");
      }
    } catch (err: any) {
      addToast("error", `Ошибка проверки IP: ${err}`);
    } finally {
      setWizardIPChecking(false);
    }
  };

  // Open IP Block Check Modal for Saved Server
  const handleOpenIPCheckModal = async (srv: types.SavedServer) => {
    setIpCheckModal({ server: srv, result: null, loading: true });
    try {
      const res = await CheckIPBlock(srv.host, srv.port || 22);
      setIpCheckModal({ server: srv, result: res, loading: false });
    } catch (err: any) {
      addToast("error", `Ошибка проверки IP сервера ${srv.host}: ${err}`);
      setIpCheckModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  // Refresh IP Block Check Modal
  const handleRefreshIPCheckModal = async () => {
    if (!ipCheckModal?.server) return;
    const srv = ipCheckModal.server;
    setIpCheckModal((prev) => (prev ? { ...prev, loading: true } : null));
    try {
      const res = await CheckIPBlock(srv.host, srv.port || 22);
      setIpCheckModal({ server: srv, result: res, loading: false });
    } catch (err: any) {
      addToast("error", `Ошибка повторной проверки IP: ${err}`);
      setIpCheckModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  // Open VPN Synthetic Probe Modal
  const handleOpenVPNProbeModal = async (srv: types.SavedServer, customVless?: string) => {
    setVpnProbeModal({ server: srv, result: null, loading: true });
    try {
      const port = srv.role === "relay" && (srv as any).relay_listen_port ? Number((srv as any).relay_listen_port) : 443;
      const res = await ProbeVPNTraffic(srv.host, port, srv.decoy_domain || "", customVless || "", srv, srv.password || "");
      setVpnProbeModal({ server: srv, result: res, loading: false });
    } catch (err: any) {
      addToast("error", `Ошибка проверки VPN-трафика сервера ${srv.host}: ${err}`);
      setVpnProbeModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  // Safe Smart Clean Disk for Server
  const handleCleanServerDisk = (srv: types.SavedServer) => {
    setConfirmModal({
      title: `Очистка диска: ${srv.label || srv.host}`,
      description: "Выполнить безопасную очистку диска на этом сервере?",
      details: "Будут удалены неиспользуемые слои Docker (без удаления данных БД и томов), очищены кэши сборщика, усечены системные логи journalctl до 2 дней / 100 МБ и удалены временные файлы.",
      confirmLabel: "Очистить диск",
      variant: "warning",
      onConfirm: async () => {
        setConfirmModal(null);
        setCleaningDiskServerId(srv.id);
        addToast("info", `Запущена безопасная очистка диска на ${srv.label || srv.host}...`);
        try {
          const res = await CleanServerDisk(srv, srv.password || "");
          if (res && res.success) {
            addToast("success", `Диск сервера очищен! ${res.freed_space || "Операция завершена успешно."}`);
            handleInspectServer(srv);
          } else {
            addToast("error", `Не удалось очистить диск: ${res?.error || res?.output || "Неизвестная ошибка"}`);
          }
        } catch (err: any) {
          addToast("error", `Ошибка выполнения очистки: ${err}`);
        } finally {
          setCleaningDiskServerId(null);
        }
      },
    });
  };



  // Choose Output Folder

  const handleBrowseFolder = async () => {

    try {

      const dir = await SelectDirectory();

      if (dir) setOutDir(dir);

    } catch (e) {

      console.error(e);

    }

  };



  // Pre-fill credentials from a saved server

  const handlePrefillFromServer = (srv: types.SavedServer) => {
    setSshHost(srv.host);
    setSshPort(srv.port || 22);
    setSshUser(srv.username || "root");
    setSshPass((srv as any).password || "");
    setSshKey((srv as any).ssh_key || "");
    setSshStatus(null);
    setWizardIPResult(null);
    setDeployMode("remote");
    if (srv.label && srv.label.includes(".")) {
      setPanelDomain(srv.label);
      setNodeDecoyDomain(srv.label);
    }
    addToast("info", `Загружены реквизиты сервера: ${srv.label || srv.host}`);
  };



  // Load Profiles & Squads for Node Integration
  const loadPanelEntities = async (url: string, token: string) => {
    const cleanUrl = url.trim();
    const cleanToken = token.trim();
    if (!cleanUrl || !cleanToken) {
      addToast("warning", "Сначала укажите URL панели и API токен выше.");
      return;
    }
    setLoadingPanelEntities(true);
    try {
      const [profiles, squads] = await Promise.all([
        GetPanelConfigProfiles(cleanUrl, cleanToken),
        GetPanelSquads(cleanUrl, cleanToken),
      ]);
      if (profiles && Array.isArray(profiles)) {
        setPanelProfiles(profiles);
        if (profiles.length > 0) {
          setSelectedProfileInbound((prev) => prev || `${profiles[0].uuid}:${profiles[0].inbound_uuid}`);
        }
      }
      if (squads && Array.isArray(squads)) {
        setPanelSquads(squads);
        if (squads.length > 0) {
          setSelectedSquadUuid((prev) => {
            if (prev && prev !== "default" && prev !== "none") return prev;
            const def = squads.find(
              (s) =>
                s.name.toLowerCase().includes("default") ||
                s.name.toLowerCase().includes("дефолт")
            );
            return def ? def.uuid : squads[0].uuid;
          });
        }
      }
      if ((profiles && profiles.length > 0) || (squads && squads.length > 0)) {
        addToast("success", `Загружено: профилей (${profiles?.length || 0}), сквадов (${squads?.length || 0})`);
      } else {
        addToast("info", "В панели пока нет сохраненных профилей или сквадов.");
      }
    } catch (err: any) {
      console.warn("Не удалось загрузить профили/сквады панели:", err);
      addToast("error", `Ошибка загрузки данных панели: ${err?.message || err}`);
    } finally {
      setLoadingPanelEntities(false);
    }
  };

  // Test Panel API Connection
  const handleTestPanelAPI = async () => {
    if (!nodePanelUrl.trim() || !nodeApiToken.trim()) {
      addToast("error", "Укажите URL панели и API токен");
      return;
    }

    setPanelApiTesting(true);
    setPanelApiStatus(null);
    try {
      const res = await TestPanelAPI(nodePanelUrl.trim(), nodeApiToken.trim());
      setPanelApiStatus(res);
      if (res.success) {
        addToast("success", `Связь с панелью подтверждена! Найдено нод: ${res.nodes_count}`);
        localStorage.setItem("rw_panel_url", nodePanelUrl.trim());
        localStorage.removeItem("rw_api_token");
        await SetSecureValue("rw_api_token", nodeApiToken.trim()).catch(() => {});
        // Auto-load config profiles and squads for node integration
        loadPanelEntities(nodePanelUrl.trim(), nodeApiToken.trim());
      } else {
        addToast("error", `Ошибка API панели: ${res.error}`);
      }

    } catch (err: any) {

      addToast("error", `Ошибка проверки API: ${err}`);

      setPanelApiStatus(

        new types.PanelInfoResult({

          success: false,

          error: err.toString(),

        })

      );

    } finally {

      setPanelApiTesting(false);

    }

  };



  const extractOriginUrl = (urlStr: string) => {

    if (!urlStr) return "";

    try {

      const trimmed = urlStr.trim();

      const withProto = trimmed.startsWith("http://") || trimmed.startsWith("https://") ? trimmed : `https://${trimmed}`;

      const u = new URL(withProto);

      return `${u.protocol}//${u.host}`;

    } catch {

      return urlStr.replace(/\/gate_[a-zA-Z0-9_-]+.*$/, "").replace(/\/admin_gate.*$/, "").trim();

    }

  };



  // Quick-action: Add Node directly to this Master Panel

  const handleAddNodeToPanel = (srv: types.SavedServer) => {
    setActiveTab("wizard");
    setStep(1);
    handleSelectPreset("node-only");
    setNodeLinkMode("auto");
    setPendingParentMasterId(srv.id);
    if ((srv as any).location_code) {
      setNodeCountry((srv as any).location_code);
    }
    const targetUrl = srv.web_url || (srv.label && srv.label.includes(".") ? `https://${srv.label}` : "");
    if (targetUrl) {
      setNodePanelUrl(extractOriginUrl(targetUrl));
    }
    addToast("info", `Мастер настроен для привязки ноды к панели: ${srv.label || srv.host}`);
  };



  // Start Deployment
  const handleStart = async () => {
    if (isDeploying) return;
    if (components.length === 0) {
      addToast("error", "Выберите хотя бы один компонент для развертывания.");
      return;
    }

    if (deployMode === "remote") {
      if (!sshHost.trim()) {
        addToast("error", "Укажите IP-адрес или хост удаленного VPS сервера.");
        return;
      }
      if (!sshPass && !sshKey) {
        addToast("error", "Укажите пароль root или выберите приватный SSH-ключ для подключения к серверу.");
        return;
      }
    }

    let finalSecret = nodeSecret.trim();
    const cleanDecoyDomain = nodeDecoyDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    const cleanHostAddress = customHostAddress.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    const cleanDomain = panelDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    const cleanSubDomain = subDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    const useSubDomain = Boolean(cleanSubDomain);

    if (preset === "cascade-relay") {
      if (cascadeMode === "xray-bridge" && deployMode === "generate") {
        addToast("error", "Режим Xray Split-Bridge требует удаленного развертывания по SSH (создает Bridge Inbound, Squad и Service User в живой панели). Для локальной генерации выберите HAProxy или Realm.");
        return;
      }
      if (!relayTargetHost.trim()) {
        addToast("error", "Укажите IP или домен зарубежной ноды (Exit), куда мост будет пересылать трафик.");
        return;
      }
      if (cascadeMode === "xray-bridge") {
        if (!relayPanelUrl.trim() || !relayPanelToken.trim() || !relayTargetProfileUUID) {
          addToast("error", "Для Xray Split-Bridge загрузите и выберите профиль зарубежной ноды из панели Remnawave.");
          return;
        }
        if (!bridgePort || bridgePort < 1 || bridgePort > 65535) {
          addToast("error", "Порт внутреннего Bridge Inbound должен быть в диапазоне 1..65535.");
          return;
        }
      }
      if (!relayListenPort || relayListenPort < 1 || relayListenPort > 65535) {
        addToast("error", "Входной порт на RU-мосте должен быть в диапазоне 1..65535.");
        return;
      }
      if (cascadeMode !== "xray-bridge" && (!relayTargetPort || relayTargetPort < 1 || relayTargetPort > 65535)) {
        addToast("error", "Порт зарубежной ноды должен быть в диапазоне 1..65535.");
        return;
      }
    } else if (preset === "node-only") {
      if (deployDecoy && !cleanDecoyDomain) {
        addToast("error", "Укажите домен маскировочного сайта для SelfSteal Decoy или отключите опцию для режима Classic Reality.");
        return;
      }
      if (deployDecoy && decoyTemplate === "clone" && !decoyCloneUrl.trim()) {
        addToast("error", "Укажите URL сайта для клонирования маскировочного сайта.");
        return;
      }
      if (!nodePort || nodePort < 1 || nodePort > 65535) {
        addToast("error", "Порт связи с панелью должен быть в диапазоне от 1 до 65535 (по умолчанию 2222).");
        return;
      }
      if ([22, 80, 443].includes(nodePort)) {
        addToast("error", `Порт ${nodePort} зарезервирован для системных служб. Выберите другой порт связи.`);
        return;
      }
    } else {
      if (!cleanDomain) {
        addToast("error", "Укажите домен панели управления (например: panel.domain.com) для выпуска SSL-сертификата и настройки веб-сервера.");
        return;
      }
      if (useSubDomain && cleanSubDomain.toLowerCase() === cleanDomain.toLowerCase()) {
        addToast("error", "Домен страницы подписок должен отличаться от домена панели управления.");
        return;
      }
      if (components.includes("panel") && adminCreationMode === "custom") {
        if (!adminUsername.trim()) {
          addToast("error", "Укажите логин суперадминистратора.");
          return;
        }
        if (adminPassword.length < 24 || !/[A-Z]/.test(adminPassword) || !/[a-z]/.test(adminPassword) || !/[0-9]/.test(adminPassword)) {
          addToast("error", "Пароль суперадминистратора должен содержать минимум 24 символа, включая заглавную букву, строчную букву и цифру (политика безопасности Remnawave).");
          return;
        }
      }
      if (useCamouflage && (preset === "all-in-one" || components.includes("node")) && decoyTemplate === "clone" && !decoyCloneUrl.trim()) {
        addToast("error", "Укажите URL сайта для клонирования маскировочного сайта.");
        return;
      }
    }

    if ((preset === "all-in-one" || preset === "panel-only") && useCloudflareDns && !cloudflareToken.trim()) {
      addToast("error", "Включен выпуск SSL через Cloudflare DNS, но не указан Cloudflare API токен.");
      return;
    }

    if ((preset === "all-in-one" || preset === "panel-only") && useGate) {
      const cleanGate = secretGate.trim().replace(/^\/+/, "");
      if (!cleanGate) {
        addToast("error", "Укажите путь секретного гейта (например: admin_gate).");
        return;
      }
      if (!/^[a-zA-Z0-9_\-]+$/.test(cleanGate)) {
        addToast("error", "Секретный гейт может содержать только латинские буквы, цифры, дефис и подчеркивание.");
        return;
      }
    }

    // Reset previous deployment summary state before starting a new run
    pendingDeployServerRef.current = null;
    pendingRelayHostRef.current = null;
    setDeployedWebUrl("");
    setDeployedAdminUser("");
    setDeployedAdminPass("");
    setDeployedSubUrl("");
    setDeployedAdminMode(adminCreationMode);

    if (preset === "node-only" && nodeLinkMode === "auto" && deployMode === "remote") {
      if (!nodePanelUrl.trim() || !nodeApiToken.trim()) {
        addToast("error", "Для авто-привязки ноды укажите URL панели и API токен");
        return;
      }
      setLogs([
        { status: "step", message: "1. Подключение к API мастер-панели Remnawave..." },
        { status: "info", message: `Панель: ${nodePanelUrl.trim()}` },
      ]);
      setIsDeploying(true);
      setDeployFinished(false);

      try {
        let cfgProfUuid = "";
        let inbUuid = "";
        let inbPort = 443;
        if (nodeIntegrationMode === "custom") {
          if (!selectedProfileInbound) {
            addToast("error", "Выберите профиль конфигурации и входящий порт (Inbound) перед продолжением.");
            setIsDeploying(false);
            return;
          }
          const parts = selectedProfileInbound.split(":");
          cfgProfUuid = parts[0] || "";
          inbUuid = parts[1] || "";
          const foundProf = panelProfiles.find((p) => p.uuid === cfgProfUuid && p.inbound_uuid === inbUuid);
          if (foundProf && foundProf.port > 0) {
            inbPort = foundProf.port;
          }
        }

        const createRes = await CreateNodeInPanel(
          nodePanelUrl.trim(),
          nodeApiToken.trim(),
          new types.CreateNodeRequest({
            name: nodeName.trim() || `${nodeCountry} - Node`,
            country: nodeCountry,
            address: sshHost.trim(),
            port: nodePort,
            traffic_multiplier: 1.0,
            decoy_domain: deployDecoy ? cleanDecoyDomain : "",
            port_mode: "classic",
            torrent_blocker: torrentBlocker,
            block_spam_ports: blockSpamPorts,
            integration_mode: nodeIntegrationMode,
            config_profile_uuid: cfgProfUuid,
            inbound_uuid: inbUuid,
            inbound_port: inbPort,
            squad_uuid: selectedSquadUuid || "none",
            create_host: createSubscriptionHost,
            host_address: cleanHostAddress || (deployDecoy && cleanDecoyDomain ? cleanDecoyDomain : sshHost.trim()),
          })
        );
        if (!createRes.success) {
          throw new Error(`Ошибка регистрации в панели: ${createRes.error}`);
        }
        finalSecret = createRes.secret_key;
        setNodeSecret(finalSecret);

        const extraLogs: LogEntry[] = [];
        if (createRes.host_created) {
          extraLogs.push({ status: "success", message: "Создан хост подписки в панели Remnawave!" });
        }
        if (createRes.squad_updated) {
          extraLogs.push({ status: "success", message: "Входящий порт ноды успешно привязан к скваду пользователей!" });
        }

        setLogs((prev) => [
          ...prev,
          { status: "success", message: `Нода успешно зарегистрирована в панели Remnawave! UUID: ${createRes.node_uuid}` },
          ...extraLogs,
          { status: "info", message: `Получен секретный ключ (SECRET_KEY) от панели.` },
          { status: "step", message: "2. Передача конфигурации и запуск контейнеров на VPS по SSH..." },
        ]);

      } catch (err: any) {
        setIsDeploying(false);
        setLogs((prev) => [
          ...prev,
          { status: "error", message: `Сбой регистрации ноды в API: ${err.message || err}` },
        ]);
        addToast("error", `Сбой API панели: ${err.message || err}`);
        return;
      }
    }

    let webUrl = "";
    if (cleanDomain) {
      const gate = useGate && secretGate ? "/" + secretGate.trim().replace(/^\/+/, "") : "";
      webUrl = `https://${cleanDomain}${gate}`;
      setDeployedWebUrl(webUrl);
    }

    let calculatedPanelIp = customPanelIp.trim();
    const panelUrlSource = preset === "cascade-relay" ? relayPanelUrl.trim() : nodePanelUrl.trim();
    if (!calculatedPanelIp && panelUrlSource) {
      try {
        const u = new URL(panelUrlSource.startsWith("http") ? panelUrlSource : `https://${panelUrlSource}`);
        calculatedPanelIp = u.hostname;
      } catch {
        calculatedPanelIp = panelUrlSource.replace(/^https?:\/\//, "").split("/")[0].split(":")[0];
      }
    }

    let effectiveComponents = components;
    if (preset === "cascade-relay" && cascadeMode === "xray-bridge") {
      setLogs([{ status: "step", message: "Настройка Xray Split-Bridge в панели Remnawave (Bridge Inbound, Squad, Service User, RU-профиль)..." }]);
      setIsDeploying(true);
      setDeployFinished(false);
      try {
        const bridgeRes = await SetupSplitBridgeInPanel(
          relayPanelUrl.trim(),
          relayPanelToken.trim(),
          new types.SetupSplitBridgeRequest({
            exit_node_address: relayTargetHost.trim(),
            exit_profile_uuid: relayTargetProfileUUID,
            bridge_port: bridgePort || 9999,
            ru_name: relayLabel.trim() || `RU Split -> ${relayTargetLabel || relayTargetHost.trim()}`,
            ru_address: sshHost.trim(),
            ru_node_port: nodePort || 2222,
            ru_listen_port: relayListenPort || 443,
            ru_sni: relaySNI.trim() || "www.microsoft.com",
            split_ru: bridgeSplitRU,
            public_squad_uuid: "default",
            create_host: relayAutoCreateHost,
            host_address: relayPublicAddress.trim() || sshHost.trim(),
            host_remark: relayHostRemark.trim() || relayLabel.trim() || `RU Split -> ${relayTargetLabel || relayTargetHost.trim()}`,
          })
        );
        if (!bridgeRes.success || !bridgeRes.secret_key) {
          setIsDeploying(false);
          setLogs((prev) => [...prev, { status: "error", message: bridgeRes.error || "Не удалось настроить Split-Bridge в панели" }]);
          addToast("error", bridgeRes.error || "Ошибка настройки Split-Bridge в панели");
          return;
        }
        finalSecret = bridgeRes.secret_key;
        effectiveComponents = ["node"];
        setLogs((prev) => [
          ...prev,
          { status: "success", message: bridgeRes.message || "Split-Bridge успешно настроен в панели Remnawave!" },
          { status: "info", message: `Сервисный пользователь: ${bridgeRes.service_username} · Bridge Inbound: ${bridgeRes.bridge_inbound_tag}` },
        ]);
      } catch (err: any) {
        setIsDeploying(false);
        setLogs((prev) => [...prev, { status: "error", message: `Ошибка API Split-Bridge: ${err}` }]);
        addToast("error", `Ошибка API Split-Bridge: ${err}`);
        return;
      }
    }

    const plan = new types.DeploymentPlan({
      components: effectiveComponents,
      domain: cleanDomain,
      panel_domain: cleanDomain,
      subscription_domain: cleanSubDomain,
      node_port: nodePort,
      node_secret: finalSecret,
      proxy: proxy,
      subscription_mode: "bundled",
      secret_gate: useGate ? secretGate.trim().replace(/^\/+/, "") : "",
      use_camouflage: useCamouflage,
      ufw_setup: useUfw,
      ssh_host: sshHost.trim(),
      ssh_port: sshPort,
      ssh_user: sshUser.trim(),
      ssh_password: sshPass,
      ssh_key: sshKey.trim(),
      output_dir: outDir.trim(),
      deployment_mode: deployMode,
      use_cloudflare_dns: useCloudflareDns,
      cloudflare_api_token: cloudflareToken.trim(),
      panel_ip: calculatedPanelIp,
      hide_node_port: preset === "node-only" ? hideNodePort : false,
      stealth_drop: preset === "node-only" ? stealthDrop : false,
      deploy_decoy: preset === "node-only" ? deployDecoy : false,
      decoy_domain: preset === "node-only" && deployDecoy ? cleanDecoyDomain : "",
      port_mode: portMode,
      decoy_template: decoyTemplate,
      decoy_clone_url: decoyCloneUrl.trim(),
      torrent_blocker: torrentBlocker,
      block_spam_ports: blockSpamPorts,
      xray_core_type: xrayCoreType,
      enable_tinyauth: false,
      performance_optimization: optimizePerformance,
      admin_creation_mode: adminCreationMode,
      admin_username: adminCreationMode === "custom" ? adminUsername.trim() : "admin",
      admin_password: adminCreationMode === "custom" ? adminPassword.trim() : "",
      cascade_mode: preset === "cascade-relay" ? cascadeMode : "",
      relay_listen_port: preset === "cascade-relay" ? relayListenPort : 0,
      relay_target_host: preset === "cascade-relay" ? relayTargetHost.trim() : "",
      relay_target_port: preset === "cascade-relay" ? relayTargetPort : 0,
      relay_sni: preset === "cascade-relay" && cascadeMode === "haproxy" ? relaySNI.trim() : "",
      relay_proxy_protocol: preset === "cascade-relay" && cascadeMode === "haproxy" ? relayProxyProtocol : false,
    });



    if (deployMode === "generate") {
      setDeployedWebUrl("");
      setDeployedSubUrl("");
      setDeployedAdminUser("");
      setDeployedAdminPass("");
      setDeployedAdminMode("auto");
      try {
        const res = await GenerateConfig(plan);
        if (res.success) {
          setLogs([
            { status: "success", message: "Конфигурационные файлы успешно созданы!" },
            { status: "info", message: `Папка сохранения: ${res.out_dir}` },
            ...res.files.map((f: string) => ({ status: "stdout" as const, message: `  • ${f}` })),
            { status: "step", message: "Что делать дальше:" },
            { status: "info", message: "1. Скопируйте папку на ваш Linux VPS." },
            { status: "info", message: "2. Запустите в терминале: chmod +x deploy.sh && ./deploy.sh" },
          ]);
          setDeployFinished(true);
          setDeploySuccess(true);
          addToast("success", "Файлы конфигурации сгенерированы!");
        } else {
          setDeployFinished(false);
          setDeploySuccess(false);
          setLogs([{ status: "error", message: `Ошибка генерации: ${res.error}` }]);
          addToast("error", "Ошибка генерации файлов");
        }
      } catch (err: any) {
        setDeployFinished(false);
        setDeploySuccess(false);
        setLogs([{ status: "error", message: `Сбой: ${err}` }]);
        addToast("error", `Сбой генерации: ${err}`);
      } finally {
        setIsDeploying(false);
      }
    } else {
      if ((preset !== "node-only" || nodeLinkMode !== "auto") && !(preset === "cascade-relay" && cascadeMode === "xray-bridge")) {
        setLogs([]);
      }
      setIsDeploying(true);
      setDeployFinished(false);
      pendingRelayHostRef.current =
        preset === "cascade-relay" &&
        cascadeMode !== "xray-bridge" &&
        relayExitSource === "panel" &&
        relayAutoCreateHost &&
        relayPanelUrl.trim() &&
        relayPanelToken.trim() &&
        relayTargetProfileUUID &&
        relayTargetInboundUUID
          ? {
              panelUrl: relayPanelUrl.trim(),
              panelToken: relayPanelToken.trim(),
              profileUUID: relayTargetProfileUUID,
              inboundUUID: relayTargetInboundUUID,
              relayAddress: relayPublicAddress.trim() || sshHost.trim(),
              remark: relayHostRemark.trim() || relayLabel.trim() || `RU -> ${relayTargetLabel || relayTargetHost.trim()}`,
              sni: cascadeMode === "haproxy" ? relaySNI.trim() : "",
              listenPort: relayListenPort || 443,
            }
          : null;

      pendingDeployServerRef.current = new types.SavedServer({
        id: `srv-${Date.now()}`,
        label:
          preset === "cascade-relay"
            ? relayLabel.trim() || `${cascadeMode === "xray-bridge" ? "RU Split" : "RU Мост"} -> ${relayTargetLabel || relayTargetHost.trim()}`
            : preset === "node-only"
            ? nodeName.trim() || sshHost.trim()
            : cleanDomain || sshHost.trim(),
        host: sshHost.trim(),
        port: sshPort,
        username: sshUser.trim() || "root",
        password: sshPass,
        ssh_key: sshKey.trim(),
        web_url: preset === "node-only" || preset === "cascade-relay" ? "" : webUrl,
        role:
          preset === "cascade-relay"
            ? cascadeMode === "xray-bridge"
              ? "node"
              : "relay"
            : preset === "node-only"
            ? "node"
            : "master",
        parent_master_id:
          preset === "cascade-relay"
            ? relayExitSource === "panel" || cascadeMode === "xray-bridge"
              ? relaySelectedMasterId
              : ""
            : preset === "node-only"
            ? pendingParentMasterId
            : "",
        location_code: preset === "cascade-relay" ? "RU" : preset === "node-only" ? nodeCountry : "",
        decoy_domain: preset === "node-only" && deployDecoy ? cleanDecoyDomain : "",
        port_mode: preset === "node-only" || preset === "cascade-relay" ? "classic" : portMode,
        xray_core_type: preset === "all-in-one" || preset === "node-only" || (preset === "cascade-relay" && cascadeMode === "xray-bridge") ? xrayCoreType : "",
        api_token: preset === "node-only" ? nodeApiToken.trim() : "",
        node_secret: finalSecret,
        cascade_mode: preset === "cascade-relay" ? cascadeMode : "",
        relay_listen_port: preset === "cascade-relay" ? relayListenPort : 0,
        relay_target_host: preset === "cascade-relay" ? relayTargetHost.trim() : "",
        relay_target_port: preset === "cascade-relay" ? (cascadeMode === "xray-bridge" ? (bridgePort || 9999) : relayTargetPort) : 0,
        relay_target_label: preset === "cascade-relay" ? relayTargetLabel.trim() : "",
        relay_sni: preset === "cascade-relay" && (cascadeMode === "haproxy" || cascadeMode === "xray-bridge") ? relaySNI.trim() : "",
        relay_proxy_proto: preset === "cascade-relay" && cascadeMode === "haproxy" ? relayProxyProtocol : false,
        last_seen: new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString(),
      });

      try {
        await StartDeployment(plan);
      } catch (err: any) {
        pendingDeployServerRef.current = null;
        pendingRelayHostRef.current = null;
        setIsDeploying(false);
        setLogs((prev) => [...prev, { status: "error", message: `Не удалось начать установку: ${err}` }]);
        addToast("error", `Ошибка запуска: ${err}`);
      }
    }

  };



  // Inspect Server Containers & Metrics

  const handleInspectServer = async (srv: types.SavedServer, silentToast: boolean = false): Promise<boolean> => {

    setServerLoading((prev) => ({ ...prev, [srv.id]: true }));

    let isSuccess = false;

    try {
      if (!silentToast) {
        // Manual user trigger explicitly resets Circuit Breaker cooldown
        await ResetCircuitBreaker(srv.id).catch(() => {});
      }
      const res = await GetServerStatus(srv, (srv as any).password || "");

      setServerStatus((prev) => ({ ...prev, [srv.id]: res }));

      isSuccess = Boolean(res.success);

      if (!silentToast) {

        if (res.success) {

          addToast("info", `Статус ${srv.label || srv.host} обновлен (Онлайн)`);

        } else {

          addToast("error", `Сервер недоступен: ${res.error}`);

        }

      }

    } catch (e: any) {

      setServerStatus((prev) => ({

        ...prev,

        [srv.id]: new types.ServerStatusResult({

          success: false,

          error: e.toString(),

          containers: [],

        }),

      }));

      if (!silentToast) {

        addToast("error", `Сервер недоступен: ${e}`);

      }

    } finally {

      setServerLoading((prev) => ({ ...prev, [srv.id]: false }));

    }

    return isSuccess;

  };

  // Resilient sliding-window worker pool inspection of all saved servers (limit 4 concurrent SSH streams)
  const handleInspectAllServers = useCallback(async () => {
    if (savedServers.length === 0) return;

    const concurrency = 4;
    let onlineCount = 0;
    let offlineCount = 0;
    let currentIndex = 0;

    const numWorkers = Math.min(concurrency, savedServers.length);
    const workers = Array.from({ length: numWorkers }, async () => {
      while (currentIndex < savedServers.length) {
        const idx = currentIndex++;
        const srv = savedServers[idx];
        try {
          await ResetCircuitBreaker(srv.id).catch(() => {});
          const ok = await handleInspectServer(srv, true);
          if (ok) onlineCount++;
          else offlineCount++;
        } catch {
          offlineCount++;
        }
      }
    });

    await Promise.all(workers);

    if (offlineCount === 0) {
      addToast("success", `Опрос завершен: все серверы (${onlineCount}) в сети`);
    } else if (onlineCount === 0) {
      addToast("error", `Опрос завершен: все серверы (${offlineCount}) недоступны`);
    } else {
      addToast("info", `Опрос завершен: ${onlineCount} в сети, ${offlineCount} недоступно`);
    }
  }, [savedServers, handleInspectServer, addToast]);



  // View Container Logs in Modal

  const handleOpenLogsModal = async (srv: types.SavedServer, container: string) => {

    setInspectModal({ server: srv, container, logs: "Загрузка логов...", autoRefresh: false });

    try {

      const out = await GetContainerLogs(srv, container);

      setInspectModal({

        server: srv,

        container,

        logs: out || "Логи пусты.",

        autoRefresh: false,

      });

    } catch (e: any) {

      setInspectModal({

        server: srv,

        container,

        logs: `Ошибка загрузки логов: ${e}`,

        autoRefresh: false,

      });

    }

  };



  // Auto-refresh logs in modal
  useEffect(() => {
    if (!inspectModal || !inspectModal.autoRefresh) return;
    const activeServer = inspectModal.server;
    const activeContainer = inspectModal.container;
    let cancelled = false;

    const interval = setInterval(async () => {
      try {
        const out = await GetContainerLogs(activeServer, activeContainer);
        if (!cancelled) {
          setInspectModal((prev) =>
            prev && prev.server.id === activeServer.id && prev.container === activeContainer
              ? { ...prev, logs: out || "Логи пусты." }
              : prev
          );
        }
      } catch (e) {
        console.error(e);
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [inspectModal?.autoRefresh, inspectModal?.container, inspectModal?.server?.id]);
  // 1. Auto-Fix Subscription Token (Contextual Self-Healing)
  const handleAutoFixSub = async (srv: types.SavedServer) => {
    setActionLoading((prev) => ({ ...prev, [`fix-sub-${srv.id}`]: true }));
    addToast("info", "Авто-восстановление токена страницы подписок...");
    try {
      const res = await AutoFixSubscriptionToken(srv);
      if (res.success) {
        addToast("success", "Токен успешно обновлен! Страница подписок перезапущена.");
        await handleInspectServer(srv);
        if (inspectModal && inspectModal.server.id === srv.id) {
          const freshLogs = await GetContainerLogs(srv, "remnawave-subscription-page");
          setInspectModal((prev) => (prev ? { ...prev, logs: freshLogs || "Логи пусты." } : null));
        }
      } else {
        addToast("error", `Сбой восстановления токена: ${res.error}`);
      }
    } catch (e: any) {
      addToast("error", `Ошибка: ${e.message || e}`);
    } finally {
      setActionLoading((prev) => ({ ...prev, [`fix-sub-${srv.id}`]: false }));
    }
  };

  // 2. Reinstall Stack: Soft (Preserve DB) vs Clean (Wipe & Wizard)
  const handleReinstallSoft = async (srv: types.SavedServer) => {
    setReinstallModal(null);
    addToast("info", "Мягкая переустановка: обновление файлов и пересоздание контейнеров...");
    await handleUpdateStack(srv);
  };

  const handleReinstallClean = (srv: types.SavedServer) => {
    setReinstallModal(null);
    setConfirmModal({
      title: `Чистая переустановка: ${srv.label || srv.host}`,
      description: (
        <>
          Удалить текущий стек Remnawave с сервера <strong>{srv.host}</strong> и открыть мастер установки с нуля?
        </>
      ),
      details: "Все контейнеры, тома и база данных Remnawave на этом VPS будут безвозвратно удалены без сброса самой ОС.",
      confirmLabel: "Удалить стек и перейти в мастер",
      variant: "danger",
      onConfirm: async () => {
        setConfirmModal(null);
        const key = `reinstall-${srv.id}`;
        setActionLoading((prev) => ({ ...prev, [key]: true }));
        addToast("info", `Чистая переустановка: очистка стека на сервере ${srv.host}...`);
        try {
          const res = await UninstallStack(srv, true);
          if (res.success) {
            addToast("success", "Стек очищен! Заполняем реквизиты в мастере установки...");
            handlePrefillFromServer(srv);
            setStep(1);
            setActiveTab("wizard");
          } else {
            addToast("error", `Ошибка очистки стека: ${res.error}`);
          }
        } catch (e: any) {
          addToast("error", `Ошибка: ${e.message || e}`);
        } finally {
          setActionLoading((prev) => ({ ...prev, [key]: false }));
        }
      },
    });
  };

  // 3. Uninstall & Wipe Remnawave from VPS (Clean Server without reinstalling OS)
  const handleUninstallServer = async () => {
    if (!uninstallModal) return;
    const srv = uninstallModal.server;
    setUninstallModal((prev) => (prev ? { ...prev, loading: true } : null));
    addToast("info", `Удаление Remnawave и очистка VPS ${srv.host}...`);
    try {
      const res = await UninstallStack(srv, true);
      if (res.success) {
        addToast("success", "Стек Remnawave успешно удален с сервера. VPS очищен без сброса ОС.");
        await handleDeleteServer(srv.id);
        setUninstallModal(null);
      } else {
        addToast("error", `Сбой удаления стека: ${res.error}`);
        setUninstallModal((prev) => (prev ? { ...prev, loading: false } : null));
      }
    } catch (e: any) {
      addToast("error", `Ошибка: ${e.message || e}`);
      setUninstallModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };




  // Restart single container

  const handleRestartContainer = async (srv: types.SavedServer, container: string) => {

    const key = `restart-${srv.id}-${container}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await RestartContainer(srv, container);

      if (res.success) {

        addToast("success", `Контейнер ${container} успешно перезапущен!`);

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Restart all stack

  const handleRestartAll = async (srv: types.SavedServer) => {

    const key = `restart-all-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await RestartAllStack(srv);

      if (res.success) {

        addToast("success", "Все службы Remnawave успешно перезапущены!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // One-click Fix Database Sync

  const handleFixDBSync = async (srv: types.SavedServer) => {

    const key = `fix-db-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await FixDatabaseSync(srv);

      if (res.success) {

        addToast("success", "Пароль базы данных PostgreSQL синхронизирован!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Attach Node Secret Key & Start Node

  const handleAttachNode = async () => {

    if (!nodeModal || !nodeModal.secretKey.trim()) {

      addToast("error", "Введите SECRET_KEY для ноды");

      return;

    }

    setNodeModal((prev) => (prev ? { ...prev, loading: true } : null));

    try {

      const res = await AttachNodeSecret(nodeModal.server, nodeModal.secretKey);

      if (res.success) {

        addToast("success", "Нода успешно настроена и запущена!");

        const currentServer = nodeModal.server;

        setNodeModal(null);

        handleInspectServer(currentServer);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

        setNodeModal((prev) => (prev ? { ...prev, loading: false } : null));

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

      setNodeModal((prev) => (prev ? { ...prev, loading: false } : null));

    }

  };



  // Open Anti-Probing Security Audit Modal
  const handleOpenAudit = async (srv: types.SavedServer, customIp?: string) => {
    let panelIp = customIp || "";
    if (!panelIp && srv.parent_master_id) {
      const master = savedServers.find((s) => s.id === srv.parent_master_id);
      if (master && master.host) {
        panelIp = master.host;
      }
    }

    setAuditModal({ server: srv, loading: true, applying: false, audit: null });
    try {
      const res = await AuditNodeSecurity(srv, panelIp);
      setAuditModal({ server: srv, loading: false, applying: false, audit: res });
      addToast("info", `Аудит безопасности ${srv.label || srv.host}: ${res.overall_score}%`);
    } catch (err: any) {
      setAuditModal((prev) => ({
        ...prev,
        loading: false,
        audit: new types.NodeSecurityAudit({
          node_port_protected: false,
          panel_whitelisted: false,
          docker_user_active: false,
          stealth_drop_active: false,
          decoy_active: false,
          bbr_active: false,
          container_running: false,
          port_443_listening: false,
          xray_core_type: "",
          overall_score: 0,
          summary: `Ошибка выполнения проверки: ${err.message || err}`,
          checks: [],
        }),
      }));
      addToast("error", `Ошибка аудита: ${err}`);
    }
  };

  // Apply Anti-Probing Maximum Protection (remna-mask)
  const handleApplyProtection = async (
    panelIp: string,
    hidePort: boolean,
    stealth: boolean,
    enableBBR: boolean
  ) => {
    if (!auditModal.server) return;
    const srv = auditModal.server;
    setAuditModal((prev) => ({ ...prev, applying: true }));

    try {
      if (hidePort || stealth || enableBBR) {
        const fwRes = await ApplyAntiProbingFirewall(
          srv,
          panelIp,
          [80, 443],
          hidePort,
          stealth,
          enableBBR
        );
        if (!fwRes.success) {
          throw new Error(fwRes.error || "Ошибка настройки файрвола");
        }
        addToast("success", "Правила защиты и сетевой экран успешно применены!");
      } else {
        addToast("info", "Ни одно правило защиты не было выбрано для применения.");
      }

      const auditRes = await AuditNodeSecurity(srv, panelIp);
      setAuditModal({ server: srv, loading: false, applying: false, audit: auditRes });
    } catch (err: any) {
      setAuditModal((prev) => ({ ...prev, applying: false }));
      addToast("error", `Сбой применения защиты: ${err.message || err}`);
    }
  };



  // Optimize Network with Google BBR

  const handleOptimizeBBR = async (srv: types.SavedServer) => {

    const key = `bbr-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await OptimizeNetworkBBR(srv);

      if (res.success) {

        addToast("success", "Ускорение сети Google BBR успешно активировано!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Configure Docker Mirrors

  const handleConfigureMirrors = async (srv: types.SavedServer) => {

    const key = `mirrors-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await ConfigureDockerMirrors(srv);

      if (res.success) {

        addToast("success", "Сеть и зеркала Docker успешно настроены!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Create Backup

  const handleCreateBackup = async (srv: types.SavedServer) => {

    const key = `backup-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await CreateBackup(srv);

      if (res.success) {

        addToast("success", "Резервная копия успешно создана!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Prune Docker System Cache

  const handlePruneDocker = async (srv: types.SavedServer) => {

    const key = `prune-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await PruneDockerSystem(srv);

      if (res.success) {

        addToast("success", "Неиспользуемые образы и кэш Docker очищены!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Reset Superadmin
  const handleResetSuperadmin = (srv: types.SavedServer) => {
    setConfirmModal({
      title: "Сброс супер-администратора",
      description: (
        <>
          Вы уверены, что хотите сбросить супер-администратора на сервере{" "}
          <strong>{srv.label || srv.host}</strong>?
        </>
      ),
      details: "После сброса при следующем открытии панели Remnawave предложит пройти первичную регистрацию нового администратора.",
      confirmLabel: "Сбросить админа",
      variant: "danger",
      onConfirm: async () => {
        setConfirmModal(null);
        const key = `reset-admin-${srv.id}`;
        setActionLoading((prev) => ({ ...prev, [key]: true }));
        try {
          const res = await ResetSuperadmin(srv);
          if (res.success) {
            addToast("success", "Супер-администратор Remnawave успешно сброшен!");
            handleInspectServer(srv);
          } else {
            addToast("error", `Ошибка: ${res.error}`);
          }
        } catch (e: any) {
          addToast("error", `Сбой: ${e}`);
        } finally {
          setActionLoading((prev) => ({ ...prev, [key]: false }));
        }
      },
    });
  };



  // Renew SSL Certificates

  const handleRenewSSL = async (srv: types.SavedServer) => {

    const key = `ssl-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await RenewSSL(srv);

      if (res.success) {

        addToast("success", "SSL-сертификаты Let's Encrypt успешно обновлены!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Toggle Torrent Blocker & Egress Filter (Anti-Abuse)

  const handleToggleAntiAbuse = async (srv: types.SavedServer, currentActive: boolean) => {

    const key = `anti-abuse-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await ToggleAntiAbuse(srv, !currentActive);

      if (res.success) {

        addToast("success", "Статус защиты от торрентов и сканирования обновлен!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {
      setActionLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  // Toggle Performance Optimization (Unix Sockets & 512MB RAM)
  const handleTogglePerformance = async (srv: types.SavedServer, currentOptimized: boolean) => {
    const key = `perf-toggle-${srv.id}`;
    setActionLoading((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await ToggleStackPerformance(srv, !currentOptimized);
      if (res.success) {
        addToast("success", res.output || "Режим производительности успешно изменен!");
        handleInspectServer(srv);
      } else {
        addToast("error", `Ошибка: ${res.error}`);
      }
    } catch (e: any) {
      addToast("error", `Сбой: ${e}`);
    } finally {
      setActionLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  // Cloudflare WARP Outbound Setup

  const renderDnsStatusBar = (
    status: types.DNSResult,
    options: {
      confirmedTitle: string;
      foundPrefix: string;
      vpsMatchSuffix: string;
      missingMessage: string;
      style: React.CSSProperties;
    }
  ) => {
    const isSpoofed = Boolean(status.spoofed);
    const isHealthy = status.resolved && !isSpoofed;
    return (
      <InfoBar
        severity={isHealthy ? "success" : "warning"}
        title={
          isSpoofed
            ? "Расхождение DNS (возможна подмена)"
            : status.resolved
              ? options.confirmedTitle
              : "Внимание по DNS"
        }
        message={
          isSpoofed ? (
            status.message ||
            `Системный DNS вернул ${status.ip}, но DoH указывает на ${status.doh_ip}.`
          ) : status.resolved ? (
            <>
              {options.foundPrefix} <strong>{status.ip}</strong>{" "}
              {sshHost && status.ip === sshHost ? options.vpsMatchSuffix : ""}
            </>
          ) : status.ip ? (
            `Домен указывает на ${status.ip}.`
          ) : (
            status.message || options.missingMessage
          )
        }
        style={options.style}
      />
    );
  };

  const handleInstallWARP = async (srv: types.SavedServer) => {

    const key = `warp-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await InstallCloudflareWARP(srv);

      if (res.success) {

        const outText = res.output || "";
        addToast(
          "success",
          outText.includes("Native WARP")
            ? "Native WARP (wgcf + kill-switch mark 51888) активирован!"
            : "Cloudflare WARP подключен (SOCKS5 127.0.0.1:40000)!"
        );

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка WARP: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Reality SelfSteal on port 443 with Fallback 8443

  const handleConfigureSelfSteal = async (srv: types.SavedServer) => {

    const key = `selfsteal-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await ConfigureRealitySelfSteal(srv, "127.0.0.1:8443");

      if (res.success) {

        const outText = res.output || "";
        if (outText.includes("изменен вручную")) {
          addToast(
            "warning",
            "Обнаружены ручные правки Caddyfile — новый шаблон сохранен рядом в Caddyfile.new."
          );
        } else {
          addToast("success", "Caddy SelfSteal (127.0.0.1:8443) развёрнут и проверен!");
        }

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка SelfSteal: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Download Backup to Local PC

  const handleDownloadBackup = async (srv: types.SavedServer, fileName: string) => {

    const key = `dl-${srv.id}-${fileName}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await DownloadBackup(srv, fileName);

      if (res.success) {

        addToast("success", "Резервная копия успешно сохранена на компьютер!");

      } else {

        if (!res.error?.includes("отменено")) {

          addToast("error", `Ошибка загрузки: ${res.error}`);

        }

      }

    } catch (e: any) {

      addToast("error", `Сбой загрузки: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Restore Backup
  const handleRestoreBackup = async (
    srv: types.SavedServer,
    fileName: string,
    scope: string = "all",
    createSafetyBackup: boolean = true
  ) => {
    const key = `restore-${srv.id}`;
    setActionLoading((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await RestoreBackup(srv, fileName, scope, createSafetyBackup);
      if (res && res.success) {
        if (res.safety_backup_file) {
          addToast("success", `Сервер успешно восстановлен! Создан страховочный снимок: ${res.safety_backup_file}`);
        } else {
          addToast("success", "Сервер успешно восстановлен из резервной копии!");
        }
        setRestoreModal(null);
        handleInspectServer(srv);
      } else {
        addToast("error", `Ошибка восстановления: ${res?.error || "Неизвестная ошибка"}`);
      }
    } catch (e: any) {
      addToast("error", `Сбой восстановления: ${e}`);
    } finally {
      setActionLoading((prev) => ({ ...prev, [key]: false }));
    }
  };



  // Update Stack Images

  const handleUpdateStack = async (srv: types.SavedServer) => {

    const key = `update-stack-${srv.id}`;

    setActionLoading((prev) => ({ ...prev, [key]: true }));

    try {

      const res = await UpdateStackImages(srv);

      if (res.success) {

        addToast("success", "Службы Remnawave успешно обновлены до новейших версий!");

        handleInspectServer(srv);

      } else {

        addToast("error", `Ошибка обновления: ${res.error}`);

      }

    } catch (e: any) {

      addToast("error", `Сбой обновления: ${e}`);

    } finally {

      setActionLoading((prev) => ({ ...prev, [key]: false }));

    }

  };



  // Start Edit Server

  const handleStartEditServer = (srv: types.SavedServer) => {
    const currentRole = (srv.role === "node" || srv.role === "master")
      ? (srv.role as "master" | "node")
      : (srv.web_url || (srv.label && !isIpAddress(srv.label) && srv.label.toLowerCase().includes("panel")))
      ? "master"
      : "node";

    setEditServerModal({
      server: srv,
      name: srv.label || "",
      host: srv.host || "",
      port: srv.port || 22,
      user: srv.username || "root",
      authMethod: srv.ssh_key ? "key" : "password",
      password: srv.password || "",
      privateKey: srv.ssh_key || "",
      role: currentRole,
      parentMasterId: (srv as any).parent_master_id || "",
      locationCode: (srv as any).location_code || "",
      decoyDomain: (srv as any).decoy_domain || "",
      isExternalMaster: Boolean((srv as any).is_external_master),
      webUrl: srv.web_url || "",
    });
  };



  // Save Edited Server

  const handleSaveEditedServer = async () => {

    if (!editServerModal) return;

    const { server, name, host, port, user, authMethod, password, privateKey } = editServerModal;

    if (!host || !host.trim()) {

      addToast("error", "Укажите IP-адрес или хост сервера");

      return;

    }

    if (authMethod === "password" && !password?.trim()) {

      addToast("error", "Укажите пароль root для подключения по SSH");

      return;

    }

    if (authMethod === "key" && !privateKey?.trim()) {

      addToast("error", "Укажите путь к приватному SSH-ключу");

      return;

    }

    const isNewServer = !server.host || server.last_seen === "Только что добавлен";
    let calculatedWebUrl = "";
    if (editServerModal.role === "master") {
      const rawWebUrl = (editServerModal.webUrl ?? "").trim();
      if (rawWebUrl) {
        calculatedWebUrl = rawWebUrl.startsWith("http://") || rawWebUrl.startsWith("https://")
          ? rawWebUrl
          : `https://${rawWebUrl}`;
      } else if (isNewServer) {
        if (name && name.includes(".")) {
          calculatedWebUrl = name.startsWith("http") ? name : `https://${name}`;
        } else if (host && !host.includes(":")) {
          calculatedWebUrl = `https://${host}`;
        }
      }
    }

    const updated = new types.SavedServer({
      ...server,
      id: server.id,
      label: name || host.trim(),
      host: host.trim(),
      port: Number(port) || 22,
      username: user || "root",
      password: authMethod === "password" ? password : "",
      ssh_key: authMethod === "key" ? privateKey : "",
      web_url: server.role === "relay" ? "" : calculatedWebUrl,
      role: server.role === "relay" ? "relay" : (editServerModal.role || (calculatedWebUrl ? "master" : "node")),
      parent_master_id: server.role === "relay" ? ((server as any).parent_master_id || "") : editServerModal.role === "node" ? (editServerModal.parentMasterId || "") : "",
      location_code: server.role === "relay" ? ((server as any).location_code || "RU") : editServerModal.role === "node" ? (editServerModal.locationCode || "") : "",
      decoy_domain: server.role === "relay" ? "" : editServerModal.role === "node" ? (editServerModal.decoyDomain || "") : "",
      is_external_master: server.role === "relay" ? false : editServerModal.role === "master" ? Boolean(editServerModal.isExternalMaster) : false,
      last_seen: server.last_seen || "Только что добавлен",
      admin_user: server.admin_user || "",
      admin_password: server.admin_password || "",
      sub_url: server.sub_url || "",
      port_mode: server.port_mode || "",
      xray_core_type: server.xray_core_type || "",
      api_token: server.api_token || "",
      node_secret: server.node_secret || "",
    });



    try {

      const ok = await SaveServer(updated);

      if (ok) {

        addToast("success", "Параметры сервера успешно сохранены!");

        setEditServerModal(null);

        const list = await GetServers();

        setSavedServers(list || []);

        handleInspectServer(updated);

      } else {

        addToast("error", "Не удалось сохранить сервер");

      }

    } catch (e: any) {

      addToast("error", `Ошибка: ${e}`);

    }

  };



  // Open web panel in browser

  const handleOpenBrowser = (url: string) => {

    if (!url) return;

    OpenBrowserURL(url);

    addToast("info", "Открываем панель управления в браузере...");

  };



  // Delete Server
  const handleDeleteServer = async (id: string) => {
    try {
      const ok = await DeleteServer(id);
      if (!ok) {
        addToast("error", "Не удалось удалить сервер из каталога");
        return;
      }
      await loadServers(false);
      addToast("info", "Сервер удален из каталога");
    } catch (e: any) {
      addToast("error", `Ошибка удаления сервера: ${e?.message || e}`);
    }
  };

  // Interactive Delete Server with Fluent confirmation
  const handleRequestDeleteServer = (id: string) => {
    const srv = savedServers.find((s) => s.id === id);
    const label = srv?.label || srv?.host || id;
    setConfirmModal({
      title: "Удалить сервер из каталога?",
      description: (
        <>
          Сервер <strong>{label}</strong> будет удален из локального каталога программы.
        </>
      ),
      details: "Сам сервер (VPS), Docker-контейнеры и база данных на удаленном хосте останутся нетронутыми.",
      confirmLabel: "Удалить из каталога",
      variant: "danger",
      onConfirm: async () => {
        setConfirmModal(null);
        await handleDeleteServer(id);
      },
    });
  };



  // Copy text to Clipboard (Stage 5: Micro-Interactions without toast spam)
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (text: string, label: string, key?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (key) {
        setCopiedKey(key);
        setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1500);
      } else {
        addToast("success", `${label} скопировано в буфер!`);
      }
    } catch {
      addToast("error", `Не удалось скопировать ${label.toLowerCase()} в буфер обмена`);
    }
  };



  // Copy Deploy Logs

  const handleCopyLogs = () => {

    const text = logs.map((l) => l.message).join("\n");

    handleCopy(text, "Журнал установки");

    setCopiedLogs(true);

    setTimeout(() => setCopiedLogs(false), 2000);

  };

  const handleTestRelayHop = async (srv: types.SavedServer) => {
    const key = `relay-hop-${srv.id}`;
    const tHost = (srv as any).relay_target_host || "";
    const tPort = (srv as any).relay_target_port || 443;
    if (!tHost) {
      addToast("error", "У этого моста не указан адрес Exit-ноды");
      return;
    }
    setActionLoading((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await TestRelayHop(srv, tHost, tPort);
      if (res.success) {
        addToast("success", res.message || `Exit ${tHost}:${tPort} доступен (${res.latency_ms} мс)`);
      } else {
        addToast("error", res.error || `Нет доступа до ${tHost}:${tPort}`);
      }
    } catch (err: any) {
      addToast("error", `Ошибка проверки Exit: ${err}`);
    } finally {
      setActionLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleOpenEditRelay = (srv: types.SavedServer) => {
    setEditRelayModal(srv);
  };

  // Referentially stable handler bundle so React.memo on ServerCard prevents full-list re-renders
  const serverCardActionsRef = useRef<any>(null);
  serverCardActionsRef.current = {
    toggleServerCollapse,
    setActiveServerMenu,
    setServerSubTab,
    handleCopy,
    handleOpenBrowser,
    handleOpenAudit,
    handleInspectServer,
    handleAddNodeToPanel,
    handleRestartAll,
    handleUpdateStack,
    handleOptimizeBBR,
    handleTogglePerformance,
    setNodeModal,
    handleOpenLogsModal,
    handleRestartContainer,
    handleOpenIPCheckModal,
    handleOpenVPNProbeModal,
    handleCleanServerDisk,
    handleStartEditServer,
    setReinstallModal,
    setUninstallModal,
    handleDeleteServer: handleRequestDeleteServer,
    handleCreateBackup,
    handleDownloadBackup,
    setRestoreModal,
    handleFixDBSync,
    handleInstallWARP,
    handleResetSuperadmin,
    handleToggleAntiAbuse,
    handleTestRelayHop,
    handleOpenEditRelay,
  };

  const stableServerCardActions = useMemo(
    () => ({
      toggleServerCollapse: (id: string) => serverCardActionsRef.current.toggleServerCollapse(id),
      setActiveServerMenu: (id: string | null) => serverCardActionsRef.current.setActiveServerMenu(id),
      setServerSubTab: ((val: any) => serverCardActionsRef.current.setServerSubTab(val)) as React.Dispatch<React.SetStateAction<any>>,
      handleCopy: (text: string, label: string, key?: string) => serverCardActionsRef.current.handleCopy(text, label, key),
      handleOpenBrowser: (url: string) => serverCardActionsRef.current.handleOpenBrowser(url),
      handleOpenAudit: (srv: types.SavedServer) => serverCardActionsRef.current.handleOpenAudit(srv),
      handleInspectServer: (srv: types.SavedServer) => serverCardActionsRef.current.handleInspectServer(srv),
      handleAddNodeToPanel: (srv: types.SavedServer) => serverCardActionsRef.current.handleAddNodeToPanel(srv),
      handleRestartAll: (srv: types.SavedServer) => serverCardActionsRef.current.handleRestartAll(srv),
      handleUpdateStack: (srv: types.SavedServer) => serverCardActionsRef.current.handleUpdateStack(srv),
      handleOptimizeBBR: (srv: types.SavedServer) => serverCardActionsRef.current.handleOptimizeBBR(srv),
      handleTogglePerformance: (srv: types.SavedServer, currentOpt: boolean) => serverCardActionsRef.current.handleTogglePerformance(srv, currentOpt),
      setNodeModal: (modal: any) => serverCardActionsRef.current.setNodeModal(modal),
      handleOpenLogsModal: (srv: types.SavedServer, container: string) => serverCardActionsRef.current.handleOpenLogsModal(srv, container),
      handleRestartContainer: (srv: types.SavedServer, container: string) => serverCardActionsRef.current.handleRestartContainer(srv, container),
      handleOpenIPCheckModal: (srv: types.SavedServer) => serverCardActionsRef.current.handleOpenIPCheckModal(srv),
      handleOpenVPNProbeModal: (srv: types.SavedServer) => serverCardActionsRef.current.handleOpenVPNProbeModal(srv),
      handleCleanServerDisk: (srv: types.SavedServer) => serverCardActionsRef.current.handleCleanServerDisk(srv),
      handleStartEditServer: (srv: types.SavedServer) => serverCardActionsRef.current.handleStartEditServer(srv),
      setReinstallModal: (modal: any) => serverCardActionsRef.current.setReinstallModal(modal),
      setUninstallModal: (modal: any) => serverCardActionsRef.current.setUninstallModal(modal),
      handleDeleteServer: (id: string) => serverCardActionsRef.current.handleDeleteServer(id),
      handleCreateBackup: (srv: types.SavedServer) => serverCardActionsRef.current.handleCreateBackup(srv),
      handleDownloadBackup: (srv: types.SavedServer, fileName: string) => serverCardActionsRef.current.handleDownloadBackup(srv, fileName),
      setRestoreModal: (modal: any) => serverCardActionsRef.current.setRestoreModal(modal),
      handleFixDBSync: (srv: types.SavedServer) => serverCardActionsRef.current.handleFixDBSync(srv),
      handleInstallWARP: (srv: types.SavedServer) => serverCardActionsRef.current.handleInstallWARP(srv),
      handleResetSuperadmin: (srv: types.SavedServer) => serverCardActionsRef.current.handleResetSuperadmin(srv),
      handleToggleAntiAbuse: (srv: types.SavedServer, current: boolean) => serverCardActionsRef.current.handleToggleAntiAbuse(srv, current),
      handleTestRelayHop: (srv: types.SavedServer) => serverCardActionsRef.current.handleTestRelayHop(srv),
      handleOpenEditRelay: (srv: types.SavedServer) => serverCardActionsRef.current.handleOpenEditRelay(srv),
    }),
    []
  );



  return (
    <TooltipsProvider enabled={tooltipsEnabled}>
    <div className="app-container">

      {/* Toast Notification Container */}

      <div className="win-toast-container">

        {toasts.map((t) => (

          <div
            key={t.id}
            className={`win-toast ${t.type} ${t.isExiting ? "win-toast-exit" : ""}`}
            onClick={() => dismissToast(t.id)}
            title="Нажмите, чтобы скрыть"
          >

            {t.type === "success" && <CheckCircle2 size={16} color="var(--win-status-success)" />}

            {t.type === "error" && <AlertTriangle size={16} color="var(--win-status-danger)" />}

            {t.type === "info" && <Info size={16} color="var(--win-accent)" />}

            {t.type === "warning" && <AlertCircle size={16} color="var(--win-status-warning)" />}

            <span className="win-toast-message">{t.message}</span>

          </div>

        ))}

      </div>



      {/* ====================================================================

          WinUI 3 Navigation View (Sidebar)

          ==================================================================== */}

      <aside className={`win-sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>

        <div className="brand-header">

          <WinTooltip content={sidebarCollapsed ? "Развернуть панель" : "Свернуть панель"} shortcut="Ctrl+B" placement="right">
            <button
              type="button"
              className="sidebar-toggle-btn"
              onClick={toggleSidebar}
            >
              <Menu size={16} />
            </button>
          </WinTooltip>

          {!sidebarCollapsed && (

            <>

              <div className="brand-icon">

                <Shield size={16} />

              </div>

              <div className="brand-title-wrap">

                <div className="brand-title">Remnawave</div>

                <div className="brand-subtitle">Manager v{appVersion}</div>

              </div>

            </>

          )}

        </div>



        <div className="nav-section-title">Разделы</div>

        <nav className="nav-list">
          <WinTooltip content="Мастер установки" placement="right" disabled={!sidebarCollapsed}>
            <div
              className={`nav-item ${activeTab === "wizard" ? "active" : ""}`}
              onClick={() => setActiveTab("wizard")}
            >
              <span className="nav-item-icon"><Layers size={16} /></span>
              <span>Мастер установки</span>
            </div>
          </WinTooltip>

          <WinTooltip content={`Мои серверы ${savedServers.length > 0 ? `(${savedServers.length})` : ""}`} placement="right" disabled={!sidebarCollapsed}>
            <div
              className={`nav-item ${activeTab === "servers" ? "active" : ""}`}
              onClick={() => setActiveTab("servers")}
            >
              <span className="nav-item-icon"><Server size={16} /></span>
              <span>Мои серверы</span>
              {savedServers.length > 0 && <span className="nav-badge">{savedServers.length}</span>}
            </div>
          </WinTooltip>

          <WinTooltip content="Настройки" placement="right" disabled={!sidebarCollapsed}>
            <div
              className={`nav-item ${activeTab === "settings" ? "active" : ""}`}
              onClick={() => setActiveTab("settings")}
            >
              <span className="nav-item-icon"><Settings size={16} /></span>
              <span>Настройки</span>
            </div>
          </WinTooltip>

          <WinTooltip content="О программе" placement="right" disabled={!sidebarCollapsed}>
            <div
              className={`nav-item ${activeTab === "about" ? "active" : ""}`}
              onClick={() => setActiveTab("about")}
            >
              <span className="nav-item-icon"><Info size={16} /></span>
              <span>О программе</span>
              {updateInfo?.has_update && <span className="nav-update-dot" title={`Доступна версия ${updateInfo.latest_version}`} />}
            </div>
          </WinTooltip>
        </nav>

        <div className="sidebar-footer">
          <WinTooltip content="Безопасность локальных секретов" placement="right" disabled={!sidebarCollapsed}>
            <div
              className="nav-item"
              onClick={() => setVaultSettingsOpen(true)}
            >
              <span className="nav-item-icon">
                {vaultStatus?.enabled ? (
                  vaultStatus.unlocked ? (
                    <KeyRound size={15} style={{ color: "var(--win-accent-primary)" }} />
                  ) : (
                    <Lock size={15} style={{ color: "#ef4444" }} />
                  )
                ) : (
                  <ShieldCheck size={15} style={{ color: "#10b981" }} />
                )}
              </span>
              <span>Безопасность</span>
            </div>
          </WinTooltip>

          <WinTooltip content="Официальная документация Remnawave" placement="right" disabled={!sidebarCollapsed}>
            <div
              className="nav-item"
              onClick={() => OpenBrowserURL("https://docs.rw/overview/quick-start/")}
            >
              <span className="nav-item-icon"><ExternalLink size={15} /></span>
              <span>Документация Remna</span>
            </div>
          </WinTooltip>
        </div>

      </aside>



      {/* ====================================================================

          Main Content Canvas

          ==================================================================== */}

      <main className="win-main-content">

        {/* WinUI 3 CommandBar / Top Bar */}

        <header className="win-commandbar">

          <div className="win-commandbar-left">

            <span className="win-breadcrumb-root">Remnawave</span>

            <ChevronRight size={13} className="win-breadcrumb-sep" />

            <span className="win-breadcrumb-current">

              {activeTab === "wizard" && "Мастер развертывания"}

              {activeTab === "servers" && "Мои серверы"}

              {activeTab === "settings" && "Настройки"}

              {activeTab === "about" && "О программе"}

            </span>

          </div>



          <div className="win-commandbar-right">

            {/* Vault Lock / Security Status */}
            {vaultStatus?.enabled ? (
              vaultStatus?.unlocked ? (
                <>
                  <WinTooltip content="Заблокировать хранилище паролей" shortcut="Ctrl+L">
                    <button
                      type="button"
                      className="win-commandbar-btn"
                      onClick={handleLockVaultAction}
                    >
                      <Lock size={14} style={{ color: "var(--win-accent-primary)" }} />
                      <span>Заблокировать</span>
                    </button>
                  </WinTooltip>
                  <WinTooltip content="Настройки мастер-пароля и безопасности">
                    <button
                      type="button"
                      className="win-commandbar-btn"
                      onClick={() => setVaultSettingsOpen(true)}
                    >
                      <KeyRound size={14} />
                    </button>
                  </WinTooltip>
                </>
              ) : (
                <WinTooltip content="Хранилище заблокировано. Нажмите для ввода мастер-пароля">
                  <button
                    type="button"
                    className="win-commandbar-btn"
                    style={{ background: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.25)" }}
                    onClick={() => setVaultUnlockOpen(true)}
                  >
                    <Lock size={14} style={{ color: "#ef4444" }} />
                    <span style={{ color: "#ef4444", fontWeight: 600 }}>Заблокировано</span>
                  </button>
                </WinTooltip>
              )
            ) : (
              <WinTooltip content={`Безопасность: данные защищены (${osProtectionLabel}). Нажмите для настройки`}>
                <button
                  type="button"
                  className="win-commandbar-btn"
                  onClick={() => setVaultSettingsOpen(true)}
                >
                  <ShieldCheck size={14} style={{ color: "#10b981" }} />
                  <span>Безопасность</span>
                </button>
              </WinTooltip>
            )}

            <div className="win-commandbar-divider" />

            <WinTooltip content={theme === "dark" ? "Переключить на светлую тему" : "Переключить на тёмную тему"}>
              <button
                type="button"
                className="win-commandbar-btn"
                onClick={toggleTheme}
              >
                {theme === "dark" ? <Sun size={15} style={{ color: "#fbbf24" }} /> : <Moon size={15} style={{ color: "#818cf8" }} />}
                <span>{theme === "dark" ? "Светлая тема" : "Тёмная тема"}</span>
              </button>
            </WinTooltip>

            <div className="win-commandbar-divider" />

            <WinTooltip content="Официальная документация Remnawave">
              <button
                type="button"
                className="win-commandbar-btn"
                onClick={() => OpenBrowserURL("https://docs.rw/overview/quick-start/")}
              >
                <ExternalLink size={13} />
                <span>Документация</span>
              </button>
            </WinTooltip>

          </div>

        </header>



        <div className="win-content-scroll">

          <div className={`content-container ${activeTab === "servers" ? "servers-wide" : ""}`}>

            {/* ================================================================

                TAB: WIZARD

                ================================================================ */}

            {activeTab === "wizard" && (

              <div key="tab-wizard" className="tab-enter">

                {/* Page Title Header */}

                <div className="page-header">

                  <h1 className="page-title">Мастер развертывания</h1>

                  <p className="page-desc">

                    Пошаговая настройка стека Remnawave с автоматической проверкой доменов и развертыванием на Linux VPS.

                  </p>

                </div>

                                {/* Windows 11 Stepper Bar */}

                <div className="stepper-bar">
                  <div
                    className={`step-tab ${step === 1 ? "active" : ""} ${step > 1 ? "completed" : ""}`}
                    onClick={() => changeStep(1)}
                  >
                    <span className="step-number">{step > 1 ? <Check size={12} /> : "1"}</span>
                    <span>Роль сервера</span>
                  </div>

                  <div
                    className={`step-tab ${step === 2 ? "active" : ""} ${step > 2 ? "completed" : ""}`}
                    onClick={() => changeStep(2)}
                  >
                    <span className="step-number">{step > 2 ? <Check size={12} /> : "2"}</span>
                    <span>{preset === "cascade-relay" ? "Настройка каскада" : preset === "node-only" ? "Параметры ноды" : "Домен и защита"}</span>
                  </div>

                  <div
                    className={`step-tab ${step === 3 ? "active" : ""}`}
                    onClick={() => changeStep(3)}
                  >
                    <span className="step-number">3</span>
                    <span>Развертывание</span>
                  </div>
                </div>

                {/* STEP 1: COMPONENT SELECTION & PRESETS */}
                {step === 1 && (
                  <div key="step-1" className={`step-enter ${stepDirection === "forward" ? "step-forward" : "step-backward"}`}>

                    {/* Presets Grid */}

                    {/* Server Role Selection */}

                    <div className="settings-group">

                      <div className="settings-group-title">Роль устанавливаемого сервера</div>

                      <div className="presets-grid">

                        {/* Preset 1: All in one */}

                        <div

                          className={`preset-tile ${preset === "all-in-one" ? "selected" : ""}`}

                          onClick={() => handleSelectPreset("all-in-one")}

                        >

                          <div className="preset-tile-header">
                            <div className="preset-tile-icon">
                              <Layers size={18} />
                            </div>

                            <div className="preset-radio-indicator">

                              {preset === "all-in-one" && <div className="preset-radio-dot" />}

                            </div>

                          </div>

                          <div className="preset-tile-title">Все в одном (Панель + Нода)</div>

                          <div className="preset-tile-desc">

                            Полная инфраструктура на одном VPS: веб-панель администратора, страница подписок, база данных, HTTPS-прокси и Xray Reality нода.

                          </div>

                          <div className="preset-badges">

                            <span className="preset-badge">Panel :3000</span>

                            <span className="preset-badge">Sub :3010</span>

                            <span className="preset-badge">Postgres 17</span>

                            <span className="preset-badge">Valkey</span>

                            <span className="preset-badge">HTTPS Прокси</span>

                            <span className="preset-badge">Xray Нода</span>

                          </div>

                        </div>



                        {/* Preset 2: Panel only */}

                        <div

                          className={`preset-tile ${preset === "panel-only" ? "selected" : ""}`}

                          onClick={() => handleSelectPreset("panel-only")}

                        >

                          <div className="preset-tile-header">
                            <div className="preset-tile-icon">
                              <LayoutDashboard size={18} />
                            </div>

                            <div className="preset-radio-indicator">

                              {preset === "panel-only" && <div className="preset-radio-dot" />}

                            </div>

                          </div>

                          <div className="preset-tile-title">Панель управления (Master)</div>

                          <div className="preset-tile-desc">

                            Центральный сервер управления пользователями, тарифами и подписками. Выделенные VPN-ноды в разных странах подключаются удалённо по API.

                          </div>

                          <div className="preset-badges">

                            <span className="preset-badge">Panel :3000</span>

                            <span className="preset-badge">Sub :3010</span>

                            <span className="preset-badge">Postgres 17</span>

                            <span className="preset-badge">Valkey</span>

                            <span className="preset-badge">HTTPS Прокси</span>

                          </div>

                        </div>



                        {/* Preset 3: Node only */}

                        <div

                          className={`preset-tile ${preset === "node-only" ? "selected" : ""}`}

                          onClick={() => handleSelectPreset("node-only")}

                        >

                          <div className="preset-tile-header">

                            <div className="preset-tile-icon">

                              <Server size={18} />

                            </div>

                            <div className="preset-radio-indicator">

                              {preset === "node-only" && <div className="preset-radio-dot" />}

                            </div>

                          </div>

                          <div className="preset-tile-title">Xray Reality Нода (Edge)</div>

                          <div className="preset-tile-desc">

                            Выделенный сервер для туннелирования трафика (Xray-core, Reality/VLESS). Управляется из вашей существующей панели Remnawave.

                          </div>

                          <div className="preset-badges">

                            <span className="preset-badge">Xray Core</span>

                            <span className="preset-badge">VLESS Reality</span>

                            <span className="preset-badge">Связь по API</span>

                          </div>

                        </div>

                        {/* Preset 4: Cascade L4 Relay */}

                        <div
                          className={`preset-tile ${preset === "cascade-relay" ? "selected" : ""}`}
                          onClick={() => handleSelectPreset("cascade-relay")}
                        >
                          <div className="preset-tile-header">
                            <div className="preset-tile-icon">
                              <Workflow size={18} />
                            </div>
                            <div className="preset-radio-indicator">
                              {preset === "cascade-relay" && <div className="preset-radio-dot" />}
                            </div>
                          </div>
                          <div className="preset-tile-title">Каскадный мост (RU Relay)</div>
                          <div className="preset-tile-desc">
                            Прозрачный входной сервер (RU -&gt; Зарубежье) на HAProxy или Realm. Работает с любыми зарубежными нодами, включая развернутые вручную.
                          </div>
                          <div className="preset-badges">
                            <span className="preset-badge">HAProxy TCP/SNI</span>
                            <span className="preset-badge">Realm TCP+UDP</span>
                            <span className="preset-badge">Xray Split-Bridge</span>
                          </div>
                        </div>

                      </div>

                    </div>



                    {/* Fine-tuning Settings Cards */}

                    <div className="settings-group">

                      <div className="settings-group-title">Параметры выбранной роли</div>

                      <div className="settings-card-group">

                        {preset === "cascade-relay" && (
                          <SettingsCard
                            icon={<Workflow size={18} />}
                            title="Способ развертывания каскада"
                            description="Выберите режим работы RU-моста. Подробная настройка зарубежной Exit-ноды и панели будет на следующем шаге."
                            action={
                              <WinSelect
                                value={cascadeMode}
                                onChange={(val) => {
                                  const next = val === "realm" ? "realm" : val === "xray-bridge" ? "xray-bridge" : "haproxy";
                                  setCascadeMode(next);
                                  if (next === "xray-bridge") setRelayExitSource("panel");
                                }}
                                options={[
                                  { value: "haproxy", label: "HAProxy (L4 TCP / SNI — VLESS Reality / XHTTP)" },
                                  { value: "realm", label: "Realm (L4 TCP + UDP — VLESS + Hysteria2)" },
                                  { value: "xray-bridge", label: "Xray Split-Bridge (RU-нода: РФ DIRECT, мир -> Exit)" },
                                ]}
                                style={{ minWidth: "340px" }}
                              />
                            }
                          />
                        )}

                        {components.includes("panel") && (
                          <SettingsCard
                            icon={<Shuffle size={18} />}
                            title="Обратный прокси-сервер"
                            description="Обеспечивает SSL-шифрование, защиту Security Gate и маскировку веб-трафика панели"
                            action={
                              <WinSelect
                                value={proxy}
                                onChange={setProxy}
                                options={[
                                  { value: "nginx", label: "Nginx (Рекомендуется — eGames Gate + Let's Encrypt)" },
                                  { value: "caddy", label: "Caddy (Авто-выпуск SSL)" },
                                ]}
                                style={{ minWidth: "320px" }}
                              />
                            }
                          />
                        )}

                        {components.includes("node") && (
                          <SettingsCard
                            icon={<Hash size={18} />}
                            title="Порт взаимодействия Ноды"

                            description="Внутренний порт связи панели с нодой (по умолчанию 2222)"

                            action={

                              <input

                                type="number"

                                className="win-textbox"

                                style={{ width: "100px", minWidth: "100px" }}

                                value={nodePort}

                                onChange={(e) => setNodePort(parseInt(e.target.value) || 2222)}

                              />

                            }

                          />

                        )}

                      </div>

                    </div>

                  </div>

                )}



                {/* STEP 2: DOMAIN & SECURITY (OR NODE SETTINGS) */}
                {step === 2 && (
                  <div key="step-2" className={`step-enter ${stepDirection === "forward" ? "step-forward" : "step-backward"}`}>

                    {preset === "node-only" ? (

                      <div className="settings-group">

                        <div className="settings-group-title">Параметры ноды (Xray Reality Edge)</div>



                        {/* Architecture Hero Card */}

                        <div

                          style={{

                            display: "flex",

                            gap: "14px",

                            alignItems: "flex-start",

                            padding: "16px 18px",

                            borderRadius: "8px",

                            background: "linear-gradient(135deg, rgba(96, 205, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 100%)",

                            border: "1px solid rgba(96, 205, 255, 0.25)",

                            borderLeft: "4px solid var(--win-accent)",

                            marginBottom: "20px",

                          }}

                        >

                          <div

                            style={{

                              width: "36px",

                              height: "36px",

                              borderRadius: "8px",

                              background: "rgba(96, 205, 255, 0.15)",

                              display: "flex",

                              alignItems: "center",

                              justifyContent: "center",

                              color: "var(--win-accent)",

                              flexShrink: 0,

                            }}

                          >

                            <Radio size={18} />

                          </div>

                          <div style={{ flex: 1 }}>

                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>

                              <span style={{ fontWeight: 600, fontSize: "14px", color: "var(--win-text-primary)" }}>

                                Архитектура Xray Reality Ноды

                              </span>

                              <span

                                style={{

                                  fontSize: "11px",

                                  fontWeight: 500,

                                  padding: "2px 8px",

                                  borderRadius: "12px",

                                  background: "rgba(96, 205, 255, 0.18)",

                                  color: "var(--win-accent)",

                                }}

                              >

                                Домен не требуется

                              </span>

                            </div>

                            <div style={{ fontSize: "12.5px", color: "var(--win-text-secondary)", lineHeight: "1.5" }}>

                              Нода туннелирует зашифрованный трафик VLESS Reality. Веб-интерфейс и SSL-сертификаты серверу ноды не нужны — мастер-панель Remnawave связывается с ней напрямую по IP-адресу и защищенному порту API (2222).

                            </div>

                          </div>

                        </div>



                        {/* Mode Selection Tiles */}

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "20px" }}>

                          <div

                            className={`preset-tile ${nodeLinkMode === "auto" ? "selected" : ""}`}

                            onClick={() => setNodeLinkMode("auto")}

                            style={{ padding: "14px 16px" }}

                          >

                            <div className="preset-tile-header">

                              <div className="preset-tile-icon">

                                <Zap size={16} />

                              </div>

                              <div className="preset-radio-indicator">

                                {nodeLinkMode === "auto" && <div className="preset-radio-dot" />}

                              </div>

                            </div>

                            <div className="preset-tile-title" style={{ fontSize: "13.5px" }}>Авто-привязка по API (Zero-Touch)</div>

                            <div className="preset-tile-desc" style={{ marginBottom: "0" }}>

                              Программа сама обратится к вашей мастер-панели Remnawave, зарегистрирует ноду и прошьёт SECRET_KEY при деплое.

                            </div>

                          </div>



                          <div

                            className={`preset-tile ${nodeLinkMode === "manual" ? "selected" : ""}`}

                            onClick={() => setNodeLinkMode("manual")}

                            style={{ padding: "14px 16px" }}

                          >

                            <div className="preset-tile-header">

                              <div className="preset-tile-icon">

                                <Key size={16} />

                              </div>

                              <div className="preset-radio-indicator">

                                {nodeLinkMode === "manual" && <div className="preset-radio-dot" />}

                              </div>

                            </div>

                            <div className="preset-tile-title" style={{ fontSize: "13.5px" }}>Ручной ввод ключа (SECRET_KEY)</div>

                            <div className="preset-tile-desc" style={{ marginBottom: "0" }}>

                              Создайте ноду в веб-интерфейсе панели самостоятельно и вставьте сгенерированный секретный ключ сюда.

                            </div>

                          </div>

                        </div>



                        <div className="settings-card-group">

                          {nodeLinkMode === "auto" ? (

                            <>

                              <SettingsCard

                                icon={<Globe size={18} />}

                                title="Мастер-панель Remnawave"

                                description="Адрес вашей работающей панели управления (например, https://panel.mydomain.com)"

                                action={

                                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>

                                    {savedServers.filter((s) => s.web_url || (s.label && s.label.includes("."))).length > 0 && (
                                      <WinSelect
                                        value=""
                                        placeholder="Из сохранённых..."
                                        style={{ maxWidth: "160px", fontSize: "11px" }}
                                        onChange={(val) => {
                                          if (val) {
                                            setNodePanelUrl(val);
                                          }
                                        }}
                                        options={savedServers
                                          .filter((s) => s.web_url || (s.label && s.label.includes(".")))
                                          .map((s) => ({
                                            value: extractOriginUrl(s.web_url || `https://${s.label}`),
                                            label: s.label || s.host,
                                          }))}
                                      />
                                    )}

                                    <input

                                      type="text"

                                      className="win-textbox"

                                      placeholder="https://panel.example.com"

                                      style={{ width: "260px" }}

                                      value={nodePanelUrl}

                                      onChange={(e) => setNodePanelUrl(e.target.value.trim())}

                                      onBlur={(e) => setNodePanelUrl(extractOriginUrl(e.target.value))}

                                    />

                                  </div>

                                }

                              />



                              <SettingsCard

                                icon={<Key size={18} />}

                                title="API Токен панели"

                                description="Токен для создания ноды (создаётся в панели Remnawave: Settings → API Tokens)"

                                action={

                                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>

                                    <PasswordInput
                                      placeholder="rw_live_..."
                                      style={{ width: "220px" }}
                                      value={nodeApiToken}
                                      onChange={(e) => setNodeApiToken(e.target.value.trim())}
                                    />

                                    <button

                                      type="button"

                                      className="win-button"

                                      disabled={panelApiTesting || !nodePanelUrl || !nodeApiToken}

                                      onClick={handleTestPanelAPI}

                                      style={{ height: "32px", fontSize: "12px", padding: "0 10px" }}

                                    >

                                      {panelApiTesting ? <RefreshCw size={13} className="spin" /> : <Zap size={13} />}

                                      <span>Проверить API</span>

                                    </button>

                                  </div>

                                }

                              >

                                {panelApiStatus && (

                                  <InfoBar

                                    severity={panelApiStatus.success ? "success" : "error"}

                                    title={panelApiStatus.success ? "Связь с панелью подтверждена" : "Ошибка связи с API"}

                                    message={

                                      panelApiStatus.success ? (

                                        <>

                                          Токен валиден. Найдено активных нод в панели: <strong>{panelApiStatus.nodes_count}</strong>.

                                        </>

                                      ) : (

                                        panelApiStatus.error

                                      )

                                    }

                                    style={{ marginTop: "12px", marginBottom: "0" }}

                                  />

                                )}

                              </SettingsCard>



                              <SettingsCard
                                icon={<MapPin size={18} />}
                                title="Локация сервера (Страна)"
                                description="Географическое расположение сервера (флаг и страна отображаются в приложении клиентов)"
                                action={
                                  <CountrySelector
                                    value={nodeCountry}
                                    onChange={(code) => {
                                      setNodeCountry(code);
                                      setNodeName(`${code} - Node #${Math.floor(Math.random() * 90 + 10)}`);
                                    }}
                                  />
                                }
                              />

                              <SettingsCard
                                icon={<Tag size={18} />}
                                title="Название ноды в панели"
                                description="Отображаемое имя ноды в админке Remnawave и у клиентов"
                                action={
                                  <input
                                    type="text"
                                    className="win-textbox"
                                    style={{ width: "220px" }}
                                    value={nodeName}
                                    onChange={(e) => setNodeName(e.target.value)}
                                  />
                                }
                              />

                              <SettingsCard
                                icon={<Workflow size={18} />}
                                title="Режим интеграции в панели"
                                description="Способ привязки ноды к профилям конфигурации, сквадам пользователей и ссылкам подписки"
                                action={
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      background: "var(--win-fill-card-secondary)",
                                      padding: "3px",
                                      borderRadius: "7px",
                                      border: "1px solid var(--win-stroke-card)",
                                      gap: "3px",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "5px",
                                        height: "28px",
                                        padding: "0 10px",
                                        fontSize: "12px",
                                        fontWeight: nodeIntegrationMode === "turnkey" ? 600 : 400,
                                        color: nodeIntegrationMode === "turnkey" ? "var(--win-text-primary)" : "var(--win-text-secondary)",
                                        background: nodeIntegrationMode === "turnkey" ? "var(--win-control-bg)" : "transparent",
                                        borderRadius: "5px",
                                        border: nodeIntegrationMode === "turnkey" ? "1px solid var(--win-card-stroke-hover)" : "1px solid transparent",
                                        cursor: "pointer",
                                        transition: "all 0.15s ease",
                                      }}
                                      onClick={() => setNodeIntegrationMode("turnkey")}
                                    >
                                      <Zap size={12} style={{ color: nodeIntegrationMode === "turnkey" ? "var(--win-node-accent)" : "inherit" }} />
                                      <span>Под ключ (Все включено)</span>
                                    </button>
                                    <button
                                      type="button"
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "5px",
                                        height: "28px",
                                        padding: "0 10px",
                                        fontSize: "12px",
                                        fontWeight: nodeIntegrationMode === "custom" ? 600 : 400,
                                        color: nodeIntegrationMode === "custom" ? "var(--win-text-primary)" : "var(--win-text-secondary)",
                                        background: nodeIntegrationMode === "custom" ? "var(--win-control-bg)" : "transparent",
                                        borderRadius: "5px",
                                        border: nodeIntegrationMode === "custom" ? "1px solid var(--win-card-stroke-hover)" : "1px solid transparent",
                                        cursor: "pointer",
                                        transition: "all 0.15s ease",
                                      }}
                                      onClick={() => {
                                        setNodeIntegrationMode("custom");
                                        if (!nodePanelUrl.trim() || !nodeApiToken.trim()) {
                                          addToast("warning", "Укажите URL панели и API токен выше, чтобы загрузить профили и сквады.");
                                        } else if (panelProfiles.length === 0) {
                                          loadPanelEntities(nodePanelUrl.trim(), nodeApiToken.trim());
                                        }
                                      }}
                                    >
                                      <span>Существующий профиль / хост</span>
                                    </button>
                                  </div>
                                }
                              >
                                {nodeIntegrationMode === "turnkey" ? (
                                  <InfoBar
                                    severity="info"
                                    title="Автоматическая интеграция под ключ"
                                    message="Программа зарегистрирует ноду, использует или создаст Reality профиль, автоматически создаст хост в разделе «Подписка» → «Хосты» (для генерации клиентских ссылок) и привяжет инбаунд к дефолтному скваду. Нода будет сразу готова к выдаче клиентам."
                                    style={{ marginTop: "10px", marginBottom: "0" }}
                                  />
                                ) : (
                                  <InfoBar
                                    severity="info"
                                    message="Вы можете привязать новую ноду к существующему профилю Xray и скваду пользователей вашей панели, не создавая дублирующих настроек."
                                    style={{ marginTop: "10px", marginBottom: "0" }}
                                  />
                                )}
                              </SettingsCard>

                              {nodeIntegrationMode === "custom" && (
                                <>
                                  <SettingsCard
                                    icon={<FileCode size={18} />}
                                    title="Профиль конфигурации и входящий порт (Inbound)"
                                    description="Выберите существующий профиль Xray (протокол и порт Reality / VLESS) для привязки ноды"
                                    action={
                                      loadingPanelEntities ? (
                                        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--win-text-secondary)" }}>
                                          <RefreshCw size={13} className="spin" />
                                          <span>Загрузка профилей...</span>
                                        </div>
                                      ) : panelProfiles.length > 0 ? (
                                        <WinSelect
                                          style={{ minWidth: "260px" }}
                                          value={selectedProfileInbound}
                                          onChange={setSelectedProfileInbound}
                                          options={panelProfiles.map((p) => ({
                                            value: `${p.uuid}:${p.inbound_uuid}`,
                                            label: `${p.name} (${p.protocol.toUpperCase()} :${p.port})`,
                                          }))}
                                        />
                                      ) : (
                                        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                                          <span style={{ fontSize: "12px", color: "var(--win-text-tertiary)" }}>Не загружены</span>
                                          <button
                                            type="button"
                                            className="win-button"
                                            style={{ height: "28px", fontSize: "11.5px", padding: "0 10px" }}
                                            onClick={() => loadPanelEntities(nodePanelUrl.trim(), nodeApiToken.trim())}
                                          >
                                            Загрузить
                                          </button>
                                        </div>
                                      )
                                    }
                                  />

                                  <SettingsCard
                                    icon={<Users size={18} />}
                                    title="Внутренний сквад пользователей (Internal Squad)"
                                    description="Сквад доступа в панели Remnawave (Пользователи → Внутренние сквады)"
                                    action={
                                      loadingPanelEntities ? (
                                        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--win-text-secondary)" }}>
                                          <RefreshCw size={13} className="spin" />
                                          <span>Загрузка сквадов...</span>
                                        </div>
                                      ) : panelSquads.length > 0 ? (
                                        <WinSelect
                                          style={{ minWidth: "260px" }}
                                          value={selectedSquadUuid}
                                          onChange={setSelectedSquadUuid}
                                          options={[
                                            { value: "none", label: "Не добавлять в сквад (настрою вручную)" },
                                            ...panelSquads.map((sq) => ({
                                              value: sq.uuid,
                                              label: `${sq.name} (${sq.inbounds_count} инбаундов)`,
                                            })),
                                          ]}
                                        />
                                      ) : (
                                        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                                          <span style={{ fontSize: "12px", color: "var(--win-text-tertiary)" }}>Не загружены</span>
                                          <WinSelect
                                            style={{ minWidth: "220px" }}
                                            value={selectedSquadUuid}
                                            onChange={setSelectedSquadUuid}
                                            options={[
                                              { value: "default", label: "Авто-привязка к Default-Squad" },
                                              { value: "none", label: "Не добавлять в сквад" },
                                            ]}
                                          />
                                        </div>
                                      )
                                    }
                                  />

                                  <SettingsCard
                                    icon={<Share2 size={18} />}
                                    title="Создать хост в подписке (Subscription Host)"
                                    description="Автоматически добавить хост в раздел «Подписка» → «Хосты» для формирования клиентских ссылок"
                                    action={
                                      <div
                                        className={`win-switch ${createSubscriptionHost ? "active" : ""}`}
                                        onClick={() => setCreateSubscriptionHost(!createSubscriptionHost)}
                                      >
                                        <div className="win-switch-track">
                                          <div className="win-switch-thumb" />
                                        </div>
                                        <span className="win-switch-label">{createSubscriptionHost ? "Вкл" : "Откл"}</span>
                                      </div>
                                    }
                                  />

                                  {createSubscriptionHost && (
                                    <SettingsCard
                                      icon={<Compass size={18} />}
                                      title="Адрес хоста в подписке (Address / Domain)"
                                      description="IP-адрес или домен ноды, к которому подключаются клиенты (по умолчанию: IP VPS)"
                                      action={
                                        <input
                                          type="text"
                                          className="win-textbox"
                                          style={{ width: "240px" }}
                                          placeholder={deployDecoy && nodeDecoyDomain ? nodeDecoyDomain : (sshHost || "IP ноды")}
                                          value={customHostAddress}
                                          onChange={(e) => setCustomHostAddress(e.target.value.trim())}
                                        />
                                      }
                                    />
                                  )}
                                </>
                              )}

                            </>

                          ) : (

                            <SettingsCard

                              icon={<Key size={18} />}

                              title="Секретный ключ ноды (Node Secret)"

                              description="Секретный ключ (SECRET_KEY) из вашей панели Remnawave (раздел «Ноды» → «Добавить ноду»). Можно указать сейчас или привязать позже в 1 клик."

                              action={

                                <input

                                  type="text"

                                  className="win-textbox"

                                  placeholder="Ключ из панели (опционально)"

                                  style={{ width: "280px" }}

                                  value={nodeSecret}

                                  onChange={(e) => setNodeSecret(e.target.value.trim())}

                                />

                              }

                            />

                          )}



                          <SettingsCard
                            icon={<Hash size={18} />}
                            title="Порт связи с панелью (API Port)"
                            description="Внутренний порт связи мастер-панели с этой нодой (по умолчанию 2222)"
                            action={
                              <input
                                type="number"
                                className="win-textbox"
                                style={{ width: "100px", minWidth: "100px" }}
                                value={nodePort}
                                onChange={(e) => setNodePort(parseInt(e.target.value) || 2222)}
                              />
                            }
                          />

                          <SettingsCard
                            icon={<Shield size={18} />}
                            title="Системный файрвол (UFW)"
                            description="Автоматически настроить правила безопасности: открыть SSH (22), порт связи (2222) и VPN-порты (443, 80 TCP/UDP)"
                            action={
                              <div
                                className={`win-switch ${useUfw ? "active" : ""}`}
                                onClick={() => setUseUfw(!useUfw)}
                              >
                                <div className="win-switch-track">
                                  <div className="win-switch-thumb" />
                                </div>
                                <span className="win-switch-label">{useUfw ? "Вкл" : "Откл"}</span>
                              </div>
                            }
                          />

                        </div>

                        {/* Anti-Probing & TSPU Protection Section */}
                        <div style={{ marginTop: "24px" }}>
                          <div className="settings-group-title">
                            Защита от цензуры и ТСПУ (Anti-Probing & remna-mask)
                          </div>

                          <div
                            style={{
                              display: "flex",
                              gap: "12px",
                              alignItems: "flex-start",
                              padding: "14px 16px",
                              borderRadius: "8px",
                              background: "rgba(16, 185, 129, 0.08)",
                              border: "1px solid rgba(16, 185, 129, 0.25)",
                              borderLeft: "4px solid #10b981",
                              marginBottom: "16px",
                            }}
                          >
                            <ShieldCheck size={18} style={{ color: "#10b981", flexShrink: 0, marginTop: "2px" }} />
                            <div style={{ fontSize: "12.5px", color: "var(--win-text-secondary)", lineHeight: "1.5" }}>
                              <strong style={{ color: "var(--win-text-primary)" }}>Активная маскировка узла (eGames / remna-mask):</strong> Docker публикует порт 2222 напрямую в сеть в обход UFW. Встроенная защита изолирует порт в <code style={{ color: "var(--win-accent)" }}>DOCKER-USER</code> только для IP вашей мастер-панели, устраняет палевные TCP RST пакеты и разворачивает Nginx Decoy-сайт, делая ноду невидимой для сканеров цензуры.
                            </div>
                          </div>

                          <div className="settings-card-group">
                            <SettingsCard
                              icon={<EyeOff size={18} />}
                              title="Скрыть порт ноды (2222) от сканеров ТСПУ"
                              description="Изоляция порта 2222 в цепочке DOCKER-USER: доступ разрешается исключительно IP-адресу вашей мастер-панели. Для внешних сканеров пакеты молча отбрасываются (DROP)."
                              action={
                                <div
                                  className={`win-switch ${hideNodePort ? "active" : ""}`}
                                  onClick={() => setHideNodePort(!hideNodePort)}
                                >
                                  <div className="win-switch-track">
                                    <div className="win-switch-thumb" />
                                  </div>
                                  <span className="win-switch-label">{hideNodePort ? "Вкл" : "Откл"}</span>
                                </div>
                              }
                            />

                            {hideNodePort && nodeLinkMode === "manual" && (
                              <SettingsCard
                                icon={<Network size={18} />}
                                title="IP-адрес мастер-панели (для белого списка)"
                                description="Публичный IP-адрес вашей мастер-панели Remnawave, с которого разрешено подключаться к порту 2222"
                                action={
                                  <input
                                    type="text"
                                    className="win-textbox"
                                    placeholder="1.2.3.4"
                                    style={{ width: "200px" }}
                                    value={customPanelIp}
                                    onChange={(e) => setCustomPanelIp(e.target.value.trim())}
                                  />
                                }
                              />
                            )}

                            <SettingsCard
                              icon={<Ghost size={18} />}
                              title="Скрытный режим портов (Stealth DROP)"
                              description="Устранение деанонимизирующих аномалий TCP RST. Неоткрытые порты не отвечают сигналом сброса соединения — сервер выглядит полностью выключенным."
                              action={
                                <div
                                  className={`win-switch ${stealthDrop ? "active" : ""}`}
                                  onClick={() => setStealthDrop(!stealthDrop)}
                                >
                                  <div className="win-switch-track">
                                    <div className="win-switch-thumb" />
                                  </div>
                                  <span className="win-switch-label">{stealthDrop ? "Вкл" : "Откл"}</span>
                                </div>
                              }
                            />

                            <SettingsCard
                              icon={<LayoutTemplate size={18} />}
                              title="Развернуть SelfSteal Decoy-сайт (:8444)"

                              description="Локальный сайт Nginx с SSL-сертификатом для Reality Fallback. Любая HTTPS-проба без Reality-ключа видит легальный корпоративный сайт."

                              action={

                                <div

                                  className={`win-switch ${deployDecoy ? "active" : ""}`}

                                  onClick={() => setDeployDecoy(!deployDecoy)}

                                >

                                  <div className="win-switch-track">

                                    <div className="win-switch-thumb" />

                                  </div>

                                  <span className="win-switch-label">{deployDecoy ? "Вкл" : "Откл"}</span>

                                </div>

                              }

                            >

                              {deployDecoy ? (
                                <div className="decoy-subpanel">
                                  <div className="decoy-subpanel-header">
                                    <div className="decoy-subpanel-title">Домен маскировочного сайта ноды (FQDN)</div>
                                    <div className="decoy-subpanel-desc">
                                      Домен или поддомен с A-записью на IP этой ноды. Remnawave UI автоматически выпустит валидный SSL-сертификат Let's Encrypt через Certbot.
                                    </div>
                                  </div>

                                  <div className="decoy-input-wrapper">
                                    <div className="decoy-input-icon">
                                      <Globe size={16} />
                                    </div>
                                    <input
                                      type="text"
                                      className="win-textbox decoy-input"
                                      placeholder="например, self.yourdomain.com"
                                      value={nodeDecoyDomain}
                                      onChange={(e) => setNodeDecoyDomain(e.target.value.trim())}
                                    />
                                  </div>

                                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "4px" }}>
                                    <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--win-text-primary)" }}>
                                      Шаблон маскировочного сайта (Decoy):
                                    </div>
                                    <WinSelect
                                      value={decoyTemplate}
                                      onChange={setDecoyTemplate}
                                      options={[
                                        { value: "random", label: "Случайный шаблон из каталога (Рекомендуется)" },
                                        { value: "it_corp", label: "Корпоративный IT-сайт (ИТ-компания, SaaS)" },
                                        { value: "ecommerce", label: "Интернет-магазин & Сервисы (E-Commerce)" },
                                        { value: "portfolio", label: "Персональное портфолио / Блог" },
                                        { value: "clone", label: "Клонировать существующий сайт (ввод URL)" },
                                      ]}
                                      style={{ width: "100%" }}
                                    />
                                    {decoyTemplate === "clone" && (
                                      <input
                                        type="text"
                                        className="win-textbox"
                                        placeholder="https://example.com"
                                        value={decoyCloneUrl}
                                        onChange={(e) => setDecoyCloneUrl(e.target.value.trim())}
                                        style={{ width: "100%", marginTop: "4px" }}
                                      />
                                    )}
                                  </div>

                                  {decoyDnsLoading && (
                                    <InfoBar
                                      severity="info"
                                      message="Проверка A-записи домена в глобальном DNS..."
                                      style={{ margin: 0 }}
                                    />
                                  )}
                                  {!decoyDnsLoading && decoyDnsStatus && renderDnsStatusBar(decoyDnsStatus, {
                                    confirmedTitle: "A-запись подтверждена",
                                    foundPrefix: "A-запись найдена:",
                                    vpsMatchSuffix: "(Совпадает с VPS ноды)",
                                    missingMessage: "A-запись не найдена в DNS. Добавьте A-запись у вашего DNS-провайдера.",
                                    style: { margin: 0 },
                                  })}
                                </div>
                              ) : (

                                <div style={{ marginTop: "8px", fontSize: "12px", color: "var(--win-text-secondary)" }}>

                                  Режим Classic Reality: собственный домен ноды не требуется. Xray Reality маскируется под внешний трафик (www.microsoft.com).

                                </div>

                              )}

                            </SettingsCard>

                            <SettingsCard
                              icon={<Radio size={18} />}
                              title="Блокировать BitTorrent трафик (Torrent Blocker)"
                              description="Защищает VPS от жалоб правообладателей (DMCA) и бана хостингом. Блокирует BitTorrent и DHT на уровне ядра Xray."
                              action={
                                <div
                                  className={`win-switch ${torrentBlocker ? "active" : ""}`}
                                  onClick={() => setTorrentBlocker(!torrentBlocker)}
                                >
                                  <div className="win-switch-track">
                                    <div className="win-switch-thumb" />
                                  </div>
                                  <span className="win-switch-label">{torrentBlocker ? "Вкл" : "Откл"}</span>
                                </div>
                              }
                            />

                            <SettingsCard
                              icon={<ShieldAlert size={18} />}
                              title="Блокировать спам-порты (SMTP 25/465/587)"
                              description="Предотвращает рассылку почтового спама и защищает IP сервера от попадания в спам-базы Spamhaus/CBL."
                              action={
                                <div
                                  className={`win-switch ${blockSpamPorts ? "active" : ""}`}
                                  onClick={() => setBlockSpamPorts(!blockSpamPorts)}
                                >
                                  <div className="win-switch-track">
                                    <div className="win-switch-thumb" />
                                  </div>
                                  <span className="win-switch-label">{blockSpamPorts ? "Вкл" : "Откл"}</span>
                                </div>
                              }
                            />

                            <SettingsCard
                              icon={<Zap size={18} />}
                              title="Ядро Xray-ноды (Xray Core Engine)"
                              description="Анти-ТСПУ форк Jolymmiles: поддержка X25519MLKEM768 и маскировка TLS фингерпринтов."
                              action={
                                <WinSelect
                                  value={xrayCoreType}
                                  onChange={(v) => setXrayCoreType(v as "official" | "jolymmiles")}
                                  options={[
                                    { value: "jolymmiles", label: "Jolymmiles Anti-TSPU" },
                                    { value: "official", label: "XTLS / Xray-core" },
                                  ]}
                                  style={{ minWidth: "190px" }}
                                />
                              }
                            />

                          </div>

                        </div>

                      </div>

                    ) : preset === "cascade-relay" ? (
                      <CascadeRelayConfigCard
                        cascadeMode={cascadeMode}
                        setCascadeMode={setCascadeMode}
                        exitSource={relayExitSource}
                        setExitSource={setRelayExitSource}
                        savedMasters={savedServers.filter((s) => s.role === "master" || (s as any).is_external_master)}
                        selectedMasterId={relaySelectedMasterId}
                        setSelectedMasterId={setRelaySelectedMasterId}
                        panelUrl={relayPanelUrl}
                        setPanelUrl={setRelayPanelUrl}
                        panelToken={relayPanelToken}
                        setPanelToken={setRelayPanelToken}
                        relayLabel={relayLabel}
                        setRelayLabel={setRelayLabel}
                        relayListenPort={relayListenPort}
                        setRelayListenPort={setRelayListenPort}
                        relayPublicAddress={relayPublicAddress}
                        setRelayPublicAddress={setRelayPublicAddress}
                        relayTargetHost={relayTargetHost}
                        setRelayTargetHost={setRelayTargetHost}
                        relayTargetPort={relayTargetPort}
                        setRelayTargetPort={setRelayTargetPort}
                        relayTargetLabel={relayTargetLabel}
                        setRelayTargetLabel={setRelayTargetLabel}
                        relaySNI={relaySNI}
                        setRelaySNI={setRelaySNI}
                        relayProxyProtocol={relayProxyProtocol}
                        setRelayProxyProtocol={setRelayProxyProtocol}
                        bridgePort={bridgePort}
                        setBridgePort={setBridgePort}
                        bridgeSplitRU={bridgeSplitRU}
                        setBridgeSplitRU={setBridgeSplitRU}
                        autoCreateHost={relayAutoCreateHost}
                        setAutoCreateHost={setRelayAutoCreateHost}
                        hostRemark={relayHostRemark}
                        setHostRemark={setRelayHostRemark}
                        targetProfileUUID={relayTargetProfileUUID}
                        setTargetProfileUUID={setRelayTargetProfileUUID}
                        targetInboundUUID={relayTargetInboundUUID}
                        setTargetInboundUUID={setRelayTargetInboundUUID}
                        sshHost={sshHost}
                        sshPort={sshPort}
                        sshUser={sshUser}
                        sshPass={sshPass}
                        sshKey={sshKey}
                        onNotify={addToast}
                      />
                    ) : (

                      <>

                        {/* Network Architecture & Port Mode (Single Port 443 Stealth vs Classic) */}
                        {(preset === "all-in-one" || components.includes("node")) && (
                          <div className="settings-group">
                            <div className="settings-group-title">Сетевая архитектура и порты (eGames Gate)</div>
                            <div className="presets-grid" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: "16px" }}>
                              <div
                                className={`preset-tile ${portMode === "stealth443" ? "selected" : ""}`}
                                onClick={() => setPortMode("stealth443")}
                                style={{ cursor: "pointer", padding: "16px" }}
                              >
                                <div className="preset-tile-header">
                                  <div className="preset-tile-icon" style={{ background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                                    <ShieldCheck size={18} />
                                  </div>
                                  <div className="preset-radio-indicator">
                                    {portMode === "stealth443" && <div className="preset-radio-dot" />}
                                  </div>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px", flexWrap: "wrap" }}>
                                  <div className="preset-tile-title" style={{ margin: 0 }}>Режим единого порта 443</div>
                                  <span className="badge badge-success">Stealth Fallback</span>
                                </div>
                                <div className="preset-tile-desc">
                                  Весь входящий трафик (VPN + Панель + Подписки + Decoy) идет через порт 443. Xray и Nginx общаются через сокет в RAM (/dev/shm). Полная маскировка от активного зондирования ТСПУ.
                                </div>
                              </div>

                              <div
                                className={`preset-tile ${portMode === "classic" ? "selected" : ""}`}
                                onClick={() => {
                                  if (preset === "all-in-one") {
                                    addToast("info", "Для установки «Все в одном» на одном VPS используется режим единого порта 443 (Stealth Fallback), исключающий конфликт портов Nginx и Xray.");
                                    return;
                                  }
                                  setPortMode("classic");
                                }}
                                style={{
                                  cursor: preset === "all-in-one" ? "not-allowed" : "pointer",
                                  padding: "16px",
                                  opacity: preset === "all-in-one" ? 0.65 : 1,
                                }}
                              >
                                <div className="preset-tile-header">
                                  <div className="preset-tile-icon">
                                    <Radio size={18} />
                                  </div>
                                  <div className="preset-radio-indicator">
                                    {portMode === "classic" && <div className="preset-radio-dot" />}
                                  </div>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px", flexWrap: "wrap" }}>
                                  <div className="preset-tile-title" style={{ margin: 0 }}>Классический режим</div>
                                  {preset === "all-in-one" && (
                                    <span className="badge badge-warning">Только для раздельных VPS</span>
                                  )}
                                </div>
                                <div className="preset-tile-desc">
                                  Раздельные порты: веб-панель и подписки работают на порту 443, а узел Xray Reality принимает подключения на отдельном порту (2222 / 8444).
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Domain Configuration */}

                        <div className="settings-group">

                          <div className="settings-group-title">Сетевые адреса</div>

                          <div className="settings-card-group">

                            <SettingsCard

                              icon={<Globe size={18} />}

                              title="Домен панели управления"

                              description="FQDN адрес для веб-интерфейса администратора (например, panel.myserver.com)"

                              action={

                                <input

                                  type="text"

                                  className="win-textbox"

                                  placeholder="panel.example.com"

                                  style={{ width: "260px" }}

                                  value={panelDomain}

                                  onChange={(e) => setPanelDomain(e.target.value.trim())}

                                />

                              }

                            >

                              {/* Live DNS Status Badge via InfoBar */}

                              {dnsLoading && (

                                <InfoBar

                                  severity="info"

                                  message="Проверка A-записи домена в глобальном DNS..."

                                  style={{ marginTop: "12px", marginBottom: "0" }}

                                />

                              )}

                              {!dnsLoading && dnsStatus && renderDnsStatusBar(dnsStatus, {

                                confirmedTitle: "A-запись подтверждена",

                                foundPrefix: "A-запись найдена:",

                                vpsMatchSuffix: "(Совпадает с VPS)",

                                missingMessage: "A-запись не найдена в DNS. Добавьте A-запись у вашего регистратора.",

                                style: { marginTop: "12px", marginBottom: "0" },

                              })}

                            </SettingsCard>



                            <SettingsCard
                              icon={<Link2 size={18} />}
                              title="Отдельный поддомен для подписок"

                              description="Рекомендуется Remnawave: изоляция страницы подписок (порт 3010) от админ-панели."

                              action={

                                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>

                                  {panelDomain && panelDomain.includes(".") && !subDomain && (

                                    <button

                                      type="button"

                                      className="win-button"

                                      style={{ height: "28px", fontSize: "11px", padding: "0 8px" }}

                                      onClick={() => {

                                        const parts = panelDomain.split(".");

                                        const base = parts.length > 2 ? parts.slice(1).join(".") : panelDomain;

                                        setSubDomain(`sub.${base}`);

                                        addToast("info", `Задан поддомен: sub.${base}`);

                                      }}

                                      title="Автоматически сформировать поддомен sub.<домен>"

                                    >

                                      <Wand2 size={11} style={{ color: "var(--win-accent)" }} />

                                      <span>Авто: sub.*</span>

                                    </button>

                                  )}

                                  <input

                                    type="text"

                                    className="win-textbox"

                                    placeholder="sub.example.com (опционально)"

                                    style={{ width: "240px" }}

                                    value={subDomain}

                                    onChange={(e) => setSubDomain(e.target.value.trim())}

                                  />

                                  {subDomain && (

                                    <button

                                      type="button"

                                      className="table-action-btn"

                                      onClick={() => setSubDomain("")}

                                      title="Очистить отдельный поддомен"

                                    >

                                      <X size={12} />

                                    </button>

                                  )}

                                </div>

                              }

                            >

                              {/* Live Subdomain DNS Status Badge via InfoBar */}

                              {subDnsLoading && (

                                <InfoBar

                                  severity="info"

                                  message="Проверка A-записи поддомена подписок в DNS..."

                                  style={{ marginTop: "12px", marginBottom: "0" }}

                                />

                              )}

                              {!subDnsLoading && subDnsStatus && renderDnsStatusBar(subDnsStatus, {

                                confirmedTitle: "A-запись поддомена подтверждена",

                                foundPrefix: "A-запись поддомена найдена:",

                                vpsMatchSuffix: "(Совпадает с VPS)",

                                missingMessage: "A-запись поддомена не найдена в DNS. Добавьте запись sub у регистратора.",

                                style: { marginTop: "12px", marginBottom: "0" },

                              })}

                            </SettingsCard>

                          </div>

                        </div>

                        {preset !== "node-only" && components.includes("panel") && (
                          <div className="settings-group">
                            <div className="settings-group-title">Учетная запись суперадминистратора</div>
                            <div className="settings-card-group">
                              <SettingsCard
                                icon={<User size={18} />}
                                title="Способ создания аккаунта в Remnawave"
                                description="Выберите, как будет инициализирован доступ к веб-панели управления."
                                action={
                                  <div style={{ display: "flex", gap: "6px" }}>
                                    <button
                                      type="button"
                                      className={`win-button ${adminCreationMode === "auto" ? "primary" : ""}`}
                                      style={{ height: "30px", fontSize: "12px", padding: "0 12px" }}
                                      onClick={() => setAdminCreationMode("auto")}
                                    >
                                      Автоматически
                                    </button>
                                    <button
                                      type="button"
                                      className={`win-button ${adminCreationMode === "custom" ? "primary" : ""}`}
                                      style={{ height: "30px", fontSize: "12px", padding: "0 12px" }}
                                      onClick={() => {
                                        setAdminCreationMode("custom");
                                        if (!adminPassword) generateClientSafePassword();
                                      }}
                                    >
                                      Свои логин и пароль
                                    </button>
                                    <button
                                      type="button"
                                      className={`win-button ${adminCreationMode === "manual" ? "primary" : ""}`}
                                      style={{ height: "30px", fontSize: "12px", padding: "0 12px" }}
                                      onClick={() => setAdminCreationMode("manual")}
                                    >
                                      В браузере вручную
                                    </button>
                                  </div>
                                }
                              >
                                {adminCreationMode === "auto" && (
                                  <div style={{ marginTop: "12px", fontSize: "12px", color: "var(--win-text-secondary)" }}>
                                    Программа автоматически сгенерирует надежный пароль (28 символов) и создаст учетную запись суперадминистратора через API при первом запуске. Готовые реквизиты для входа будут показаны на финальном экране.
                                  </div>
                                )}

                                {adminCreationMode === "custom" && (
                                  <div style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
                                    <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                                      <div style={{ width: "160px", fontSize: "12px", color: "var(--win-text-secondary)" }}>
                                        Имя пользователя:
                                      </div>
                                      <input
                                        type="text"
                                        className="win-textbox"
                                        style={{ width: "220px" }}
                                        value={adminUsername}
                                        onChange={(e) => setAdminUsername(e.target.value)}
                                        placeholder="admin"
                                      />
                                    </div>
                                    <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                                      <div style={{ width: "160px", fontSize: "12px", color: "var(--win-text-secondary)" }}>
                                        Пароль администратора:
                                      </div>
                                      <PasswordInput
                                        style={{ width: "320px" }}
                                        value={adminPassword}
                                        onChange={(e) => setAdminPassword(e.target.value)}
                                        placeholder="Минимум 24 символа (Aa1...)"
                                        extraAction={
                                          <WinTooltip content="Сгенерировать надежный пароль">
                                            <button
                                              type="button"
                                              tabIndex={-1}
                                              className="win-password-toggle"
                                              onMouseDown={(e) => e.preventDefault()}
                                              onClick={generateClientSafePassword}
                                            >
                                              <Dices size={14} />
                                            </button>
                                          </WinTooltip>
                                        }
                                      />
                                    </div>
                                    <div style={{ fontSize: "11px", color: "var(--win-text-secondary)", marginTop: "2px" }}>
                                      Требование безопасности Remnawave: длина не менее 24 символов, обязательное наличие заглавных букв, строчных букв и цифр.
                                    </div>
                                  </div>
                                )}

                                {adminCreationMode === "manual" && (
                                  <InfoBar
                                    severity="info"
                                    title="Регистрация через веб-интерфейс"
                                    message="Автоматическое создание пользователя будет отключено. После завершения развертывания вы сможете перейти по ссылке в браузер и самостоятельно пройти первичную регистрацию супер-админа."
                                    style={{ marginTop: "12px", marginBottom: "0" }}
                                  />
                                )}
                              </SettingsCard>
                            </div>
                          </div>
                        )}

                        {/* Security & Gate via SettingsExpander */}

                        <div className="settings-group">

                          <div className="settings-group-title">Безопасность и маскировка</div>

                          <div className="settings-card-group">

                            <SettingsExpander

                              icon={<Shield size={18} />}

                              title="Безопасность периметра и защита от цензуры"

                              description="Настройки защитного шлюза, маскировки, системного файрвола и SSL сертификатов"

                              defaultExpanded={true}

                              items={[

                                {

                                  icon: <Lock size={16} />,

                                  title: "Security Gate (Защита от сканеров)",

                                  description: `Скрывает панель за секретным URL. При обращении к корню без ключа панель недоступна (/${secretGate || "..."})`,

                                  action: (

                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>

                                      {useGate && (

                                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>

                                          <input

                                            type="text"

                                            className="win-textbox"

                                            style={{ width: "150px" }}

                                            value={secretGate}

                                            placeholder="gate_token"

                                            onChange={(e) => setSecretGate(e.target.value)}

                                          />

                                          <button

                                            type="button"

                                            className="win-button"

                                            title="Сгенерировать случайный токен гейта"

                                            onClick={() => {

                                              const rnd = "gate_" + Math.random().toString(36).substring(2, 10);

                                              setSecretGate(rnd);

                                              addToast("info", `Сгенерирован защитный путь: /${rnd}`);

                                            }}

                                            style={{ height: "30px", padding: "0 8px" }}

                                          >

                                            <Dices size={14} />

                                            <span>Сгенерировать</span>

                                          </button>

                                        </div>

                                      )}

                                      <div

                                        className={`win-switch ${useGate ? "active" : ""}`}

                                        onClick={() => setUseGate(!useGate)}

                                      >

                                        <div className="win-switch-track">

                                          <div className="win-switch-thumb" />

                                        </div>

                                        <span className="win-switch-label">{useGate ? "Вкл" : "Откл"}</span>

                                      </div>

                                    </div>

                                  ),

                                },

                                {

                                  icon: <LayoutTemplate size={16} />,

                                  title: (preset === "all-in-one" || components.includes("node"))
                                    ? "Маскировочный веб-сайт (Decoy Fallback)"
                                    : "Сайт-заглушка для панели (Gate Camouflage)",

                                  description: (preset === "all-in-one" || components.includes("node"))
                                    ? "Посетители и сканеры без Reality-ключа видят легитимный сайт-визитку вместо админки и Reality-ноды (Fallback на 443)"
                                    : "Сайт-заглушка для Security Gate: скрывает админ-панель за нейтральной страницей для посетителей без секретного пути (Gate)",

                                  action: (

                                    <div

                                      className={`win-switch ${useCamouflage ? "active" : ""}`}

                                      onClick={() => setUseCamouflage(!useCamouflage)}

                                    >

                                      <div className="win-switch-track">

                                        <div className="win-switch-thumb" />

                                      </div>

                                      <span className="win-switch-label">{useCamouflage ? "Вкл" : "Откл"}</span>

                                    </div>

                                  ),

                                },

                                {

                                  icon: <Cloud size={16} />,

                                  title: "Cloudflare DNS-01 API (Wildcard SSL)",

                                  description: `Выпуск Wildcard (*.${panelDomain && panelDomain.includes(".") ? panelDomain.split(".").slice(-2).join(".") : "domain.com"}) без открытого порта 80. Работает даже за Cloudflare Proxy.`,

                                  action: (

                                    <div

                                      className={`win-switch ${useCloudflareDns ? "active" : ""}`}

                                      onClick={() => setUseCloudflareDns(!useCloudflareDns)}

                                    >

                                      <div className="win-switch-track">

                                        <div className="win-switch-thumb" />

                                      </div>

                                      <span className="win-switch-label">{useCloudflareDns ? "Вкл" : "Откл"}</span>

                                    </div>

                                  ),

                                },

                                {

                                  icon: <ShieldCheck size={16} />,

                                  title: "Системный файрвол (UFW)",

                                  description: "Автоматически открывает порты 80, 443 и SSH, блокируя нежелательный доступ",

                                  action: (

                                    <div

                                      className={`win-switch ${useUfw ? "active" : ""}`}

                                      onClick={() => setUseUfw(!useUfw)}

                                    >

                                      <div className="win-switch-track">

                                        <div className="win-switch-thumb" />

                                      </div>

                                      <span className="win-switch-label">{useUfw ? "Вкл" : "Откл"}</span>

                                    </div>

                                  ),

                                },

                                ...((preset === "all-in-one" || components.includes("panel") || preset === "panel-only") ? [
                                  {
                                    icon: <Cpu size={16} />,
                                    title: "Оптимизация производительности (RAM Boost & Sockets)",
                                    description: "Valkey через Unix Domain Socket (без TCP loopback оверхеда), 512MB shared memory для Postgres, ulimits 1M дескрипторов и тюнинг swappiness ядра (Рекомендуется).",
                                    action: (
                                      <div
                                        className={`win-switch ${optimizePerformance ? "active" : ""}`}
                                        onClick={() => setOptimizePerformance(!optimizePerformance)}
                                      >
                                        <div className="win-switch-track">
                                          <div className="win-switch-thumb" />
                                        </div>
                                        <span className="win-switch-label">{optimizePerformance ? "Вкл" : "Откл"}</span>
                                      </div>
                                    ),
                                  },
                                ] : []),

                                ...((preset === "all-in-one" || components.includes("node")) ? [
                                  {
                                    icon: <Radio size={16} />,
                                    title: "Блокировать BitTorrent трафик (Torrent Blocker)",
                                    description: "Защищает VPS от жалоб правообладателей (DMCA) и бана хостингом. Блокирует BitTorrent и DHT на уровне Xray.",
                                    action: (
                                      <div
                                        className={`win-switch ${torrentBlocker ? "active" : ""}`}
                                        onClick={() => setTorrentBlocker(!torrentBlocker)}
                                      >
                                        <div className="win-switch-track">
                                          <div className="win-switch-thumb" />
                                        </div>
                                        <span className="win-switch-label">{torrentBlocker ? "Вкл" : "Откл"}</span>
                                      </div>
                                    ),
                                  },
                                  {
                                    icon: <ShieldAlert size={16} />,
                                    title: "Блокировать спам-порты (SMTP 25/465/587)",
                                    description: "Предотвращает рассылку почтового спама и защищает IP сервера от попадания в спам-базы Spamhaus/CBL.",
                                    action: (
                                      <div
                                        className={`win-switch ${blockSpamPorts ? "active" : ""}`}
                                        onClick={() => setBlockSpamPorts(!blockSpamPorts)}
                                      >
                                        <div className="win-switch-track">
                                          <div className="win-switch-thumb" />
                                        </div>
                                        <span className="win-switch-label">{blockSpamPorts ? "Вкл" : "Откл"}</span>
                                      </div>
                                    ),
                                  },
                                  {
                                    icon: <Zap size={16} />,
                                    title: "Ядро Xray-ноды (Xray Core Engine)",
                                    description: "Анти-ТСПУ форк Jolymmiles: поддержка X25519MLKEM768 и маскировка TLS фингерпринтов.",
                                    action: (
                                      <WinSelect
                                        value={xrayCoreType}
                                        onChange={(v) => setXrayCoreType(v as "official" | "jolymmiles")}
                                        options={[
                                          { value: "jolymmiles", label: "Jolymmiles Anti-TSPU" },
                                          { value: "official", label: "XTLS / Xray-core" },
                                        ]}
                                        style={{ minWidth: "190px" }}
                                      />
                                    ),
                                  },
                                ] : []),

                              ]}

                            >

                              {useCamouflage && (preset === "all-in-one" || components.includes("node")) && (
                                <div style={{ padding: "14px 16px", background: "var(--win-fill-card-secondary)", borderTop: "1px solid var(--win-stroke-card)", display: "flex", flexDirection: "column", gap: "10px" }}>
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                                    <div>
                                      <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--win-text-primary)" }}>
                                        Шаблон маскировочного сайта (Decoy / SelfSteal)
                                      </div>
                                      <div style={{ fontSize: "12px", color: "var(--win-text-secondary)" }}>
                                        Шаблон сайта из каталога eGames или автоматическое клонирование внешнего ресурса
                                      </div>
                                    </div>
                                    <WinSelect
                                      value={decoyTemplate}
                                      onChange={setDecoyTemplate}
                                      options={[
                                        { value: "random", label: "Случайный шаблон из каталога (Рекомендуется)" },
                                        { value: "it_corp", label: "Корпоративный IT-сайт (ИТ-компания, SaaS)" },
                                        { value: "ecommerce", label: "Интернет-магазин & Сервисы (E-Commerce)" },
                                        { value: "portfolio", label: "Персональное портфолио / Блог" },
                                        { value: "clone", label: "Клонировать существующий сайт (ввод URL)" },
                                      ]}
                                      style={{ minWidth: "260px" }}
                                    />
                                  </div>
                                  {decoyTemplate === "clone" && (
                                    <div style={{ marginTop: "2px" }}>
                                      <input
                                        type="text"
                                        className="win-textbox"
                                        placeholder="https://example.com (введите URL сайта для клонирования)"
                                        style={{ width: "100%" }}
                                        value={decoyCloneUrl}
                                        onChange={(e) => setDecoyCloneUrl(e.target.value.trim())}
                                      />
                                      <div style={{ fontSize: "11px", color: "var(--win-text-tertiary)", marginTop: "4px" }}>
                                        Укажите полный адрес легитимного веб-сайта. Скрипт создаст точную локальную копию (HTML, CSS, изображения).
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {useCloudflareDns && (

                                <div style={{ padding: "12px 16px", background: "var(--win-fill-card-secondary)", borderTop: "1px solid var(--win-stroke-card)", display: "flex", flexDirection: "column", gap: "6px" }}>

                                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <PasswordInput
                                      placeholder="Cloudflare API Token (Zone:DNS:Edit)"
                                      style={{ flex: 1 }}
                                      value={cloudflareToken}
                                      onChange={(e) => setCloudflareToken(e.target.value.trim())}
                                    />
                                  </div>

                                  <span style={{ fontSize: "11px", color: "var(--win-text-tertiary)" }}>

                                    Токен создается в панели Cloudflare: My Profile → API Tokens → Create Token (шаблон: Edit zone DNS).

                                  </span>

                                </div>

                              )}

                            </SettingsExpander>

                          </div>

                        </div>

                      </>

                    )}

                  </div>

                )}



                {/* STEP 3: DEPLOYMENT & TERMINAL */}
                {step === 3 && (
                  <div key="step-3" className={`step-enter ${stepDirection === "forward" ? "step-forward" : "step-backward"}`}>

                    {/* Method Choice */}

                    <div className="settings-group">

                      <div className="settings-group-title">Способ развертывания</div>

                      <div className="settings-card-group">


                        <div className="settings-card-row">

                          <div className="settings-card-info">

                            <div className="settings-card-icon">

                              <Server size={18} />

                            </div>

                            <div className="settings-card-text">

                              <div className="settings-card-title">Автоматическая установка на удаленный Linux VPS</div>

                              <div className="settings-card-desc">

                                Подключение по SSH, создание Swap файла, настройка Docker и запуск Remnawave в 1 клик

                              </div>

                            </div>

                          </div>

                          <div className="settings-card-action">

                            <div

                              className={`win-switch ${deployMode === "remote" ? "active" : ""}`}

                              onClick={() => setDeployMode(deployMode === "remote" ? "generate" : "remote")}

                            >

                              <div className="win-switch-track">

                                <div className="win-switch-thumb" />

                              </div>

                              <span className="win-switch-label">

                                {deployMode === "remote" ? "SSH" : "Файлы"}

                              </span>

                            </div>

                          </div>

                        </div>

                      </div>

                    </div>



                    {/* Quick Prefill from Saved Servers */}

                    {deployMode === "remote" && savedServers.length > 0 && (

                      <div className="settings-group">

                        <div className="settings-group-title">Использовать сохранённый сервер</div>

                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>

                          {savedServers.map((srv) => (

                            <button

                              key={srv.id}

                              className="win-button"

                              onClick={() => handlePrefillFromServer(srv)}

                            >

                              <Server size={13} />

                              <span>{srv.label || srv.host}</span>

                              <span style={{ fontSize: "11px", color: "var(--win-text-tertiary)" }}>

                                ({srv.host})

                              </span>

                            </button>

                          ))}

                        </div>

                      </div>

                    )}



                    {/* SSH Credentials if Remote */}

                    {deployMode === "remote" ? (

                      <div className="settings-group">

                        <div className="settings-group-title">Параметры подключения SSH</div>

                        <div className="settings-card-group">

                          <div className="settings-card-row" style={{ flexWrap: "wrap", gap: "12px" }}>

                            <div style={{ display: "flex", gap: "12px", flex: 1, minWidth: "300px" }}>

                              <div style={{ flex: 2 }}>

                                <div className="hw-spec-label">IP адрес или хост</div>

                                <input

                                  type="text"

                                  className="win-textbox"

                                  style={{ width: "100%" }}

                                  placeholder="194.87.100.25"

                                  value={sshHost}

                                  onChange={(e) => {
                                    setSshHost(e.target.value.trim());
                                    setSshStatus(null);
                                    setWizardIPResult(null);
                                  }}

                                />

                              </div>

                              <div style={{ width: "80px" }}>

                                <div className="hw-spec-label">Порт</div>

                                <input

                                  type="number"

                                  className="win-textbox"

                                  style={{ width: "100%", minWidth: "auto" }}

                                  value={sshPort}

                                  onChange={(e) => setSshPort(parseInt(e.target.value) || 22)}

                                />

                              </div>

                            </div>



                            <div style={{ display: "flex", gap: "12px", flex: 1, minWidth: "300px" }}>

                              <div style={{ width: "120px" }}>

                                <div className="hw-spec-label">Пользователь</div>

                                <input

                                  type="text"

                                  className="win-textbox"

                                  style={{ width: "100%", minWidth: "auto" }}

                                  value={sshUser}

                                  onChange={(e) => setSshUser(e.target.value)}

                                />

                              </div>

                              <div style={{ flex: 1 }}>

                                <div className="hw-spec-label">Пароль root</div>

                                <PasswordInput
                                  placeholder="Пароль root"
                                  value={sshPass}
                                  onChange={(e) => setSshPass(e.target.value)}
                                />

                              </div>

                            </div>

                          </div>



                          {/* Row: SSH Key (Optional) */}

                          <div className="settings-card-row" style={{ alignItems: "center" }}>

                            <div style={{ flex: 1 }}>

                              <div className="hw-spec-label">Приватный SSH-ключ (опционально, если вход по ключу)</div>

                              <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "4px" }}>

                                <input

                                  type="text"

                                  className="win-textbox"

                                  style={{ flex: 1 }}

                                  placeholder="Путь к id_rsa / id_ed25519 (например: C:\Users\user\.ssh\id_ed25519)"

                                  value={sshKey}

                                  onChange={(e) => setSshKey(e.target.value)}

                                />

                                <button

                                  type="button"

                                  className="win-button"

                                  onClick={async () => {

                                    try {

                                      const keyPath = await SelectSSHKeyFile();

                                      if (keyPath) {

                                        setSshKey(keyPath);

                                        addToast("info", "Выбран SSH-ключ: " + keyPath);

                                      }

                                    } catch (e) {

                                      console.error(e);

                                    }

                                  }}

                                  style={{ height: "30px", whiteSpace: "nowrap" }}

                                >

                                  <Key size={13} />

                                  <span>Выбрать файл...</span>

                                </button>

                                {sshKey && (

                                  <WinTooltip content="Очистить путь к ключу">
                                    <button
                                      type="button"
                                      className="win-button"
                                      onClick={() => setSshKey("")}
                                      style={{ height: "30px", padding: "0 8px" }}
                                    >
                                      <X size={13} />
                                    </button>
                                  </WinTooltip>

                                )}

                              </div>

                            </div>

                          </div>



                          {/* SSH Test & IP Block Check Action Row */}

                          <div className="settings-card-row" style={{ flexWrap: "wrap", gap: "10px" }}>

                            <div className="settings-card-info" style={{ flex: "0 0 auto", display: "flex", gap: "8px", flexWrap: "wrap" }}>

                              <button

                                className="win-button"

                                disabled={!sshHost || (!sshPass && !sshKey) || sshLoading}

                                onClick={handleTestSSH}

                              >

                                {sshLoading ? (

                                  <>

                                    <RefreshCw size={14} className="animate-spin" />

                                    <span>Опрос сервера...</span>

                                  </>

                                ) : (

                                  <>

                                    <Server size={14} />

                                    <span>Проверить соединение и железо</span>

                                  </>

                                )}

                              </button>

                              <button

                                type="button"

                                className="win-button"

                                disabled={!sshHost || wizardIPChecking}

                                onClick={handleCheckWizardIP}

                                title="Проверить доступность IP-адреса из РФ (проверка блокировки ТСПУ / РКН)"

                                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}

                              >

                                {wizardIPChecking ? (

                                  <>

                                    <RefreshCw size={14} className="animate-spin" />

                                    <span>Диагностика ТСПУ...</span>

                                  </>

                                ) : (

                                  <>

                                    <ShieldAlert size={14} style={{ color: "#38bdf8" }} />

                                    <span>Проверить доступность из РФ</span>

                                  </>

                                )}

                              </button>

                            </div>

                            <div className="settings-card-action">

                              {sshStatus && (

                                <span

                                  style={{

                                    fontSize: "12px",

                                    padding: "4px 10px",

                                    borderRadius: "12px",

                                    fontWeight: 600,

                                    background: sshStatus.success ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",

                                    color: sshStatus.success ? "#34d399" : "#f87171",

                                    border: `1px solid ${sshStatus.success ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,

                                    display: "inline-flex",

                                    alignItems: "center",

                                    gap: "6px",

                                  }}

                                >

                                  {sshStatus.success ? <Check size={12} /> : <AlertTriangle size={12} />}

                                  <span>{sshStatus.success ? "Соединение установлено" : "Ошибка подключения"}</span>

                                </span>

                              )}

                            </div>

                          </div>

                          {/* Wizard IP Check Result Card */}
                          {wizardIPResult && (
                            <div style={{ padding: "0 16px 12px 16px" }}>
                              <div className={`ip-check-card ${wizardIPResult.status}`}>
                                <div className="ip-check-header">
                                  <div className="ip-check-verdict-group">
                                    <span className={`ip-check-badge ${wizardIPResult.status}`}>
                                      {wizardIPResult.status === "clean" ? (
                                        <>
                                          <CheckCircle2 size={12} />
                                          <span>Чистый IP · Доступен в РФ</span>
                                        </>
                                      ) : wizardIPResult.status === "blocked" ? (
                                        <>
                                          <AlertTriangle size={12} />
                                          <span>Блокировка ТСПУ / РКН</span>
                                        </>
                                      ) : wizardIPResult.status === "partial" ? (
                                        <>
                                          <AlertCircle size={12} />
                                          <span>Частичная доступность</span>
                                        </>
                                      ) : (
                                        <>
                                          <AlertOctagon size={12} />
                                          <span>Хост недоступен</span>
                                        </>
                                      )}
                                    </span>
                                    <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--win-text-primary)" }}>
                                      {wizardIPResult.host}:{wizardIPResult.port}
                                    </span>
                                  </div>

                                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                    {wizardIPResult.isp_info && (
                                      <span className="server-chip" style={{ fontSize: "11px" }}>
                                        <Server size={10} />
                                        <span>{wizardIPResult.isp_info}</span>
                                      </span>
                                    )}
                                    {wizardIPResult.location_info && (
                                      <span className="server-chip" style={{ fontSize: "11px" }}>
                                        <MapPin size={10} />
                                        <span>{wizardIPResult.location_info}</span>
                                      </span>
                                    )}
                                    {wizardIPResult.is_vpn_detected && wizardIPResult.client_country && (
                                      <span
                                        className="server-chip"
                                        style={{
                                          fontSize: "11px",
                                          color: "#38bdf8",
                                          borderColor: "rgba(56, 189, 248, 0.35)",
                                          background: "rgba(56, 189, 248, 0.08)",
                                        }}
                                        title={`Ваш ПК подключен через VPN (${wizardIPResult.client_country})`}
                                      >
                                        <Globe size={10} />
                                        <span>VPN: {wizardIPResult.client_country}</span>
                                      </span>
                                    )}
                                    <WinTooltip content="Закрыть отчет">
                                      <button
                                        type="button"
                                        className="win-button"
                                        style={{ height: "22px", padding: "0 6px", fontSize: "11px" }}
                                        onClick={() => setWizardIPResult(null)}
                                      >
                                        <X size={11} />
                                      </button>
                                    </WinTooltip>
                                  </div>
                                </div>

                                <p className="ip-check-summary">{wizardIPResult.summary}</p>

                                {/* Multi-Port Breakdown or Legacy Probes Row */}
                                {wizardIPResult.port_details && wizardIPResult.port_details.length > 0 ? (
                                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                                    {wizardIPResult.port_details.map((pd: any, pdIdx: number) => (
                                      <div key={pdIdx} className="ip-port-detail-box">
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                                          <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--win-text-primary)" }}>
                                            {pd.protocol}
                                          </span>
                                          <span className={`ip-check-badge ${pd.status}`} style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                                            {pd.status === "clean" ? "Доступен" : pd.status === "blocked" ? "Блокировка ТСПУ" : pd.status === "partial" ? "Частично" : "Офлайн"}
                                          </span>
                                        </div>
                                        <div className="ip-probe-pills-row">
                                          {pd.probes.map((pr: any, pIdx: number) => {
                                            const isRef = pr.country_code === "de";
                                            const pillClass = isRef ? "ref" : pr.success ? "ok" : "fail";
                                            return (
                                              <span key={pIdx} className={`ip-probe-pill ${pillClass}`} title={pr.error || `Задержка: ${pr.latency_ms} ms`}>
                                                {pr.success ? <Check size={10} /> : <X size={10} />}
                                                <span>{pr.location}: {pr.success ? `${pr.latency_ms} ms` : (pr.error || "Сбой")}</span>
                                              </span>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : wizardIPResult.probes && wizardIPResult.probes.length > 0 ? (
                                  <div className="ip-probe-pills-row">
                                    {wizardIPResult.probes.map((pr: any, pIdx: number) => {
                                      const isRef = pr.country_code === "de";
                                      const pillClass = isRef ? "ref" : pr.success ? "ok" : "fail";
                                      return (
                                        <span key={pIdx} className={`ip-probe-pill ${pillClass}`} title={pr.error || `Задержка: ${pr.latency_ms} ms`}>
                                          {pr.success ? <Check size={10} /> : <X size={10} />}
                                          <span>{pr.location}: {pr.success ? `${pr.latency_ms} ms` : (pr.error || "Сбой")}</span>
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          )}

                          {/* Dedicated Error Callout if SSH connection failed */}

                          {sshStatus && !sshStatus.success && (

                            <div

                              style={{

                                padding: "12px 18px",

                                background: "rgba(239, 68, 68, 0.08)",

                                borderBottom: "1px solid rgba(239, 68, 68, 0.2)",

                                borderLeft: "3.5px solid #ef4444",

                                display: "flex",

                                alignItems: "flex-start",

                                gap: "10px",

                                fontSize: "12px",

                                color: "var(--win-text-primary)",

                                lineHeight: 1.45,

                              }}

                            >

                              <AlertTriangle size={16} style={{ color: "#ef4444", flexShrink: 0, marginTop: "2px" }} />

                              <div style={{ wordBreak: "break-word" }}>

                                <strong style={{ color: "#f87171" }}>Не удалось подключиться по SSH:</strong>{" "}

                                <span>{sshStatus.error}</span>

                              </div>

                            </div>

                          )}



                          {/* Hardware Specs Display */}

                          {sshStatus && sshStatus.success && (

                            <div className="hw-specs-grid">

                              <div className="hw-spec-item">

                                <span className="hw-spec-label">Операционная система</span>

                                <span className="hw-spec-val">{sshStatus.os || "Linux"}</span>

                              </div>

                              <div className="hw-spec-item">

                                <span className="hw-spec-label">Процессор (vCPU)</span>

                                <span className="hw-spec-val">{sshStatus.cpu || "—"}</span>

                              </div>

                              <div className="hw-spec-item">

                                <span className="hw-spec-label">Оперативная память</span>

                                <span className="hw-spec-val">{sshStatus.ram || "—"}</span>

                              </div>

                              <div className="hw-spec-item">

                                <span className="hw-spec-label">Статус проверки</span>

                                <span className="hw-spec-val">Доступ подтвержден</span>

                              </div>

                            </div>

                          )}

                        </div>

                      </div>

                    ) : (

                      /* Local Generation Folder */

                      <div className="settings-group">

                        <div className="settings-group-title">Папка для сохранения конфигурации</div>

                        <div className="settings-card-group">

                          <div className="settings-card-row">

                            <div className="settings-card-info">

                              <div className="settings-card-icon">

                                <Folder size={18} />

                              </div>

                              <div className="settings-card-text">

                                <div className="settings-card-title">Директория экспорта</div>

                                <div className="settings-card-desc">{outDir}</div>

                              </div>

                            </div>

                            <div className="settings-card-action">

                              <button className="win-button" onClick={handleBrowseFolder}>

                                Выбрать папку...

                              </button>

                            </div>

                          </div>

                        </div>

                      </div>

                    )}



                    {/* Deployment Parameters Summary Card */}
                    {(() => {
                      type SummaryTile = {
                        key: string;
                        label: string;
                        value: string;
                        icon: React.ReactNode;
                        accent?: boolean;
                        mono?: boolean;
                      };

                      const tiles: SummaryTile[] = [
                        {
                          key: "topology",
                          label: "Режим топологии",
                          value: portMode === "stealth443" ? "eGames Stealth 443 · Single Port" : "Классический · 2222 / 443",
                          icon: <Network size={14} style={{ color: "var(--win-accent)" }} />,
                        },
                      ];

                      if (preset !== "node-only" && components.includes("panel")) {
                        tiles.push({
                          key: "admin",
                          label: "Суперадминистратор панели",
                          value:
                            adminCreationMode === "auto"
                              ? "Автогенерация · 28 симв."
                              : adminCreationMode === "custom"
                              ? `Логин: ${adminUsername.trim() || "admin"}`
                              : "Вручную при первом входе",
                          icon: <KeyRound size={14} style={{ color: "var(--win-accent)" }} />,
                          accent: true,
                        });
                      } else if (components.includes("node")) {
                        tiles.push({
                          key: "core",
                          label: "Ядро Xray ноды",
                          value: xrayCoreType === "jolymmiles" ? "Jolymmiles Xray (Anti-DPI)" : "Official Xray-core",
                          icon: <Cpu size={14} style={{ color: "var(--win-accent)" }} />,
                          accent: true,
                        });
                      }

                      if (panelDomain) {
                        tiles.push({
                          key: "panel-domain",
                          label: "Домен панели",
                          value: panelDomain,
                          icon: <Globe size={14} style={{ color: "var(--win-status-success)" }} />,
                          mono: true,
                        });
                      }

                      if (components.includes("subscription") && subDomain) {
                        tiles.push({
                          key: "sub-domain",
                          label: "Домен подписок",
                          value: subDomain,
                          icon: <Link2 size={14} style={{ color: "var(--win-status-success)" }} />,
                          mono: true,
                        });
                      }

                      const chips: { label: string; icon: React.ReactNode; highlight?: boolean }[] = [
                        {
                          label: proxy === "nginx" ? "Proxy: Nginx" : "Proxy: Caddy 2",
                          icon: <Layers size={11} />,
                        },
                      ];
                      if (components.includes("node") && preset !== "node-only") {
                        chips.push({
                          label: xrayCoreType === "jolymmiles" ? "Xray: Jolymmiles" : "Xray: Official",
                          icon: <Cpu size={11} />,
                        });
                      }
                      if (useCamouflage) {
                        chips.push({ label: "Маскировка", icon: <Shield size={11} />, highlight: true });
                      }
                      if (useUfw || stealthDrop) {
                        chips.push({ label: "UFW / Stealth", icon: <ShieldCheck size={11} />, highlight: true });
                      }
                      if (optimizePerformance) {
                        chips.push({ label: "RAM + Valkey", icon: <Zap size={11} /> });
                      }
                      if (useCloudflareDns) {
                        chips.push({ label: "Cloudflare DNS", icon: <Cloud size={11} /> });
                      }

                      const presetTitle =
                        preset === "all-in-one"
                          ? "All-in-One"
                          : preset === "panel-only"
                          ? "Мастер-панель"
                          : preset === "node-only"
                          ? "Edge Нода"
                          : "Своя сборка";

                      return (
                        <div className="settings-group" style={{ marginTop: "12px" }}>
                          <div
                            style={{
                              background: "var(--win-card-bg)",
                              border: "1px solid var(--win-card-stroke)",
                              borderRadius: "10px",
                              overflow: "hidden",
                              boxShadow: "var(--win-card-shadow)",
                            }}
                          >
                            {/* Header Bar */}
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "12px",
                                padding: "11px 16px",
                                borderBottom: "1px solid var(--win-card-row-border)",
                                background: "var(--win-table-header-bg)",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                                <div
                                  style={{
                                    width: "28px",
                                    height: "28px",
                                    borderRadius: "7px",
                                    background: "var(--win-accent-subtle)",
                                    border: "1px solid var(--win-accent-stroke)",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    flexShrink: 0,
                                  }}
                                >
                                  <Sliders size={14} style={{ color: "var(--win-accent)" }} />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--win-text-primary)", lineHeight: 1.25 }}>
                                    Сводка параметров перед запуском
                                  </div>
                                  <div
                                    style={{
                                      fontSize: "11.5px",
                                      color: "var(--win-text-tertiary)",
                                      fontFamily: "var(--win-font-mono)",
                                      whiteSpace: "nowrap",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      marginTop: "1px",
                                    }}
                                  >
                                    {deployMode === "remote"
                                      ? `SSH -> ${sshHost || "сервер не указан"}:${sshPort || 22}`
                                      : `Локальный вывод -> ${outDir || "./out"}`}
                                  </div>
                                </div>
                              </div>

                              <span
                                style={{
                                  fontSize: "11.5px",
                                  fontWeight: 600,
                                  color: "var(--win-accent)",
                                  background: "var(--win-accent-subtle)",
                                  border: "1px solid var(--win-accent-stroke)",
                                  borderRadius: "999px",
                                  padding: "3px 10px",
                                  whiteSpace: "nowrap",
                                  flexShrink: 0,
                                }}
                              >
                                {presetTitle}
                              </span>
                            </div>

                            {/* Balanced Tiles Grid */}
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                                gap: "10px",
                                padding: "14px 16px",
                              }}
                            >
                              {tiles.map((item, idx) => {
                                const spanFull = tiles.length % 2 === 1 && idx === tiles.length - 1;
                                return (
                                  <div
                                    key={item.key}
                                    style={{
                                      gridColumn: spanFull ? "1 / -1" : undefined,
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "10px",
                                      padding: "10px 12px",
                                      background: "var(--win-kpi-bg)",
                                      border: "1px solid var(--win-kpi-border)",
                                      borderRadius: "8px",
                                      minWidth: 0,
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: "28px",
                                        height: "28px",
                                        borderRadius: "6px",
                                        background: "var(--win-icon-bg)",
                                        border: "1px solid var(--win-icon-stroke)",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        flexShrink: 0,
                                      }}
                                    >
                                      {item.icon}
                                    </div>
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div
                                        style={{
                                          fontSize: "11px",
                                          color: "var(--win-text-tertiary)",
                                          marginBottom: "2px",
                                          whiteSpace: "nowrap",
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                        }}
                                      >
                                        {item.label}
                                      </div>
                                      <div
                                        title={item.value}
                                        style={{
                                          fontSize: "13px",
                                          fontWeight: 600,
                                          color: item.accent ? "var(--win-accent)" : "var(--win-text-primary)",
                                          fontFamily: item.mono ? "var(--win-font-mono)" : undefined,
                                          whiteSpace: "nowrap",
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                        }}
                                      >
                                        {item.value}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Active Options Chips Footer */}
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                alignItems: "center",
                                gap: "6px",
                                padding: "10px 16px 12px",
                                borderTop: "1px solid var(--win-card-row-border)",
                                background: "var(--win-subtab-bar-bg)",
                              }}
                            >
                              {chips.map((chip) => (
                                <span
                                  key={chip.label}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "5px",
                                    fontSize: "11.5px",
                                    fontWeight: 500,
                                    color: chip.highlight ? "var(--win-status-success)" : "var(--win-text-secondary)",
                                    background: chip.highlight ? "var(--win-status-success-bg)" : "var(--win-chip-bg)",
                                    border: `1px solid ${chip.highlight ? "rgba(108, 203, 95, 0.25)" : "var(--win-chip-border)"}`,
                                    borderRadius: "999px",
                                    padding: "3px 9px",
                                  }}
                                >
                                  {chip.icon}
                                  <span>{chip.label}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Launch Button */}
                    <div style={{ marginTop: "16px", marginBottom: "8px", display: "flex", justifyContent: "flex-end" }}>

                      <button

                        className="win-button primary"

                        style={{ height: "36px", padding: "0 22px", fontSize: "14px" }}

                        disabled={isDeploying || (deployMode === "remote" && (!sshHost || (!sshPass && !sshKey)))}

                        onClick={handleStart}

                      >

                        {isDeploying ? (

                          <>

                            <RefreshCw size={15} className="animate-spin" />

                            <span>Выполняется установка...</span>

                          </>

                        ) : deployMode === "remote" ? (

                          <>

                            <Play size={15} />

                            <span>Запустить установку на сервере</span>

                          </>

                        ) : (

                          <>

                            <Folder size={15} />

                            <span>Сгенерировать файлы конфигурации</span>

                          </>

                        )}

                      </button>

                    </div>



                    {/* Success Hero Card after deploy */}

                    {deployFinished && deploySuccess && (

                      <div className="hero-success-card">

                        <div className="hero-success-header">

                          <div className="hero-success-icon">

                            <CheckCircle2 size={24} />

                          </div>

                          <div>
                            <div className="hero-success-title">
                              {deployMode === "generate"
                                ? "Конфигурационные файлы успешно сгенерированы!"
                                : preset === "node-only"
                                ? "Xray Reality Нода успешно развернута!"
                                : preset === "all-in-one"
                                ? "Стек Remnawave (Панель + Нода) успешно развернут!"
                                : "Панель Remnawave успешно развернута!"}
                            </div>
                            <div className="hero-success-desc">
                              {deployMode === "generate"
                                ? "Архитектура подготовлена в выбранной папке: перенесите файлы на VPS и выполните ./deploy.sh."
                                : preset === "node-only"
                                ? "Контейнер remnanode запущен, защита от ТСПУ активна, нода подключена к панели."
                                : preset === "all-in-one"
                                ? "Весь стек развернут, база данных настроена, Reality нода привязана к панели."
                                : "Все контейнеры запущены, база данных инициализирована, SSL сертификат получен."}
                            </div>
                          </div>

                        </div>



                        {deployMode !== "generate" && deployedWebUrl && preset !== "node-only" && (

                          <div className="hero-link-box">

                            <span>{deployedWebUrl}</span>

                            <button

                              className="win-button"

                              style={{ height: "26px", padding: "0 8px", fontSize: "11px" }}

                              onClick={() => handleCopy(deployedWebUrl, "Адрес панели", "deployed-web-url")}

                            >

                              {copiedKey === "deployed-web-url" ? (
                                <>
                                  <Check size={12} style={{ color: "#34d399" }} />
                                  <span style={{ color: "#34d399", fontWeight: 600 }}>Скопировано!</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} />
                                  <span>Копировать</span>
                                </>
                              )}

                            </button>

                          </div>

                        )}

                        {deployMode !== "generate" && (deployedAdminUser || deployedAdminPass || deployedSubUrl) && preset !== "node-only" && deployedAdminMode !== "manual" && (
                          <div
                            style={{
                              margin: "12px 0",
                              padding: "14px 16px",
                              background: "var(--win-fill-card-secondary)",
                              border: "1px solid var(--win-stroke-card)",
                              borderRadius: "8px",
                              display: "flex",
                              flexDirection: "column",
                              gap: "10px",
                            }}
                          >
                            <div style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--win-accent)", display: "flex", alignItems: "center", gap: "6px" }}>
                              <Shield size={14} />
                              <span>Учетные данные доступа к системе</span>
                              {portMode === "stealth443" && (
                                <span
                                  style={{
                                    marginLeft: "auto",
                                    fontSize: "11px",
                                    padding: "2px 8px",
                                    borderRadius: "10px",
                                    background: "rgba(96, 205, 255, 0.12)",
                                    color: "var(--win-accent)",
                                    border: "1px solid rgba(96, 205, 255, 0.25)",
                                  }}
                                >
                                  eGames Stealth 443
                                </span>
                              )}
                            </div>

                            {deployedAdminUser && (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px" }}>
                                <span style={{ color: "var(--win-text-secondary)" }}>Логин суперадминистратора:</span>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                  <code style={{ background: "var(--win-chip-bg)", padding: "2px 8px", borderRadius: "4px", fontWeight: 600 }}>
                                    {deployedAdminUser}
                                  </code>
                                  <button
                                    className="win-button"
                                    style={{ height: "24px", padding: "0 8px", fontSize: "11px" }}
                                    onClick={() => handleCopy(deployedAdminUser, "Логин", "cred-user")}
                                  >
                                    {copiedKey === "cred-user" ? (
                                      <span style={{ color: "#34d399", fontWeight: 600 }}>Скопировано!</span>
                                    ) : (
                                      <>
                                        <Copy size={11} />
                                        <span>Копировать</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}

                            {deployedAdminPass && (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px" }}>
                                <span style={{ color: "var(--win-text-secondary)" }}>Пароль администратора:</span>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                  <code style={{ background: "var(--win-chip-bg)", padding: "2px 8px", borderRadius: "4px", fontWeight: 600 }}>
                                    {showDeployedPass ? deployedAdminPass : "••••••••••••"}
                                  </code>
                                  <button
                                    className="win-button"
                                    style={{ height: "24px", padding: "0 8px", fontSize: "11px" }}
                                    onClick={() => setShowDeployedPass(!showDeployedPass)}
                                    title={showDeployedPass ? "Скрыть пароль" : "Показать пароль"}
                                  >
                                    {showDeployedPass ? <EyeOff size={11} /> : <Eye size={11} />}
                                  </button>
                                  <button
                                    className="win-button"
                                    style={{ height: "24px", padding: "0 8px", fontSize: "11px" }}
                                    onClick={() => handleCopy(deployedAdminPass, "Пароль", "cred-pass")}
                                  >
                                    {copiedKey === "cred-pass" ? (
                                      <span style={{ color: "#34d399", fontWeight: 600 }}>Скопировано!</span>
                                    ) : (
                                      <>
                                        <Copy size={11} />
                                        <span>Копировать</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}

                            {deployedSubUrl && (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px", borderTop: "1px solid var(--win-card-row-border)", paddingTop: "8px" }}>
                                <span style={{ color: "var(--win-text-secondary)" }}>Страница клиентских подписок:</span>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                  <code style={{ background: "var(--win-chip-bg)", padding: "2px 8px", borderRadius: "4px", maxWidth: "260px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {deployedSubUrl}
                                  </code>
                                  <button
                                    className="win-button"
                                    style={{ height: "24px", padding: "0 8px", fontSize: "11px" }}
                                    onClick={() => handleCopy(deployedSubUrl, "Ссылка на подписку", "cred-sub")}
                                  >
                                    {copiedKey === "cred-sub" ? (
                                      <span style={{ color: "#34d399", fontWeight: 600 }}>Скопировано!</span>
                                    ) : (
                                      <>
                                        <Copy size={11} />
                                        <span>Копировать</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {deployMode !== "generate" && deployedAdminMode === "manual" && preset !== "node-only" && (
                          <div
                            style={{
                              margin: "12px 0",
                              padding: "14px 16px",
                              background: "rgba(96, 205, 255, 0.08)",
                              border: "1px solid rgba(96, 205, 255, 0.25)",
                              borderRadius: "8px",
                              display: "flex",
                              flexDirection: "column",
                              gap: "10px",
                            }}
                          >
                            <div style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--win-accent)", display: "flex", alignItems: "center", gap: "6px" }}>
                              <User size={14} />
                              <span>Регистрация суперадминистратора в веб-панели</span>
                            </div>
                            <div style={{ fontSize: "12px", color: "var(--win-text-secondary)", lineHeight: "1.5" }}>
                              Требуется завершить регистрацию: нажмите кнопку «Открыть панель управления в браузере» ниже и укажите логин и надежный пароль в открывшейся форме первоначальной настройки Remnawave.
                            </div>
                            {deployedSubUrl && (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px", borderTop: "1px solid var(--win-card-row-border)", paddingTop: "8px" }}>
                                <span style={{ color: "var(--win-text-secondary)" }}>Страница клиентских подписок:</span>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                  <code style={{ background: "var(--win-chip-bg)", padding: "2px 8px", borderRadius: "4px", maxWidth: "260px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {deployedSubUrl}
                                  </code>
                                  <button
                                    className="win-button"
                                    style={{ height: "24px", padding: "0 8px", fontSize: "11px" }}
                                    onClick={() => handleCopy(deployedSubUrl, "Ссылка на подписку", "cred-sub")}
                                  >
                                    {copiedKey === "cred-sub" ? (
                                      <span style={{ color: "#34d399", fontWeight: 600 }}>Скопировано!</span>
                                    ) : (
                                      <>
                                        <Copy size={11} />
                                        <span>Копировать</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}



                        {preset === "node-only" && (
                          <div
                            style={{
                              margin: "12px 0",
                              padding: "14px 16px",
                              background: "var(--win-fill-card-secondary)",
                              border: "1px solid var(--win-stroke-card)",
                              borderRadius: "8px",
                              display: "flex",
                              flexDirection: "column",
                              gap: "10px",
                            }}
                          >
                            <div style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--win-accent)", display: "flex", alignItems: "center", gap: "6px" }}>
                              <Shield size={14} />
                              <span>Параметры развернутой Reality Ноды</span>
                              <span
                                style={{
                                  marginLeft: "auto",
                                  fontSize: "11px",
                                  padding: "2px 8px",
                                  borderRadius: "10px",
                                  background: "rgba(16, 185, 129, 0.12)",
                                  color: "#34d399",
                                  border: "1px solid rgba(16, 185, 129, 0.25)",
                                }}
                              >
                                Активна и защищена
                              </span>
                            </div>
                            {nodeDecoyDomain && (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px" }}>
                                <span style={{ color: "var(--win-text-secondary)" }}>Decoy-домен маскировки (SNI):</span>
                                <code style={{ background: "var(--win-chip-bg)", padding: "2px 8px", borderRadius: "4px", fontWeight: 600 }}>
                                  {nodeDecoyDomain}
                                </code>
                              </div>
                            )}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px" }}>
                              <span style={{ color: "var(--win-text-secondary)" }}>Сервер ноды (IP / Порт):</span>
                              <code style={{ background: "var(--win-chip-bg)", padding: "2px 8px", borderRadius: "4px", fontWeight: 600 }}>
                                {sshHost || "127.0.0.1"}:{nodePort || 2222}
                              </code>
                            </div>
                            {xrayCoreType && (
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", fontSize: "12px" }}>
                                <span style={{ color: "var(--win-text-secondary)" }}>Ядро Xray:</span>
                                <span style={{ fontSize: "12px", color: "var(--win-text-primary)", fontWeight: 500 }}>
                                  {xrayCoreType === "jolymmiles" ? "Jolymmiles Anti-TSPU" : "XTLS / Xray-core"}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="hero-actions-row">

                          {deployMode !== "generate" && deployedWebUrl && preset !== "node-only" && (

                            <button

                              className="win-button primary"

                              onClick={() => handleOpenBrowser(deployedWebUrl)}

                            >

                              <ExternalLink size={14} />

                              <span>Открыть панель управления в браузере</span>

                            </button>

                          )}

                          <button
                            className="win-button"
                            onClick={() => {
                              setActiveTab("servers");
                              loadServers(false);
                            }}
                          >
                            <Server size={14} />
                            <span>Перейти в «Мои серверы»</span>
                          </button>

                        </div>

                      </div>

                    )}



                    {/* Direct Windows Terminal (Unified Fluent Log Viewer) */}

                    {(logs.length > 0 || isDeploying) && (
                      <div className="win-terminal-window">
                        <div className="win-terminal-titlebar">
                          <div className="terminal-titlebar-host">
                            <TerminalIcon size={13} style={{ color: "var(--win-accent)", flexShrink: 0 }} />
                            <span className="terminal-host-text">
                              {deployMode === "remote" ? `${sshUser}@${sshHost || "vps"}` : "local-generator"}
                            </span>
                            
                          </div>

                          <div className="terminal-segmented-control">
                            <button
                              type="button"
                              className={`terminal-segment-btn ${logFilter === "all" ? "active" : ""}`}
                              onClick={() => setLogFilter("all")}
                            >
                              Все ({logs.length})
                            </button>
                            <button
                              type="button"
                              className={`terminal-segment-btn ${logFilter === "error" ? "active danger" : ""}`}
                              onClick={() => setLogFilter("error")}
                            >
                              Ошибки {terminalErrorCount > 0 && <span className="terminal-segment-badge">{terminalErrorCount}</span>}
                            </button>
                            <button
                              type="button"
                              className={`terminal-segment-btn ${logFilter === "info" ? "active" : ""}`}
                              onClick={() => setLogFilter("info")}
                            >
                              Инфо ({logs.length - terminalErrorCount})
                            </button>
                          </div>

                            <div className="terminal-search-box">
                              <Search size={12} className="terminal-search-icon" />
                              <input
                                type="text"
                                className="terminal-search-input"
                                placeholder="Поиск..."
                                value={logSearch}
                                onChange={(e) => setLogSearch(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape" && logSearch) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setLogSearch("");
                                  }
                                }}
                              />
                              {logSearch && (
                                <WinTooltip content="Очистить поиск" shortcut="Esc">
                                  <button
                                    type="button"
                                    className="terminal-search-clear"
                                    onClick={() => setLogSearch("")}
                                  >
                                    <X size={11} />
                                  </button>
                                </WinTooltip>
                              )}
                            </div>

                            <div className="terminal-actions">
                              <WinTooltip content="Скопировать логи терминала в буфер обмена">
                                <button
                                  type="button"
                                  className="terminal-mini-btn"
                                  onClick={handleCopyLogs}
                                >
                                  {copiedLogs ? <Check size={12} style={{ color: "#34d399" }} /> : <Copy size={12} />}
                                  <span>{copiedLogs ? "Скопировано" : "Копировать"}</span>
                                </button>
                              </WinTooltip>

                              <WinTooltip content="Очистить историю терминала">
                                <button
                                  type="button"
                                  className="terminal-mini-btn"
                                  onClick={() => setLogs([])}
                                >
                                  <RotateCcw size={12} />
                                  <span>Очистить</span>
                                </button>
                              </WinTooltip>
                            </div>
                          </div>

                          <div className="win-terminal-body">
                            {filteredLogs.length === 0 ? (
                              <div style={{ color: "var(--win-text-secondary)", fontSize: "12px", padding: "12px", textAlign: "center" }}>
                                {logSearch ? "Строк по вашему запросу не найдено" : "Нет записей в выбранном фильтре"}
                              </div>
                            ) : (
                              filteredLogs.map((log, idx) => {
                                const lineStatus = log.isError ? "error" : log.status === "stderr" ? "info" : log.status;
                                return (
                                  <div key={idx} className={`terminal-line ${lineStatus}`}>
                                    <span>{log.message}</span>
                                  </div>
                                );
                              })
                            )}

                            {isDeploying && (
                              <div className="terminal-line step">
                                <span>Выполняется команда...</span>
                              </div>
                            )}
                            <div ref={terminalEndRef} />
                          </div>

                          <div className="win-terminal-statusbar">
                            <span>UTF-8</span>
                            <span>
                              {deployFinished
                                ? deploySuccess
                                  ? "Готово (Успешно)"
                                  : "Завершено с ошибками"
                                : isDeploying
                                ? "Выполняется..."
                                : "Ожидание"}
                            </span>
                            <span>Показано: {filteredLogs.length} из {logs.length}</span>
                          </div>
                        </div>
                    )}

                  </div>

                )}

              </div>

            )}



            {/* ================================================================

                TAB: SAVED SERVERS

                ================================================================ */}

            {activeTab === "servers" && (

              <div key="tab-servers" className="tab-enter">

                <div className="catalog-page-header">
                  <div className="catalog-header-text">
                    <h1 className="page-title">Мои серверы</h1>
                    <p className="page-desc">
                      Управление стеком Remnawave, мониторинг системных ресурсов и логи контейнеров в реальном времени.
                    </p>
                  </div>

                  <div className="catalog-toolbar-group">
                    <WinTooltip content="Опросить состояние всех сохраненных серверов" shortcut="Ctrl+R">
                      <button
                        className="win-button"
                        disabled={Object.values(serverLoading).some(Boolean)}
                        onClick={handleInspectAllServers}
                      >
                        <RefreshCw size={13} className={Object.values(serverLoading).some(Boolean) ? "animate-spin" : ""} />
                        <span>Обновить все</span>
                      </button>
                    </WinTooltip>

                    <WinTooltip content={areAllCollapsed ? "Развернуть все серверные карточки" : "Свернуть все серверные карточки"}>
                      <button
                        className="win-button"
                        disabled={savedServers.length === 0}
                        onClick={toggleAllCollapse}
                      >
                        {areAllCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
                        <span>{areAllCollapsed ? "Развернуть все" : "Свернуть все"}</span>
                      </button>
                    </WinTooltip>

                    <div className="catalog-toolbar-divider" />

                    <WinTooltip content="Добавить уже работающий сервер вручную в каталог" shortcut="Ctrl+N">
                      <button
                        className="win-button"
                        onClick={() => {
                          setEditServerModal({
                            server: new types.SavedServer({
                              id: "srv_" + Date.now().toString(36),
                              label: "",
                              host: "",
                              port: 22,
                              username: "root",
                              web_url: "",
                              role: "master",
                              last_seen: "Только что добавлен",
                            }),
                            name: "",
                            host: "",
                            port: 22,
                            user: "root",
                            authMethod: "password",
                            password: "",
                            role: "master",
                            isExternalMaster: true,
                            webUrl: "",
                            locationCode: "",
                            decoyDomain: "",
                          });
                        }}
                      >
                        <Plus size={13} />
                        <span>Добавить вручную</span>
                      </button>
                    </WinTooltip>

                    <WinTooltip content="Открыть мастер развертывания нового сервера Remnawave">
                      <button className="win-button primary" onClick={() => setActiveTab("wizard")}>
                        <Plus size={14} />
                        <span>Развернуть новый сервер</span>
                      </button>
                    </WinTooltip>
                  </div>
                </div>



                {loadingServersList ? (

                  <div className="servers-container">

                    <ServerCardSkeleton />

                    <ServerCardSkeleton />

                  </div>

                ) : savedServers.length === 0 ? (

                  <div

                    style={{

                      padding: "48px 24px",

                      display: "flex",

                      flexDirection: "column",

                      alignItems: "center",

                      justifyContent: "center",

                      textAlign: "center",

                      background: "var(--win-card-bg)",

                      border: "1px solid var(--win-card-stroke)",

                      borderRadius: "8px",

                    }}

                  >

                    <Server size={36} style={{ color: "var(--win-text-tertiary)", marginBottom: "12px" }} />

                    <div style={{ fontSize: "15px", fontWeight: 500, marginBottom: "4px" }}>

                      Список серверов пуст

                    </div>

                    <div style={{ fontSize: "13px", color: "var(--win-text-tertiary)", marginBottom: "16px" }}>

                      После первого успешного развертывания через мастер сервер автоматически появится здесь.

                    </div>

                    <div style={{ display: "flex", gap: "10px", marginTop: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                      <button className="win-button primary" onClick={() => setActiveTab("wizard")}>
                        Перейти в Мастер развертывания
                      </button>
                      <button
                        className="win-button"
                        onClick={() => {
                          setEditServerModal({
                            server: new types.SavedServer({
                              id: "srv_" + Date.now().toString(36),
                              label: "",
                              host: "",
                              port: 22,
                              username: "root",
                              web_url: "",
                              role: "master",
                              last_seen: "Только что добавлен",
                            }),
                            name: "",
                            host: "",
                            port: 22,
                            user: "root",
                            authMethod: "password",
                            password: "",
                            role: "master",
                            isExternalMaster: true,
                            webUrl: "",
                            locationCode: "",
                            decoyDomain: "",
                          });
                        }}
                      >
                        <Server size={13} />
                        <span>Добавить существующий сервер</span>
                      </button>
                    </div>

                  </div>

                ) : (

                  <div className="servers-container">

                    {(() => {
                      const renderServerCard = (srv: types.SavedServer, isChild: boolean = false, childCount?: number, cardIndex: number = 0) => (
                        <ServerCard
                          key={srv.id}
                          srv={srv}
                          isChild={isChild}
                          childCount={childCount}
                          cardIndex={cardIndex}
                          status={serverStatus[srv.id]}
                          isLoading={Boolean(serverLoading[srv.id])}
                          isCollapsed={Boolean(collapsedServers[srv.id])}
                          isMenuOpen={activeServerMenu === srv.id}
                          subTab={serverSubTab[srv.id] || "overview"}
                          actionLoading={actionLoading}
                          isCleaningDisk={cleaningDiskServerId === srv.id}
                          savedServers={savedServers}
                          isSshCopied={copiedKey === `ssh-${srv.id}`}
                          isDecoyCopied={copiedKey === `decoy-${srv.id}`}
                          privacyMode={privacyMode}
                          {...stableServerCardActions}
                        />
                      );

                    let cardCounter = 0;
                    return (
                      <>
                        {masterServers.map((master) => {
                          const children = childNodesByMaster.get(master.id) || [];
                          const masterIdx = cardCounter++;
                          return (
                            <div key={master.id} className="server-tree-group">
                              {renderServerCard(master, false, children.length, masterIdx)}
                              {children.length > 0 && (
                                <div className="server-tree-children">
                                  {children.map((child) => renderServerCard(child, true, undefined, cardCounter++))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {standaloneServers.map((srv) => renderServerCard(srv, false, undefined, cardCounter++))}
                      </>
                    );
                  })()}

                  </div>

                )}

              </div>

            )}



            {/* ================================================================

                TAB: ABOUT

                ================================================================ */}

            {activeTab === "settings" && (() => {
              const renderSwitchControl = (checked: boolean, onToggle: () => void) => (
                <div
                  role="switch"
                  aria-checked={checked}
                  tabIndex={0}
                  className={`win-switch ${checked ? "active" : ""}`}
                  onClick={onToggle}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggle();
                    }
                  }}
                >
                  <div className="win-switch-track">
                    <div className="win-switch-thumb" />
                  </div>
                  <span className="win-switch-label">{checked ? "Вкл" : "Откл"}</span>
                </div>
              );

              return (
                <div key="tab-settings" className="tab-enter">
                  <div className="page-header">
                    <h1 className="page-title">Настройки</h1>
                    <p className="page-desc">
                      Параметры интерфейса, поведения при запуске, SSH-подключений и терминала.
                    </p>
                  </div>

                  <div className="settings-group-title">Интерфейс и запуск</div>
                  <div className="settings-card-group" style={{ marginBottom: "20px" }}>
                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><MessageSquare size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Всплывающие подсказки при наведении</div>
                          <div className="settings-card-desc">
                            Показывать пояснения и горячие клавиши при наведении курсора на кнопки и элементы панели
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">{renderSwitchControl(tooltipsEnabled, toggleTooltips)}</div>
                    </div>

                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><Layers size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Стартовая вкладка при открытии</div>
                          <div className="settings-card-desc">
                            Какой раздел открывать сразу после запуска приложения
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        <WinSelect
                          style={{ minWidth: "235px" }}
                          minMenuWidth="250px"
                          value={startupTab}
                          onChange={(val) => setStartupTab(val as "wizard" | "servers" | "last")}
                          options={[
                            { value: "wizard", label: "Мастер развертывания" },
                            { value: "servers", label: "Мои серверы" },
                            { value: "last", label: "Последняя открытая" },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><Server size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Вид карточек серверов при открытии</div>
                          <div className="settings-card-desc">
                            Начальное состояние списка карточек на вкладке «Мои серверы»
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        <WinSelect
                          style={{ minWidth: "235px" }}
                          minMenuWidth="250px"
                          value={serverCardsMode}
                          onChange={(val) => setServerCardsMode(val as "expanded" | "collapsed" | "remember")}
                          options={[
                            { value: "expanded", label: "Развернуты" },
                            { value: "collapsed", label: "Свернуты по умолчанию" },
                            { value: "remember", label: "Запоминать состояние" },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><EyeOff size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Режим скрытия данных (для скриншотов)</div>
                          <div className="settings-card-desc">
                            Маскирует IP-адреса, домены и SSH-строки в карточках серверов, не нарушая работу кнопок копирования
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        {renderSwitchControl(privacyMode, () => setPrivacyMode((p) => !p))}
                      </div>
                    </div>
                  </div>

                  <div className="settings-group-title">Сеть и SSH</div>
                  <div className="settings-card-group" style={{ marginBottom: "20px" }}>
                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><RefreshCw size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Автоопрос серверов при запуске</div>
                          <div className="settings-card-desc">
                            Автоматически проверять статус первого сервера по SSH сразу после старта программы
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        {renderSwitchControl(autoInspectOnStartup, () => setAutoInspectOnStartup((p) => !p))}
                      </div>
                    </div>

                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><Clock size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Таймаут SSH-подключения</div>
                          <div className="settings-card-desc">
                            Максимальное время ожидания ответа при установке SSH-соединения с VPS
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        <WinSelect
                          style={{ minWidth: "150px" }}
                          value={String(sshTimeoutSec)}
                          onChange={(val) => setSshTimeoutSec(parseInt(val, 10) || 10)}
                          options={[
                            { value: "5", label: "5 секунд" },
                            { value: "10", label: "10 секунд" },
                            { value: "20", label: "20 секунд" },
                            { value: "30", label: "30 секунд" },
                          ]}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="settings-group-title">Терминал и обновления</div>
                  <div className="settings-card-group">
                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><TerminalIcon size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Автопрокрутка логов терминала</div>
                          <div className="settings-card-desc">
                            Автоматически прокручивать окно терминала вниз по мере поступления новых строк
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        {renderSwitchControl(terminalAutoScroll, () => setTerminalAutoScroll((p) => !p))}
                      </div>
                    </div>

                    <div className="settings-card-row">
                      <div className="settings-card-info">
                        <div className="settings-card-icon"><Download size={18} /></div>
                        <div className="settings-card-text">
                          <div className="settings-card-title">Проверять обновления при запуске</div>
                          <div className="settings-card-desc">
                            Тихо проверять наличие новой версии на GitHub при старте и уведомлять только при выходе обновления
                          </div>
                        </div>
                      </div>
                      <div className="settings-card-action">
                        {renderSwitchControl(autoCheckUpdates, () => setAutoCheckUpdates((p) => !p))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {activeTab === "about" && (
              <div key="tab-about" className="tab-enter">
                <div className="page-header">
                  <h1 className="page-title">О программе</h1>
                  <p className="page-desc">
                    Нативное десктопное приложение для управления инфраструктурой Remnawave ({platformLabel}).
                  </p>
                </div>

                {/* Hero Header Card */}
                <div
                  style={{
                    background: "var(--win-card-bg)",
                    border: "1px solid var(--win-card-stroke)",
                    borderRadius: "10px",
                    padding: "20px 24px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "16px",
                    marginBottom: "20px",
                    boxShadow: "var(--win-card-shadow)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                    <div
                      style={{
                        width: "48px",
                        height: "48px",
                        borderRadius: "10px",
                        background: "linear-gradient(135deg, var(--win-accent-primary), #0284c7)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#ffffff",
                        boxShadow: "0 4px 14px rgba(0, 103, 192, 0.4)",
                        flexShrink: 0,
                      }}
                    >
                      <Zap size={24} />
                    </div>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span style={{ fontSize: "17px", fontWeight: 600, color: "var(--win-text-primary)" }}>
                          Remnawave Deployment & Manager Suite
                        </span>
                        <span className="preset-badge" style={{ background: "rgba(16, 185, 129, 0.15)", color: "#10b981", border: "1px solid rgba(16, 185, 129, 0.3)" }}>
                          v{appVersion} Stable
                        </span>
                      </div>
                      <div style={{ fontSize: "12.5px", color: "var(--win-text-secondary)", marginTop: "3px" }}>
                        WinUI 3 Fluent Design Edition · {platformLabel}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                    <button
                      type="button"
                      className="win-button"
                      disabled={checkingUpdate}
                      onClick={handleCheckAppUpdate}
                      style={{ height: "32px", fontSize: "12.5px" }}
                    >
                      <RefreshCw size={13} className={checkingUpdate ? "animate-spin" : ""} />
                      <span>{checkingUpdate ? "Проверка..." : "Проверить обновления"}</span>
                    </button>
                  </div>
                </div>

                {updateInfo && (
                  updateInfo.has_update ? (
                    <div className="update-card">
                      <div className="update-card-header">
                        <div className="update-card-brand">
                          <div className="update-card-icon">
                            <Download size={19} />
                          </div>
                          <div>
                            <div className="update-card-title-row">
                              <span className="update-card-title">Доступно обновление</span>
                              <span className="update-version-pill">{updateInfo.latest_version}</span>
                            </div>
                            <div className="update-meta-row">
                              {updateInfo.published_at && (
                                <>
                                  <span>
                                    Выпущено{" "}
                                    {new Date(updateInfo.published_at).toLocaleDateString("ru-RU", {
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                    })}
                                  </span>
                                </>
                              )}
                              {updateInfo.asset_size ? (
                                <>
                                  <span className="update-meta-sep">·</span>
                                  <span>{(updateInfo.asset_size / (1024 * 1024)).toFixed(1)} MB</span>
                                </>
                              ) : null}
                              {updateInfo.sha256 && (
                                <>
                                  <span className="update-meta-sep">·</span>
                                  <span className="update-sha-pill" title={`SHA-256: ${updateInfo.sha256}`}>
                                    <ShieldCheck size={12} />
                                    <span>SHA-256 проверен</span>
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="update-card-actions">
                          {updateInfo.can_self_update && updateInfo.download_url && (
                            <button
                              type="button"
                              className="win-button primary"
                              disabled={installingUpdate}
                              style={{ height: "32px", fontSize: "12.5px" }}
                              onClick={handleInstallAppUpdate}
                            >
                              <Download size={14} />
                              <span>{installingUpdate ? "Обновление..." : "Обновить сейчас"}</span>
                            </button>
                          )}
                          {updateInfo.release_url && (
                            <button
                              type="button"
                              className="win-button"
                              disabled={installingUpdate}
                              style={{ height: "32px", fontSize: "12.5px" }}
                              onClick={() => OpenBrowserURL(updateInfo.release_url)}
                            >
                              <ExternalLink size={13} />
                              <span>GitHub</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {updateProgress && (installingUpdate || updateProgress.stage === "error" || updateProgress.stage === "restarting") && (
                        <div className="update-progress-wrap">
                          <div className="update-progress-meta">
                            <span>{updateProgress.message}</span>
                            <span>{updateProgress.percent}%</span>
                          </div>
                          <div className="update-progress-track">
                            <div
                              className="update-progress-fill"
                              style={{
                                width: `${Math.max(0, Math.min(100, updateProgress.percent))}%`,
                                background: updateProgress.stage === "error" ? "var(--win-status-danger)" : undefined,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {updateInfo.release_notes && (
                        <ReleaseNotesView
                          markdown={updateInfo.release_notes}
                          onOpenLink={(url) => OpenBrowserURL(url)}
                        />
                      )}
                    </div>
                  ) : (
                    <div style={{ marginBottom: "20px" }}>
                      <InfoBar
                        severity={updateInfo.error ? "error" : "success"}
                        title={updateInfo.error ? "Ошибка проверки обновлений" : "У вас установлена последняя версия"}
                        message={updateInfo.error ? updateInfo.error : "Все компоненты системы и драйверы актуальны."}
                      />
                    </div>
                  )
                )}

                {/* Specification Group */}
                <div className="settings-group-title">Архитектура и безопасность ядра</div>
                <div className="settings-card-group" style={{ marginBottom: "20px" }}>
                  <div className="settings-card-row">
                    <div className="settings-card-info">
                      <div className="settings-card-icon">
                        <Cpu size={18} />
                      </div>
                      <div className="settings-card-text">
                        <div className="settings-card-title">Архитектура ядра</div>
                        <div className="settings-card-desc">
                          Go 1.27 + Wails v3 + React 19 + TypeScript + WebView2 Mica Composition
                        </div>
                      </div>
                    </div>
                    <div className="settings-card-action">
                      <button
                        type="button"
                        className="win-button"
                        style={{ height: "28px", fontSize: "11.5px" }}
                        onClick={handleCopySystemInfo}
                        title="Скопировать сведения о системе"
                      >
                        <Copy size={12} />
                        <span>Копировать инфо</span>
                      </button>
                    </div>
                  </div>

                  <div className="settings-card-row">
                    <div className="settings-card-info">
                      <div className="settings-card-icon">
                        <Package size={18} />
                      </div>
                      <div className="settings-card-text">
                        <div className="settings-card-title">Полная автономность</div>
                        <div className="settings-card-desc">
                          Автономный компилируемый бинарник. Все скрипты, шаблоны Nginx/Xray и SSH-драйверы встроены в EXE файл.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="settings-card-row">
                    <div className="settings-card-info">
                      <div className="settings-card-icon">
                        {vaultStatus?.enabled ? (
                          <Lock size={18} style={{ color: "var(--win-accent-primary)" }} />
                        ) : (
                          <ShieldCheck size={18} style={{ color: "#10b981" }} />
                        )}
                      </div>
                      <div className="settings-card-text">
                        <div className="settings-card-title">
                          Шифрование локальных секретов: {vaultStatus?.enabled ? "Мастер-пароль (Argon2id + AES-256-GCM)" : osProtectionLabel}
                        </div>
                        <div className="settings-card-desc">
                          {vaultStatus?.enabled
                            ? `База серверов и API-токены зашифрованы мастер-паролем. Автоблокировка: ${vaultStatus.auto_lock_minutes > 0 ? `${vaultStatus.auto_lock_minutes} мин.` : "отключена"}.`
                            : `Пароли серверов, ключи и токены защищены системным шифрованием (${osProtectionLabel}).`}
                        </div>
                      </div>
                    </div>
                    <div className="settings-card-action">
                      <button
                        type="button"
                        className="win-button"
                        style={{ height: "28px", fontSize: "11.5px" }}
                        onClick={() => setVaultSettingsOpen(true)}
                      >
                        <KeyRound size={12} />
                        <span>Настройки защиты</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Links & Community Group */}
                <div className="settings-group-title">Ресурсы и документация</div>
                <div className="settings-card-group">
                  <div className="settings-card-row">
                    <div className="settings-card-info">
                      <div className="settings-card-icon">
                        <GitBranch size={18} />
                      </div>
                      <div className="settings-card-text">
                        <div className="settings-card-title">Репозиторий GitHub</div>
                        <div className="settings-card-desc">
                          Исходный код проекта, список изменений, сообщение об ошибках
                        </div>
                      </div>
                    </div>
                    <div className="settings-card-action">
                      <button
                        type="button"
                        className="win-button"
                        style={{ height: "28px", fontSize: "11.5px" }}
                        onClick={() => OpenBrowserURL("https://github.com/XZ-LITE/remna-ui")}
                      >
                        <ExternalLink size={12} />
                        <span>Открыть GitHub</span>
                      </button>
                    </div>
                  </div>

                  <div className="settings-card-row">
                    <div className="settings-card-info">
                      <div className="settings-card-icon">
                        <BookOpen size={18} />
                      </div>
                      <div className="settings-card-text">
                        <div className="settings-card-title">Официальная документация Remnawave</div>
                        <div className="settings-card-desc">
                          Руководство пользователя, протоколы Xray, API и клиентские приложения
                        </div>
                      </div>
                    </div>
                    <div className="settings-card-action">
                      <button
                        type="button"
                        className="win-button"
                        style={{ height: "28px", fontSize: "11.5px" }}
                        onClick={() => OpenBrowserURL("https://docs.rw/overview/quick-start/")}
                      >
                        <ExternalLink size={12} />
                        <span>Документация</span>
                      </button>
                    </div>
                  </div>

                  <div className="settings-card-row">
                    <div className="settings-card-info">
                      <div className="settings-card-icon">
                        <ShieldCheck size={18} />
                      </div>
                      <div className="settings-card-text">
                        <div className="settings-card-title">Лицензия проекта</div>
                        <div className="settings-card-desc">
                          Свободное программное обеспечение с открытым исходным кодом (MIT License)
                        </div>
                      </div>
                    </div>
                    <div className="settings-card-action">
                      <span className="preset-badge">MIT</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>



        {/* ====================================================================

            Bottom Action Bar (Navigation Controls)

            ==================================================================== */}

        {activeTab === "wizard" && (

          <footer className="bottom-action-bar">

            <div className="bottom-action-left">

              {step > 1 && (
                <button className="win-button" onClick={() => changeStep(step - 1)}>
                  Назад
                </button>
              )}
            </div>

            <div className="bottom-action-right">
              {step < 3 ? (
                <button
                  className="win-button primary"
                  onClick={() => {
                    changeStep(step + 1);
                  }}
                >
                  <span>Далее: {step === 1 ? (preset === "cascade-relay" ? "Настройка каскада" : preset === "node-only" ? "Параметры ноды" : "Домен и защита") : "Развертывание"}</span>
                  <ChevronRight size={15} />
                </button>

              ) : (

                <button

                  className="win-button primary"

                  disabled={isDeploying || (deployMode === "remote" && (!sshHost || (!sshPass && !sshKey)))}

                  onClick={handleStart}

                >

                  <Play size={14} />

                  <span>{deployMode === "remote" ? "Установить на VPS" : "Сгенерировать"}</span>

                </button>

              )}

            </div>

          </footer>

        )}

      </main>



      {/* Fluent Acrylic Logs Modal Window */}
      <Suspense fallback={null}>
      {inspectModal && (

        <InspectLogsModal

          server={inspectModal.server}

          container={inspectModal.container}

          logs={inspectModal.logs}

          autoRefresh={inspectModal.autoRefresh}

          onClose={() => setInspectModal(null)}

          onRefresh={async () => {
            try {
              const out = await GetContainerLogs(inspectModal.server, inspectModal.container);
              setInspectModal((prev) => (prev ? { ...prev, logs: out || "Логи пусты." } : null));
              addToast("info", "Логи обновлены");
            } catch (e: any) {
              addToast("error", `Ошибка обновления логов: ${e?.message || e}`);
            }
          }}

          onToggleAutoRefresh={() =>

            setInspectModal((prev) =>

              prev ? { ...prev, autoRefresh: !prev.autoRefresh } : null

            )

          }
          onCopy={handleCopy}
        />

      )}
      {/* Modal: Reinstall Stack */}
      {reinstallModal && (
        <WinModal
          isOpen={!!reinstallModal}
          onClose={() => setReinstallModal(null)}
          maxWidth="520px"
        >
          {({ close }) => (
            <>
          <div className="win-modal-header">
            <div className="win-modal-title">
              <RotateCcw size={16} color="var(--win-accent)" />
              <span>Переустановка стека Remnawave</span>
              <span style={{ fontSize: "11px", color: "var(--win-text-tertiary)" }}>
                ({reinstallModal.server.host})
              </span>
            </div>
            <WinTooltip content="Закрыть" shortcut="Esc">
              <button className="win-button" style={{ padding: "0 8px", height: "26px" }} onClick={close}>
                <X size={14} />
              </button>
            </WinTooltip>
          </div>
          <div className="win-modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px 20px" }}>
            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--win-text-secondary)" }}>
              Выберите подходящий вариант переустановки для сервера <strong>{reinstallModal.server.host}</strong>:
            </p>

            {/* Option 1: Soft */}
            <div
              style={{
                padding: "14px",
                borderRadius: "8px",
                background: "var(--win-fill-card-secondary)",
                border: "1px solid var(--win-stroke-card)",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onClick={() => handleReinstallSoft(reinstallModal.server)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--win-text-primary)", fontSize: "13px" }}>
                <Shield size={16} style={{ color: "#34d399" }} />
                <span>Мягкая переустановка (С сохранением базы данных)</span>
              </div>
              <div style={{ marginTop: "6px", fontSize: "11.5px", color: "var(--win-text-secondary)", lineHeight: 1.4 }}>
                Автоматически синхронизирует и перевыпускает токены служб (страницы подписок), обновляет конфигурации, загружает свежие образы и перезапускает контейнеры. База данных, клиенты и ключи будут полностью сохранены.
              </div>
            </div>

            {/* Option 2: Clean */}
            <div
              style={{
                padding: "14px",
                borderRadius: "8px",
                background: "rgba(56, 189, 248, 0.06)",
                border: "1px solid rgba(56, 189, 248, 0.22)",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onClick={() => handleReinstallClean(reinstallModal.server)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--win-accent)", fontSize: "13px" }}>
                <Wand2 size={16} style={{ color: "var(--win-accent)" }} />
                <span>Чистая переустановка с нуля (Мастер деплоя)</span>
              </div>
              <div style={{ marginTop: "6px", fontSize: "11.5px", color: "var(--win-text-secondary)", lineHeight: 1.4 }}>
                Удалит старый стек с сервера и откроет Мастер установки с уже заполненными SSH-реквизитами для установки на чистый VPS.
              </div>
            </div>
          </div>
          <div className="win-modal-footer">
            <button className="win-button" style={{ height: "28px" }} onClick={close}>
              Отмена
            </button>
          </div>
            </>
          )}
        </WinModal>
      )}

      {/* Modal: Uninstall & Wipe Stack from VPS */}
      {uninstallModal && (
        <WinModal
          isOpen={!!uninstallModal}
          onClose={() => !uninstallModal.loading && setUninstallModal(null)}
          maxWidth="500px"
          preventBackdropClose={uninstallModal.loading}
        >
          {({ close }) => (
            <>
          <div className="win-modal-header">
            <div className="win-modal-title" style={{ color: "#fb7185" }}>
              <AlertOctagon size={16} color="#fb7185" />
              <span>Очистка VPS и удаление Remnawave</span>
            </div>
            {!uninstallModal.loading && (
              <WinTooltip content="Закрыть" shortcut="Esc">
                <button className="win-button" style={{ padding: "0 8px", height: "26px" }} onClick={close}>
                  <X size={14} />
                </button>
              </WinTooltip>
            )}
          </div>
          <div className="win-modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px 20px" }}>
            <div style={{ background: "rgba(244, 63, 94, 0.1)", border: "1px solid rgba(244, 63, 94, 0.25)", borderRadius: "6px", padding: "10px 12px", fontSize: "12px", color: "#fb7185", lineHeight: 1.45 }}>
              Внимание! С сервера <strong>{uninstallModal.server.host}</strong> будут принудительно остановлены и удалены все Docker-контейнеры, каталоги /opt/remnawave и правила фаервола.
            </div>
            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--win-text-secondary)", lineHeight: 1.45 }}>
              Операционная система Linux (Ubuntu/Debian) останется абсолютно чистой. Вам не придется переустанавливать ОС у хостинга.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "12px", color: "var(--win-text-primary)", fontWeight: 500 }}>
                Для подтверждения введите IP/хост сервера: <code>{uninstallModal.server.host}</code>
              </label>
              <input
                type="text"
                className="win-input"
                style={{ height: "30px", fontSize: "12px" }}
                placeholder={uninstallModal.server.host}
                value={uninstallModal.confirmHost}
                onChange={(e) => setUninstallModal({ ...uninstallModal, confirmHost: e.target.value })}
                disabled={uninstallModal.loading}
              />
            </div>
          </div>
          <div className="win-modal-footer">
            <button className="win-button" style={{ height: "28px" }} disabled={uninstallModal.loading} onClick={close}>
              Отмена
            </button>
            <button
              className="win-button"
              style={{ height: "28px", background: "#ef4444", color: "#fff", borderColor: "#dc2626", fontWeight: 600 }}
              disabled={uninstallModal.confirmHost !== uninstallModal.server.host || uninstallModal.loading}
              onClick={handleUninstallServer}
            >
              {uninstallModal.loading ? (
                <>
                  <RefreshCw size={12} className="animate-spin" />
                  <span>Очистка VPS...</span>
                </>
              ) : (
                <>
                  <Trash2 size={12} />
                  <span>Очистить сервер и удалить</span>
                </>
              )}
            </button>
          </div>
            </>
          )}
        </WinModal>
      )}




      {/* Modal: Attach Node Secret Key */}

      {nodeModal && (() => {
        const parentMaster = savedServers.find((p) => p.id === (nodeModal.server as any).parent_master_id);
        return (
          <NodeSecretModal
            server={nodeModal.server}
            parentMaster={parentMaster}
            onOpenPanel={parentMaster?.web_url ? () => handleOpenBrowser(parentMaster.web_url) : undefined}
            secretKey={nodeModal.secretKey}
            loading={nodeModal.loading}
            onChangeSecretKey={(val) => setNodeModal((prev) => (prev ? { ...prev, secretKey: val } : null))}
            onClose={() => setNodeModal(null)}
            onSubmit={handleAttachNode}
            onCopy={handleCopy}
            onToast={addToast}
          />
        );
      })()}



      {/* Modal: Edit Server Settings */}

      {editServerModal && (

        <EditServerModal

          data={editServerModal}

          availableMasters={savedServers.filter((s) => s.role === "master" || Boolean(s.web_url))}

          onChange={(updated) => setEditServerModal(updated)}

          onClose={() => setEditServerModal(null)}

          onSave={handleSaveEditedServer}

          onSelectKeyFile={SelectSSHKeyFile}

          onTestSSH={(h, p, u, pass, key) => TestSSH(h, p, u, pass, key)}

          onCheckIPBlock={(h, p) => CheckIPBlock(h, p)}

        />

      )}



      {/* Modal: Restore Backup Confirmation */}

      {restoreModal && (

        <RestoreBackupModal
          server={restoreModal.server}
          fileName={restoreModal.fileName}
          loading={Boolean(actionLoading[`restore-${restoreModal.server.id}`])}
          onClose={() => setRestoreModal(null)}
          onConfirm={(scope, createSafetyBackup) =>
            handleRestoreBackup(restoreModal.server, restoreModal.fileName, scope, createSafetyBackup)
          }
        />

      )}



      {/* Modal: Anti-Probing Security Audit */}
      {auditModal.server && (
        <AntiProbingAuditModal
          server={auditModal.server}
          parentMasterIp={
            savedServers.find((s) => s.id === auditModal.server?.parent_master_id)?.host ||
            (auditModal.server?.role === "node" ? savedServers.find((s) => s.role === "master" || (s as any).is_external_master || Boolean(s.web_url))?.host : "") ||
            ""
          }
          masterServers={savedServers.filter((s) => s.id !== auditModal.server?.id && (s.role === "master" || (s as any).is_external_master || Boolean(s.web_url)))}
          audit={auditModal.audit}
          loading={auditModal.loading}
          applying={auditModal.applying}
          onClose={() => setAuditModal({ server: null, loading: false, applying: false, audit: null })}
          onRefresh={(panelIp) => handleOpenAudit(auditModal.server!, panelIp)}
          onApplyProtection={handleApplyProtection}
          onToast={addToast}
        />
      )}

      {/* Modal: IP Availability & TSPU Check */}
      {ipCheckModal && (
        <IPBlockModal
          server={ipCheckModal.server}
          result={ipCheckModal.result}
          loading={ipCheckModal.loading}
          onClose={() => setIpCheckModal(null)}
          onRefresh={handleRefreshIPCheckModal}
        />
      )}

      {/* Modal: Synthetic VPN Traffic & TSPU Probe */}
      {vpnProbeModal && (
        <VPNProbeModal
          server={vpnProbeModal.server}
          result={vpnProbeModal.result}
          loading={vpnProbeModal.loading}
          onClose={() => setVpnProbeModal(null)}
          onRefresh={(customVless) => handleOpenVPNProbeModal(vpnProbeModal.server, customVless)}
        />
      )}

      {/* Modal: Master Password Vault Unlock */}
      <VaultUnlockModal
        isOpen={vaultUnlockOpen}
        onUnlock={handleUnlockVaultAction}
        onToast={addToast}
      />

      {/* Modal: Master Password & Security Settings */}
      <VaultSettingsModal
        isOpen={vaultSettingsOpen}
        vaultStatus={vaultStatus}
        onClose={() => setVaultSettingsOpen(false)}
        onSetMasterPassword={handleSetMasterPasswordAction}
        onDisableMasterPassword={handleDisableMasterPasswordAction}
        onSetAutoLockMinutes={handleSetAutoLockMinutesAction}
        onToast={addToast}
        onRefreshStatus={async () => { await checkVaultStatus(); }}
      />

      {/* Modal: Edit Relay Target */}
      <EditRelayTargetModal
        server={editRelayModal}
        onClose={() => setEditRelayModal(null)}
        onUpdated={async (updated) => {
          try {
            const ok = await SaveServer(updated);
            if (!ok) {
              addToast("error", "Мост на сервере обновлен, но не удалось сохранить изменения локально.");
              return false;
            }
            await loadServers(false);
            return true;
          } catch (err: any) {
            addToast("error", `Не удалось сохранить изменения моста: ${err}`);
            return false;
          }
        }}
        onNotify={addToast}
      />

      {/* Modal: Fluent Confirmation */}
      {confirmModal && (
        <WinConfirmModal
          isOpen={true}
          title={confirmModal.title}
          description={confirmModal.description}
          details={confirmModal.details}
          confirmLabel={confirmModal.confirmLabel}
          variant={confirmModal.variant}
          loading={confirmModal.loading}
          onConfirm={confirmModal.onConfirm}
          onClose={() => setConfirmModal(null)}
        />
      )}
      </Suspense>

    </div>
    </TooltipsProvider>

  );

}



export default App;

