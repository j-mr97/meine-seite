// Aufbau der CD-Datenbank. P = Primärschlüssel, F = Fremdschlüssel
export const TABELLEN: Record<string, [string, ('P' | 'F')?][]> = {
	artists: [['artistid', 'P'], ['artist']],
	albums: [['albumid', 'P'], ['album']],
	artist2album: [['artist2albumid', 'P'], ['artistid', 'F'], ['albumid', 'F']],
	cds: [['cdid', 'P'], ['artist2albumid', 'F'], ['ayear'], ['genreid', 'F'], ['discid']],
	genres: [['genreid', 'P'], ['genre']],
	songs: [['songid', 'P'], ['song']],
	cdtracks: [['songid', 'F'], ['cdid', 'F'], ['track']],
};

/** Verbindungen: Tabelle, Tabelle, gemeinsame Spalte */
export const VERBINDUNGEN: [string, string, string][] = [
	['artists', 'artist2album', 'artistid'],
	['artist2album', 'albums', 'albumid'],
	['artist2album', 'cds', 'artist2albumid'],
	['cds', 'genres', 'genreid'],
	['cds', 'cdtracks', 'cdid'],
	['cdtracks', 'songs', 'songid'],
];
