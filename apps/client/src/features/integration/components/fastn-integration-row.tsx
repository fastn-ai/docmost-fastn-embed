import { Button } from "@mantine/core";
import { IconApps } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import IntegrationRowLayout from "./integration-row-layout";
import { useFastnStatus } from "../queries/integration-query";

export default function FastnIntegrationRow() {
  const { t } = useTranslation();
  const { data } = useFastnStatus();

  if (!data?.enabled) return null;

  return (
    <IntegrationRowLayout
      icon={<IconApps size={28} stroke={1.5} />}
      name={t("More apps (fastn)")}
      description={t(
        "Connect Google Drive, Google Sheets and other apps to page events in this workspace.",
      )}
      actions={
        <Button
          size="xs"
          variant="light"
          component={Link}
          to="/settings/integrations/fastn"
        >
          {t("Open")}
        </Button>
      }
    />
  );
}
