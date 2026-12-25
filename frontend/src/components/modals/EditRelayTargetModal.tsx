import React, { useState, useEffect } from "react";
import { ArrowRight, RefreshCw, Activity, Globe, Hash, Tag, Shield, Layers, X } from "lucide-react";
import * as types from "../../../bindings/remna-ui/internal/types/models";
import { TestRelayHop, UpdateRelayTarget } from "../../../bindings/remna-ui/app";
import { WinModal } from "../ui/WinModal";
import { SettingsCard } from "../ui/SettingsCard";
import { InfoBar } from "../ui/InfoBar";

interface EditRelayTargetModalProps {
  server: types.SavedServer | null;
  onClose: () => void;
  onUpdated: (updated: types.SavedServer) => Promise<boolean>;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export const EditRelayTargetModal: React.FC<EditRelayTargetModalProps> = ({
  server,
  onClose,
  onUpdated,
  onNotify,
}) => {
  const [targetHost, setTargetHost] = useState("");
  const [targetPort, setTargetPort] = useState(443);
  const [listenPort, setListenPort] = useState(443);
  const [targetLabel, setTargetLabel] = useState("");
  const [sni, setSni] = useState("");
  const [proxyProto, setProxyProto] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<types.RelayHopCheckResult | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (server) {
      setTargetHost((server as any).relay_target_host || "");
      setTargetPort((server as any).relay_target_port || 443);
      setListenPort((server as any).relay_listen_port || 443);
      setTargetLabel((server as any).relay_target_label || "");
      setSni((server as any).relay_sni || "");
      setProxyProto(Boolean((server as any).relay_proxy_proto));
      setTestResult(null);
    }
  }, [server]);

  if (!server) return null;

  const isHaproxy = ((server as any).cascade_mode || "haproxy") !== "realm";

  const handleTestHop = async () => {
    if (!targetHost.trim()) {
      onNotify("error", "Укажите IP или домен выходной ноды");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await TestRelayHop(server, targetHost.trim(), targetPort || 443);
      setTestResult(res);
    } catch (err: any) {
      setTestResult(new types.RelayHopCheckResult({
        success: false,
        error: String(err),
      }));
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!targetHost.trim()) {
      onNotify("error", "Укажите адрес выходной зарубежной ноды");
      return;
    }
    if (!targetPort || targetPort < 1 || targetPort > 65535 || !listenPort || listenPort < 1 || listenPort > 65535) {
      onNotify("error", "Порты должны быть в диапазоне 1..65535");
      return;
    }
    setSaving(true);
    try {
      const res = await UpdateRelayTarget(
        server,
        targetHost.trim(),
        targetPort || 443,
        listenPort || 443,
        isHaproxy ? sni.trim() : "",
        isHaproxy ? proxyProto : false
      );
      if (res.success) {
        const updated = new types.SavedServer({
          ...server,
          relay_target_host: targetHost.trim(),
          relay_target_port: targetPort || 443,
          relay_listen_port: listenPort || 443,
          relay_target_label: targetLabel.trim(),
          relay_sni: isHaproxy ? sni.trim() : "",
          relay_proxy_proto: isHaproxy ? proxyProto : false,
        });
        const saved = await onUpdated(updated);
        if (saved) {
          onNotify("success", res.output || "Маршрут моста успешно обновлен");
          onClose();
        }
      } else {
        onNotify("error", res.error || "Не удалось обновить мост");
      }
    } catch (err: any) {
      onNotify("error", `Ошибка: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <WinModal
      isOpen={Boolean(server)}
      onClose={onClose}
      maxWidth="620px"
      preventBackdropClose={saving || testing}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "1px solid var(--win-card-stroke)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ width: "32px", height: "32px", borderRadius: "6px", background: "rgba(167, 139, 250, 0.14)", color: "#a78bfa", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Layers size={16} />
          </div>
          <div>
            <div style={{ fontSize: "14.5px", fontWeight: 600, color: "var(--win-text-primary)" }}>
              Смена выходной ноды (Exit)
            </div>
            <div style={{ fontSize: "12px", color: "var(--win-text-secondary)" }}>
              RU-мост: {server.label || server.host} · {isHaproxy ? "HAProxy TCP" : "Realm TCP+UDP"}
            </div>
          </div>
        </div>
        <button type="button" className="win-modal-close" onClick={onClose} disabled={saving} title="Закрыть">
          <X size={14} />
        </button>
      </div>

      <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: "10px", maxHeight: "70vh", overflowY: "auto" }}>
        <div className="settings-card-group">
          <SettingsCard
            icon={<Globe size={16} />}
            title="IP или домен Exit-ноды"
            description="Целевой зарубежный сервер"
            action={
              <input
                className="win-textbox"
                style={{ width: "220px" }}
                placeholder="185.10.20.30 или de.example.com"
                value={targetHost}
                onChange={(e) => setTargetHost(e.target.value.trim())}
              />
            }
          />
          <SettingsCard
            icon={<Hash size={16} />}
            title="Порт Exit-ноды"
            description="Входящий порт на зарубежной ноде"
            action={
              <input
                className="win-textbox"
                style={{ width: "100px", minWidth: "100px" }}
                type="number"
                min={1}
                max={65535}
                value={targetPort}
                onChange={(e) => setTargetPort(parseInt(e.target.value, 10) || 443)}
              />
            }
          />
          <SettingsCard
            icon={<Hash size={16} />}
            title="Входной порт на RU-мосте"
            description="Порт приема на российском сервере"
            action={
              <input
                className="win-textbox"
                style={{ width: "100px", minWidth: "100px" }}
                type="number"
                min={1}
                max={65535}
                value={listenPort}
                onChange={(e) => setListenPort(parseInt(e.target.value, 10) || 443)}
              />
            }
          />
          <SettingsCard
            icon={<Tag size={16} />}
            title="Подпись Exit (опционально)"
            description="Отображается на карточке моста"
            action={
              <input
                className="win-textbox"
                style={{ width: "220px" }}
                placeholder="например, DE-Frankfurt"
                value={targetLabel}
                onChange={(e) => setTargetLabel(e.target.value)}
              />
            }
          />
          {isHaproxy && (
            <>
              <SettingsCard
                icon={<Shield size={16} />}
                title="Фильтр TLS SNI"
                description="Пусто = прозрачный проброс всего TCP"
                action={
                  <input
                    className="win-textbox"
                    style={{ width: "220px" }}
                    placeholder="пусто = весь TCP"
                    value={sni}
                    onChange={(e) => setSni(e.target.value.trim())}
                  />
                }
              />
              <SettingsCard
                icon={<Layers size={16} />}
                title="PROXY protocol (send-proxy)"
                description="Требует acceptProxyProtocol: true на Exit"
                action={
                  <div
                    className={`win-switch ${proxyProto ? "active" : ""}`}
                    onClick={() => setProxyProto(!proxyProto)}
                  >
                    <div className="win-switch-track">
                      <div className="win-switch-thumb" />
                    </div>
                    <span className="win-switch-label">{proxyProto ? "Вкл" : "Откл"}</span>
                  </div>
                }
              />
            </>
          )}
        </div>

        {testResult && (
          <InfoBar
            severity={testResult.success ? "success" : "error"}
            message={testResult.success ? testResult.message : testResult.error}
            style={{ margin: 0 }}
          />
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderTop: "1px solid var(--win-card-stroke)", gap: "8px" }}>
        <button
          type="button"
          className="win-button"
          onClick={handleTestHop}
          disabled={testing || saving}
        >
          {testing ? <RefreshCw size={13} className="spin" /> : <Activity size={13} />}
          <span>Проверить связь</span>
        </button>

        <div style={{ display: "flex", gap: "8px" }}>
          <button type="button" className="win-button" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button type="button" className="win-button primary" onClick={handleSave} disabled={saving}>
            {saving ? <RefreshCw size={14} className="spin" /> : <ArrowRight size={14} />}
            <span>Применить и перезапустить</span>
          </button>
        </div>
      </div>
    </WinModal>
  );
};
