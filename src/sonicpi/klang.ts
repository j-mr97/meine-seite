// Klänge für die Sonic-Pi-Felder: nachgebaute Synthesizer und Effekte, dazu die echten Samples.
import { SAMPLES } from './namen';

export type Optionen = Record<string, number>;
const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const filterHertz = (audio: BaseAudioContext, midi: number) => Math.min(audio.sampleRate / 2.1, Math.max(10, hertz(midi)));

// ---------- Samples ----------
const geladen = new Map<string, AudioBuffer>();
const rueckwaerts = new Map<string, AudioBuffer>();

export async function ladeSamples(audio: BaseAudioContext, namen: string[]) {
	await Promise.all(
		namen.filter((n) => n in SAMPLES && !geladen.has(n)).map(async (n) => {
			const antwort = await fetch(SAMPLES[n]);
			if (!antwort.ok) throw new Error(`${n}: ${antwort.status}`);
			geladen.set(n, await audio.decodeAudioData(await antwort.arrayBuffer()));
		})
	);
}

/** Hüllkurve: anschwellen, abfallen, halten, ausklingen. Gibt das Ende zurück. */
function huelle(p: AudioParam, t: number, o: Optionen, standard: number, laut: number) {
	const an = Math.max(0.003, o.attack ?? 0);
	const ab = Math.max(0, o.decay ?? 0);
	const halten = Math.max(0, o.sustain ?? 0);
	const aus = Math.max(0.01, o.release ?? standard);
	const ziel = laut * (o.sustain_level ?? 1);
	p.setValueAtTime(0, t);
	p.linearRampToValueAtTime(laut * (o.attack_level ?? 1), t + an);
	p.linearRampToValueAtTime(ziel, t + an + ab + 0.0001);
	p.setValueAtTime(ziel, t + an + ab + halten + 0.0002);
	if (ziel > 0.0001) p.exponentialRampToValueAtTime(Math.min(ziel, 0.0008), t + an + ab + halten + aus);
	p.linearRampToValueAtTime(0, t + an + ab + halten + aus + 0.005);
	return t + an + ab + halten + aus + 0.01;
}

const wellen = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>();
/** Rechteckwelle mit wählbarer Breite */
function puls(audio: BaseAudioContext, breite: number) {
	let liste = wellen.get(audio);
	if (!liste) wellen.set(audio, (liste = new Map()));
	let welle = liste.get(breite);
	if (!welle) {
		const sinus = new Float32Array(64);
		const cosinus = new Float32Array(64);
		for (let n = 1; n < 64; n++) cosinus[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * breite);
		liste.set(breite, (welle = audio.createPeriodicWave(cosinus, sinus)));
	}
	return welle;
}

const saiten = new Map<string, AudioBuffer>();
/** Gezupfte Saite (Karplus-Strong) */
function saite(audio: BaseAudioContext, midi: number) {
	const name = `${midi}`;
	let klang = saiten.get(name);
	if (!klang) {
		const rate = audio.sampleRate;
		const laenge = rate / hertz(midi);
		const n = Math.max(2, Math.round(laenge));
		klang = audio.createBuffer(1, rate * 2, rate);
		const d = klang.getChannelData(0);
		for (let i = 0; i < d.length; i++) d[i] = i < n ? Math.random() * 2 - 1 : 0.498 * (d[i - n] + d[Math.max(0, i - n - 1)]);
		saiten.set(name, klang);
	}
	return klang;
}

type Teil = [form: OscillatorType | number, faktor: number, verstimmt: number, laut: number];
const BAUPLAN: Record<string, { teile: Teil[]; filter?: number; q?: number }> = {
	beep: { teile: [['sine', 1, 0, 0.32]] },
	sine: { teile: [['sine', 1, 0, 0.32]] },
	tri: { teile: [['triangle', 1, 0, 0.3]], filter: 100 },
	saw: { teile: [['sawtooth', 1, 0, 0.2]], filter: 100 },
	dsaw: { teile: [['sawtooth', 1, 0, 0.13], ['sawtooth', 1, 10, 0.13]], filter: 100 },
	square: { teile: [['square', 1, 0, 0.14]], filter: 100 },
	pulse: { teile: [[0.3, 1, 0, 0.16]], filter: 100 },
	prophet: { teile: [[0.35, 1, -6, 0.11], [0.22, 1, 6, 0.11], [0.5, 0.5, 2, 0.07]], filter: 110, q: 3 },
	tb303: { teile: [['sawtooth', 1, 0, 0.2]], filter: 120, q: 14 },
	blade: { teile: [['sawtooth', 1, -5, 0.11], ['sawtooth', 1, 5, 0.11]], filter: 100, q: 2 },
	fm: { teile: [['sine', 1, 0, 0.3]] },
};

