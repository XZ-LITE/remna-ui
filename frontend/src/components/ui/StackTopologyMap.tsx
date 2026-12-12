import React from "react";
import {
  Smartphone,
  Globe,
  ShieldCheck,
  Server,
  Layers,
  Database,
  Radio,
  Zap,
  Terminal,
  Activity,
  ArrowRight,
  ArrowDown,
} from "lucide-react";
import * as types from "../../../bindings/remna-ui/internal/types/models";

export interface StackTopologyMapProps {
  server: types.SavedServer;
  status?: types.ServerStatusResult;
  onInspectLogs?: (containerName: string) => void;
}

interface TopologyNodeProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  port?: string;
  status: "online" | "warning" | "offline" | "disabled";
  containerName?: string;
  onClick?: () => void;
}

const TopologyNode: React.FC<TopologyNodeProps> = ({
  icon,
  title,
  subtitle,
  port,
  status,
  containerName,
  onClick,
}) => {
  return (
    <div
      className={`win-topology-node ${status} ${containerName && onClick ? "interactive" : ""}`}
      onClick={containerName && onClick ? onClick : undefined}
      title={containerName && onClick ? `Открыть логи контейнера ${containerName}` : undefined}
    >
      <div className="win-topology-node-header">
        <div className="win-topology-node-icon">{icon}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="win-topology-node-title">{title}</div>
          <div className="win-topology-node-subtitle">{subtitle}</div>
        </div>
        <span className={`win-status-indicator ${status}`} />
      </div>

      <div className="win-topology-node-footer">
        {port && <span className="win-topology-port-badge">{port}</span>}
        {containerName && onClick && (
          <span className="win-topology-log-hint">
            <Terminal size={10} />
            <span>Логи</span>
          </span>
        )}
      </div>
    </div>
  );
};

