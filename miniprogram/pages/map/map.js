const {
  fetchPlaces
} = require("../../services/places");

const {
  toWeChatMapCoords
} = require("../../services/geo");

const MACAU_DEFAULT_CENTER = {
  latitude: 22.172,
  longitude: 113.553,
  scale: 12
};

Page({
  data: {
    audience: "all",
    centerLat: MACAU_DEFAULT_CENTER.latitude,
    centerLng: MACAU_DEFAULT_CENTER.longitude,
    scale: MACAU_DEFAULT_CENTER.scale,
    markers: [],
    mappedPlaces: [],
    unmappedPlaces: [],
    selectedPlace: null,
    loading: true,
    errorMessage: ""
  },

  onLoad(options) {
    this._requestSeq = 0;
    const requested = options && options.mode;
    const audience = requested === "tourist" || requested === "resident"
      ? requested
      : "all";

    this.setData({ audience }, () => {
      this.loadMapPlaces();
    });
  },

  onAudienceChange(e) {
    const audience = e.currentTarget.dataset.audience;

    if (
      (audience !== "all" && audience !== "tourist" && audience !== "resident") ||
      audience === this.data.audience
    ) {
      return;
    }

    this.setData({ audience }, () => {
      this.loadMapPlaces();
    });
  },

  onRetryTap() {
    this.loadMapPlaces();
  },

  async loadMapPlaces() {
    const seq = (this._requestSeq || 0) + 1;
    this._requestSeq = seq;

    this.setData({
      loading: true,
      errorMessage: ""
    });

    const result = await fetchPlaces({
      audience: this.data.audience,
      limit: 50,
      allowEmptyDbDemoFallback: false
    });

    if (seq !== this._requestSeq) {
      return;
    }

    if (!result.ok) {
      this.setData({
        loading: false,
        errorMessage: (result.error && result.error.message) || "暫時無法載入地圖資料，請稍後重試。",
        markers: [],
        mappedPlaces: [],
        unmappedPlaces: [],
        selectedPlace: null
      });
      return;
    }

    const mappedPlaces = [];
    const unmappedPlaces = [];

    result.items.forEach(item => {
      const mapCoords = toWeChatMapCoords(item);
      if (mapCoords) {
        mappedPlaces.push({
          ...item,
          markerId: mappedPlaces.length + 1,
          mapLatitude: mapCoords.latitude,
          mapLongitude: mapCoords.longitude
        });
      } else {
        unmappedPlaces.push(item);
      }
    });

    const firstSelected = mappedPlaces[0] || null;
    const markers = this.buildMarkers(mappedPlaces, firstSelected ? firstSelected.markerId : -1);

    this.setData({
      loading: false,
      errorMessage: "",
      mappedPlaces,
      unmappedPlaces,
      markers,
      selectedPlace: firstSelected,
      centerLat: firstSelected ? firstSelected.mapLatitude : MACAU_DEFAULT_CENTER.latitude,
      centerLng: firstSelected ? firstSelected.mapLongitude : MACAU_DEFAULT_CENTER.longitude,
      scale: mappedPlaces.length > 1 ? 12 : 14
    });
  },

  buildMarkers(mappedPlaces, activeMarkerId) {
    return mappedPlaces.map(place => {
      const isSelected = place.markerId === activeMarkerId;
      return {
        id: place.markerId,
        latitude: place.mapLatitude,
        longitude: place.mapLongitude,
        title: place.name,
        width: isSelected ? 34 : 26,
        height: isSelected ? 34 : 26,
        callout: {
          content: `${place.symbol} ${place.name}`,
          color: isSelected ? "#FFFFFF" : "#1D342F",
          fontSize: 12,
          borderRadius: 12,
          bgColor: isSelected ? "#174B46" : "#FFFFFF",
          padding: 7,
          display: "ALWAYS",
          borderWidth: 1,
          borderColor: isSelected ? "#174B46" : "#DCE5DF"
        }
      };
    });
  },

  selectMarkerById(markerId) {
    const place = this.data.mappedPlaces.find(item => item.markerId === markerId);
    if (!place) {
      return;
    }

    const markers = this.buildMarkers(this.data.mappedPlaces, place.markerId);
    this.setData({
      selectedPlace: place,
      markers,
      centerLat: place.mapLatitude,
      centerLng: place.mapLongitude,
      scale: 15
    });
  },

  onMarkerTap(e) {
    const markerId = Number(e.detail && e.detail.markerId);
    this.selectMarkerById(markerId);
  },

  onCalloutTap(e) {
    const markerId = Number(e.detail && e.detail.markerId);
    this.selectMarkerById(markerId);
  },

  onChipTap(e) {
    const markerId = Number(e.currentTarget.dataset.markerId);
    this.selectMarkerById(markerId);
  },

  onOpenDetailTap(e) {
    const id = e.currentTarget.dataset.id || (this.data.selectedPlace && this.data.selectedPlace.id);
    if (!id) {
      return;
    }

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(id)}`
    });
  },

  onNavigateTap() {
    const place = this.data.selectedPlace;
    if (!place || !place.mapLatitude || !place.mapLongitude) {
      return;
    }

    wx.openLocation({
      latitude: place.mapLatitude,
      longitude: place.mapLongitude,
      name: place.name,
      address: place.district || "澳門",
      scale: 16
    });
  }
});
