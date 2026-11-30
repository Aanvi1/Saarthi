// Draws a simple mock map: all landmarks, the rider, and the chosen pin.
export function renderMap(el, landmarks, rider, pin) {
  el.hidden = false;
  el.replaceChildren();

  const pts = [...landmarks, rider];
  const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const pos = (p) => ({
    left: 8 + (84 * (p.lng - minLng)) / (maxLng - minLng || 1),
    top: 8 + (84 * (maxLat - p.lat)) / (maxLat - minLat || 1),
  });

  const area = document.createElement("div");
  area.className = "map-area";
  const dot = (p, cls, label) => {
    const d = document.createElement("span");
    d.className = `dot ${cls}`;
    const { left, top } = pos(p);
    d.style.left = `${left}%`;
    d.style.top = `${top}%`;
    if (label) d.dataset.label = label;
    area.append(d);
  };
  landmarks.forEach((l) => l.name !== pin.name && dot(l, "lm"));
  dot(rider, "rider", "You");
  dot(pin, "pin", pin.name);

  const caption = document.createElement("p");
  caption.textContent = `Navigating to ${pin.name}`;
  el.append(area, caption);
}