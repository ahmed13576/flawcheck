// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FolioHeaderBand } from "@/components/folio/FolioHeaderBand";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Folio section navigation", () => {
  it("lets a native section selection reach the first and last spread and follows scroll selection", async () => {
    const selectSpread = vi.fn();
    const render = async (activeSpreadIndex: number) => act(async () => root.render(
      <FolioHeaderBand currentStage={3} hasRows hasResults activeSpreadIndex={activeSpreadIndex}
        scrollProgress={0} controlPanelOpen={false} sourceFilename="synthetic.csv"
        onSelectStage={() => {}} onSelectSpread={selectSpread} onToggleControlPanel={() => {}} />,
    ));
    await render(0);
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Results section"]');
    expect(select).not.toBeNull();
    expect(select!.options).toHaveLength(10);
    await act(async () => {
      select!.focus();
      select!.value = "9";
      select!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(selectSpread).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(select);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Go to selected results section"]')!.click());
    expect(selectSpread).toHaveBeenLastCalledWith(9);
    await render(9);
    expect(select!.value).toBe("9");
    await act(async () => {
      select!.value = "0";
      select!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(selectSpread).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Go to selected results section"]')!.click());
    expect(selectSpread).toHaveBeenLastCalledWith(0);
  });

  it("keeps the Control Panel named when its visual label is hidden", async () => {
    await act(async () => root.render(
      <FolioHeaderBand currentStage={1} hasRows={false} hasResults={false} activeSpreadIndex={0}
        scrollProgress={0} controlPanelOpen={false} sourceFilename=""
        onSelectStage={() => {}} onSelectSpread={() => {}} onToggleControlPanel={() => {}} />,
    ));
    expect(host.querySelector('#themeBtn')?.getAttribute("aria-label")).toBe("Control panel");
    expect(host.querySelector('select[aria-label="Results section"]')).toBeNull();
  });
});
