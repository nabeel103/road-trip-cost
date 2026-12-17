// Decodes Google's encoded polyline format (precision 5) into [lat, lng] points.
// https://developers.google.com/maps/documentation/utilities/polylinealgorithm
import type { LatLng } from "./tolls.ts";

export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let result = 0, shift = 0, b: number;
    do {
      b = encoded.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i <= encoded.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    lat += next();
    lng += next();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}
