import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface GpsMapProps {
  className?: string;
  style?: React.CSSProperties;
  showUserLocation?: boolean;
  driverLocation?: { lat: number; lng: number } | null;
  pickupLocation?: { lat: number; lng: number } | null;
  dropoffLocation?: { lat: number; lng: number } | null;
  interactive?: boolean;
  status?: string | null;
  center?: { lat: number; lng: number };
  zoom?: number;
  markers?: { lat: number; lng: number; label: string }[];
}

const DEFAULT_CENTER: [number, number] = [-16.6869, -49.2648];
const DEFAULT_ZOOM = 14;

const userIcon = L.divIcon({
  className: "gps-marker-user",
  html: `<div style="width:18px;height:18px;background:#22c55e;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(34,197,94,0.5)"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const driverIcon = L.divIcon({
  className: "gps-marker-driver",
  html: `<div style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;background:#3b82f6;border:3px solid white;border-radius:50%;box-shadow:0 2px 10px rgba(59,130,246,0.5)"><svg width="16" height="16" fill="white" viewBox="0 0 24 24"><path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg></div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

const pickupIcon = L.divIcon({
  className: "gps-marker-pickup",
  html: `<div style="display:flex;flex-direction:column;align-items:center"><div style="width:12px;height:12px;background:#22c55e;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(34,197,94,0.4)"></div><div style="width:2px;height:10px;background:#22c55e;margin-top:-1px"></div></div>`,
  iconSize: [12, 22],
  iconAnchor: [6, 22],
});

const dropoffIcon = L.divIcon({
  className: "gps-marker-dropoff",
  html: `<div style="display:flex;flex-direction:column;align-items:center"><div style="width:12px;height:12px;background:#f97316;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(249,115,22,0.4)"></div><div style="width:2px;height:10px;background:#f97316;margin-top:-1px"></div></div>`,
  iconSize: [12, 22],
  iconAnchor: [6, 22],
});

export function useGpsLocation() {
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      setError("GPS não disponível");
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLoading(false);
      },
      () => {
        setLocation({ lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1] });
        setLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000 }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return { location, error, loading };
}

