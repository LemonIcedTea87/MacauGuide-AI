const STORAGE_KEY = "macauguide_favorites_v1";

function getDefaultStorage() {
  if (typeof wx !== "undefined" && typeof wx.getStorageSync === "function") {
    return {
      get: key => wx.getStorageSync(key),
      set: (key, value) => wx.setStorageSync(key, value)
    };
  }

  return {
    get: () => [],
    set: () => {}
  };
}

function listFavorites(storage) {
  const store = storage || getDefaultStorage();

  try {
    const raw = store.get(STORAGE_KEY);
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveFavorites(items, storage) {
  const store = storage || getDefaultStorage();

  try {
    store.set(STORAGE_KEY, items);
    return true;
  } catch {
    return false;
  }
}

function isFavorite(placeId, storage) {
  if (!placeId) {
    return false;
  }

  return listFavorites(storage).some(item => item.id === placeId);
}

function toFavoriteSnapshot(place) {
  return {
    id: place.id,
    name: place.name || "",
    nameZh: place.nameZh || "",
    nameEn: place.nameEn || "",
    namePt: place.namePt || "",
    categoryId: place.categoryId || "",
    categoryLabel: place.categoryLabel || "",
    district: place.district || "澳門",
    summary: place.summary || "",
    audience: place.audience || "tourist",
    symbol: place.symbol || "📍",
    coverTone: place.coverTone || "green",
    imageUrl: place.imageUrl || "",
    imageCredit: place.imageCredit || "",
    dataStatus: place.dataStatus || "unverified",
    badgeLabel: place.badgeLabel || "待核實",
    statusTone: place.statusTone || "pending",
    isDemo: Boolean(place.isDemo),
    savedAt: new Date().toISOString()
  };
}

function toggleFavorite(place, storage) {
  if (!place || !place.id) {
    return { saved: false, items: listFavorites(storage) };
  }

  const current = listFavorites(storage);
  const exists = current.some(item => item.id === place.id);

  if (exists) {
    const next = current.filter(item => item.id !== place.id);
    saveFavorites(next, storage);
    return { saved: false, items: next };
  }

  const next = [toFavoriteSnapshot(place), ...current];
  saveFavorites(next, storage);
  return { saved: true, items: next };
}

function removeFavorite(placeId, storage) {
  const current = listFavorites(storage);
  const next = current.filter(item => item.id !== placeId);
  saveFavorites(next, storage);
  return next;
}

module.exports = {
  STORAGE_KEY,
  isFavorite,
  listFavorites,
  removeFavorite,
  toggleFavorite
};
