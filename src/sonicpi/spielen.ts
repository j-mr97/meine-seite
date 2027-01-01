// Führt Sonic-Pi-Code aus: mehrere Loops laufen gleichzeitig nach einer gemeinsamen Uhr.
import { anschluss, neueWiedergabe, wiedergabeNummer } from '../musik/klang';
import { effekt, ladeSamples, spieleSample, spieleTon, type Optionen } from './klang';
import { Fehler, lesen, Name, type Block, type Knoten } from './lesen';
import { aehnlich, AKKORDE, EFFEKTE, LEITERN, notenzahl, SAMPLES, SYNTHS } from './namen';

export interface Rueckruf {
	/** Ein Klang in dieser Zeile startet zur Zeit "zeit" */
	klang(zeile: number, zeit: number, text: string): void;
	fehler(text: string, zeile: number): void;
	ende(): void;
}

interface Einstellung {
	bpm: number;
	synth: string;
	hoeher: number;
	oktave: number;
	ausgang: AudioNode;
}
interface Faden extends Einstellung {
	zeit: number;
	lauf: Generator<void>;
	loop?: string;
	schritte: number;
	zaehler: Map<string, number>;
}
type Umgebung = { werte: Map<string, unknown>; eltern?: Umgebung };
interface Loop {
	block: Block;
	umgebung: Umgebung;
	einstellung: Einstellung;
	lauf: number;
}

const BEFEHLE = [
	'play', 'sleep', 'wait', 'sample', 'live_loop', 'loop', 'in_thread', 'use_bpm', 'with_bpm', 'use_synth', 'with_synth', 'with_fx', 'use_transpose', 'with_transpose',
	'use_octave', 'with_octave', 'play_chord', 'play_pattern', 'play_pattern_timed', 'rrand', 'rrand_i', 'rand', 'rand_i', 'dice', 'one_in', 'choose', 'chord', 'scale',
	'ring', 'note', 'tick', 'look', 'puts', 'print', 'define', 'stop', 'knit', 'spread', 'range',
];
const SPAETER = ['sync', 'cue', 'control', 'synth', 'density', 'use_random_seed', 'with_random_seed', 'set', 'get', 'set_volume!', 'use_synth_defaults', 'live_audio', 'midi', 'at', 'while', 'def', 'line', 'use_sample_defaults', 'sample_duration', 'comment', 'uncomment', 'with_synth_defaults'];
/** Diese Optionen sind Zeiten in Schlägen und richten sich nach dem Tempo */
const ZEITEN = new Set(['attack', 'decay', 'sustain', 'release', 'phase']);
const OPTIONEN = new Set([...ZEITEN, 'amp', 'cutoff', 'rate', 'mix', 'room', 'pan']);
const STOPP = Symbol();

const zeigen = (w: unknown): string =>
	w === null || w === undefined ? 'nil' : Array.isArray(w) ? `[${w.map(zeigen).join(', ')}]` : typeof w === 'number' ? String(Math.round(w * 10000) / 10000) : String(w);
const wahr = (w: unknown) => w !== false && w !== null && w !== undefined;

class Sitzung {
	faeden: Faden[] = [];
	loops = new Map<string, Loop>();
	funktionen = new Map<string, { block: Block; umgebung: Umgebung }>();
	lauf = 0;
	beginn: number;
	bpm = 60;
	letzterKlang = 0;
	nummer: number;
	uhr: number;
	audio: AudioContext;
	ausgang: AudioNode;
	wellen: AnalyserNode;
	melde: Rueckruf;
	zuViel = 0;
	/** Solange Samples laden, nicht aufhören */
	laedt = false;
	erzeugt = 0;
	dauerhaft: { weg(): void }[] = [];

	constructor(melde: Rueckruf) {
		this.melde = melde;
		this.beginn = neueWiedergabe() + 0.05;
		this.nummer = wiedergabeNummer();
		const { audio, ausgang } = anschluss();
		this.audio = audio;
		// Schutz vor Übersteuern
		const grenze = audio.createDynamicsCompressor();
		grenze.threshold.value = -9;
		grenze.knee.value = 6;
		grenze.ratio.value = 12;
		grenze.attack.value = 0.002;
		grenze.release.value = 0.15;
		this.wellen = audio.createAnalyser();
		this.wellen.fftSize = 2048;
		grenze.connect(this.wellen).connect(ausgang);
		this.ausgang = grenze;
		this.uhr = window.setInterval(this.weiter, 40);
		document.addEventListener('visibilitychange', this.weiter);
	}

