import { useEffect, useRef, useState } from "react";
import { Alert, Anchor, Text } from "@mantine/core";
import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getAppName } from "@/lib/config";
import SettingsTitle from "@/components/settings/settings-title";
import { getFastnToken } from "../services/integration-service";

export default function FastnHub() {
  const { t } = useTranslation();
  const ref = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let frameOrigin = "";

    const onMessage = async (e: MessageEvent) => {
      const frame = ref.current;
      if (
        !frame ||
        e.origin !== frameOrigin ||
        e.source !== frame.contentWindow
      )
        return;
      const { type, payload } = e.data || {};
      if (type === "fastn:resize" && payload?.height > 0) {
        frame.style.height = `${Math.ceil(payload.height)}px`;
      }
      if (type === "fastn:session-expired") {
        try {
          const fresh = await getFastnToken();
          frame.contentWindow?.postMessage(
            { type: "fastn:token-refresh", payload: { token: fresh.token } },
            frameOrigin,
          );
        } catch {
          setError(t("Your session with fastn expired. Reload the page."));
        }
      }
    };

    window.addEventListener("message", onMessage);
    getFastnToken()
      .then(({ token, baseUrl, configId }) => {
        frameOrigin = new URL(baseUrl).origin;
        const qs = new URLSearchParams({
          token,
          "parent-origin": window.location.origin,
          "auto-height": "1",
        });
        if (configId) qs.set("config", configId);
        setSrc(`${baseUrl}/v1/embed/iframe?${qs}`);
      })
      .catch((err) =>
        setError(
          err?.response?.data?.message ?? t("Could not open integrations"),
        ),
      );

    return () => window.removeEventListener("message", onMessage);
  }, [t]);

  return (
    <>
      <Helmet>
        <title>
          {t("More apps")} - {getAppName()}
        </title>
      </Helmet>

      <SettingsTitle title={t("More apps")} />

      <Text size="sm" c="dimmed" mb="md">
        {t(
          "Connect this workspace's own apps. Page events are sent to fastn, which runs the connected apps.",
        )}{" "}
        <Anchor component={Link} to="/settings/integrations" size="sm">
          {t("Back to integrations")}
        </Anchor>
      </Text>

      {error && (
        <Alert color="red" mb="md">
          {error}
        </Alert>
      )}

      {src && (
        <iframe
          ref={ref}
          src={src}
          title={t("Integrations")}
          style={{ width: "100%", border: 0, minHeight: 600 }}
        />
      )}
    </>
  );
}
