// Das Orchester: wer sitzt wo, was spielt wer. Stück: Beethoven, „Ode an die Freude“.

export type Spielweise = 'legato' | 'staccato' | 'pizzicato' | 'tremolo' | 'gedaempft' | 'schlaege' | 'wirbel';
export const SPIELWEISEN: Record<Spielweise, string> = {
	legato: 'legato',
	staccato: 'staccato',
	pizzicato: 'pizzicato',
	tremolo: 'tremolo',
	gedaempft: 'gedämpft',
	schlaege: 'Schläge',
	wirbel: 'Wirbel',
};

export type Note = { schlag: number; midi: number; laenge: number; laut: number };
export type Rolle = 'Melodie' | 'Begleitung' | 'Bass' | 'Rhythmus';

// In D-Dur wie im Original: Tonhöhe und Länge in Schlägen
const ANFANG = [[66, 1], [66, 1], [67, 1], [69, 1], [69, 1], [67, 1], [66, 1], [64, 1], [62, 1], [62, 1], [64, 1], [66, 1]];
const OFFEN = [...ANFANG, [66, 1.5], [64, 0.5], [64, 2]];
const SCHLUSS = [...ANFANG, [64, 1.5], [62, 0.5], [62, 2]];
const MITTE = [
	[64, 1], [64, 1], [66, 1], [62, 1], [64, 1], [66, 0.5], [67, 0.5], [66, 1], [62, 1],
	[64, 1], [66, 0.5], [67, 0.5], [66, 1], [64, 1], [62, 1], [64, 1], [57, 2],
];

// Je zwei Schläge ein Akkord: Bass, zwei Mittelstimmen, zweiter Basston, alle Akkordtöne (0 = C)
type Akkord = { bass: number; mitte: [number, number]; wechsel: number; toene: number[] };
const D: Akkord = { bass: 50, mitte: [57, 62], wechsel: 57, toene: [2, 6, 9] };
const A7: Akkord = { bass: 45, mitte: [55, 61], wechsel: 52, toene: [9, 1, 4, 7] };
const A: Akkord = { bass: 45, mitte: [57, 61], wechsel: 52, toene: [9, 1, 4] };
const Hm: Akkord = { bass: 47, mitte: [54, 62], wechsel: 54, toene: [11, 2, 6] };
const E7: Akkord = { bass: 52, mitte: [56, 62], wechsel: 47, toene: [4, 8, 11, 2] };
const AKKORDE = [
	D, D, A7, A7, Hm, D, D, A,
	D, D, A7, A7, Hm, D, A7, D,
	A7, D, A7, D, A7, Hm, E7, A,
	D, D, A7, A7, Hm, D, A7, D,
];

// Schwere und leichte Zählzeiten
const gewicht = (schlag: number) => (schlag % 4 === 0 ? 1 : schlag % 2 === 0 ? 0.93 : 0.86);

const melodie: Note[] = [];
/** Länge des Stücks in Schlägen */
export let GESAMT = 0;
for (const [midi, laenge] of [...OFFEN, ...SCHLUSS, ...MITTE, ...SCHLUSS]) {
	melodie.push({ schlag: GESAMT, midi, laenge, laut: gewicht(GESAMT) });
	GESAMT += laenge;
}
const oktaviert = (noten: Note[], um: number) => noten.map((n) => ({ ...n, midi: n.midi + um }));

/** Zweite Stimme: der nächste passende Ton mindestens eine Terz unter der Melodie */
const zweite = melodie.map((n) => {
	const { toene } = AKKORDE[Math.floor(n.schlag / 2)];
	const leiter = [2, 4, 6, 7, 9, 11, 1];
	const erlaubt = toene.includes(n.midi % 12) ? toene : leiter;
	let midi = n.midi - 3;
	while (!erlaubt.includes(midi % 12)) midi--;
	return { ...n, midi };
});

const jeAkkord = (stimme: (akkord: Akkord, schlag: number) => Omit<Note, 'laut'>[]) =>
	AKKORDE.flatMap((akkord, i) => stimme(akkord, i * 2)).map((n) => ({ ...n, laut: gewicht(n.schlag) }));
