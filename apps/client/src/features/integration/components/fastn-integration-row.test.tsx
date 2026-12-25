import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FastnIntegrationRow from "./fastn-integration-row";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const status = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("../queries/integration-query", () => ({
  useFastnStatus: () => status,
}));

function renderRow() {
  return render(
    <MantineProvider>
      <MemoryRouter>
        <FastnIntegrationRow />
      </MemoryRouter>
    </MantineProvider>,
  );
}

describe("FastnIntegrationRow", () => {
  // jsdom has no matchMedia; MantineProvider needs it.
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });
  afterEach(cleanup);

  it("hides while the status is loading", () => {
    status.data = undefined;
    renderRow();
    expect(screen.queryByText("More apps (fastn)")).toBeNull();
  });

  it("hides when fastn is not configured", () => {
    status.data = { enabled: false };
    renderRow();
    expect(screen.queryByText("More apps (fastn)")).toBeNull();
  });

  it("links to the hub when fastn is configured", () => {
    status.data = { enabled: true };
    renderRow();
    expect(screen.getByText("More apps (fastn)")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "/settings/integrations/fastn",
    );
  });
});