export function GpsMap({
  className = "",
  style,
  showUserLocation = true,
  driverLocation,
  pickupLocation,
  dropoffLocation,
  interactive = true,
  status,
  center,
  zoom,
  markers,
}: GpsMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const dropoffMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const userCircleRef = useRef<L.CircleMarker | null>(null);
  const customMarkersRef = useRef<L.Marker[]>([]);
  const zoneCircleRef = useRef<L.Circle | null>(null);
  const { location: userLocation } = useGpsLocation();

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const initCenter: [number, number] = center ? [center.lat, center.lng] : DEFAULT_CENTER;
    const initZoom = zoom || DEFAULT_ZOOM;

    const map = L.map(mapRef.current, {
      center: initCenter,
      zoom: initZoom,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);

    L.control.attribution({ position: "bottomleft", prefix: false })
      .addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>')
      .addTo(map);

    if (!interactive) {
      map.dragging.disable();
      map.touchZoom.disable();
      map.doubleClickZoom.disable();
      map.scrollWheelZoom.disable();
    }

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !userLocation) return;

    if (showUserLocation) {
      if (userMarkerRef.current) {
        userMarkerRef.current.setLatLng([userLocation.lat, userLocation.lng]);
      } else {
        userMarkerRef.current = L.marker([userLocation.lat, userLocation.lng], { icon: userIcon }).addTo(map);
      }

      if (userCircleRef.current) {
        userCircleRef.current.setLatLng([userLocation.lat, userLocation.lng]);
      } else {
        userCircleRef.current = L.circleMarker([userLocation.lat, userLocation.lng], {
          radius: 30,
          fillColor: "#22c55e",
          fillOpacity: 0.08,
          stroke: false,
        }).addTo(map);
      }

      if (!pickupLocation && !dropoffLocation) {
        map.setView([userLocation.lat, userLocation.lng], DEFAULT_ZOOM);
      }
    }
  }, [userLocation, showUserLocation, pickupLocation, dropoffLocation]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (driverLocation) {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setLatLng([driverLocation.lat, driverLocation.lng]);
      } else {
        driverMarkerRef.current = L.marker([driverLocation.lat, driverLocation.lng], { icon: driverIcon }).addTo(map);
      }
    } else if (driverMarkerRef.current) {
      map.removeLayer(driverMarkerRef.current);
      driverMarkerRef.current = null;
    }
  }, [driverLocation]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (pickupLocation) {
      if (pickupMarkerRef.current) {
        pickupMarkerRef.current.setLatLng([pickupLocation.lat, pickupLocation.lng]);
      } else {
        pickupMarkerRef.current = L.marker([pickupLocation.lat, pickupLocation.lng], { icon: pickupIcon }).addTo(map);
      }
    } else if (pickupMarkerRef.current) {
      map.removeLayer(pickupMarkerRef.current);
      pickupMarkerRef.current = null;
    }

    if (dropoffLocation) {
      if (dropoffMarkerRef.current) {
        dropoffMarkerRef.current.setLatLng([dropoffLocation.lat, dropoffLocation.lng]);
      } else {
        dropoffMarkerRef.current = L.marker([dropoffLocation.lat, dropoffLocation.lng], { icon: dropoffIcon }).addTo(map);
      }
    } else if (dropoffMarkerRef.current) {
      map.removeLayer(dropoffMarkerRef.current);
      dropoffMarkerRef.current = null;
    }

    if (routeLineRef.current) {
      map.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }

    if (pickupLocation && dropoffLocation) {
      routeLineRef.current = L.polyline(
        [[pickupLocation.lat, pickupLocation.lng], [dropoffLocation.lat, dropoffLocation.lng]],
        { color: "#22c55e", weight: 3, opacity: 0.7, dashArray: "8, 6" }
      ).addTo(map);

      const bounds = L.latLngBounds(
        [pickupLocation.lat, pickupLocation.lng],
        [dropoffLocation.lat, dropoffLocation.lng]
      );
      if (driverLocation) {
        bounds.extend([driverLocation.lat, driverLocation.lng]);
      }
      map.fitBounds(bounds, { padding: [40, 40] });
    } else if (pickupLocation) {
      map.setView([pickupLocation.lat, pickupLocation.lng], 15);
    }
  }, [pickupLocation, dropoffLocation, driverLocation]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    customMarkersRef.current.forEach(m => map.removeLayer(m));
    customMarkersRef.current = [];
    if (zoneCircleRef.current) {
      map.removeLayer(zoneCircleRef.current);
      zoneCircleRef.current = null;
    }

    if (markers && markers.length > 0) {
      markers.forEach(m => {
        const icon = L.divIcon({
          className: "gps-marker-zone",
          html: `<div style="width:14px;height:14px;background:#22c55e;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(34,197,94,0.5)"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });
        const marker = L.marker([m.lat, m.lng], { icon }).addTo(map);
        marker.bindTooltip(m.label, { permanent: false, direction: "top" });
        customMarkersRef.current.push(marker);
      });
    }

    if (center) {
      map.setView([center.lat, center.lng], zoom || 11);
    }
  }, [markers, center, zoom]);

  return (
    <div className={`relative ${className}`} style={style}>
      <div ref={mapRef} className="w-full h-full rounded-lg" style={{ minHeight: 200 }} />

      {status && status !== "completed" && status !== "cancelled" && (
        <div className="absolute top-3 left-3 z-[1000] flex items-center gap-1.5 bg-background/90 backdrop-blur-sm rounded-md px-3 py-1.5 border border-border shadow-sm">
          <div className={`w-2 h-2 rounded-full animate-pulse ${
            status === "searching" ? "bg-yellow-500" :
            status === "in_progress" ? "bg-primary" : "bg-blue-500"
          }`} />
          <span className="text-xs font-semibold text-foreground">
            {status === "searching" ? "Buscando motorista..." :
             status === "matched" ? "Motorista confirmado" :
             status === "arriving" ? "Motorista chegando" :
             status === "in_progress" ? "Em viagem" : ""}
          </span>
        </div>
      )}

      {showUserLocation && !pickupLocation && (
        <div className="absolute bottom-12 left-3 z-[1000] flex items-center gap-1.5 bg-background/90 backdrop-blur-sm rounded-md px-3 py-1.5 border border-border shadow-sm">
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          <span className="text-xs font-medium text-foreground">GPS ativo</span>
        </div>
      )}
    </div>
  );
}