const mitte = jeAkkord((a, schlag) => a.mitte.map((midi) => ({ schlag, midi, laenge: 2 })));
const bass = jeAkkord((a, schlag) => [{ schlag, midi: a.bass, laenge: 2 }]);

export type Gruppe = {
	id: string;
	name: string;
	rolle: Rolle;
	spielweisen: Spielweise[];
	/** Sitzplatz von links (-1) nach rechts (1) */
	seite: number;
	pegel: number;
	noten: Note[];
};

const STREICHER: Spielweise[] = ['legato', 'staccato', 'pizzicato', 'tremolo'];
const HOLZ: Spielweise[] = ['legato', 'staccato'];
const BLECH: Spielweise[] = ['legato', 'staccato', 'gedaempft'];

/** Von hinten nach vorne, je Reihe von links nach rechts */
export const ORCHESTER: Gruppe[] = [
	{ id: 'hoerner', name: 'Hörner', rolle: 'Begleitung', spielweisen: BLECH, seite: -0.5, pegel: 0.36, noten: mitte },
	{ id: 'trompeten', name: 'Trompeten', rolle: 'Melodie', spielweisen: BLECH, seite: -0.15, pegel: 0.65, noten: melodie },
	{
		id: 'posaunen', name: 'Posaunen', rolle: 'Begleitung', spielweisen: HOLZ, seite: 0.2, pegel: 0.36,
		noten: jeAkkord((a, schlag) => [a.bass, a.wechsel].map((midi) => ({ schlag, midi, laenge: 2 }))),
	},
	{
		id: 'pauken', name: 'Pauken', rolle: 'Rhythmus', spielweisen: ['schlaege', 'wirbel'], seite: 0.5, pegel: 0.75,
		// Zwei Pauken, gestimmt auf D und A. Bei anderen Akkorden haben sie Pause.
		noten: jeAkkord((a, schlag) => (a.bass === 50 || a.bass === 45 ? [{ schlag, midi: a.bass, laenge: 2 }] : [])),
	},
	{ id: 'floeten', name: 'Flöten', rolle: 'Melodie', spielweisen: HOLZ, seite: -0.35, pegel: 0.5, noten: oktaviert(melodie, 12) },
	{ id: 'oboen', name: 'Oboen', rolle: 'Melodie', spielweisen: HOLZ, seite: -0.1, pegel: 0.5, noten: melodie },
	{ id: 'klarinetten', name: 'Klarinetten', rolle: 'Begleitung', spielweisen: HOLZ, seite: 0.1, pegel: 0.5, noten: zweite },
	{
		id: 'fagotte', name: 'Fagotte', rolle: 'Bass', spielweisen: HOLZ, seite: 0.35, pegel: 0.42,
		noten: jeAkkord((a, schlag) => [{ schlag, midi: a.bass, laenge: 1 }, { schlag: schlag + 1, midi: a.wechsel, laenge: 1 }]),
	},
	{ id: 'geigen', name: 'Geigen', rolle: 'Melodie', spielweisen: STREICHER, seite: -0.6, pegel: 0.95, noten: melodie },
	{ id: 'bratschen', name: 'Bratschen', rolle: 'Begleitung', spielweisen: STREICHER, seite: -0.2, pegel: 0.32, noten: mitte },
	{ id: 'celli', name: 'Celli', rolle: 'Bass', spielweisen: STREICHER, seite: 0.3, pegel: 0.45, noten: bass },
	{ id: 'kontrabaesse', name: 'Kontrabässe', rolle: 'Bass', spielweisen: STREICHER, seite: 0.6, pegel: 0.5, noten: oktaviert(bass, -12) },
];
/** Wer am Anfang spielt */
export const ANFANGS_AN = ['geigen', 'bratschen', 'celli', 'kontrabaesse'];

/** Alle Einsätze der Reihe nach */
export const ABLAUF = (() => {
	const schritte = new Map<number, { schlag: number; noten: [gruppe: string, note: Note][] }>();
	for (const { id, noten } of ORCHESTER)
		for (const note of noten) {
			if (!schritte.has(note.schlag)) schritte.set(note.schlag, { schlag: note.schlag, noten: [] });
			schritte.get(note.schlag)!.noten.push([id, note]);
		}
	return [...schritte.values()].sort((a, b) => a.schlag - b.schlag);
})();
