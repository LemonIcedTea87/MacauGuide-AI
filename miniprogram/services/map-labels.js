// Smart Google/Apple Maps-style pin label placement & 2D collision avoidance
// for WeChat Mini Program <map> markers.

const PIN_LABEL_MIN_SCALE = 14;
const PIN_CLEARANCE_X = 18; // Pin radius (12px) + 6px tap gap so label never covers the pin
const PIN_CALLOUT_SIDE_ANCHOR_Y = 22; // Shifts callout down from above-pin to beside pin head
const COLLISION_PAD = 4;

function projectMercatorPx(lat, lng, scale) {
  const worldPx = 256 * Math.pow(2, scale);
  const x = ((lng + 180) / 360) * worldPx;
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldPx;
  return { x, y };
}

function measureVisualUnits(text) {
  let units = 0;
  for (const ch of String(text || "")) {
    units += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 2 : 1;
  }
  return units;
}

function formatPinLabelText(name, maxUnits = 18) {
  const str = String(name || "").trim();
  if (!str) {
    return "";
  }
  if (measureVisualUnits(str) <= maxUnits) {
    return str;
  }

  let acc = "";
  let units = 0;
  for (const ch of str) {
    const w = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 2 : 1;
    if (units + w > maxUnits - 1) {
      break;
    }
    acc += ch;
    units += w;
  }
  return `${acc.trim()}…`;
}

function estimateLabelSize(text) {
  let textWidth = 0;
  for (const ch of String(text || "")) {
    textWidth += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 11.5 : 6.6;
  }
  return {
    width: Math.ceil(textWidth + 14),
    height: 22
  };
}

function rectsOverlap(a, b, pad = COLLISION_PAD) {
  return !(
    a.x2 + pad <= b.x1 ||
    a.x1 >= b.x2 + pad ||
    a.y2 + pad <= b.y1 ||
    a.y1 >= b.y2 + pad
  );
}

function hasCollision(candidateRect, occupiedRects) {
  for (let i = 0; i < occupiedRects.length; i += 1) {
    if (rectsOverlap(candidateRect, occupiedRects[i])) {
      return true;
    }
  }
  return false;
}

function computePinLabelLayout(mappedPlaces, options) {
  const scale = Number(options && options.scale);
  const activeMarkerId = options && options.activeMarkerId !== undefined ? options.activeMarkerId : -1;

  if (!Array.isArray(mappedPlaces) || mappedPlaces.length === 0 || !Number.isFinite(scale) || scale < PIN_LABEL_MIN_SCALE) {
    return {};
  }

  const projected = mappedPlaces.map(place => {
    const pos = projectMercatorPx(place.mapLatitude, place.mapLongitude, scale);
    return { place, px: pos.x, py: pos.y };
  });

  // 1. Reserve EVERY pin's own hitbox first so no label can ever cover any pin (own or neighbor).
  const occupiedRects = projected.map(({ place, px, py }) => {
    const isSelected = place.markerId === activeMarkerId;
    const halfW = isSelected ? 18 : 14;
    const topH = isSelected ? 36 : 26;
    return {
      x1: px - halfW,
      y1: py - topH,
      x2: px + halfW,
      y2: py + 4
    };
  });

  // 2. Also reserve the active marker's prominent callout bubble above its pin.
  const activeEntry = projected.find(item => item.place.markerId === activeMarkerId);
  if (activeEntry) {
    const calloutSize = estimateLabelSize(`${activeEntry.place.symbol || ""} ${activeEntry.place.name || ""}`);
    const halfCallout = Math.ceil((calloutSize.width + 16) / 2);
    occupiedRects.push({
      x1: activeEntry.px - halfCallout,
      y1: activeEntry.py - 74,
      x2: activeEntry.px + halfCallout,
      y2: activeEntry.py - 32
    });
  }

  // 3. Place each unselected pin's label: try RIGHT first, then LEFT; hide if both collide.
  const layout = {};

  for (const { place, px, py } of projected) {
    if (place.markerId === activeMarkerId) {
      continue;
    }

    const content = formatPinLabelText(place.name);
    if (!content) {
      continue;
    }

    const { width, height } = estimateLabelSize(content);
    const halfWidth = Math.ceil(width / 2);
    const y1 = py - 24;
    const y2 = y1 + height;

    const rightRect = {
      x1: px + PIN_CLEARANCE_X,
      y1,
      x2: px + PIN_CLEARANCE_X + width,
      y2
    };

    if (!hasCollision(rightRect, occupiedRects)) {
      occupiedRects.push(rightRect);
      layout[place.markerId] = {
        side: "right",
        anchorX: halfWidth + PIN_CLEARANCE_X,
        anchorY: PIN_CALLOUT_SIDE_ANCHOR_Y,
        content
      };
      continue;
    }

    const leftRect = {
      x1: px - PIN_CLEARANCE_X - width,
      y1,
      x2: px - PIN_CLEARANCE_X,
      y2
    };

    if (!hasCollision(leftRect, occupiedRects)) {
      occupiedRects.push(leftRect);
      layout[place.markerId] = {
        side: "left",
        anchorX: -(halfWidth + PIN_CLEARANCE_X),
        anchorY: PIN_CALLOUT_SIDE_ANCHOR_Y,
        content
      };
    }
    // Otherwise both left and right collide -> keep hidden until zoomed in further.
  }

  return layout;
}

function areLayoutsEqual(a, b) {
  const keysA = Object.keys(a || {});
  const keysB = Object.keys(b || {});
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (let i = 0; i < keysA.length; i += 1) {
    const k = keysA[i];
    const pa = a[k];
    const pb = b[k];
    if (!pb || pa.side !== pb.side || pa.anchorX !== pb.anchorX || pa.content !== pb.content) {
      return false;
    }
  }
  return true;
}

function withAlphaHex(hex6, alpha01) {
  const clamped = Math.max(0, Math.min(1, Number(alpha01) || 0));
  const byte = Math.round(clamped * 255);
  const alphaHex = byte < 16 ? `0${byte.toString(16)}` : byte.toString(16);
  return `${hex6}${alphaHex.toUpperCase()}`;
}

module.exports = {
  PIN_LABEL_MIN_SCALE,
  computePinLabelLayout,
  areLayoutsEqual,
  formatPinLabelText,
  withAlphaHex
};
