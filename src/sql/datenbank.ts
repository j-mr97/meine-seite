// Schickt Abfragen an den Hintergrundprozess. Er startet erst bei der ersten Abfrage.
import type { Ergebnis } from './pruefen';
import { aufDeutsch } from './fehler';

export interface Antwort {
	ergebnis?: Ergebnis & { anzahl: number };
	hinweis?: string;
	richtig?: boolean;
	fehler?: string;
}
interface Auftrag {
	sql: string;
	loesung?: string;
	aufbau?: string;
}
const MAX_MILLISEKUNDEN = 5000;

let arbeiter: Worker | undefined;
let geladen: Promise<void> | undefined;

function starten() {
	const neu = new Worker(new URL('./arbeiter.ts', import.meta.url), { type: 'module' });
	arbeiter = neu;
	geladen = new Promise((fertig, fehler) => {
		neu.onmessage = ({ data }) => (data.bereit ? fertig() : fehler());
		neu.onerror = () => fehler();
	});
}
function beenden() {
	arbeiter?.terminate();
	arbeiter = undefined;
}

async function abfragen(auftrag: Auftrag): Promise<Antwort> {
	if (!arbeiter) starten();
	try {
		await geladen;
	} catch {
		beenden();
		return { fehler: 'Die Datenbank konnte nicht geladen werden. Prüfe deine Internetverbindung und versuche es noch einmal.' };
	}
	return new Promise((fertig) => {
		const uhr = setTimeout(() => {
			beenden();
			fertig({ fehler: 'Das dauert zu lange, ich habe abgebrochen. Fehlt bei einem JOIN das ON?' });
		}, MAX_MILLISEKUNDEN);
		arbeiter!.onmessage = ({ data }) => {
			clearTimeout(uhr);
			fertig(data.fehler ? { fehler: aufDeutsch(data.fehler) } : data);
		};
		arbeiter!.postMessage(auftrag);
	});
}

// Immer nur eine Abfrage auf einmal
let schlange: Promise<unknown> = Promise.resolve();
export function frageDatenbank(auftrag: Auftrag): Promise<Antwort> {
	const lauf = schlange.then(() => abfragen(auftrag));
	schlange = lauf;
	return lauf;
}
