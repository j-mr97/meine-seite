// Echte Instrumente: spielt Aufnahmen aus src/vendor/vsco (Orchester) und src/vendor/studio (Band) ab.
// Geladen wird nur, was gebraucht wird, und nur von der eigenen Website.
import band from '../vendor/studio/aufnahmen.json';
import orchester from '../vendor/vsco/aufnahmen.json';
import { anschluss } from './klang';

const DATEIEN = import.meta.glob<string>(['../vendor/vsco/*.m4a', '../vendor/studio/*.m4a'], { query: '?url', import: 'default', eager: true });

type Aufnahme = [ton: number, beginn: number, laenge: number, vorlauf: number];
type Arten = Record<string, { leise: Aufnahme[]; laut: Aufnahme[] }>;
const aufnahmen = { ...orchester, ...band } as unknown as Record<string, Arten>;
export type Instrument = { klang: AudioBuffer; versatz: number; arten: Arten };

const geladen = new Map<string, Promise<Instrument>>();

/** Lädt ein Instrument (nur beim ersten Mal). Vorher muss eine Wiedergabe gestartet sein. */
export function lade(name: string): Promise<Instrument> {
	let instrument = geladen.get(name);
	if (!instrument) {
		const { audio } = anschluss();
		instrument = (async () => {
			const antwort = await fetch(DATEIEN[`../vendor/${name in band ? 'studio' : 'vsco'}/${name}.m4a`]);
			if (!antwort.ok) throw new Error(`${name}: ${antwort.status}`);
			const klang = await audio.decodeAudioData(await antwort.arrayBuffer());
			// Browser schieben die Datei beim Entpacken um einige Millisekunden: am Knacks ausrichten
			const anfang = klang.getChannelData(0).subarray(0, Math.round(0.25 * klang.sampleRate));
			let stelle = 0;
			anfang.forEach((wert, i) => {
				if (Math.abs(wert) > Math.abs(anfang[stelle])) stelle = i;
			});
			return {
				klang,
				versatz: stelle / klang.sampleRate - 0.1,
				arten: aufnahmen[name],
			};
		})();
		geladen.set(name, instrument);
		// Nach einem Netzfehler soll ein neuer Versuch möglich sein
		instrument.catch(() => geladen.delete(name));
	}
	return instrument;
}

let raum: AudioBuffer | undefined;

/** Konzertsaal: kurzer Nachhall aus abklingendem Rauschen */
function nachhall(audio: AudioContext) {
	if (!raum) {
		const rate = audio.sampleRate;
		raum = audio.createBuffer(2, Math.round(1.9 * rate), rate);
		for (let seite = 0; seite < 2; seite++) {
			const daten = raum.getChannelData(seite);
			let dumpf = 0;
			for (let i = Math.round(0.018 * rate); i < daten.length; i++) {
				const zeit = i / rate;
				// Höhen verklingen schneller als Tiefen
				dumpf += (Math.random() * 2 - 1 - dumpf) * (0.12 + 0.5 * Math.exp(-zeit * 4));
				daten[i] = dumpf * Math.exp(-zeit * 3.6);
			}
		}
	}
	const hall = audio.createConvolver();
	hall.buffer = raum;
	return hall;
}

