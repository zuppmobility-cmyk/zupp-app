import { useState, useEffect } from "react";
import { reverseGeocode } from "@/lib/geocode";

const coordRegex = /^-?\d+\.\d+,\s*-?\d+\.\d+/;

/**
 * GeoAddress — renders a human-readable street address.
 * If `text` looks like a raw GPS coordinate string it automatically
 * reverse-geocodes it via OpenStreetMap Nominatim (free, no API key).
 * Otherwise it renders the text as-is.
 */
export function GeoAddress({ text, className }: { text: string; className?: string }) {
  const [resolved, setResolved] = useState(text);

  useEffect(() => {
    if (!coordRegex.test(text)) return;
    const [latStr, lngStr] = text.split(",");
    const lat = parseFloat(latStr);
    const lng = parseFloat(lngStr);
    if (isNaN(lat) || isNaN(lng)) return;
    reverseGeocode(lat, lng).then(setResolved);
  }, [text]);

  return <span className={className}>{resolved}</span>;
}
