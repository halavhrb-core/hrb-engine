/** Attach a point to the actual map, including maps without a cloud map ID. */
export function attachMapPin(
  map: google.maps.Map,
  position: google.maps.LatLngLiteral,
  title: string,
  label?: string,
  color = "#2563eb",
  onClick?: () => void,
): () => void {
  if (!Number.isFinite(position.lat) || !Number.isFinite(position.lng) ||
      Math.abs(position.lat) > 90 || Math.abs(position.lng) > 180) return () => {};

  const pin = document.createElement(onClick ? "button" : "div");
  if (onClick) pin.setAttribute("type", "button");
  pin.title = title;
  pin.setAttribute("aria-label", title);
  pin.textContent = label ?? "";
  Object.assign(pin.style, {
    backgroundColor: color, color: "white", border: "2px solid white",
    borderRadius: "12px", fontSize: "11px", fontWeight: "600",
    boxShadow: "0 2px 6px rgba(0,0,0,.3)", whiteSpace: "nowrap",
    padding: label ? "4px 8px" : "7px", cursor: onClick ? "pointer" : "default",
  });

  if (map.getMapCapabilities?.()?.isAdvancedMarkersAvailable &&
      google.maps.marker?.AdvancedMarkerElement) {
    const marker = new google.maps.marker.AdvancedMarkerElement({
      map, position, title, ...(label ? { content: pin } : {}),
    });
    const click = onClick ? marker.addListener("click", onClick) : undefined;
    return () => { click?.remove(); marker.map = null; };
  }

  // A basic JS map supports OverlayView without a map ID. Keep the label
  // anchored to the coordinate as the driver pans or changes zoom.
  const point = new google.maps.LatLng(position);
  const overlay = new google.maps.OverlayView();
  pin.style.position = "absolute";
  pin.style.transform = label ? "translate(-50%, -100%)" : "translate(-50%, -50%)";
  overlay.onAdd = () => {
    if (onClick) {
      pin.addEventListener("click", onClick);
      google.maps.OverlayView.preventMapHitsFrom(pin);
    }
    overlay.getPanes()?.overlayMouseTarget.appendChild(pin);
  };
  overlay.draw = () => {
    const pixel = overlay.getProjection().fromLatLngToDivPixel(point);
    pin.hidden = !pixel;
    if (pixel) {
      pin.style.left = pixel.x + "px";
      pin.style.top = pixel.y + "px";
    }
  };
  overlay.onRemove = () => {
    if (onClick) pin.removeEventListener("click", onClick);
    pin.remove();
  };
  overlay.setMap(map);
  return () => overlay.setMap(null);
}
