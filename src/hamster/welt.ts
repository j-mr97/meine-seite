// Regeln der Hamster-Welt, unabhängig von der Anzeige.
//
// Zeichen in der Welt:  # Wand   . leeres Feld   1-9 Körner   > < ^ v Hamster mit Blickrichtung

export interface Zustand {
	x: number;
	y: number;
	/** Drehung in Grad, 0 = rechts. Wird nie zurückgesetzt, damit die Animation nicht zurückspringt. */
	winkel: number;
	maul: number;
	/** Körner pro Feld, Zeile für Zeile */
	koerner: number[];
}

export interface Welt {
	breite: number;
	hoehe: number;
	waende: boolean[];
	start: Zustand;
}

export class HamsterFehler extends Error {}

/** maul = Körner im Maul, unterHamster = Körner auf dem Startfeld */
export function weltLesen(text: string, maul = 0, unterHamster = 0): Welt {
	const zeilen = text.split('\n').map((z) => z.trim()).filter(Boolean);
	const breite = Math.max(...zeilen.map((z) => z.length));
	const zeichen = zeilen.flatMap((z) => [...z.padEnd(breite, '#')]);
	const ort = zeichen.findIndex((z) => '>v<^'.includes(z));
	if (ort < 0) throw new Error('In der Hamster-Welt fehlt der Hamster (>, <, ^ oder v).');
	return {
		breite,
		hoehe: zeilen.length,
		waende: zeichen.map((z) => z === '#'),
		start: {
			x: ort % breite,
			y: Math.floor(ort / breite),
			winkel: '>v<^'.indexOf(zeichen[ort]) * 90,
			maul,
			koerner: zeichen.map((z, i) => (i === ort ? unterHamster : Number(z) || 0)),
		},
	};
}

/** Die Befehle und Sensoren. Jeder Befehl meldet den neuen Zustand an "melde". */
export function hamsterBefehle(welt: Welt, melde: (z: Zustand) => void) {
	const z: Zustand = structuredClone(welt.start);
	const feld = () => z.y * welt.breite + z.x;
	const fertig = () => melde(structuredClone(z));

	const vorne = () => {
		const richtung = ((z.winkel / 90) % 4 + 4) % 4;
		return { x: z.x + [1, 0, -1, 0][richtung], y: z.y + [0, 1, 0, -1][richtung] };
	};
	const vornFrei = () => {
		const { x, y } = vorne();
		const drin = x >= 0 && y >= 0 && x < welt.breite && y < welt.hoehe;
		return drin && !welt.waende[y * welt.breite + x];
	};

	return {
		vornFrei,
		kornDa: () => z.koerner[feld()] > 0,
		maulLeer: () => z.maul === 0,
		getX: () => z.x,
		getY: () => z.y,
		vor() {
			if (!vornFrei()) throw new HamsterFehler('Vor dem Hamster ist kein freies Feld. vor() geht hier nicht.');
			Object.assign(z, vorne());
			fertig();
		},
		linksUm() {
			z.winkel -= 90;
			fertig();
		},
		nimm() {
			if (z.koerner[feld()] === 0) throw new HamsterFehler('Hier liegt kein Korn. nimm() geht hier nicht.');
			z.koerner[feld()]--;
			z.maul++;
			fertig();
		},
		gib() {
			if (z.maul === 0) throw new HamsterFehler('Das Maul ist leer. gib() geht hier nicht.');
			z.maul--;
			z.koerner[feld()]++;
			fertig();
		},
	};
}
