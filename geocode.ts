/**
 * Reverse geocoding using OpenStreetMap Nominatim (free, no API key required).
 * Converts GPS coordinates to a human-readable Brazilian street address.
 */

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=pt-BR`,
      { headers: { "Accept-Language": "pt-BR" } }
    );
    if (!resp.ok) throw new Error("geocode failed");
    const data = await resp.json();
    const a = data.address || {};

    const parts: string[] = [];

    // Street + number
    const road = a.road || a.pedestrian || a.footway || a.path || a.street || "";
    const number = a.house_number || "";
    if (road) parts.push(number ? `${road}, ${number}` : road);

    // Neighbourhood / suburb
    const sub = a.suburb || a.neighbourhood || a.quarter || a.village || "";
    if (sub) parts.push(sub);

    // City
    const city = a.city || a.town || a.municipality || "";
    if (city) parts.push(city);

    // State abbrev
    const state = a.state_code || a.state || "";
    if (state) parts.push(state);

    if (parts.length > 0) return parts.join(", ");

    // Fallback: display_name truncated
    if (data.display_name) {
      return data.display_name.split(",").slice(0, 3).join(",").trim();
    }

    throw new Error("no result");
  } catch {
    // Fallback: return formatted coordinates
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
}
