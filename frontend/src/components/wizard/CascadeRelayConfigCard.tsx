import React, { useState, useEffect } from "react";
import {
  Layers,
  Zap,
  Globe,
  RefreshCw,
  Activity,
  Server,
  Hash,
  Key,
  FileCode,
  Share2,
  Compass,
  Tag,
  Shield,
  Link2,
  GitBranch,
} from "lucide-react";
import * as types from "../../../bindings/remna-ui/internal/types/models";
import {
  GetPanelNodes,
  GetPanelConfigProfiles,
  TestRelayHop,
} from "../../../bindings/remna-ui/app";
import { InfoBar } from "../ui/InfoBar";
import { PasswordInput } from "../ui/PasswordInput";
import { SettingsCard } from "../ui/SettingsCard";
import { WinSelect } from "../ui/WinSelect";

export type CascadeModeType = "haproxy" | "realm" | "xray-bridge";

export interface CascadeRelayConfigProps {
  cascadeMode: CascadeModeType;
  setCascadeMode: (mode: CascadeModeType) => void;
  exitSource: "panel" | "manual";
  setExitSource: (src: "panel" | "manual") => void;

  savedMasters: types.SavedServer[];
  selectedMasterId: string;
  setSelectedMasterId: (id: string) => void;
  panelUrl: string;
  setPanelUrl: (u: string) => void;
  panelToken: string;
  setPanelToken: (t: string) => void;

  relayLabel: string;
  setRelayLabel: (v: string) => void;
  relayListenPort: number;
  setRelayListenPort: (p: number) => void;
  relayPublicAddress: string;
  setRelayPublicAddress: (v: string) => void;
  relayTargetHost: string;
  setRelayTargetHost: (v: string) => void;
  relayTargetPort: number;
  setRelayTargetPort: (p: number) => void;
  relayTargetLabel: string;
  setRelayTargetLabel: (v: string) => void;
  relaySNI: string;
  setRelaySNI: (v: string) => void;
  relayProxyProtocol: boolean;
  setRelayProxyProtocol: (v: boolean) => void;

  // Phase 2: Xray Split-Bridge options
  bridgePort: number;
  setBridgePort: (p: number) => void;
  bridgeSplitRU: boolean;
  setBridgeSplitRU: (v: boolean) => void;

  autoCreateHost: boolean;
  setAutoCreateHost: (v: boolean) => void;
  hostRemark: string;
  setHostRemark: (v: string) => void;
  targetProfileUUID: string;
  setTargetProfileUUID: (v: string) => void;
  targetInboundUUID: string;
  setTargetInboundUUID: (v: string) => void;

