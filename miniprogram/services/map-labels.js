// Smart Google/Apple Maps-style pin label placement, exact screen-space 2D
// collision avoidance (pins + neighbor labels + screen edges), and alpha helpers
// for WeChat Mini Program <map> customCallout pills.

const PIN_CLEARANCE_X = 15; // Pin radius (12px) + 3px snug gap so pill hugs pin without covering it
const PIN_SIDE_ANCHOR_Y = 18; // Aligns 24px tall pill horizontally level with pin head on iOS/Android
const COLLISION_PAD = 6;
const SCREEN_EDGE_ENTER = 14; // Generous margin required for a label to appear / flip
const SCREEN_EDGE_EXIT = 6;   // Smaller exit margin (8px hysteresis) to prevent edge flicker

// Landmark importance tiers (higher = shown first when space is limited, Google/Apple Maps style).
const PLACE_PRIORITY_TIERS = {
  // Tier 1: Iconic Macau landmarks, major hubs, hospitals & beaches (visible even in full-Macau overview)
  ruins_of_st_paul: 100,
  macau_tower: 98,
  senado_square: 96,
  a_ma_temple: 94,
  shoppes_at_venetian: 93,
  macau_international_airport: 92,
  border_gate: 91,
  hzmb_macao_port: 90,
  macao_science_center: 89,
  rua_do_cunha: 88,
  shoppes_at_londoner: 87,
  parisian_eiffel_tower: 86,
  hac_sa_beach: 85,
  seac_pai_van_park: 84,
  public_services_centre: 83,
  qingmao_port: 82,
  hengqin_port_macao: 81,
  outer_harbour_ferry_terminal: 80,
  taipa_ferry_terminal: 79,
  conde_s_januario_hospital: 78,
  macau_union_hospital: 77,
  // Tier 2: Major museums, heritage, parks & libraries
  taipa_houses: 70,
  macao_museum: 69,
  mount_fortress: 68,
  guia_fortress: 67,
  st_dominics_church: 66,
  fishermans_wharf: 65,
  golden_lotus_square: 64,
  macao_grand_prix_museum: 63,
  macao_museum_of_art: 62,
  maritime_museum: 61,
  macao_central_library: 60,
  taipa_library: 59,
  taipa_central_park: 58,
  lou_lim_ieoc_garden: 57,
  chapel_of_st_francis_xavier: 56,
  lrt_barra_station: 55,
  islands_services_centre: 54,
  new_yaohan: 53
};

function getPlacePriority(place) {
  if (!place) {
    return 0;
  }
  const id = place.id || place.placeId || "";
  if (PLACE_PRIORITY_TIERS[id]) {
    return PLACE_PRIORITY_TIERS[id];
  }
  const cat = place.categoryId || "";
  if (cat === "heritage" || cat === "landmark") return 45;
  if (cat === "transport" || cat === "museum") return 40;
  if (cat === "public_service" || cat === "shopping") return 35;
  return 30;
}

function mercatorNormY(lat) {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  return 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
}

function invMercatorLat(normY) {
  const clampedY = Math.max(0.0001, Math.min(0.9999, normY));
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * clampedY))) * 180) / Math.PI;
}

function estimateRegionForCenter(centerLat, centerLng, scale, viewport, calibration) {
  const width = viewport && viewport.width > 0 ? viewport.width : 375;
  const height = viewport && viewport.height > 0 ? viewport.height : 640;
  const lngSpan = calibration && typeof calibration.regionScaleConst === "number"
    ? width * Math.pow(2, calibration.regionScaleConst - scale)
    : (360 * width) / (128 * Math.pow(2, scale));
  if (!Number.isFinite(lngSpan) || lngSpan <= 1e-6 || lngSpan >= 180) {
    return null;
  }
  const halfLng = lngSpan / 2;
  const centerY = mercatorNormY(centerLat);
  const halfNormY = ((lngSpan / 360) * (height / width)) / 2;
  return {
    southwest: {
      latitude: invMercatorLat(centerY + halfNormY),
      longitude: centerLng - halfLng
    },
    northeast: {
      latitude: invMercatorLat(centerY - halfNormY),
      longitude: centerLng + halfLng
    }
  };
}

function projectMercatorFallbackPx(lat, lng, scale) {
  // Calibrated to Tencent Map logical screen pt (~128 * 2^scale world width).
  const worldPt = 128 * Math.pow(2, scale);
  const x = ((lng + 180) / 360) * worldPt;
  const y = mercatorNormY(lat) * worldPt;
  return { x, y };
}

