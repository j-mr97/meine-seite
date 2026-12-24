// Tonnamen, Intervalle, Tonleitern und Akkorde.

export const INTERVALLE = [
	'Prime', 'kleine Sekunde', 'große Sekunde', 'kleine Terz', 'große Terz', 'reine Quarte', 'Tritonus',
	'reine Quinte', 'kleine Sexte', 'große Sexte', 'kleine Septime', 'große Septime', 'Oktave',
];

/** halbtoene: Abstand jedes Tons zum Grundton, stufen: sein Platz in der Reihe der Stammtöne */
export const AKKORDE = {
	dur: { name: 'Dur', halbtoene: [0, 4, 7], stufen: [0, 2, 4] },
	moll: { name: 'Moll', halbtoene: [0, 3, 7], stufen: [0, 2, 4] },
	verm: { name: 'vermindert', halbtoene: [0, 3, 6], stufen: [0, 2, 4] },
	ueber: { name: 'übermäßig', halbtoene: [0, 4, 8], stufen: [0, 2, 4] },
	d7: { name: 'Dominantseptakkord', halbtoene: [0, 4, 7, 10], stufen: [0, 2, 4, 6] },
};
export const TONLEITERN = {
	dur: { name: 'Dur', halbtoene: [0, 2, 4, 5, 7, 9, 11, 12], stufen: [0, 1, 2, 3, 4, 5, 6, 7] },
	moll: { name: 'Moll', halbtoene: [0, 2, 3, 5, 7, 8, 10, 12], stufen: [0, 1, 2, 3, 4, 5, 6, 7] },
};
export type Akkord = keyof typeof AKKORDE;
export type Tonleiter = keyof typeof TONLEITERN;

const STAMM = ['C', 'D', 'E', 'F', 'G', 'A', 'H'];
/** Halbtöne der Stammtöne über C */
export const HOEHE = [0, 2, 4, 5, 7, 9, 11];

export function mitVorzeichen(stamm: number, vorzeichen: number) {
	const name = STAMM[stamm];
	if (vorzeichen >= 0) return name + 'is'.repeat(vorzeichen);
	if (name === 'H' && vorzeichen === -1) return 'B';
	const kurz = name === 'E' || name === 'A';
	return name + (kurz ? 's' : 'es') + 'es'.repeat(-vorzeichen - 1);
}

/** Tonnamen mit den richtigen Vorzeichen, z. B. As – C – Es und nicht Gis – C – Dis */
export function tonnamen(grundton: number, { halbtoene, stufen }: { halbtoene: number[]; stufen: number[] }) {
	const moeglich = STAMM.map((_, stamm) => {
		const zeichen = halbtoene.map((h, i) => {
			const abstand = grundton + h - HOEHE[(stamm + stufen[i]) % 7];
			return ((((abstand + 6) % 12) + 12) % 12) - 6;
		});
		return {
			namen: zeichen.map((v, i) => mitVorzeichen((stamm + stufen[i]) % 7, v)),
			// So wenige Vorzeichen wie möglich, bei Gleichstand lieber b als Kreuz
			aufwand: zeichen.reduce((s, v) => s + Math.abs(v), 0) + (zeichen[0] > 0 ? 0.5 : 0) +
				// Weiße Tasten behalten ihren Namen, also H und nicht Ces
				(zeichen[0] !== 0 && HOEHE.includes(grundton % 12) ? 100 : 0),
		};
	});
	return moeglich.reduce((a, b) => (b.aufwand < a.aufwand ? b : a)).namen;
}