/** Spielt einen Ton. Gibt zurück, wann er zu Ende ist. */
export function spieleTon(ausgang: AudioNode, synth: string, midi: number, t: number, o: Optionen = {}): number {
	const audio = ausgang.context;
	const stumm = audio.createGain();
	const seite = audio.createStereoPanner();
	seite.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
	const ende = huelle(stumm.gain, t, o, 1, Math.max(0, o.amp ?? 1));
	stumm.connect(seite).connect(ausgang);

	if (synth === 'pluck') {
		const quelle = audio.createBufferSource();
		quelle.buffer = saite(audio, midi);
		quelle.connect(stumm);
		quelle.start(t);
		quelle.stop(ende);
		quelle.onended = () => seite.disconnect();
		return ende;
	}
	const { teile, filter, q = 0 } = BAUPLAN[synth] ?? BAUPLAN.beep;
	let ziel: AudioNode = stumm;
	const grenze = o.cutoff ?? filter;
	if (grenze !== undefined) {
		const tiefpass = audio.createBiquadFilter();
		tiefpass.type = 'lowpass';
		tiefpass.Q.value = o.res !== undefined ? Math.min(0.97, Math.max(0, o.res)) * 20 : q;
		const oben = filterHertz(audio, grenze);
		tiefpass.frequency.setValueAtTime(oben, t);
		if (synth === 'tb303') {
			// Typischer „Acid“-Klang: Der Filter schließt sich mit der Lautstärke
			tiefpass.frequency.setValueAtTime(oben, t + (o.attack ?? 0) + (o.decay ?? 0) + (o.sustain ?? 0));
			tiefpass.frequency.exponentialRampToValueAtTime(Math.min(oben, filterHertz(audio, 45)), ende);
		}
		tiefpass.connect(stumm);
		ziel = tiefpass;
	}
	teile.forEach(([form, faktor, verstimmt, laut], i) => {
		const oszillator = audio.createOscillator();
		const anteil = audio.createGain();
		anteil.gain.value = laut;
		if (typeof form === 'number') oszillator.setPeriodicWave(puls(audio, form));
		else oszillator.type = form;
		oszillator.frequency.value = hertz(midi) * faktor;
		oszillator.detune.value = verstimmt;
		if (synth === 'fm') {
			const schwinger = audio.createOscillator();
			const tiefe = audio.createGain();
			schwinger.frequency.value = hertz(midi) / (o.divisor || 2);
			tiefe.gain.value = schwinger.frequency.value * (o.depth ?? 1);
			schwinger.connect(tiefe).connect(oszillator.frequency);
			schwinger.start(t);
			schwinger.stop(ende);
		}
		oszillator.connect(anteil).connect(ziel);
		oszillator.start(t);
		oszillator.stop(ende);
		if (!i) oszillator.onended = () => seite.disconnect();
	});
	return ende;
}

/** Spielt ein Sample. Negatives rate spielt es rückwärts. */
export function spieleSample(ausgang: AudioNode, name: string, t: number, o: Optionen = {}): number {
	const audio = ausgang.context;
	let klang = geladen.get(name);
	if (!klang) return t;
	const tempo = (o.rate ?? 1) * 2 ** ((o.rpitch ?? 0) / 12);
	if (!tempo) return t;
	if (tempo < 0) {
		let um = rueckwaerts.get(name);
		if (!um) {
			um = audio.createBuffer(klang.numberOfChannels, klang.length, klang.sampleRate);
			for (let k = 0; k < klang.numberOfChannels; k++) um.copyToChannel(Float32Array.from(klang.getChannelData(k)).reverse(), k);
			rueckwaerts.set(name, um);
		}
		klang = um;
	}
	const grenzen = [o.start ?? 0, o.finish ?? 1].map((w) => Math.min(1, Math.max(0, w)));
	const von = Math.min(...grenzen) * klang.duration;
	const dauer = Math.abs(grenzen[1] - grenzen[0]) * klang.duration;
	const quelle = audio.createBufferSource();
	quelle.buffer = klang;
	quelle.playbackRate.value = Math.abs(tempo);
	const laut = audio.createGain();
	const laenge = dauer / Math.abs(tempo);
	const pegel = 0.5 * Math.max(0, o.amp ?? 1);
	let ende = t + laenge;
	if (o.attack || o.sustain !== undefined || o.release) {
		const halten = o.sustain ?? Math.max(0, laenge - (o.attack ?? 0) - (o.decay ?? 0) - (o.release ?? 0));
		ende = Math.min(ende, huelle(laut.gain, t, { ...o, sustain: halten }, 0, pegel));
	} else laut.gain.value = pegel;
	const seite = audio.createStereoPanner();
	seite.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
	let knoten: AudioNode = quelle;
	for (const [art, wert] of [['lowpass', o.cutoff ?? o.lpf], ['highpass', o.hpf]] as const) {
		if (wert === undefined) continue;
		const filter = audio.createBiquadFilter();
		filter.type = art;
		filter.frequency.value = filterHertz(audio, wert);
		knoten = knoten.connect(filter);
	}
	knoten.connect(laut).connect(seite).connect(ausgang);
	quelle.start(t, tempo < 0 ? klang.duration - von - dauer : von, dauer);
	quelle.stop(ende + 0.01);
	quelle.onended = () => seite.disconnect();
	return ende;
}