	beenden() {
		clearInterval(this.uhr);
		document.removeEventListener('visibilitychange', this.weiter);
		this.faeden = [];
		setTimeout(() => this.dauerhaft.forEach((fx) => fx.weg()), 300);
		if (sitzung === this) sitzung = undefined;
		this.melde.ende();
	}

	starte(programm: Knoten[]) {
		this.lauf++;
		const jetzt = this.audio.currentTime + 0.06;
		// Laufen schon Loops, steigt der neue Code auf dem nächsten Schlag ein
		const schlag = 60 / this.bpm;
		const laeuft = this.faeden.some((f) => f.loop);
		if (!laeuft) this.beginn = Math.max(jetzt, this.lauf === 1 ? this.beginn : 0);
		const zeit = laeuft ? this.beginn + Math.ceil((jetzt - this.beginn) / schlag) * schlag : this.beginn;
		this.faeden = this.faeden.filter((f) => f.loop);
		const lauf = this.lauf;
		const sitzung = this;
		this.faden({ bpm: 60, synth: 'beep', hoeher: 0, oktave: 0, ausgang: this.ausgang }, zeit, function* (f) {
			yield* sitzung.reihe(programm, { werte: new Map() }, f);
			if (sitzung.lauf === lauf) for (const [name, l] of sitzung.loops) if (l.lauf !== lauf) sitzung.loops.delete(name);
		});
		this.weiter();
	}

	faden(e: Einstellung, zeit: number, was: (f: Faden) => Generator<void>, loop?: string) {
		const { bpm, synth, hoeher, oktave, ausgang } = e;
		const f = { bpm, synth, hoeher, oktave, ausgang, zeit, loop, schritte: 0, zaehler: new Map() } as unknown as Faden;
		f.lauf = was(f);
		this.faeden.push(f);
		this.erzeugt++;
	}

	weiter = () => {
		if (this.nummer !== wiedergabeNummer()) return this.beenden();
		if (this.audio.state !== 'running') return;
		const jetzt = this.audio.currentTime;
		// Im Hintergrund weckt der Browser die Uhr nur selten
		const bis = jetzt + (document.hidden ? 1.6 : 0.2);
		// Nach einer langen Pause (z. B. Ruhezustand) alles gemeinsam nachrücken
		const frueh = Math.min(...this.faeden.map((f) => f.zeit));
		if (frueh < jetzt - 0.5 && Number.isFinite(frueh)) {
			const um = jetzt + 0.05 - frueh;
			this.faeden.forEach((f) => (f.zeit += um));
			this.beginn += um;
		}
		this.zuViel = 0;
		for (;;) {
			let naechster: Faden | undefined;
			for (const f of this.faeden) if (f.zeit < bis && (!naechster || f.zeit < naechster.zeit)) naechster = f;
			if (!naechster) break;
			const f = naechster;
			try {
				f.schritte = 0;
				if (f.lauf.next().done) this.faeden = this.faeden.filter((x) => x !== f);
			} catch (e) {
				this.faeden = this.faeden.filter((x) => x !== f);
				if (f.loop) this.loops.delete(f.loop);
				if (e !== STOPP) {
					if (!(e instanceof Fehler)) throw e;
					this.melde.fehler(e.message, e.zeile);
				}
			}
		}
		if (!this.faeden.length && !this.laedt && jetzt > this.letzterKlang + 0.1) this.beenden();
	};

	// ---------- Ausführen ----------
	*reihe(liste: Knoten[], u: Umgebung, f: Faden): Generator<void, unknown> {
		let wert: unknown = null;
		for (const k of liste) wert = yield* this.wert(k, u, f);
		return wert;
	}

	*block(b: Block, u: Umgebung, f: Faden, ...args: unknown[]): Generator<void, unknown> {
		const innen: Umgebung = { werte: new Map(), eltern: u };
		b.parameter.forEach((p, i) => innen.werte.set(p, args[i] ?? null));
		return yield* this.reihe(b.inhalt, innen, f);
	}