export const StackTopologyMap: React.FC<StackTopologyMapProps> = ({
  server,
  status,
  onInspectLogs,
}) => {
  const containers = status?.containers || [];

  const getContainerStatus = (name: string, exact = false): "online" | "offline" | "disabled" => {
    const target = name.toLowerCase();
    const found =
      containers.find((c: types.ContainerInfo) => c.name.toLowerCase() === target) ||
      (!exact ? containers.find((c: types.ContainerInfo) => c.name.toLowerCase().includes(target)) : undefined);
    if (!found) return "disabled";
    return found.running ? "online" : "offline";
  };

  const proxyContainer = containers.find(
    (c: types.ContainerInfo) => c.name.includes("nginx") || c.name.includes("caddy")
  );
  const proxyName = proxyContainer ? proxyContainer.name : "remnawave-nginx";
  const proxyStatus = getContainerStatus(proxyName);

  const subContainer = containers.find((c: types.ContainerInfo) => c.name.toLowerCase().includes("subscription"));
  const subName = subContainer ? subContainer.name : "remnawave-subscription-page";

  const panelStatus = getContainerStatus("remnawave", true);
  const subStatus = getContainerStatus(subName);
  const nodeStatus = getContainerStatus("remnanode");
  const relayStatus = getContainerStatus("remnawave-relay");
  const dbStatus = getContainerStatus("remnawave-db");
  const redisStatus = getContainerStatus("remnawave-redis");
  const warpActive = Boolean(status?.warp_active);

  if (server.role === "relay") {
    const mode = (server as any).cascade_mode === "realm" ? "Realm (TCP + UDP)" : "HAProxy (TCP / SNI)";
    const listenPort = (server as any).relay_listen_port || 443;
    const targetHost = (server as any).relay_target_host || "Exit Node";
    const targetPort = (server as any).relay_target_port || 443;
    const targetLabel = (server as any).relay_target_label || targetHost;

    return (
      <div className="win-topology-wrapper">
        <div className="win-topology-header">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Activity size={16} style={{ color: "var(--win-accent)" }} />
            <span style={{ fontWeight: 600, fontSize: "13px", color: "var(--win-text-primary)" }}>
              Топология каскадного моста (L4 Relay)
            </span>
          </div>
          <span style={{ fontSize: "11px", color: "var(--win-text-tertiary)" }}>
            Кликните по remnawave-relay для просмотра логов
          </span>
        </div>

        <div className="win-topology-canvas">
          <div className="win-topology-level">
            <TopologyNode
              icon={<Smartphone size={16} />}
              title="Клиенты (Apps)"
              subtitle="Подключение к RU-мосту"
              port={`:${listenPort}`}
              status="online"
            />
          </div>

          <div className="win-topology-connector-v">
            <ArrowDown size={14} />
          </div>

          <div className="win-topology-level">
            <TopologyNode
              icon={<Layers size={16} />}
              title="remnawave-relay"
              subtitle={`RU-мост · ${mode}`}
              port={`:${listenPort} -> ${targetHost}:${targetPort}`}
              status={relayStatus}
              containerName="remnawave-relay"
              onClick={() => onInspectLogs && onInspectLogs("remnawave-relay")}
            />
          </div>

          <div className="win-topology-connector-v">
            <ArrowDown size={14} />
          </div>

          <div className="win-topology-level">
            <TopologyNode
              icon={<Globe size={16} />}
              title={targetLabel}
              subtitle="Зарубежная выходная нода (Exit)"
              port={`${targetHost}:${targetPort}`}
              status={relayStatus === "online" ? "online" : "warning"}
            />
          </div>
        </div>
      </div>
    );
  }

  if ((server as any).cascade_mode === "xray-bridge") {
    const listenPort = (server as any).relay_listen_port || 443;
    const targetHost = (server as any).relay_target_host || "Exit Node";
    const targetPort = (server as any).relay_target_port || 9999;
    const targetLabel = (server as any).relay_target_label || targetHost;

    return (
      <div className="win-topology-wrapper">
        <div className="win-topology-header">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Activity size={16} style={{ color: "var(--win-accent)" }} />
            <span style={{ fontWeight: 600, fontSize: "13px", color: "var(--win-text-primary)" }}>
              Топология Xray Split-Bridge (RU -&gt; Зарубежье)
            </span>
          </div>
          <span style={{ fontSize: "11px", color: "var(--win-text-tertiary)" }}>
            Кликните по remnanode для просмотра логов
          </span>
        </div>

        <div className="win-topology-canvas">
          <div className="win-topology-level">
            <TopologyNode
              icon={<Smartphone size={16} />}
              title="Клиенты (Apps)"
              subtitle="VLESS Reality вход на RU-ноду"
              port={`:${listenPort}`}
              status="online"
            />
          </div>

          <div className="win-topology-connector-v">
            <ArrowDown size={14} />
          </div>

          <div className="win-topology-level">
            <TopologyNode
              icon={<Radio size={16} />}
              title="remnanode (RU Split-Bridge)"
              subtitle="Серверный роутинг + блокировка BitTorrent"
              port={`:${listenPort} / :2222`}
              status={nodeStatus}
              containerName="remnanode"
              onClick={() => onInspectLogs && onInspectLogs("remnanode")}
            />
          </div>

          <div className="win-topology-connector-v">
            <ArrowDown size={14} />
          </div>

          <div className="win-topology-level" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", width: "100%", maxWidth: "560px" }}>
            <TopologyNode
              icon={<Zap size={15} />}
              title="RU-ресурсы (DIRECT)"
              subtitle="geoip:ru / geosite:category-ru"
              port="Напрямую с RU"
              status={nodeStatus === "online" ? "online" : "disabled"}
            />
            <TopologyNode
              icon={<Globe size={15} />}
              title={targetLabel}
              subtitle="Мировой трафик через Bridge Inbound"
              port={`${targetHost}:${targetPort}`}
              status={nodeStatus === "online" ? "online" : "warning"}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="win-topology-wrapper">
      <div className="win-topology-header">
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Activity size={16} style={{ color: "var(--win-accent)" }} />
          <span style={{ fontWeight: 600, fontSize: "13px", color: "var(--win-text-primary)" }}>
            Интерактивная карта топологии стека
          </span>
        </div>
        <span style={{ fontSize: "11px", color: "var(--win-text-tertiary)" }}>
          Кликните по любому контейнеру для мгновенного просмотра логов
        </span>
      </div>

      {/* Topology Diagram Grid */}
      <div className="win-topology-canvas">
        {/* Level 1: Ingress Clients */}
        <div className="win-topology-level">
          <TopologyNode
            icon={<Smartphone size={16} />}
            title="Клиенты (Apps)"
            subtitle="V2rayN, Sing-Box, Streisand, Happ"
            port="Входящий трафик"
            status="online"
          />
        </div>

        <div className="win-topology-connector-v">
          <ArrowDown size={14} />
        </div>

        {/* Level 2: Edge Reverse Proxy */}
        <div className="win-topology-level">
          <TopologyNode
            icon={<ShieldCheck size={16} />}
            title={proxyName}
            subtitle="HTTPS SSL, Security Gate & Маскировка"
            port=":443, :80"
            status={proxyStatus}
            containerName={proxyName}
            onClick={() => onInspectLogs && onInspectLogs(proxyName)}
          />
        </div>

        <div className="win-topology-connector-v">
          <ArrowDown size={14} />
        </div>

        {/* Level 3: Core Services (Panel, Subscription, Node) */}
        <div className="win-topology-level grid-3">
          {/* Panel */}
          <div className="win-topology-branch">
            <TopologyNode
              icon={<Server size={16} />}
              title="remnawave"
              subtitle="Панель управления (Admin API & UI)"
              port=":3000"
              status={panelStatus}
              containerName="remnawave"
              onClick={() => onInspectLogs && onInspectLogs("remnawave")}
            />
            {/* Sub-branch: Database and Redis */}
            <div className="win-topology-subgroup">
              <div className="win-topology-connector-v sub">
                <ArrowDown size={12} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                <TopologyNode
                  icon={<Database size={13} />}
                  title="remnawave-db"
                  subtitle="PostgreSQL 17"
                  port=":5432"
                  status={dbStatus}
                  containerName="remnawave-db"
                  onClick={() => onInspectLogs && onInspectLogs("remnawave-db")}
                />
                <TopologyNode
                  icon={<Radio size={13} />}
                  title="remnawave-redis"
                  subtitle="Valkey Cache"
                  port="Socket"
                  status={redisStatus}
                  containerName="remnawave-redis"
                  onClick={() => onInspectLogs && onInspectLogs("remnawave-redis")}
                />
              </div>
            </div>
          </div>

          {/* Subscriptions */}
          <div className="win-topology-branch">
            <TopologyNode
              icon={<Layers size={16} />}
              title="remnawave-subscription"
              subtitle="Страница клиентских подписок"
              port=":3010"
              status={subStatus}
              containerName={subName}
              onClick={() => onInspectLogs && onInspectLogs(subName)}
            />
          </div>

          {/* Node & Outbound */}
          <div className="win-topology-branch">
            <TopologyNode
              icon={<Radio size={16} />}
              title="remnanode"
              subtitle="Xray Reality / VLESS Нода"
              port=":2222 / :443"
              status={nodeStatus}
              containerName="remnanode"
              onClick={() => onInspectLogs && onInspectLogs("remnanode")}
            />
            {/* Outbound WARP node */}
            <div className="win-topology-subgroup">
              <div className="win-topology-connector-v sub">
                <ArrowDown size={12} />
              </div>
              <TopologyNode
                icon={<Zap size={13} />}
                title="Cloudflare WARP"
                subtitle="Чистый исходящий IP (SOCKS5)"
                port=":40000"
                status={warpActive ? "online" : "disabled"}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
