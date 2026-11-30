// Step 2: match a customer's words to landmarks.
export const tokens = (text) =>
  text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

// Edit distance, so "tailor" still matches "Tailors".
export function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

const tokenMatch = (word, msg) =>
  msg.some((t) => t === word || (word.length >= 5 && t.length >= 5 && lev(t, word) <= 1));

// Score = share of name words found (max 3) + 2 if an alias phrase appears.
export function rankLandmarks(text, landmarks) {
  const msg = tokens(text);
  const padded = ` ${msg.join(" ")} `;
  return landmarks
    .map((landmark) => {
      const parts = tokens(landmark.name).filter((t) => t.length >= 3);
      const hits = parts.filter((p) => tokenMatch(p, msg)).length;
      let score = parts.length ? (hits / parts.length) * 3 : 0;
      if (landmark.aliases.some((a) => padded.includes(` ${tokens(a).join(" ")} `))) score += 2;
      return { landmark, score };
    })
    .filter((r) => r.score >= 1.5)
    .sort((a, b) => b.score - a.score);
}

// True when the top two matches are too close to pick one.
export const isAmbiguous = (ranked) =>
  ranked.length > 1 && ranked[1].score >= ranked[0].score * 0.75;

export function distanceMetres(a, b) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round((2 * R * Math.asin(Math.sqrt(h))) / 10) * 10;
}