const raeume = new Map<string, AudioBuffer>();
function raum(audio: BaseAudioContext, groesse: number) {
	const laenge = 0.6 + 4 * Math.min(1, Math.max(0, groesse));
	const name = laenge.toFixed(1);
	let hall = raeume.get(name);
	if (!hall) {
		hall = audio.createBuffer(2, Math.round(laenge * audio.sampleRate), audio.sampleRate);
		for (let k = 0; k < 2; k++) {
			const d = hall.getChannelData(k);
			let dumpf = 0;
			for (let i = 0; i < d.length; i++) {
				dumpf += (Math.random() * 2 - 1 - dumpf) * 0.35;
				d[i] = dumpf * 10 ** ((-3 * i) / d.length);
			}
		}
		raeume.set(name, hall);
	}
	return hall;
}

/** Baut einen Effekt. "nachklang": so lange klingt er nach dem letzten Ton weiter. */
export function effekt(ausgang: AudioNode, name: string, o: Optionen) {
	const audio = ausgang.context;
	const eingang = audio.createGain();
	const ende = audio.createGain();
	ende.gain.value = o.amp ?? 1;
	ende.connect(ausgang);
	const mix = Math.min(1, Math.max(0, o.mix ?? (name === 'reverb' ? 0.4 : 1)));
	const nass = audio.createGain();
	nass.gain.value = mix;
	nass.connect(ende);
	const trocken = audio.createGain();
	trocken.connect(ende);
	eingang.connect(trocken);
	trocken.gain.value = 1 - mix;
	let nachklang = 0.1;
	let quelle: OscillatorNode | undefined;

	const kurve = (f: (x: number) => number) => {
		const former = audio.createWaveShaper();
		former.curve = Float32Array.from({ length: 4097 }, (_, i) => f(i / 2048 - 1));
		eingang.connect(former).connect(nass);
	};

	if (name === 'echo' || name === 'ping_pong') {
		const phase = Math.min(8, Math.max(0.005, o.phase ?? 0.25));
		// Das Echo kommt zum Originalton dazu
		trocken.gain.value = 1;
		const zurueck = audio.createGain();
		if (name === 'echo') {
			const abklingen = Math.max(0.01, o.decay ?? 2);
			zurueck.gain.value = Math.min(0.97, 10 ** ((-3 * phase) / abklingen));
			nachklang = abklingen + phase;
			const warten = audio.createDelay(8);
			warten.delayTime.value = phase;
			eingang.connect(zurueck).connect(warten).connect(zurueck);
			warten.connect(nass);
		} else {
			zurueck.gain.value = Math.min(0.95, Math.max(0, o.feedback ?? 0.5));
			nachklang = Math.min(20, (phase * 2 * Math.log(0.001)) / Math.log(zurueck.gain.value || 0.001)) + phase;
			const warten = [audio.createDelay(8), audio.createDelay(8)];
			warten.forEach((w, i) => {
				w.delayTime.value = phase;
				const seite = audio.createStereoPanner();
				seite.pan.value = i ? 1 : -1;
				w.connect(seite).connect(nass);
			});
			const anfang = audio.createGain();
			anfang.gain.value = zurueck.gain.value;
			eingang.connect(anfang).connect(warten[0]).connect(warten[1]).connect(zurueck).connect(warten[0]);
		}
	} else if (name === 'reverb') {
		const hall = audio.createConvolver();
		hall.buffer = raum(audio, o.room ?? 0.6);
		nachklang = hall.buffer.duration;
		eingang.connect(hall).connect(nass);
	} else if (name === 'distortion') {
		const d = Math.min(0.99, Math.max(0, o.distort ?? 0.5));
		const k = (2 * d) / (1 - d);
		kurve((x) => ((1 + k) * x) / (1 + k * Math.abs(x)));
	} else if (name === 'bitcrusher') {
		const stufen = 2 ** Math.min(12, Math.max(1, o.bits ?? 8)) / 2;
		kurve((x) => Math.round(x * stufen) / stufen);
	} else if (name === 'lpf' || name === 'hpf') {
		const filter = audio.createBiquadFilter();
		filter.type = name === 'lpf' ? 'lowpass' : 'highpass';
		filter.frequency.value = filterHertz(audio, o.cutoff ?? 100);
		eingang.connect(filter).connect(nass);
	} else if (name === 'slicer') {
		const schnitt = audio.createGain();
		schnitt.gain.value = 0.5;
		quelle = audio.createOscillator();
		quelle.type = 'square';
		quelle.frequency.value = 1 / Math.max(0.01, o.phase ?? 0.25);
		const tiefe = audio.createGain();
		tiefe.gain.value = 0.5;
		quelle.connect(tiefe).connect(schnitt.gain);
		quelle.start();
		eingang.connect(schnitt).connect(nass);
	}
	return {
		eingang,
		nachklang,
		weg: () => {
			quelle?.stop();
			eingang.disconnect();
			ende.disconnect();
		},
	};
}