  sshHost: string;
  sshPort: number;
  sshUser: string;
  sshPass: string;
  sshKey: string;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export const CascadeRelayConfigCard: React.FC<CascadeRelayConfigProps> = ({
  cascadeMode,
  setCascadeMode,
  exitSource,
  setExitSource,
  savedMasters,
  selectedMasterId,
  setSelectedMasterId,
  panelUrl,
  setPanelUrl,
  panelToken,
  setPanelToken,
  relayLabel,
  setRelayLabel,
  relayListenPort,
  setRelayListenPort,
  relayPublicAddress,
  setRelayPublicAddress,
  relayTargetHost,
  setRelayTargetHost,
  relayTargetPort,
  setRelayTargetPort,
  relayTargetLabel,
  setRelayTargetLabel,
  relaySNI,
  setRelaySNI,
  relayProxyProtocol,
  setRelayProxyProtocol,
  bridgePort,
  setBridgePort,
  bridgeSplitRU,
  setBridgeSplitRU,
  autoCreateHost,
  setAutoCreateHost,
  hostRemark,
  setHostRemark,
  targetProfileUUID,
  setTargetProfileUUID,
  targetInboundUUID,
  setTargetInboundUUID,
  sshHost,
  sshPort,
  sshUser,
  sshPass,
  sshKey,
  onNotify,
}) => {
  const [panelNodes, setPanelNodes] = useState<types.PanelNodeItem[]>([]);
  const [panelProfiles, setPanelProfiles] = useState<types.PanelProfileItem[]>([]);
  const [loadingPanel, setLoadingPanel] = useState(false);
  const [selectedNodeUUID, setSelectedNodeUUID] = useState("");
  const [testingHop, setTestingHop] = useState(false);
  const [hopResult, setHopResult] = useState<types.RelayHopCheckResult | null>(null);

  const isSplitBridge = cascadeMode === "xray-bridge";

  const handleSelectMode = (mode: CascadeModeType) => {
    setCascadeMode(mode);
    if (mode === "xray-bridge" && exitSource !== "panel") {
      setExitSource("panel");
    }
  };

  const handleSelectMaster = (masterId: string) => {
    setSelectedMasterId(masterId);
    setPanelNodes([]);
    setPanelProfiles([]);
    setSelectedNodeUUID("");
    setTargetProfileUUID("");
    setTargetInboundUUID("");
    const found = savedMasters.find((m) => m.id === masterId);
    if (found) {
      setPanelUrl(found.web_url || "");
      setPanelToken((found as any).api_token || "");
    } else {
      setPanelToken("");
    }
  };

  const applySelectedNode = (node: types.PanelNodeItem, profilesList: types.PanelProfileItem[]) => {
    setSelectedNodeUUID(node.uuid);
    setRelayTargetHost(node.address || "");
    const friendly = node.country ? `${node.country} · ${node.name}` : node.name;
    setRelayTargetLabel(friendly);
    if (!hostRemark.trim()) {
      setHostRemark(`RU -> ${node.name}`.slice(0, 30));
    }
    if (!relayLabel.trim()) {
      setRelayLabel(`RU Мост -> ${node.name}`);
    }

    const activeProfId = (node as any).active_profile_uuid || "";
    const matchedProfile =
      profilesList.find((p) => p.uuid === activeProfId) || profilesList[0];
    if (matchedProfile) {
      setTargetProfileUUID(matchedProfile.uuid);
      setTargetInboundUUID(matchedProfile.inbound_uuid);
      if (matchedProfile.port > 0) {
        setRelayTargetPort(matchedProfile.port);
      }
    }
  };

  const handleFetchPanelData = async () => {
    const u = panelUrl.trim();
    const tok = panelToken.trim();
    if (!u || !tok) {
      onNotify("error", "Укажите URL панели и API токен");
      return;
    }
    setLoadingPanel(true);
    try {
      const [nodes, profiles] = await Promise.all([
        GetPanelNodes(u, tok),
        GetPanelConfigProfiles(u, tok),
      ]);
      const safeNodes = nodes || [];
      const safeProfiles = profiles || [];
      setPanelNodes(safeNodes);
      setPanelProfiles(safeProfiles);
      if (safeNodes.length === 0) {
        onNotify("info", "В панели пока нет нод — вы можете указать Exit IP вручную (для HAProxy/Realm)");
      } else {
        onNotify("success", `Загружено нод: ${safeNodes.length}, профилей: ${safeProfiles.length}`);
        applySelectedNode(safeNodes[0], safeProfiles);
      }
    } catch (err: any) {
      onNotify("error", `Не удалось загрузить ноды из панели: ${err}`);
    } finally {
      setLoadingPanel(false);
    }
  };

  useEffect(() => {
    if (exitSource === "panel" && !selectedMasterId && savedMasters.length > 0) {
      const firstMaster = savedMasters[0];
      setSelectedMasterId(firstMaster.id);
      if (firstMaster.web_url && !panelUrl) setPanelUrl(firstMaster.web_url);
      if ((firstMaster as any).api_token && !panelToken) setPanelToken((firstMaster as any).api_token);
    }
  }, [exitSource, savedMasters.length]);

  const handleTestHop = async () => {
    if (!sshHost.trim()) {
      onNotify("error", "Сначала заполните SSH-адрес RU-сервера на шаге подключения");
      return;
    }
    if (!relayTargetHost.trim()) {
      onNotify("error", "Укажите IP или домен зарубежной ноды (Exit)");
      return;
    }
    const checkPort = isSplitBridge ? (bridgePort || 9999) : (relayTargetPort || 443);
    setTestingHop(true);
    setHopResult(null);
    try {
      const srv = new types.SavedServer({
        host: sshHost.trim(),
        port: sshPort || 22,
        username: sshUser.trim() || "root",
        password: sshPass,
        ssh_key: sshKey.trim(),
      });
      const res = await TestRelayHop(srv, relayTargetHost.trim(), checkPort);
      setHopResult(res);
      if (res.success) {
        onNotify("success", res.message);
      } else {
        onNotify("error", res.error || "Нет доступа с RU-сервера до Exit");
      }
    } catch (err: any) {
      setHopResult(new types.RelayHopCheckResult({ success: false, error: String(err) }));
      onNotify("error", `Ошибка проверки: ${err}`);
    } finally {
      setTestingHop(false);
    }
  };

  return (
    <>
      {/* 1. Cascade Mode Selection — clean 3-column Fluent tiles */}
      <div className="settings-group">
        <div className="settings-group-title">Способ развертывания каскада на RU-сервере</div>
        <div className="cascade-tiles-3">
          <div
            className={`preset-tile ${cascadeMode === "haproxy" ? "selected" : ""}`}
            onClick={() => handleSelectMode("haproxy")}
            style={{ cursor: "pointer", padding: "15px" }}
          >
            <div className="preset-tile-header">
              <div className="preset-tile-icon">
                <Layers size={18} />
              </div>
              <div className="preset-radio-indicator">
                {cascadeMode === "haproxy" && <div className="preset-radio-dot" />}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px", flexWrap: "wrap" }}>
              <div className="preset-tile-title" style={{ margin: 0 }}>HAProxy (TCP / SNI)</div>
              <span className="badge badge-success">L4</span>
            </div>
            <div className="preset-tile-desc">
              Прозрачный TCP-мост для VLESS Reality / XHTTP. Поддерживает SNI-фильтр и healthcheck. Зарубежную ноду не меняет.
            </div>
            <div className="preset-badges">
              <span className="preset-badge">TCP L4</span>
              <span className="preset-badge">SNI-фильтр</span>
              <span className="preset-badge">Без правок Exit</span>
            </div>
          </div>

          <div
            className={`preset-tile ${cascadeMode === "realm" ? "selected" : ""}`}
            onClick={() => handleSelectMode("realm")}
            style={{ cursor: "pointer", padding: "15px" }}
          >
            <div className="preset-tile-header">
              <div className="preset-tile-icon" style={{ background: "rgba(16, 185, 129, 0.14)", color: "#10b981" }}>
                <Zap size={18} />
              </div>
              <div className="preset-radio-indicator">
                {cascadeMode === "realm" && <div className="preset-radio-dot" />}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px", flexWrap: "wrap" }}>
              <div className="preset-tile-title" style={{ margin: 0 }}>Realm (TCP + UDP)</div>
              <span className="badge badge-info">Rust</span>
            </div>
            <div className="preset-tile-desc">
              Сверхлегкий форвардер TCP и UDP (VLESS + Hysteria2). Минимальный пинг, зарубежную ноду не меняет.
            </div>
            <div className="preset-badges">
              <span className="preset-badge">TCP + UDP</span>
              <span className="preset-badge">Hysteria2</span>
              <span className="preset-badge">Без правок Exit</span>
            </div>
          </div>

          <div
            className={`preset-tile ${cascadeMode === "xray-bridge" ? "selected" : ""}`}
            onClick={() => handleSelectMode("xray-bridge")}
            style={{ cursor: "pointer", padding: "15px" }}
          >
            <div className="preset-tile-header">
              <div className="preset-tile-icon" style={{ background: "rgba(167, 139, 250, 0.15)", color: "#a78bfa" }}>
                <GitBranch size={18} />
              </div>
              <div className="preset-radio-indicator">
                {cascadeMode === "xray-bridge" && <div className="preset-radio-dot" />}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px", flexWrap: "wrap" }}>
              <div className="preset-tile-title" style={{ margin: 0 }}>Xray Split-Bridge</div>
              <span className="badge badge-warning">РФ DIRECT</span>
            </div>
            <div className="preset-tile-desc">
              RU-нода Remnawave с серверным роутингом: РФ-сайты напрямую, остальной трафик через Bridge Inbound зарубежной ноды.
            </div>
            <div className="preset-badges">
              <span className="preset-badge">geoip:ru DIRECT</span>
              <span className="preset-badge">Service User</span>
              <span className="preset-badge">Remnanode</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Foreign Exit Node Selection */}
      <div className="settings-group">
        <div className="settings-group-title">Зарубежная выходная нода (Exit)</div>
        <div className="settings-card-group">
          {!isSplitBridge && (
            <SettingsCard
              icon={<Link2 size={18} />}
              title="Источник данных о зарубежной ноде"
              description="Можно подтянуть любую ноду из панели Remnawave по API (даже развернутую вручную) или ввести IP и порт напрямую"
              action={
                <WinSelect
                  style={{ minWidth: "280px" }}
                  value={exitSource}
                  onChange={(v) => setExitSource(v === "manual" ? "manual" : "panel")}
                  options={[
                    { value: "panel", label: "Из панели Remnawave (API — включая ручные)" },
                    { value: "manual", label: "Ввести IP и порт Exit-ноды вручную" },
                  ]}
                />
              }
            />
          )}

          {(exitSource === "panel" || isSplitBridge) && (
            <>
              {savedMasters.length > 0 && (
                <SettingsCard
                  icon={<Server size={18} />}
                  title="Панель Remnawave"
                  description="Выберите сохраненную мастер-панель (локальную или внешнюю) для загрузки списка нод"
                  action={
                    <WinSelect
                      style={{ minWidth: "280px" }}
                      value={selectedMasterId}
                      onChange={handleSelectMaster}
                      options={[
                        { value: "", label: "Указать URL и токен вручную" },
                        ...savedMasters.map((m) => ({
                          value: m.id,
                          label: `${m.label || m.host}${m.web_url ? ` (${m.web_url.replace(/^https?:\/\//, "")})` : ""}`,
                        })),
                      ]}
                    />
                  }
                />
              )}

              <SettingsCard
                icon={<Globe size={18} />}
                title="URL панели управления"
                description="Адрес вашей панели Remnawave (например, https://panel.domain.com)"
                action={
                  <input
                    type="text"
                    className="win-textbox"
                    style={{ width: "260px" }}
                    placeholder="https://panel.example.com"
                    value={panelUrl}
                    onChange={(e) => setPanelUrl(e.target.value.trim())}
                  />
                }
              />

              <SettingsCard
                icon={<Key size={18} />}
                title="API токен панели"
                description={isSplitBridge ? "Токен из Settings → API Tokens — для добавления Bridge Inbound, Service User и RU-ноды" : "Токен из Settings → API Tokens — для чтения нод и добавления Host"}
                action={
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <PasswordInput
                      className="win-textbox"
                      style={{ width: "200px" }}
                      placeholder="API Token..."
                      value={panelToken}
                      onChange={(e) => setPanelToken(e.target.value)}
                    />
                    <button
                      type="button"
                      className="win-button"
                      onClick={handleFetchPanelData}
                      disabled={loadingPanel}
                      style={{ whiteSpace: "nowrap" }}
                    >
                      <RefreshCw size={13} className={loadingPanel ? "spin" : ""} />
                      <span>Загрузить</span>
                    </button>
                  </div>
                }
              />

              {panelNodes.length > 0 && (
                <>
                  <SettingsCard
                    icon={<Server size={18} />}
                    title="Зарубежная нода из панели"
                    description="Выберите целевую ноду — ее IP и активный ConfigProfile подставятся автоматически"
                    action={
                      <WinSelect
                        style={{ minWidth: "280px" }}
                        value={selectedNodeUUID}
                        onChange={(val) => {
                          const found = panelNodes.find((n) => n.uuid === val);
                          if (found) applySelectedNode(found, panelProfiles);
                        }}
                        options={panelNodes.map((n) => ({
                          value: n.uuid,
                          label: `${n.country ? `[${n.country}] ` : ""}${n.name} (${n.address})`,
                        }))}
                      />
                    }
                  />

                  {panelProfiles.length > 0 && (
                    <SettingsCard
                      icon={<FileCode size={18} />}
                      title={isSplitBridge ? "Профиль зарубежной ноды (куда добавится Bridge Inbound)" : "Профиль и входящий порт (Inbound)"}
                      description={isSplitBridge ? "Существующие Inbound'ы сохраняются; добавляется только технический Bridge Inbound" : "Используется для автоподбора порта Exit и создания Host-записи моста в панели"}
                      action={
                        <WinSelect
                          style={{ minWidth: "280px" }}
                          value={targetInboundUUID}
                          onChange={(val) => {
                            const found = panelProfiles.find((p) => p.inbound_uuid === val);
                            if (found) {
                              setTargetProfileUUID(found.uuid);
                              setTargetInboundUUID(found.inbound_uuid);
                              if (found.port > 0) setRelayTargetPort(found.port);
                            }
                          }}
                          options={panelProfiles.map((p) => ({
                            value: p.inbound_uuid,
                            label: `${p.name} · ${p.inbound_tag} (:${p.port} ${p.protocol})`,
                          }))}
                        />
                      }
                    />
                  )}
                </>
              )}
            </>
          )}

          <SettingsCard
            icon={<Globe size={18} />}
            title="IP или домен зарубежной ноды (Exit)"
            description="Адрес зарубежного сервера, на который RU-мост будет пересылать трафик"
            action={
              <input
                type="text"
                className="win-textbox"
                style={{ width: "260px" }}
                placeholder="185.10.20.30 или de.example.com"
                value={relayTargetHost}
                onChange={(e) => setRelayTargetHost(e.target.value.trim())}
              />
            }
          />

          {isSplitBridge ? (
            <SettingsCard
              icon={<Hash size={18} />}
              title="Порт внутреннего Bridge Inbound на Exit-ноде"
              description="Технический порт связи между RU-нодой и зарубежной нодой (по умолчанию 9999 — откройте его в фаерволе Exit)"
              action={
                <input
                  type="number"
                  className="win-textbox"
                  style={{ width: "110px", minWidth: "110px" }}
                  min={1}
                  max={65535}
                  value={bridgePort}
                  onChange={(e) => setBridgePort(parseInt(e.target.value, 10) || 9999)}
                />
              }
            />
          ) : (
            <SettingsCard
              icon={<Hash size={18} />}
              title="Порт Inbound на зарубежной ноде"
              description="Порт VLESS Reality / Hysteria2 на выходном сервере (обычно 443)"
              action={
                <input
                  type="number"
                  className="win-textbox"
                  style={{ width: "110px", minWidth: "110px" }}
                  min={1}
                  max={65535}
                  value={relayTargetPort}
                  onChange={(e) => setRelayTargetPort(parseInt(e.target.value, 10) || 443)}
                />
              }
            />
          )}

          {!isSplitBridge && (
            <SettingsCard
              icon={<Activity size={18} />}
              title="Проверка связности RU → Exit"
              description="Тест TCP-доступа напрямую с RU-сервера до порта зарубежной ноды (если SSH уже указан)"
              action={
                <button
                  type="button"
                  className="win-button"
                  onClick={handleTestHop}
                  disabled={testingHop}
                >
                  <Activity size={13} className={testingHop ? "spin" : ""} />
                  <span>Проверить маршрут</span>
                </button>
              }
            >
              {hopResult && (
                <InfoBar
                  severity={hopResult.success ? "success" : "error"}
                  message={hopResult.success ? hopResult.message : hopResult.error}
                  style={{ marginTop: "10px", marginBottom: "0" }}
                />
              )}
            </SettingsCard>
          )}
        </div>
      </div>

      {/* 3. RU Bridge Settings & Panel Host */}
      <div className="settings-group">
        <div className="settings-group-title">Параметры входа на RU-мосте и подписка</div>
        <div className="settings-card-group">
          <SettingsCard
            icon={<Tag size={18} />}
            title="Название моста в списке серверов"
            description="Понятное отображаемое имя для вкладки «Серверы»"
            action={
              <input
                type="text"
                className="win-textbox"
                style={{ width: "260px" }}
                placeholder={isSplitBridge ? "RU Split -> DE" : "RU Мост -> DE"}
                value={relayLabel}
                onChange={(e) => setRelayLabel(e.target.value)}
              />
            }
          />

          <SettingsCard
            icon={<Hash size={18} />}
            title="Входной порт на RU-сервере"
            description="Порт, к которому подключаются клиенты на российском сервере (по умолчанию 443)"
            action={
              <input
                type="number"
                className="win-textbox"
                style={{ width: "110px", minWidth: "110px" }}
                min={1}
                max={65535}
                value={relayListenPort}
                onChange={(e) => setRelayListenPort(parseInt(e.target.value, 10) || 443)}
              />
            }
          />

          {isSplitBridge && (
            <>
              <SettingsCard
                icon={<GitBranch size={18} />}
                title="Российский трафик напрямую (Split-Routing)"
                description="Домены geosite:category-ru и IP geoip:ru уходят напрямую с RU-сервера, все остальное — через зарубежную ноду"
                action={
                  <div
                    className={`win-switch ${bridgeSplitRU ? "active" : ""}`}
                    onClick={() => setBridgeSplitRU(!bridgeSplitRU)}
                  >
                    <div className="win-switch-track">
                      <div className="win-switch-thumb" />
                    </div>
                    <span className="win-switch-label">{bridgeSplitRU ? "Вкл" : "Откл"}</span>
                  </div>
                }
              />

              <SettingsCard
                icon={<Shield size={18} />}
                title="SNI маскировки Reality на RU-ноде"
                description="Целевой домен для VLESS Reality на российском сервере (по умолчанию www.microsoft.com)"
                action={
                  <input
                    type="text"
                    className="win-textbox"
                    style={{ width: "260px" }}
                    placeholder="www.microsoft.com"
                    value={relaySNI}
                    onChange={(e) => setRelaySNI(e.target.value.trim())}
                  />
                }
              />
            </>
          )}

          {cascadeMode === "haproxy" && (
            <>
              <SettingsCard
                icon={<Shield size={18} />}
                title="Фильтр TLS SNI (опционально)"
                description="Оставьте пустым для прозрачного проброса всего TCP. Если указать домен — он должен быть в serverNames зарубежной ноды"
                action={
                  <input
                    type="text"
                    className="win-textbox"
                    style={{ width: "260px" }}
                    placeholder="пусто = весь TCP"
                    value={relaySNI}
                    onChange={(e) => setRelaySNI(e.target.value.trim())}
                  />
                }
              />

              <SettingsCard
                icon={<Layers size={18} />}
                title="Передача IP через PROXY protocol (send-proxy)"
                description="Включайте только если на зарубежном Xray Inbound включен acceptProxyProtocol: true"
                action={
                  <div
                    className={`win-switch ${relayProxyProtocol ? "active" : ""}`}
                    onClick={() => setRelayProxyProtocol(!relayProxyProtocol)}
                  >
                    <div className="win-switch-track">
                      <div className="win-switch-thumb" />
                    </div>
                    <span className="win-switch-label">{relayProxyProtocol ? "Вкл" : "Откл"}</span>
                  </div>
                }
              />
            </>
          )}

          {(exitSource === "panel" || isSplitBridge) && targetProfileUUID && (isSplitBridge || targetInboundUUID) && (
            <>
              <SettingsCard
                icon={<Share2 size={18} />}
                title="Создать Host в панели Remnawave автоматически"
                description="После установки моста добавит новый Host для клиентских подписок"
                action={
                  <div
                    className={`win-switch ${autoCreateHost ? "active" : ""}`}
                    onClick={() => setAutoCreateHost(!autoCreateHost)}
                  >
                    <div className="win-switch-track">
                      <div className="win-switch-thumb" />
                    </div>
                    <span className="win-switch-label">{autoCreateHost ? "Вкл" : "Откл"}</span>
                  </div>
                }
              />

              {autoCreateHost && (
                <>
                  <SettingsCard
                    icon={<Tag size={18} />}
                    title="Название Host в подписке"
                    description="Имя локации, которое увидят пользователи в клиенте (до 30 символов)"
                    action={
                      <input
                        type="text"
                        className="win-textbox"
                        style={{ width: "260px" }}
                        placeholder={isSplitBridge ? "RU Split -> DE" : "RU -> DE"}
                        value={hostRemark}
                        onChange={(e) => setHostRemark(e.target.value)}
                      />
                    }
                  />

                  <SettingsCard
                    icon={<Compass size={18} />}
                    title="Публичный адрес / домен RU-моста"
                    description="Адрес для клиентского Host (если оставить пустым — подставится SSH IP RU-сервера)"
                    action={
                      <input
                        type="text"
                        className="win-textbox"
                        style={{ width: "260px" }}
                        placeholder={sshHost || "ru-relay.example.com"}
                        value={relayPublicAddress}
                        onChange={(e) => setRelayPublicAddress(e.target.value.trim())}
                      />
                    }
                  />
                </>
              )}
            </>
          )}
        </div>

        {isSplitBridge ? (
          <InfoBar
            severity="info"
            title="Как настраивается Xray Split-Bridge"
            message={`При запуске программа автоматически добавит Bridge Inbound (:${bridgePort || 9999}) в профиль зарубежной ноды, создаст Bridge Squad и вечного сервисного пользователя, соберет RU-профиль (bittorrent -> block, geoip:ru/geosite:ru -> direct) и развернет remnanode на RU-сервере. Убедитесь, что порт ${bridgePort || 9999}/tcp открыт на зарубежном сервере для IP вашего RU-сервера.`}
            style={{ marginTop: "12px", marginBottom: "0" }}
          />
        ) : (
          <InfoBar
            severity="warning"
            title="Важно про Torrent Blocker на зарубежной ноде"
            message="В прозрачном L4-режиме зарубежная нода видит IP российского сервера. Если на выходе включен source-IP автобан (nftables), отключите его или добавьте IP RU-моста в исключения — иначе автобан заблокирует весь мост."
            style={{ marginTop: "12px", marginBottom: "0" }}
          />
        )}
      </div>
    </>
  );
};