	*wert(k: Knoten, u: Umgebung, f: Faden): Generator<void, unknown> {
		if (++f.schritte > 20000) throw new Fehler('Hier läuft etwas endlos ohne Pause. Füge ein sleep ein.', k.zeile);
		switch (k.art) {
			case 'wert':
				return k.wert;
			case 'text': {
				let text = '';
				for (const t of k.teile) text += typeof t === 'string' ? t : zeigen(yield* this.wert(t, u, f));
				return text;
			}
			case 'liste': {
				const liste: unknown[] = [];
				for (const t of k.teile) liste.push(yield* this.wert(t, u, f));
				return liste;
			}
			case 'gruppe':
				return yield* this.reihe(k.inhalt, u, f);
			case 'variable': {
				for (let e: Umgebung | undefined = u; e; e = e.eltern) if (e.werte.has(k.name)) return e.werte.get(k.name);
				throw new Fehler(`„${k.name}“ hat hier noch keinen Wert.`, k.zeile);
			}
			case 'setze': {
				const wert = yield* this.wert(k.wert, u, f);
				let ziel = u;
				for (let e: Umgebung | undefined = u; e; e = e.eltern) if (e.werte.has(k.name)) ziel = e;
				ziel.werte.set(k.name, wert);
				return wert;
			}
			case 'nicht':
				return !wahr(yield* this.wert(k.a, u, f));
			case 'minus':
				return -this.zahl(yield* this.wert(k.a, u, f), k.zeile);
			case 'wenn':
				return yield* this.reihe(wahr(yield* this.wert(k.bedingung, u, f)) ? k.dann : k.sonst, u, f);
			case 'rechne':
				return yield* this.rechne(k, u, f);
			case 'aufruf':
				return yield* this.aufruf(k, u, f);
		}
	}

	zahl(w: unknown, zeile: number, wo = 'Hier'): number {
		if (typeof w === 'number' && Number.isFinite(w)) return w;
		if (w instanceof Name) {
			const n = notenzahl(w.n);
			if (n !== undefined) return n;
		}
		throw new Fehler(`${wo} gehört eine Zahl hin, nicht „${zeigen(w)}“.`, zeile);
	}

