// Mini-Studio: eine Band aus Schlagzeug, Bass, Klavier und Gitarre spielt, was im Raster steht.
import { jetzt, neueWiedergabe, stille, wiedergabeNummer } from './klang';
import { buehne, lade, schlage, spiele, type Instrument } from './orchester';

export const TROMMELN = ['hihat', 'snare', 'kick'] as const;
export type Trommel = (typeof TROMMELN)[number];
export type Beat = Record<Trommel, boolean[]>;
export type Bass = 'aus' | 'lang' | 'achtel' | 'kick';
export const SPUREN = ['drums', 'bass', 'akkorde', 'melodie'] as const;
export type Spur = (typeof SPUREN)[number];

// Grundton für den Bass, Töne für das Klavier
export const AKKORDE = {
	C: { bass: 36, klavier: [48, 60, 64, 67] },
	Dm: { bass: 38, klavier: [50, 62, 65, 69] },
	Em: { bass: 28, klavier: [52, 59, 64, 67] },
	F: { bass: 29, klavier: [53, 60, 65, 69] },
	G: { bass: 31, klavier: [43, 59, 62, 67] },
	Am: { bass: 33, klavier: [45, 60, 64, 69] },
} as const;
export type Akkord = keyof typeof AKKORDE;
/** Pentatonik von oben nach unten */
export const MELODIETOENE = [72, 69, 67, 64, 62, 60];
export const TONNAMEN = ['C', 'A', 'G', 'E', 'D', 'C'];

const reihe = (muster: string) => [...muster].map((z) => z === 'x');
export const beatAus = (hihat: string, snare: string, kick: string): Beat => ({
	hihat: reihe(hihat), snare: reihe(snare), kick: reihe(kick),
});
export const BEATS: Record<string, Beat> = {
	leer: beatAus('................', '................', '................'),
	rock: beatAus('x.x.x.x.x.x.x.x.', '....x.......x...', 'x.......x.x.....'),
	hiphop: beatAus('x.x.x.x.x.x.x.xx', '....x.......x...', 'x..x......x..x..'),
	disco: beatAus('..x...x...x...x.', '....x.......x...', 'x...x...x...x...'),
};
export const BEISPIELMELODIE = [3, -1, 3, 4, 5, -1, -1, -1, 2, -1, 2, 3, 4, -1, -1, -1, 3, -1, 3, 4, 1, -1, 2, -1, 4, -1, 3, 4, 5, -1, -1, -1];

export interface Song {
	tempo: number;
	/** fehlt, solange noch nichts gebaut wurde */
	beat?: Beat;
	bass?: Bass;
	akkorde: Akkord[];
	/** 32 Achtel, je eine Zeile aus MELODIETOENE oder -1 für Pause */
	melodie: number[];
	/** Wer spielt in welchem Songteil? */
	plan: Record<Spur, boolean[]>;
}
export const TEILE = ['Intro', 'Strophe', 'Refrain', 'Strophe', 'Refrain'];

const NAME = 'ministudio';
/** Der Song bleibt auf diesem Gerät gespeichert, damit er auf der nächsten Seite weitergeht. */
export const song: Song = {
	tempo: 100,
	akkorde: ['C', 'G', 'Am', 'F'],
	melodie: Array(32).fill(-1),
	plan: Object.fromEntries(SPUREN.map((s) => [s, TEILE.map(() => true)])) as Song['plan'],
};
try {
	Object.assign(song, JSON.parse(localStorage.getItem(NAME) ?? '{}'));
} catch {
	/* kein Speicher: dann eben von vorne */
}
export const merken = () => {
	try {
		localStorage.setItem(NAME, JSON.stringify(song));
	} catch {
		/* geht auch ohne */
	}
};

export interface Auftrag {
	/** Welche Spuren klingen gerade? teil = Nummer des Songteils */
	an: (spur: Spur, teil: number) => boolean;
	/** Wie viele Songteile zu je vier Takten? Danach ist Schluss. Ohne Angabe läuft es im Kreis. */
	teile?: number;
	/** Fehlen Beat oder Bass noch, springt eine Vorlage ein */
	ersatz: boolean;
	/** Meldet die Stelle in Sechzehnteln, -1 am Ende */
	stelle: (sechzehntel: number) => void;
	laedt: (laedt: boolean, fehler?: boolean) => void;
}

const KREIS = 64;

