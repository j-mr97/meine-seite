// Alle Fächer und Kapitel. Daraus entstehen die Seitenleiste und die Kapitelauswahl.
// Neues Kapitel: Ordner in src/content/docs/<fach>/ anlegen und hier eintragen.
export interface Kapitel {
	ordner: string;
	symbol: string;
	titel: string;
	/** Ein kurzer Satz für die Kapitelauswahl */
	text: string;
	/** Liegt das Kapitel im anderen Fach? Dann steht es hier nur in der Kapitelauswahl. */
	fach?: 'informatik' | 'musik';
}
const SONIC_PI: Kapitel = { ordner: 'sonic-pi', symbol: '🎛️', titel: 'Sonic Pi', text: 'Programmiere deinen eigenen Song mit Code.' };

export const FAECHER: Record<'informatik' | 'musik', { name: string; kapitel: Kapitel[] }> = {
	informatik: {
		name: 'Informatik',
		kapitel: [
			{ ordner: 'hamster', symbol: '🐹', titel: 'Programmieren mit dem Hamster', text: 'Steuere einen Hamster mit Java oder Python.' },
			{ ordner: 'datenbanken', symbol: '🗄️', titel: 'Datenbanken', text: 'Stelle einer CD-Sammlung Fragen mit SQL.' },
			{ ...SONIC_PI, fach: 'musik' },
		],
	},
	musik: {
		name: 'Musik',
		kapitel: [
			{ ordner: 'musiktheorie', symbol: '📖', titel: 'Musiktheorie', text: 'Noten, Akkorde und Rhythmus zum Hören und Üben.' },
			{ ordner: 'garageband', symbol: '🎸', titel: 'GarageBand', text: 'Produziere deinen eigenen Song auf dem iPad.' },
			SONIC_PI,
		],
	},
};
