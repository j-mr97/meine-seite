// Was die Code-Felder kennen: Samples, Synths, Effekte, Akkorde und Tonleitern.

const DATEIEN = import.meta.glob<string>('../vendor/sonicpi/*.flac', { query: '?url', import: 'default', eager: true });

export const SAMPLES: Record<string, string> = Object.fromEntries(
	Object.entries(DATEIEN).map(([pfad, url]) => [pfad.split('/').pop()!.replace('.flac', ''), url])
);
export const SYNTHS = ['beep', 'sine', 'saw', 'dsaw', 'square', 'pulse', 'tri', 'prophet', 'tb303', 'fm', 'pluck', 'blade'];
export const EFFEKTE = ['echo', 'ping_pong', 'reverb', 'distortion', 'lpf', 'hpf', 'slicer', 'bitcrusher'];

export const AKKORDE: Record<string, number[]> = {
	major: [0, 4, 7], M: [0, 4, 7], minor: [0, 3, 7], m: [0, 3, 7], major7: [0, 4, 7, 11], minor7: [0, 3, 7, 10], m7: [0, 3, 7, 10], dom7: [0, 4, 7, 10],
	dim: [0, 3, 6], diminished: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8], augmented: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], m9: [0, 3, 7, 10, 14],
};
export const LEITERN: Record<string, number[]> = {
	major: [0, 2, 4, 5, 7, 9, 11, 12], ionian: [0, 2, 4, 5, 7, 9, 11, 12], minor: [0, 2, 3, 5, 7, 8, 10, 12], aeolian: [0, 2, 3, 5, 7, 8, 10, 12],
	harmonic_minor: [0, 2, 3, 5, 7, 8, 11, 12], dorian: [0, 2, 3, 5, 7, 9, 10, 12], phrygian: [0, 1, 3, 5, 7, 8, 10, 12], lydian: [0, 2, 4, 6, 7, 9, 11, 12],
	mixolydian: [0, 2, 4, 5, 7, 9, 10, 12], major_pentatonic: [0, 2, 4, 7, 9, 12], minor_pentatonic: [0, 3, 5, 7, 10, 12], blues_minor: [0, 3, 5, 6, 7, 10, 12],
	chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], whole: [0, 2, 4, 6, 8, 10, 12],
};

const STUFEN: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "eb3" → 51. Ohne Oktave gilt Oktave 4. Kein Ton: undefined */
export function notenzahl(name: string): number | undefined {
	const t = /^([a-g])(s|b|f)?(-?\d)?$/.exec(name.toLowerCase());
	if (!t) return undefined;
	return STUFEN[t[1]] + (t[2] === 's' ? 1 : t[2] ? -1 : 0) + (Number(t[3] ?? 4) + 1) * 12;
}

/** Sucht das ähnlichste Wort, damit Fehlermeldungen einen Vorschlag machen können */
export function aehnlich(wort: string, liste: string[]): string | undefined {
	const abstand = (a: string, b: string) => {
		let alt = Array.from({ length: b.length + 1 }, (_, i) => i);
		for (let i = 1; i <= a.length; i++) {
			const neu = [i];
			for (let j = 1; j <= b.length; j++) neu[j] = Math.min(alt[j] + 1, neu[j - 1] + 1, alt[j - 1] + Number(a[i - 1] !== b[j - 1]));
			alt = neu;
		}
		return alt[b.length];
	};
	const [beste] = liste.map((w) => [w, abstand(wort.toLowerCase(), w)] as const).sort((a, b) => a[1] - b[1]);
	return beste && beste[1] <= Math.max(1, Math.floor(wort.length / 3)) ? beste[0] : undefined;
}
