// Google's encoded polyline format (precision 5) to and from [lat, lng] points.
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

export function encodePolyline(points: LatLng[]): string {
  let out = "", pLat = 0, pLng = 0;
  const put = (d: number) => {
    let v = d < 0 ? ~(d << 1) : d << 1;
    while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
    out += String.fromCharCode(v + 63);
  };
  for (const [lat, lng] of points) {
    const a = Math.round(lat * 1e5), b = Math.round(lng * 1e5);
    put(a - pLat); put(b - pLng);
    pLat = a; pLng = b;
  }
  return out;
}

// At most n points, evenly spaced along the line by distance (ends kept): for URLs and the scene.
export function resampleLine(line: LatLng[], n: number): LatLng[] {
  if (line.length <= 2 || n < 2) return line;
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], (line[i][1] - line[i - 1][1]) * Math.cos((line[i][0] * Math.PI) / 180)));
  const total = cum.at(-1)!;
  if (!total) return [line[0], line.at(-1)!];
  const out: LatLng[] = [];
  for (let k = 0, j = 1; k < n; k++) {
    const d = (k / (n - 1)) * total;
    while (j < line.length - 1 && cum[j] < d) j++;
    const s = cum[j] - cum[j - 1], f = s ? Math.min(1, Math.max(0, (d - cum[j - 1]) / s)) : 0;
    out.push([line[j - 1][0] + (line[j][0] - line[j - 1][0]) * f, line[j - 1][1] + (line[j][1] - line[j - 1][1]) * f]);
  }
  return out;
}
