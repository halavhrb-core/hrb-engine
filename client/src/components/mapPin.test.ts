import { afterEach, describe, expect, it, vi } from "vitest";
import { attachMapPin } from "./mapPin";

afterEach(() => vi.unstubAllGlobals());

function setup(advanced = false) {
  const pin = {
    setAttribute: vi.fn(), style: {}, textContent: "", remove: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  };
  const appendChild = vi.fn();
  const map = { getMapCapabilities: () => ({ isAdvancedMarkersAvailable: advanced }) } as google.maps.Map;
  const click = { remove: vi.fn() };
  const addListener = vi.fn(() => click);
  let marker: { map: google.maps.Map | null } | undefined;
  let overlay: OverlayView | undefined;
  class OverlayView {
    static preventMapHitsFrom = vi.fn();
    onAdd!: () => void;
    draw!: () => void;
    onRemove!: () => void;
    setMap(target: unknown) {
      overlay = this;
      if (target) { this.onAdd(); this.draw(); } else this.onRemove();
    }
    getPanes() { return { overlayMouseTarget: { appendChild } }; }
    getProjection() { return { fromLatLngToDivPixel: () => ({ x: 14, y: 9 }) }; }
  }
  class AdvancedMarkerElement {
    map = map;
    addListener = addListener;
    constructor() { marker = this; }
  }
  vi.stubGlobal("document", { createElement: () => pin });
  vi.stubGlobal("google", { maps: {
    OverlayView, LatLng: class {}, marker: { AdvancedMarkerElement },
  } });
  return { map, pin, appendChild, addListener, click, marker: () => marker, overlay: () => overlay };
}

describe("Vehicle and driver pins", () => {
  it("renders an anchored, clickable text-only point without a map ID and cleans up", () => {
    const view = setup();
    const click = vi.fn();
    const detach = attachMapPin(view.map, { lat: 0, lng: 35 }, "Vehicle", "<truck>", "green", click);
    expect(view.marker()).toBeUndefined();
    expect(view.appendChild).toHaveBeenCalledWith(view.pin);
    expect(view.pin.style).toMatchObject({ left: "14px", top: "9px" });
    expect(view.pin.textContent).toBe("<truck>");
    expect(view.pin.addEventListener).toHaveBeenCalledWith("click", click);
    detach();
    expect(view.pin.removeEventListener).toHaveBeenCalledWith("click", click);
    expect(view.pin.remove).toHaveBeenCalledOnce();
  });

  it("retains native advanced markers where supported and releases listeners", () => {
    const view = setup(true);
    const click = vi.fn();
    const detach = attachMapPin(view.map, { lat: 24, lng: 46 }, "Vehicle", "Plate", "red", click);
    expect(view.overlay()).toBeUndefined();
    expect(view.addListener).toHaveBeenCalledWith("click", click);
    expect(view.marker()?.map).toBe(view.map);
    detach();
    expect(view.marker()?.map).toBeNull();
    expect(view.click.remove).toHaveBeenCalledOnce();
  });

  it("never invents a driver position for invalid coordinates", () => {
    const view = setup();
    attachMapPin(view.map, { lat: NaN, lng: 46 }, "Driver")();
    attachMapPin(view.map, { lat: 91, lng: 46 }, "Driver")();
    expect(view.overlay()).toBeUndefined();
    expect(view.marker()).toBeUndefined();
  });
});
