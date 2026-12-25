// Einfache Töne für die Übungen, im Browser berechnet. Echte Instrumente: orchester.ts

let audio: AudioContext | undefined;
let ausgang: GainNode | undefined;
let nummer = 0;

/** Startet eine neue Wiedergabe und beendet die laufende. Gibt die Startzeit zurück. */
export function neueWiedergabe(): number {
	nummer++;
	if (!audio) {
		// Auf iPad und iPhone auch bei stumm geschaltetem Gerät abspielen (falls unterstützt)
		const sitzung = (navigator as { audioSession?: { type: string } }).audioSession;
		if (sitzung) sitzung.type = 'playback';
		audio = new AudioContext();
	}
	void audio.resume();
	ausgang?.gain.setTargetAtTime(0, audio.currentTime, 0.02);
	ausgang = audio.createGain();
	ausgang.connect(audio.destination);
	return audio.currentTime + 0.03;
}

/** Ändert sich, sobald etwas anderes abgespielt wird */
export const wiedergabeNummer = () => nummer;

/** Aktuelle Zeit der Tonausgabe in Sekunden */
export const jetzt = () => audio!.currentTime;

/** Für eigene Klänge: Tonausgabe und Anschluss der laufenden Wiedergabe */
export const anschluss = () => ({ audio: audio!, ausgang: ausgang! });

/** Beendet alles, was gerade klingt. */
export const stille = () => void neueWiedergabe();

/** iOS gibt den Ton erst beim Loslassen des Fingers frei. */
export const tonFreigeben = () => void audio?.resume();

/** Ein klavierähnlicher Ton. Mit "dauer" endet er nach so vielen Sekunden, sonst klingt er aus. */
export function ton(midi: number, start: number, dauer = 1.8, laut = 1) {
	const frequenz = 440 * 2 ** ((midi - 69) / 12);
	[0.24, 0.08, 0.03].forEach((anteil, i) => {
		const oszillator = audio!.createOscillator();
		const huelle = audio!.createGain();
		const klang = 1.8 / (i + 1);
		oszillator.frequency.value = frequenz * (i + 1);
		huelle.gain.setValueAtTime(0, start);
		huelle.gain.linearRampToValueAtTime(anteil * laut, start + 0.008);
		huelle.gain.exponentialRampToValueAtTime(0.0001, start + 0.008 + klang);
		oszillator.connect(huelle).connect(ausgang!);
		oszillator.start(start);
		oszillator.stop(start + Math.min(klang, dauer) + 0.02);
	});
}

/** Gehaltener Ton mit genauem Ende, damit man Notenlängen und Pausen hört. */
export function haltenderTon(midi: number, start: number, dauer: number) {
	const oszillator = audio!.createOscillator();
	const huelle = audio!.createGain();
	const ende = start + Math.max(0.05, dauer - 0.06);
	oszillator.type = 'triangle';
	oszillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
	huelle.gain.setValueAtTime(0, start);
	huelle.gain.linearRampToValueAtTime(0.4, start + 0.01);
	huelle.gain.linearRampToValueAtTime(0.22, start + 0.08);
	huelle.gain.setValueAtTime(0.22, Math.max(start + 0.08, ende - 0.02));
	huelle.gain.linearRampToValueAtTime(0, Math.max(start + 0.1, ende));
	oszillator.connect(huelle).connect(ausgang!);
	oszillator.start(start);
	oszillator.stop(Math.max(start + 0.1, ende) + 0.02);
}

/** Metronom-Klick */
export function klick(start: number, betont = false) {
	const oszillator = audio!.createOscillator();
	const huelle = audio!.createGain();
	oszillator.type = 'square';
	oszillator.frequency.value = betont ? 1800 : 1200;
	huelle.gain.setValueAtTime(betont ? 0.09 : 0.05, start);
	huelle.gain.exponentialRampToValueAtTime(0.0001, start + 0.04);
	oszillator.connect(huelle).connect(ausgang!);
	oszillator.start(start);
	oszillator.stop(start + 0.05);
}