/** Baut den Weg vom Instrument zum Lautsprecher: Helligkeit → Lautstärke → Saal. hall = Anteil des Nachhalls */
export function buehne(hall = 0.3) {
	const { audio, ausgang } = anschluss();
	const helligkeit = audio.createBiquadFilter();
	const lautstaerke = audio.createGain();
	const hallAnteil = audio.createGain();
	const grenze = audio.createDynamicsCompressor();
	helligkeit.Q.value = 0.5;
	hallAnteil.gain.value = hall;
	grenze.threshold.value = -6;
	grenze.ratio.value = 12;
	grenze.attack.value = 0.003;
	helligkeit.connect(lautstaerke);
	lautstaerke.connect(grenze);
	lautstaerke.connect(nachhall(audio)).connect(hallAnteil).connect(grenze);
	// Der Begrenzer hebt den Pegel an: wieder etwas zurücknehmen, damit auch das volle Orchester sauber bleibt
	const reserve = audio.createGain();
	reserve.gain.value = 0.72;
	grenze.connect(reserve).connect(ausgang);
	let erstes = true;
	return {
		/** Ein Sitzplatz: links bis rechts, einzeln an- und ausschaltbar */
		platz(seite: number, an: boolean) {
			const regler = audio.createGain();
			regler.gain.value = an ? 1 : 0;
			const richtung = audio.createStereoPanner();
			richtung.pan.value = seite;
			regler.connect(richtung).connect(helligkeit);
			return regler;
		},
		/** Verändert die Lautstärke weich, auch während Töne klingen */
		einstellen(laut: number, hoehen: number) {
			const zeit = audio.currentTime;
			lautstaerke.gain.setTargetAtTime(laut, zeit, erstes ? 0.001 : 0.08);
			helligkeit.frequency.setTargetAtTime(hoehen, zeit, erstes ? 0.001 : 0.08);
			erstes = false;
		},
	};
}

// Diese Töne klingen von selbst aus, alle anderen werden so lange gehalten wie notiert
const AUSKLINGEND = ['staccato', 'pizzicato', 'schlaege'];

export type Ton = { start: number; dauer: number; laut: number; kraeftig: boolean; spielweise: string };

/** Spielt einen Ton mit der Aufnahme, die ihm am nächsten liegt */
export function spiele(instrument: Instrument, ziel: AudioNode, midi: number, wie: Ton) {
	const { audio } = anschluss();
	const { arten, klang, versatz } = instrument;
	const [ton, beginn, laenge, vorlauf] = arten[wie.spielweise][wie.kraeftig ? 'laut' : 'leise'].reduce((a, b) =>
		Math.abs(b[0] - midi) < Math.abs(a[0] - midi) ? b : a
	);
	const quelle = audio.createBufferSource();
	const huelle = audio.createGain();
	const tempo = 2 ** ((midi - ton) / 12);
	// Den Ton so früh anfangen, dass er auf dem Schlag voll da ist
	const start = Math.max(audio.currentTime, wie.start - vorlauf / tempo);
	quelle.buffer = klang;
	quelle.playbackRate.value = tempo;
	// Gezupftes ist sonst neben Gestrichenem kaum zu hören
	huelle.gain.setValueAtTime(wie.spielweise === 'pizzicato' ? wie.laut * 1.5 : wie.laut, start);
	quelle.connect(huelle).connect(ziel);
	quelle.start(start, beginn + versatz, laenge);
	if (!AUSKLINGEND.includes(wie.spielweise)) {
		const ausklang = 0.045;
		const ende = Math.min(wie.start + wie.dauer, start + laenge / tempo);
		huelle.gain.setTargetAtTime(0, ende, ausklang);
		quelle.stop(ende + ausklang * 8);
	}
}

/** Schlägt eine Trommel an. Mehrere Aufnahmen wechseln sich ab, damit es nicht nach Maschine klingt. */
export function schlage(instrument: Instrument, ziel: AudioNode, trommel: string, start: number, laut: number, kraeftig: boolean) {
	const { audio } = anschluss();
	const { arten, klang, versatz } = instrument;
	const auswahl = arten[trommel][kraeftig ? 'laut' : 'leise'];
	const [, beginn, laenge] = auswahl[Math.floor(Math.random() * auswahl.length)];
	const quelle = audio.createBufferSource();
	const regler = audio.createGain();
	quelle.buffer = klang;
	regler.gain.value = laut;
	quelle.connect(regler).connect(ziel);
	quelle.start(Math.max(audio.currentTime, start), beginn + versatz, laenge);
}
