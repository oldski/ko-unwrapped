// Client-credentials Spotify search. Search needs no user scope, so this
// avoids touching the user-session token machinery.

interface TokenCache {
  token: string;
  expiresAt: number;
}

let tokenCache: TokenCache | null = null;

async function appToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAt - 30_000) return tokenCache.token;
  const basic = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
  ).toString('base64');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  if (!res.ok) throw new Error(`Spotify app token failed: ${res.status}`);
  const data = await res.json();
  tokenCache = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return tokenCache.token;
}

export interface SpotifyTrackHit {
  spotifyTrackId: string;
  trackName: string;
  artistNames: string[];
  artists: { spotifyArtistId: string; name: string }[];
  primaryArtistSpotifyId: string;
  durationMs: number;
  popularity: number;
  albumName: string | null;
  albumImageUrl: string | null;
}

function toHit(t: any): SpotifyTrackHit {
  const artists = (t.artists ?? []).map((a: any) => ({ spotifyArtistId: a.id, name: a.name }));
  return {
    spotifyTrackId: t.id,
    trackName: t.name,
    artistNames: artists.map((a: { name: string }) => a.name),
    artists,
    primaryArtistSpotifyId: artists[0]?.spotifyArtistId ?? '',
    durationMs: t.duration_ms,
    popularity: t.popularity ?? 0,
    albumName: t.album?.name ?? null,
    albumImageUrl: t.album?.images?.[0]?.url ?? null,
  };
}

/** Free-text track search, best matches first. */
export async function searchTracks(q: string, limit: number): Promise<SpotifyTrackHit[]> {
  const token = await appToken();
  const res = await fetch(
    `https://api.spotify.com/v1/search?type=track&limit=${limit}&q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(`Spotify search failed: ${res.status}`);
  const data = await res.json();
  return (data?.tracks?.items ?? []).filter((t: any) => t?.id).map(toHit);
}

/** One track by its Spotify id. Null when Spotify has no such track. */
export async function getSpotifyTrack(spotifyTrackId: string): Promise<SpotifyTrackHit | null> {
  const token = await appToken();
  const res = await fetch(
    `https://api.spotify.com/v1/tracks/${encodeURIComponent(spotifyTrackId)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Spotify track lookup failed: ${res.status}`);
  return toHit(await res.json());
}

/** Field-scoped search first, free-text fallback. Null when Spotify has no match. */
export async function searchTrack(trackName: string, artistName: string): Promise<SpotifyTrackHit | null> {
  const [scoped] = await searchTracks(`track:"${trackName}" artist:"${artistName}"`, 1);
  if (scoped) return scoped;
  const [loose] = await searchTracks(`${trackName} ${artistName}`, 1);
  return loose ?? null;
}