	*rechne(k: Knoten & { art: 'rechne' }, u: Umgebung, f: Faden): Generator<void, unknown> {
		const a = yield* this.wert(k.a, u, f);
		if (k.op === '&&' || k.op === 'and') return wahr(a) ? yield* this.wert(k.b, u, f) : a;
		if (k.op === '||' || k.op === 'or') return wahr(a) ? a : yield* this.wert(k.b, u, f);
		const b = yield* this.wert(k.b, u, f);
		if (k.op === '==') return zeigen(a) === zeigen(b);
		if (k.op === '!=') return zeigen(a) !== zeigen(b);
		if (k.op === '+' && Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
		if (k.op === '+' && typeof a === 'string') return a + zeigen(b);
		if (k.op === '*' && Array.isArray(a)) return Array.from({ length: Math.min(200, this.zahl(b, k.zeile)) }, () => a).flat();
		const x = this.zahl(a, k.zeile);
		const y = this.zahl(b, k.zeile);
		switch (k.op) {
			case '+': return x + y;
			case '-': return x - y;
			case '*': return x * y;
			case '/': {
				if (!y) throw new Fehler('Durch 0 kann man nicht teilen.', k.zeile);
				// Wie in Ruby: 1 / 2 ergibt 0, aber 1.0 / 2 ergibt 0.5
				const genau = [k.a, k.b].some((n) => n.art === 'wert' && n.komma);
				return Number.isInteger(x) && Number.isInteger(y) && !genau ? Math.floor(x / y) : x / y;
			}
			case '%':
				if (!y) throw new Fehler('Durch 0 kann man nicht teilen.', k.zeile);
				return ((x % y) + y) % y;
			case '**': return x ** y;
			case '<': return x < y;
			case '>': return x > y;
			case '<=': return x <= y;
			case '>=': return x >= y;
			case '..': {
				if (y - x > 1000) throw new Fehler('Dieser Bereich ist zu groß.', k.zeile);
				return Array.from({ length: Math.max(0, Math.floor(y - x) + 1) }, (_, i) => x + i);
			}
		}
		throw new Fehler(`„${k.op}“ kenne ich nicht.`, k.zeile);
	}

	ton(w: unknown, zeile: number): number | null {
		if (w === null || (w instanceof Name && /^(r|rest)$/.test(w.n))) return null;
		if (typeof w === 'number') return w;
		const name = w instanceof Name ? w.n : typeof w === 'string' ? w : undefined;
		const n = name && notenzahl(name);
		if (typeof n === 'number') return n;
		if (name && /^h(s|b)?\d?$/i.test(name)) throw new Fehler(`Der Ton H heißt auf Englisch B. Schreibe :${name.replace(/h/i, 'b')}`, zeile);
		if (name && /^(cis|dis|fis|gis|ais|es|as|des|ges)\d?$/i.test(name)) throw new Fehler(`„${name}“ ist der deutsche Name. Auf Englisch zum Beispiel :fs (Fis) oder :eb (Es).`, zeile);
		throw new Fehler(`„${zeigen(w)}“ ist kein Ton. Nimm eine Zahl wie 60 oder einen Namen wie :C4.`, zeile);
	}

	optionen(liste: Record<string, unknown>, f: Faden, zeile: number): Optionen {
		const o: Optionen = {};
		for (const [n, w] of Object.entries(liste)) {
			if (typeof w === 'boolean' || w === null) continue;
			const zahl = this.zahl(w, zeile, `Bei ${n}:`);
			o[n] = ZEITEN.has(n) ? (zahl * 60) / f.bpm : zahl;
		}
		return o;
	}

	klang(f: Faden, zeile: number, text: string, spiele: (t: number) => number) {
		if (++this.zuViel > 300) throw new Fehler('So schnell komme ich nicht mit! Nimm einen größeren sleep-Wert.', zeile);
		const t = Math.max(f.zeit, this.audio.currentTime);
		this.letzterKlang = Math.max(this.letzterKlang, spiele(t));
		this.melde.klang(zeile, t, text);
	}

	spiele(w: unknown, opt: Record<string, unknown>, f: Faden, zeile: number) {
		const o = this.optionen(opt, f, zeile);
		const toene = (Array.isArray(w) ? w : [w]).map((t) => this.ton(t, zeile)).filter((t) => t !== null);
		if (!toene.length) return;
		const hoch = toene.map((t) => t + f.hoeher + 12 * f.oktave);
		const falsch = hoch.find((t) => t < 0 || t > 135);
		if (falsch !== undefined) throw new Fehler(`Den Ton ${zeigen(falsch)} kann man nicht hören. Nimm Zahlen von 0 bis 127.`, zeile);
		const extra = Object.entries(opt).map(([n, v]) => `, ${n}: ${zeigen(v)}`).join('');
		this.klang(f, zeile, `play ${hoch.length > 1 ? zeigen(hoch) : zeigen(hoch[0])}${extra}`, (t) => Math.max(...hoch.map((n) => spieleTon(f.ausgang, f.synth, n, t, o))));
	}

	schlafe(w: unknown, f: Faden, zeile: number) {
		const n = this.zahl(w, zeile, 'Nach sleep');
		if (n < 0) throw new Fehler('sleep kann nicht negativ sein.', zeile);
		f.zeit += (n * 60) / f.bpm;
	}

	synth(w: unknown, zeile: number): string {
		const n = w instanceof Name ? w.n : typeof w === 'string' ? w : '';
		if (SYNTHS.includes(n)) return n;
		if (!n) throw new Fehler('Hier fehlt der Name eines Synths, zum Beispiel :saw', zeile);
		const tipp = aehnlich(n, SYNTHS);
		throw new Fehler(tipp ? `Den Synth :${n} kenne ich nicht. Meintest du :${tipp}?` : `Den Synth :${n} gibt es hier nicht. Hier gehen: ${SYNTHS.map((s) => ':' + s).join(', ')}.`, zeile);
	}

	*aufruf(k: Knoten & { art: 'aufruf' }, u: Umgebung, f: Faden): Generator<void, unknown> {
		const { name, zeile, block } = k;
		const an = k.an ? yield* this.wert(k.an, u, f) : undefined;
		const a: unknown[] = [];
		for (const x of k.args) a.push(yield* this.wert(x, u, f));
		const opt: Record<string, unknown> = {};
		for (const [n, x] of k.optionen) opt[n] = yield* this.wert(x, u, f);
		if (k.an) return yield* this.methode(an, k, a, u, f);

		const brauchtBlock = () => {
			if (!block) throw new Fehler(`Nach ${name} fehlt do … end.`, zeile);
			return block;
		};
		const brauchtWert = (beispiel: string) => {
			if (!a.length) throw new Fehler(`Nach ${name} fehlt etwas, zum Beispiel: ${beispiel}`, zeile);
			return a[0];
		};
		// use_x gilt ab jetzt, with_x nur für den Block
		const stelle = function* (this: Sitzung, was: 'bpm' | 'synth' | 'hoeher' | 'oktave', wert: number | string) {
			const alt = f[was];
			Object.assign(f, { [was]: wert });
			if (!name.startsWith('with_')) return null;
			const ergebnis = yield* this.block(brauchtBlock(), u, f);
			Object.assign(f, { [was]: alt });
			return ergebnis;
		}.bind(this);
		const zufall = (von: number, bis: number) => von + Math.random() * (bis - von);

		switch (name) {
			case 'play':
				brauchtWert('play 60');
				if (a.length > 1) throw new Fehler('Nach play steht nur ein Ton. Mehrere Töne: play [60, 64, 67]. Kommazahlen schreibt man mit Punkt.', zeile);
				this.spiele(a[0], opt, f, zeile);
				return null;
			case 'play_chord':
				this.spiele(brauchtWert('play_chord [60, 64, 67]'), opt, f, zeile);
				return null;
			case 'play_pattern':
			case 'play_pattern_timed': {
				const toene = [brauchtWert(`${name} [60, 64, 67]`)].flat();
				const pausen = a.length > 1 ? [a[1]].flat() : [1];
				for (const [i, t] of toene.entries()) {
					this.spiele(t, opt, f, zeile);
					this.schlafe(pausen[i % pausen.length], f, zeile);
					yield;
				}
				return null;
			}
			case 'sleep':
			case 'wait':
				brauchtWert('sleep 1');
				if (a.length > 1) throw new Fehler(`Schreibe Kommazahlen mit Punkt: sleep ${zeigen(a[0])}.${zeigen(a[1])}`, zeile);
				this.schlafe(a[0], f, zeile);
				yield;
				return null;
			case 'sample': {
				const w = brauchtWert('sample :bd_haus');
				const n = w instanceof Name ? w.n : String(w);
				if (!(n in SAMPLES)) {
					const tipp = aehnlich(n, Object.keys(SAMPLES));
					throw new Fehler(`Das Sample :${n} gibt es hier nicht.${tipp ? ` Meintest du :${tipp}?` : ''}`, zeile);
				}
				const o = this.optionen(opt, f, zeile);
				const extra = Object.entries(opt).map(([m, v]) => `, ${m}: ${zeigen(v)}`).join('');
				this.klang(f, zeile, `sample :${n}${extra}`, (t) => spieleSample(f.ausgang, n, t, o));
				return null;
			}
			case 'live_loop': {
				const n = zeigen(brauchtWert('live_loop :drums do'));
				if (!(a[0] instanceof Name)) throw new Fehler('Gib dem live_loop einen Namen mit Doppelpunkt, zum Beispiel live_loop :drums do', zeile);
				const { bpm, synth, hoeher, oktave, ausgang } = f;
				if (this.loops.get(n)?.lauf === this.lauf) throw new Fehler(`Den live_loop ${n} gibt es schon. Gib diesem einen anderen Namen.`, zeile);
				const schonDa = this.faeden.some((x) => x.loop === n);
				this.loops.set(n, { block: brauchtBlock(), umgebung: u, einstellung: { bpm, synth, hoeher, oktave, ausgang }, lauf: this.lauf });
				this.bpm = bpm;
				this.erzeugt++;
				if (schonDa) return null;
				const sitzung = this;
				this.faden(f, f.zeit, function* (g) {
					let stand = 0;
					for (;;) {
						const l = sitzung.loops.get(n);
						if (!l) return;
						if (stand && l.lauf !== stand) Object.assign(g, l.einstellung);
						stand = l.lauf;
						const vorher = g.zeit;
						yield* sitzung.block(l.block, l.umgebung, g);
						if (g.zeit <= vorher) throw new Fehler(`Im live_loop ${n} fehlt ein sleep.`, zeile);
					}
				}, n);
				return null;
			}
			case 'loop':
				for (;;) {
					const vorher = f.zeit;
					yield* this.block(brauchtBlock(), u, f);
					if (f.zeit <= vorher) throw new Fehler('In dieser Schleife fehlt ein sleep.', zeile);
				}
			case 'in_thread': {
				const b = brauchtBlock();
				const sitzung = this;
				this.faden(f, f.zeit, function* (g) {
					yield* sitzung.block(b, u, g);
				});
				return null;
			}
			case 'use_bpm':
			case 'with_bpm': {
				const n = this.zahl(brauchtWert('use_bpm 120'), zeile, `Nach ${name}`);
				if (n <= 0 || n > 1000) throw new Fehler('Nimm ein Tempo zwischen 1 und 1000.', zeile);
				return yield* stelle('bpm', n);
			}
			case 'use_synth':
			case 'with_synth':
				return yield* stelle('synth', this.synth(brauchtWert('use_synth :saw'), zeile));
			case 'use_transpose':
			case 'with_transpose':
				return yield* stelle('hoeher', this.zahl(brauchtWert('use_transpose 12'), zeile));
			case 'use_octave':
			case 'with_octave':
				return yield* stelle('oktave', this.zahl(brauchtWert('use_octave 1'), zeile));
			case 'with_fx': {
				const w = brauchtWert('with_fx :echo do');
				const n = w instanceof Name ? w.n : String(w);
				if (!EFFEKTE.includes(n)) {
					const tipp = aehnlich(n, EFFEKTE);
					throw new Fehler(tipp ? `Den Effekt :${n} kenne ich nicht. Meintest du :${tipp}?` : `Den Effekt :${n} gibt es hier nicht. Hier gehen: ${EFFEKTE.map((s) => ':' + s).join(', ')}.`, zeile);
				}
				const o = this.optionen(opt, f, zeile);
				const b = brauchtBlock();
				const alt = f.ausgang;
				const fx = effekt(alt, n, o);
				f.ausgang = fx.eingang;
				const vorher = this.letzterKlang;
				const faeden = this.erzeugt;
				this.letzterKlang = 0;
				const ergebnis = yield* this.block(b, u, f);
				f.ausgang = alt;
				const ende = Math.max(this.letzterKlang, f.zeit) + fx.nachklang;
				this.letzterKlang = Math.max(vorher, ende);
				// Aufräumen, sobald der Effekt verklungen ist. Loops im Effekt brauchen ihn weiter.
				if (this.erzeugt > faeden) this.dauerhaft.push(fx);
				else setTimeout(fx.weg, (ende - this.audio.currentTime + 1) * 1000);
				return ergebnis;
			}
			case 'rrand': {
				if (a.length < 2) throw new Fehler('rrand braucht zwei Zahlen: rrand(60, 110)', zeile);
				return zufall(this.zahl(a[0], zeile), this.zahl(a[1], zeile));
			}
			case 'rrand_i': {
				if (a.length < 2) throw new Fehler('rrand_i braucht zwei Zahlen: rrand_i(1, 6)', zeile);
				const [x, y] = [this.zahl(a[0], zeile), this.zahl(a[1], zeile)].sort((p, q) => p - q);
				return Math.floor(zufall(x, y + 1));
			}
			case 'rand':
				return zufall(0, a.length ? this.zahl(a[0], zeile) : 1);
			case 'rand_i':
				return Math.floor(zufall(0, a.length ? this.zahl(a[0], zeile) : 2));
			case 'dice':
				return 1 + Math.floor(zufall(0, a.length ? this.zahl(a[0], zeile) : 6));
			case 'one_in':
				return Math.random() * this.zahl(brauchtWert('one_in(6)'), zeile) < 1;
			case 'choose':
				return yield* this.methode(brauchtWert('choose([60, 64, 67])'), k, [], u, f);
			case 'chord':
			case 'scale': {
				const tabelle = name === 'chord' ? AKKORDE : LEITERN;
				const grund = this.ton(brauchtWert(`${name}(:C4, :major)`), zeile) ?? 60;
				const art = a[1] instanceof Name ? a[1].n : a[1] === undefined ? 'major' : String(a[1]);
				if (!tabelle[art]) throw new Fehler(`${name === 'chord' ? 'Den Akkord' : 'Die Tonleiter'} :${art} gibt es hier nicht. Nimm :major oder :minor.`, zeile);
				const oktaven = Math.min(8, Math.max(1, this.zahl(opt.num_octaves ?? 1, zeile)));
				const toene = Array.from({ length: oktaven }, (_, i) => tabelle[art].map((s) => grund + s + 12 * i)).flat();
				const umkehrung = this.zahl(opt.invert ?? 0, zeile);
				for (let i = 0; i < umkehrung && i < 20; i++) toene.push(toene.shift()! + 12);
				return [...new Set(toene)];
			}
			case 'ring':
				return a;
			case 'knit':
				return a.flatMap((w, i) => (i % 2 ? [] : Array.from({ length: Math.min(200, this.zahl(a[i + 1], zeile)) }, () => w)));
			case 'range': {
				const [x, y] = [this.zahl(a[0] ?? 0, zeile), this.zahl(a[1] ?? 0, zeile)];
				const schritt = Math.abs(this.zahl(opt.step ?? a[2] ?? 1, zeile)) || 1;
				return Array.from({ length: Math.min(1000, Math.ceil(Math.abs(y - x) / schritt)) }, (_, i) => x + i * schritt * Math.sign(y - x));
			}
			case 'spread': {
				const [x, y] = [this.zahl(a[0] ?? 3, zeile), Math.min(128, this.zahl(a[1] ?? 8, zeile))];
				return Array.from({ length: y }, (_, i) => (i * x) % y < x);
			}
			case 'note':
				return this.ton(brauchtWert('note(:C4)'), zeile);
			case 'tick':
			case 'look':
				return this.zaehle(name, a[0], f);
			case 'puts':
			case 'print':
				this.letzterKlang = Math.max(this.letzterKlang, f.zeit);
				this.melde.klang(zeile, f.zeit, a.map(zeigen).join(' '));
				return null;
			case 'define':
				this.funktionen.set(zeigen(brauchtWert('define :melodie do')).replace(':', ''), { block: brauchtBlock(), umgebung: u });
				return null;
			case 'stop':
				throw STOPP;
		}
		const eigene = this.funktionen.get(name);
		if (eigene) return yield* this.block(eigene.block, eigene.umgebung, f, ...a);
		if (notenzahl(name) !== undefined) throw new Fehler(`Vor einen Notennamen gehört ein Doppelpunkt: :${name}`, zeile);
		if (SPAETER.includes(name)) throw new Fehler(`„${name}“ geht nur im echten Sonic Pi, nicht hier auf der Website.`, zeile);
		if (OPTIONEN.has(name)) throw new Fehler(`Nach ${name} gehört ein Doppelpunkt, zum Beispiel ${name}: 1`, zeile);
		const tipp = aehnlich(name, [...BEFEHLE, ...this.funktionen.keys()]);
		throw new Fehler(`Den Befehl „${name}“ kenne ich nicht.${tipp ? ` Meintest du „${tipp}“?` : ''}`, zeile);
	}

	zaehle(art: string, name: unknown, f: Faden): number {
		const n = zeigen(name);
		const neu = (f.zaehler.get(n) ?? (art === 'look' ? 0 : -1)) + (art === 'tick' ? 1 : 0);
		if (art === 'tick') f.zaehler.set(n, neu);
		return neu;
	}

	*methode(an: unknown, k: Knoten & { art: 'aufruf' }, a: unknown[], u: Umgebung, f: Faden): Generator<void, unknown> {
		const { name, zeile, block } = k;
		if (typeof an === 'number') {
			switch (name) {
				case 'times':
					if (!block) throw new Fehler('Nach .times fehlt do … end.', zeile);
					for (let i = 0; i < an; i++) yield* this.block(block, u, f, i);
					return an;
				case 'to_i': case 'floor': return Math.floor(an);
				case 'to_f': return an;
				case 'ceil': return Math.ceil(an);
				case 'round': return Math.round(an);
				case 'abs': return Math.abs(an);
				case 'even?': return an % 2 === 0;
				case 'odd?': return Math.abs(an % 2) === 1;
				case 'zero?': return an === 0;
			}
		}
		if (Array.isArray(an)) {
			const n = typeof a[0] === 'number' ? a[0] : 1;
			const mische = () => {
				const neu = [...an];
				for (let i = neu.length - 1; i > 0; i--) {
					const j = Math.floor(Math.random() * (i + 1));
					[neu[i], neu[j]] = [neu[j], neu[i]];
				}
				return neu;
			};
			const stelle = (i: number) => an[((Math.floor(i) % an.length) + an.length) % an.length] ?? null;
			switch (name) {
				case 'choose': case 'sample': return stelle(Math.random() * an.length);
				case 'pick': return Array.from({ length: Math.min(200, n) }, () => stelle(Math.random() * an.length));
				case '[]': return stelle(this.zahl(a[0], zeile));
				case 'tick': case 'look': return stelle(this.zaehle(name, a[0], f));
				case 'shuffle': return mische();
				case 'reverse': return [...an].reverse();
				case 'mirror': return [...an, ...[...an].reverse()];
				case 'repeat': return [...an, ...an];
				case 'stretch': return an.flatMap((w) => Array.from({ length: Math.min(200, n) }, () => w));
				case 'ring': case 'to_a': return an;
				case 'size': case 'length': case 'count': return an.length;
				case 'first': return stelle(0);
				case 'last': return stelle(-1);
				case 'take': return an.slice(0, n);
				case 'drop': return an.slice(n);
				case 'sort': return [...an].sort((x, y) => this.zahl(x, zeile) - this.zahl(y, zeile));
				case 'min': return Math.min(...an.map((w) => this.zahl(w, zeile)));
				case 'max': return Math.max(...an.map((w) => this.zahl(w, zeile)));
				case 'each': case 'map': case 'each_with_index': {
					if (!block) throw new Fehler(`Nach .${name} fehlt do … end.`, zeile);
					const neu: unknown[] = [];
					for (const [i, w] of an.entries()) neu.push(yield* this.block(block, u, f, w, i));
					return name === 'map' ? neu : an;
				}
			}
		}
		const tipp = aehnlich(name, typeof an === 'number' ? ['times'] : ['choose', 'tick', 'shuffle', 'reverse', 'each', 'ring']);
		if (name === 'times' || name === 'choose') throw new Fehler(`.${name} passt nicht zu „${zeigen(an)}“.`, zeile);
		throw new Fehler(`Den Befehl .${name} kenne ich nicht.${tipp ? ` Meintest du .${tipp}?` : ''}`, zeile);
	}
}

let sitzung: Sitzung | undefined;
let anlauf = 0;

/** Startet Code oder übernimmt ihn in die laufende Musik. Bei einem Schreibfehler spielt die Musik weiter. */
export async function starte(code: string, melde: Rueckruf): Promise<AnalyserNode | undefined> {
	const programm = lesen(code);
	const dieser = ++anlauf;
	if (sitzung && (sitzung.melde !== melde || sitzung.nummer !== wiedergabeNummer())) sitzung.beenden();
	// Muss direkt beim Antippen geschehen, sonst bleibt das iPad stumm
	const s = (sitzung ??= new Sitzung(melde));
	void s.audio.resume();
	s.laedt = true;
	try {
		await ladeSamples(s.audio, [...new Set(code.match(/\b[a-z]+_\w+/g) ?? [])]);
	} catch {
		if (sitzung === s && !s.faeden.length) s.beenden();
		throw new Error('Die Samples konnten nicht geladen werden. Hast du Internet?');
	} finally {
		s.laedt = dieser !== anlauf && s.laedt;
	}
	if (dieser !== anlauf || sitzung !== s) return undefined;
	s.starte(programm);
	return s.wellen;
}

export function stoppe() {
	anlauf++;
	if (!sitzung) return;
	neueWiedergabe();
	sitzung.beenden();
}