function projectToScreenPx(lat, lng, scale, region, viewport) {
  if (
    region &&
    region.southwest &&
    region.northeast &&
    viewport &&
    viewport.width > 0 &&
    viewport.height > 0
  ) {
    const lngSpan = region.northeast.longitude - region.southwest.longitude;
    const neY = mercatorNormY(region.northeast.latitude);
    const swY = mercatorNormY(region.southwest.latitude);
    const latSpan = swY - neY;

    if (lngSpan > 0 && latSpan > 0) {
      return {
        x: ((lng - region.southwest.longitude) / lngSpan) * viewport.width,
        y: ((mercatorNormY(lat) - neY) / latSpan) * viewport.height
      };
    }
  }

  return projectMercatorFallbackPx(lat, lng, scale);
}

function measureVisualUnits(text) {
  let units = 0;
  for (const ch of String(text || "")) {
    units += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 2 : 1;
  }
  return units;
}

function formatPinLabelText(name, maxUnits) {
  const str = String(name || "").trim();
  if (!str) {
    return "";
  }
  const hasCjk = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(str);
  const limit = typeof maxUnits === "number" ? maxUnits : (hasCjk ? 24 : 38);
  if (measureVisualUnits(str) <= limit) {
    return str;
  }

  let acc = "";
  let units = 0;
  for (const ch of str) {
    const w = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 2 : 1;
    if (units + w > limit - 1) {
      break;
    }
    acc += ch;
    units += w;
  }

  let trimmed = acc.trim();
  // For Latin languages (EN/PT), prefer breaking cleanly at a word boundary instead of mid-word.
  if (!hasCjk) {
    const lastSpace = trimmed.lastIndexOf(" ");
    if (lastSpace >= Math.floor(trimmed.length * 0.6)) {
      trimmed = trimmed.slice(0, lastSpace).trim();
    }
  }
  return `${trimmed}…`;
}