/** Startet die Band. Gibt eine Funktion zum Anhalten zurück. */
export function spieleSong({ an, teile, ersatz, stelle, laedt }: Auftrag): () => void {
	neueWiedergabe();
	const meine = wiedergabeNummer();
	let takt = 0;
	let bild = 0;
	let aus = false;
	const beenden = () => {
		if (aus) return;
		aus = true;
		clearInterval(takt);
		cancelAnimationFrame(bild);
		laedt(false);
		stelle(-1);
	};
	const los = async () => {
		let band: Instrument[];
		laedt(true);
		try {
			band = await Promise.all(['schlagzeug', 'ebass', 'klavier', 'egitarre'].map(lade));
		} catch {
			beenden();
			laedt(false, true);
			return;
		}
		if (aus) return;
		if (wiedergabeNummer() !== meine) return beenden();
		laedt(false);
		const [schlagzeug, ebass, klavier, egitarre] = band;
		const trocken = buehne(0.05);
		const weit = buehne(0.22);
		trocken.einstellen(1, 20000);
		weit.einstellen(1, 20000);
		const plaetze = { drums: trocken.platz(0, true), bass: trocken.platz(0, true), akkorde: weit.platz(-0.25, true), melodie: weit.platz(0.25, true) };
		const zeiten: { zeit: number; i: number }[] = [];
		let i = 0;
		let naechste = jetzt() + 0.12;

		const planen = () => {
			if (wiedergabeNummer() !== meine) return beenden();
			if (naechste < jetzt() - 0.3) naechste = jetzt() + 0.1;
			while (naechste < jetzt() + 0.15 && !(teile && i > teile * KREIS)) {
				const kurz = 60 / song.tempo / 4;
				const zeit = naechste;
				const teil = Math.floor(i / KREIS);
				const s = i % 16;
				const imKreis = i % KREIS;
				zeiten.push({ zeit, i });
				i++;
				naechste += kurz;
				// Letzter Schlag des ganzen Songs
				if (teile && teil >= teile) {
					schlage(schlagzeug, plaetze.drums, 'kick', zeit, 0.9, true);
					schlage(schlagzeug, plaetze.drums, 'becken', zeit, 0.5, true);
					const { bass, klavier: toene } = AKKORDE[song.akkorde[0]];
					spiele(ebass, plaetze.bass, bass, { start: zeit, dauer: 2.2, laut: 0.8, kraeftig: true, spielweise: 'ton' });
					toene.forEach((t) => spiele(klavier, plaetze.akkorde, t, { start: zeit, dauer: 2.4, laut: 0.4, kraeftig: true, spielweise: 'ton' }));
					break;
				}
				const { bass, klavier: toene } = AKKORDE[song.akkorde[Math.floor(imKreis / 16)]];
				const leer = !song.beat || !TROMMELN.some((t) => song.beat![t].includes(true));
				const beat = leer && ersatz ? BEATS.rock : (song.beat ?? BEATS.leer);
				if (an('drums', teil)) {
					if (beat.kick[s]) schlage(schlagzeug, plaetze.drums, 'kick', zeit, 0.85, s % 8 === 0);
					if (beat.snare[s]) schlage(schlagzeug, plaetze.drums, 'snare', zeit, 0.7, s % 8 === 4);
					if (beat.hihat[s]) schlage(schlagzeug, plaetze.drums, 'hihat', zeit, s % 4 === 0 ? 0.3 : 0.22, s % 4 === 0);
					if (teile && imKreis === 0 && TEILE[teil] === 'Refrain') schlage(schlagzeug, plaetze.drums, 'becken', zeit, 0.4, true);
				}
				const spielart = ersatz && (song.bass ?? 'aus') === 'aus' ? 'achtel' : song.bass;
				const bassTon = (laenge: number, laut = 0.75) =>
					spiele(ebass, plaetze.bass, bass, { start: zeit, dauer: laenge * kurz, laut, kraeftig: true, spielweise: 'ton' });
				if (an('bass', teil)) {
					if (spielart === 'lang' && s === 0) bassTon(15);
					if (spielart === 'achtel' && s % 2 === 0) bassTon(1.7, s % 4 === 0 ? 0.75 : 0.62);
					if (spielart === 'kick' && beat.kick[s]) {
						let bis = 1;
						while (s + bis < 16 && !beat.kick[s + bis]) bis++;
						bassTon(Math.min(bis, 4) - 0.3);
					}
				}
				const klavierLaenge = ({ 0: 6, 6: 6, 12: 4 } as Record<number, number>)[s];
				if (klavierLaenge && an('akkorde', teil))
					toene.forEach((t, n) =>
						spiele(klavier, plaetze.akkorde, t, {
							start: zeit + n * 0.006, dauer: klavierLaenge * kurz, laut: (n ? 0.3 : 0.36) * (s ? 0.85 : 1), kraeftig: true, spielweise: 'ton',
						})
					);
				if (imKreis % 2 === 0 && an('melodie', teil)) {
					const achtel = imKreis / 2;
					const zeile = song.melodie[achtel];
					if (zeile >= 0) {
						// Klingt bis zum nächsten Ton, höchstens eine Halbe
						let bis = 1;
						while (bis < 4 && achtel + bis < 32 && song.melodie[achtel + bis] < 0) bis++;
						spiele(egitarre, plaetze.melodie, MELODIETOENE[zeile], {
							start: zeit, dauer: bis * 2 * kurz, laut: 0.75, kraeftig: true, spielweise: 'ton',
						});
					}
				}
			}
		};
		const zeichnen = () => {
			if (aus) return;
			bild = requestAnimationFrame(zeichnen);
			while (zeiten.length > 1 && zeiten[1].zeit <= jetzt()) zeiten.shift();
			if (!zeiten.length || zeiten[0].zeit > jetzt()) return;
			if (teile && zeiten[0].i >= teile * KREIS) {
				// Schlussakkord ausklingen lassen
				if (jetzt() > zeiten[0].zeit + 2.6) beenden();
				return;
			}
			stelle(zeiten[0].i);
		};
		takt = window.setInterval(planen, 30);
		planen();
		zeichnen();
	};
	void los();
	return () => {
		if (aus) return;
		beenden();
		if (wiedergabeNummer() === meine) stille();
	};
}
