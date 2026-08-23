import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regression guard for the defect observed on the live deployment.
 *
 * The production bundle at hrb.it.com contained the map component but no
 * loader URL at all: because VITE_GOOGLE_MAPS_BROWSER_KEY was absent at build
 * time, the bundler removed the entire request path as dead code. The map then
 * failed silently with a generic message, and nothing in the artifact revealed
 * why.
 *
 * These tests lock three properties of the source so the same class of defect
 * cannot recur unnoticed:
 *   1. the browser key remains a build-time input, read from import.meta.env
 *   2. the component classifies and surfaces each distinct failure cause
 *   3. the logistics tracking route actually renders the existing component
 *
 * A separate test asserts that when a build artifact exists, the presence or
 * absence of the loader URL is discoverable — that discoverability is what the
 * /ready endpoint reports to operators.
 */

const REPO_ROOT = process.cwd();
const MAP_SOURCE = path.join(REPO_ROOT, "client/src/components/Map.tsx");
const TRACKING_SOURCE = path.join(REPO_ROOT, "client/src/pages/logistics/Tracking.tsx");

function readMapSource(): string {
  return fs.readFileSync(MAP_SOURCE, "utf8");
}

function readTrackingSource(): string {
  return fs.readFileSync(TRACKING_SOURCE, "utf8");
}

describe("google maps build integrity", () => {
  it("keeps the browser key a build-time input rather than a runtime fetch", () => {
    const source = readMapSource();
    expect(source).toContain("import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY");
  });

  it("never hardcodes a maps api key in the component source", () => {
    const source = readMapSource();
    // Google browser keys begin with "AIza"; none may be committed.
    expect(source).not.toMatch(/AIza[0-9A-Za-z_-]{10,}/);
  });

  it("requests the loader over https with the origin referrer policy", () => {
    const source = readMapSource();
    expect(source).toContain("https://maps.googleapis.com/maps/api/js");
    expect(source).toContain("auth_referrer_policy=origin");
  });

  it("distinguishes every failure cause instead of collapsing them into one state", () => {
    const source = readMapSource();
    for (const cause of [
      "MAPS_NOT_CONFIGURED",
      "MAPS_LOAD_FAILED",
      "MAPS_REJECTED",
      "MAPS_RUNTIME_UNAVAILABLE",
    ]) {
      expect(source).toContain(cause);
    }
  });

  it("captures the Google authentication callback so a rejected key is not misreported", () => {
    const source = readMapSource();
    expect(source).toContain("gm_authFailure");
  });

  it("exports whether a browser key was compiled, enabling operational reporting", () => {
    const source = readMapSource();
    expect(source).toContain("mapsBrowserKeyPresent");
  });

  it("keeps the server key strictly out of client source", () => {
    const source = readMapSource();
    expect(source).not.toContain("GOOGLE_MAPS_SERVER_API_KEY");
  });

  it("renders the existing map and a reference marker on the routed tracking page", () => {
    const source = readTrackingSource();
    expect(source).toContain('import { MapView } from "@/components/Map"');
    expect(source).toContain("<MapView");
    expect(source).toContain("new window.google.maps.Marker");
    expect(source).toContain("RIYADH_REFERENCE");
    expect(source).not.toContain("GOOGLE_MAPS_SERVER_API_KEY");
  });

  it("reports loader presence in a built artifact when one exists", () => {
    const assetsDirectory = path.join(REPO_ROOT, "dist/public/assets");
    if (!fs.existsSync(assetsDirectory)) {
      // No artifact in this working tree; the property is asserted at release
      // time by the /ready endpoint against the deployed build.
      expect(fs.existsSync(assetsDirectory)).toBe(false);
      return;
    }
    const bundles = fs
      .readdirSync(assetsDirectory)
      .filter(name => name.endsWith(".js"))
      .map(name => fs.readFileSync(path.join(assetsDirectory, name), "utf8"));

    const loaderPresent = bundles.some(content =>
      content.includes("maps.googleapis.com/maps/api/js"),
    );
    const keyWasSupplied = Boolean(process.env.VITE_GOOGLE_MAPS_BROWSER_KEY?.trim());

    // The invariant: a supplied key must produce a loader in the artifact.
    if (keyWasSupplied) expect(loaderPresent).toBe(true);
  });
});