function estimateLabelSize(text, isActive) {
  // Exact px width matching .map-pin-pill (font-size: 11px / 12px active)
  // so <cover-view> gets an explicit pixel width that hugs both CJK and EN/PT cleanly on iOS.
  const cjkPx = isActive ? 12.8 : 11.5;
  const scale = isActive ? 1.12 : 1;
  const padPx = isActive ? 26 : 18;
  let textW = 0;
  for (const ch of String(text || "")) {
    if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)) {
      textW += cjkPx;
    } else if (ch.codePointAt(0) > 0x2000) {
      textW += 16; // Emoji symbol in active pill
    } else if (/[ilIjtfr.,'()\- ]/.test(ch)) {
      textW += 3.9 * scale;
    } else if (/[MWmw]/.test(ch)) {
      textW += 8.6 * scale;
    } else if (/[A-Z]/.test(ch)) {
      textW += 7.1 * scale;
    } else {
      textW += 6.0 * scale;
    }
  }
  const pillWidth = Math.ceil(textW + padPx);
  return {
    pillWidth,
    width: pillWidth + 4,
    height: isActive ? 28 : 24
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

function hasCollision(candidateRect, occupiedRects, ignoreOwnerId) {
  for (let i = 0; i < occupiedRects.length; i += 1) {
    const occ = occupiedRects[i];
    if (ignoreOwnerId !== undefined && occ.ownerMarkerId === ignoreOwnerId) {
      continue;
    }
    const pad = occ.isPin ? 1 : COLLISION_PAD;
    if (rectsOverlap(candidateRect, occ, pad)) {
      return true;
    }
  }
  return false;
}

function fitsInsideViewport(rect, bounds) {
  if (!bounds) {
    return true;
  }
  return (
    rect.x1 >= bounds.minX &&
    rect.x2 <= bounds.maxX &&
    rect.y1 >= bounds.minY &&
    rect.y2 <= bounds.maxY
  );
}

function computeActiveCalloutPlacement(mappedPlaces, activePlace, options) {
  const calloutText = `${activePlace && activePlace.symbol ? `${activePlace.symbol} ` : ""}${activePlace && activePlace.name ? activePlace.name : ""}`.trim();
  const { pillWidth, height } = estimateLabelSize(calloutText, true);
  const halfW = Math.ceil(pillWidth / 2);
  let rect = null;

  if (activePlace && typeof activePlace.mapLatitude === "number" && typeof activePlace.mapLongitude === "number") {
    const opts = options || {};
    const scale = typeof opts.scale === "number" ? opts.scale : 15;
    const region = opts.region || null;
    const viewport = opts.viewport || null;
    const activePos = projectToScreenPx(activePlace.mapLatitude, activePlace.mapLongitude, scale, region, viewport);
    rect = {
      x1: activePos.x - halfW,
      y1: activePos.y - 34 - 4 - height,
      x2: activePos.x + halfW,
      y2: activePos.y - 38
    };
  }

  return {
    side: "top",
    anchorX: 0,
    anchorY: -4,
    width: pillWidth,
    text: calloutText,
    rect
  };
}

function computePinLabelLayout(mappedPlaces, options) {
  const scale = Number(options && options.scale);
  const activeMarkerId = options && options.activeMarkerId !== undefined ? options.activeMarkerId : -1;
  const region = options && options.region ? options.region : null;
  const viewport = options && options.viewport ? options.viewport : null;
  const hasSheet = Boolean(options && options.hasSheet);
  const prevLayout = (options && options.prevLayout) || null;

  if (!Array.isArray(mappedPlaces) || mappedPlaces.length === 0 || !Number.isFinite(scale)) {
    return {};
  }

  const hasExactScreenBounds = Boolean(
    region &&
    region.southwest &&
    region.northeast &&
    viewport &&
    viewport.width > 0 &&
    viewport.height > 0
  );

  const enterBounds = hasExactScreenBounds
    ? {
      minX: SCREEN_EDGE_ENTER,
      maxX: viewport.width - SCREEN_EDGE_ENTER,
      minY: 96, // Below floating top audience filter & count pill
      maxY: Math.max(140, viewport.height - (hasSheet ? 250 : 72)) // Above bottom chip strip / sheet card
    }
    : null;

  const stayBounds = hasExactScreenBounds
    ? {
      minX: SCREEN_EDGE_EXIT,
      maxX: viewport.width - SCREEN_EDGE_EXIT,
      minY: 88,
      maxY: Math.max(140, viewport.height - (hasSheet ? 242 : 64))
    }
    : null;

  const projected = mappedPlaces.map(place => {
    const pos = projectToScreenPx(place.mapLatitude, place.mapLongitude, scale, region, viewport);
    return { place, px: pos.x, py: pos.y };
  });

  // Only consider pins inside or just near the screen when exact bounds are available.
  const visibleProjected = hasExactScreenBounds
    ? projected.filter(item =>
      item.px >= -60 &&
      item.px <= viewport.width + 60 &&
      item.py >= -60 &&
      item.py <= viewport.height + 60
    )
    : projected;

  // 1. Reserve EVERY visible pin's visual head hitbox so no label covers a neighbor's pin
  //    on iOS/Android (sized to match native red teardrop pins including shadow margin).
  const occupiedRects = visibleProjected.map(({ place, px, py }) => {
    const isSelected = place.markerId === activeMarkerId;
    const halfW = isSelected ? 19 : 14;
    const topH = isSelected ? 38 : 30;
    return {
      isPin: true,
      ownerMarkerId: place.markerId,
      x1: px - halfW,
      y1: py - topH,
      x2: px + halfW,
      y2: py + 2
    };
  });

  // 2. Reserve the active marker's bold pill in its actual chosen side (TOP/RIGHT/LEFT/BOTTOM).
  const activeEntry = visibleProjected.find(item => item.place.markerId === activeMarkerId);
  if (activeEntry) {
    const activePlacement = (options && options.activePlacement) || computeActiveCalloutPlacement(mappedPlaces, activeEntry.place, {
      scale,
      region,
      viewport,
      hasSheet
    });
    if (activePlacement && activePlacement.rect) {
      occupiedRects.push(activePlacement.rect);
    } else {
      const calloutSize = estimateLabelSize(`${activeEntry.place.symbol || ""} ${activeEntry.place.name || ""}`, true);
      const halfCallout = Math.ceil(calloutSize.pillWidth / 2);
      occupiedRects.push({
        x1: activeEntry.px - halfCallout,
        y1: activeEntry.py - 70,
        x2: activeEntry.px + halfCallout,
        y2: activeEntry.py - 34
      });
    }
  }

  // 3. Sort visible places by landmark importance (Tier 1 icons/hubs first, then Tier 2, then Tier 3)
  //    so iconic Macau places win screen space before secondary ones when crowded.
  const orderedProjected = [...visibleProjected].sort((a, b) => {
    const diff = getPlacePriority(b.place) - getPlacePriority(a.place);
    if (diff !== 0) {
      return diff;
    }
    return (a.place.markerId || 0) - (b.place.markerId || 0);
  });

  // Place each unselected pin's pill horizontally level with the pin head:
  // try RIGHT first, then LEFT; check BOTH neighbor/pin collisions AND screen edges; hide if neither fits.
  const layout = {};

  for (const { place, px, py } of orderedProjected) {
    if (place.markerId === activeMarkerId) {
      continue;
    }

    const content = formatPinLabelText(place.name);
    if (!content) {
      continue;
    }

    const { pillWidth, width, height } = estimateLabelSize(content, false);
    const halfPillWidth = Math.ceil(pillWidth / 2);
    // Pill is horizontally centered on the pin head (~14px above pin tip)
    const y1 = py - 14 - Math.ceil(height / 2);
    const y2 = y1 + height;

    const prevPlacement = prevLayout && prevLayout[place.markerId];
    const rightBounds = prevPlacement && prevPlacement.side === "right" ? stayBounds : enterBounds;
    const leftBounds = prevPlacement && prevPlacement.side === "left" ? stayBounds : enterBounds;

    const rightRect = {
      x1: px + PIN_CLEARANCE_X,
      y1,
      x2: px + PIN_CLEARANCE_X + width,
      y2
    };

    if (fitsInsideViewport(rightRect, rightBounds) && !hasCollision(rightRect, occupiedRects, place.markerId)) {
      occupiedRects.push(rightRect);
      layout[place.markerId] = {
        side: "right",
        width: pillWidth,
        anchorX: halfPillWidth + PIN_CLEARANCE_X,
        anchorY: PIN_SIDE_ANCHOR_Y,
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

    if (fitsInsideViewport(leftRect, leftBounds) && !hasCollision(leftRect, occupiedRects, place.markerId)) {
      occupiedRects.push(leftRect);
      layout[place.markerId] = {
        side: "left",
        width: pillWidth,
        anchorX: -(halfPillWidth + PIN_CLEARANCE_X),
        anchorY: PIN_SIDE_ANCHOR_Y,
        content
      };
    }
    // Otherwise both sides hit a neighbor, pin, or screen edge -> hide cleanly.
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

function interpolateHexColor(hexA, hexB, t01) {
  const t = Math.max(0, Math.min(1, Number(t01) || 0));
  const parse = hex => {
    const clean = String(hex || "#000000").replace("#", "");
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0
    ];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const toHex = n => {
    const v = Math.max(0, Math.min(255, Math.round(n)));
    return v < 16 ? `0${v.toString(16)}` : v.toString(16);
  };
  return `#${toHex(r1 + (r2 - r1) * t)}${toHex(g1 + (g2 - g1) * t)}${toHex(b1 + (b2 - b1) * t)}`.toUpperCase();
}

function calibrateScaleModel(knownPropScale, region, viewportWidth, rawScale) {
  if (typeof knownPropScale !== "number" || knownPropScale < 3 || knownPropScale > 20) {
    return null;
  }

  let regionScaleConst = null;
  const lngSpan = region && region.southwest && region.northeast
    ? Math.abs(region.northeast.longitude - region.southwest.longitude)
    : 0;
  if (lngSpan > 1e-6 && lngSpan < 180 && typeof viewportWidth === "number" && viewportWidth > 0) {
    regionScaleConst = knownPropScale + Math.log2(lngSpan / viewportWidth);
  }

  let scaleOffset = 0;
  let hasRawOffset = false;
  if (typeof rawScale === "number" && rawScale >= 3 && rawScale <= 20) {
    const diff = knownPropScale - rawScale;
    if (Math.abs(diff) <= 3) {
      scaleOffset = Math.round(diff * 100) / 100;
      hasRawOffset = true;
    }
  }

  if (regionScaleConst === null && !hasRawOffset) {
    return null;
  }

  return {
    regionScaleConst,
    scaleOffset,
    hasRawOffset
  };
}

function derivePropScale(region, viewportWidth, rawScale, calibration, fallbackScale) {
  const clampScale = value => Math.max(3, Math.min(20, Math.round(value * 100) / 100));

  const lngSpan = region && region.southwest && region.northeast
    ? Math.abs(region.northeast.longitude - region.southwest.longitude)
    : 0;
  if (
    calibration &&
    typeof calibration.regionScaleConst === "number" &&
    lngSpan > 1e-6 &&
    lngSpan < 180 &&
    typeof viewportWidth === "number" &&
    viewportWidth > 0
  ) {
    const derived = calibration.regionScaleConst - Math.log2(lngSpan / viewportWidth);
    if (Number.isFinite(derived)) {
      return clampScale(derived);
    }
  }

  if (typeof rawScale === "number" && rawScale >= 3 && rawScale <= 20) {
    const offset = calibration && typeof calibration.scaleOffset === "number"
      ? calibration.scaleOffset
      : 0;
    return clampScale(rawScale + offset);
  }

  return typeof fallbackScale === "number" ? fallbackScale : 12;
}

module.exports = {
  computePinLabelLayout,
  computeActiveCalloutPlacement,
  estimateRegionForCenter,
  estimateLabelSize,
  getPlacePriority,
  areLayoutsEqual,
  formatPinLabelText,
  withAlphaHex,
  interpolateHexColor,
  calibrateScaleModel,
  derivePropScale
};
