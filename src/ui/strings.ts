import type { Lang } from '../contracts';

const en = {
  tagline: 'Turn the mirrors, split the light, wake the crystals.',
  journey: 'Journey', journeyNew: 'Start the journey', journeyAt: 'Level {n} of {total}', journeyDone: 'All {total} levels solved',
  daily: "Today's halls", dailyNote: 'Three puzzles, the same for everyone', dailyGoOn: 'You are in hall {n} of 3', dailyDone: 'Done today: {score} points',
  watch: 'Night watch', watchNote: 'Endless halls against the lamp oil', watchBest: 'Best: {score}',
  how: 'How to play', sound: 'Sound', motion: 'Calm motion', on: 'on', off: 'off', back: 'Back', close: 'Close', menu: 'Menu',
  chapter1: 'Dawn', chapter2: 'Two Paths', chapter3: 'Spectrum', chapter4: 'Meeting', chapter5: 'Sleepers', chapter6: 'Chains',
  level: 'Level {n}', stars: '{n} of 3 stars', locked: 'locked', unsolved: 'not solved yet',
  hall: 'Hall {n}/3', hallN: 'Hall {n}', moves: 'Moves', of: 'best {n}', score: 'Score', oil: 'Lamp oil',
  hint: 'Hint', reset: 'Start over', skip: 'Skip (−15 s)', pause: 'Pause', paused: 'Paused', resume: 'Continue', quit: 'To the menu',
  dailyHidden: 'The hall is hidden and the clock stands still.',
  solved: 'The hall is lit', perfect: 'Flawless', solvedIn: '{n} moves', bestIs: 'Possible in {n}', hinted: 'Solved with a hint: two stars at most.',
  next: 'Next hall', again: 'Again', levels: 'Levels', finale: 'You lit every hall of the temple. Thank you for playing.',
  watchOver: 'The lamp went out', dailyOver: "Today's halls are lit", points: 'points', record: 'New best!',
  hallsLit: 'Halls lit', flawless: 'Flawless', time: 'Time', submit: 'Save score', practice: 'Play again for practice',
  practiceNote: 'Only your first attempt of the day counts. New halls at 00:00 UTC.', practiceRun: 'Practice: this one does not count.',
  gained: '+{n}', oilBack: '+{n} s oil',
  tipMirror: 'Tap a mirror to turn it. Lead the light into the crystal.',
  tipDrag: 'You can also hold a mirror and turn it like a dial.',
  tipSplitter: 'A half mirror reflects the light and lets it through as well.',
  tipFilter: 'Coloured glass only lets its own colour pass.',
  tipColor: 'The marks around a crystal show the colours it wants: red on top, green right, blue left.',
  tipPrism: 'A prism splits white light: red bends left, green goes straight, blue bends right.',
  tipMix: 'This crystal wants more than one colour. Let the beams meet in it.',
  tipSleeper: 'The closed eyes are asleep. No light may touch them.',
  tipLamp: 'This lamp stands on a turntable: it can be turned too.',
  tipLink: 'Mirrors with the same coloured studs turn together.',
  helpMoves: 'Turning the same piece several times in a row is one move. Fewest moves earn three stars.',
  helpDaily: "Today's halls: speed and few moves bring points. Your first attempt counts.",
  helpWatch: 'Night watch: every hall you light refills some oil. When the lamp goes out, the watch is over.',
  helpKeys: 'Keyboard: arrows or N choose, Space and Q turn, H hint, R start over, Esc pause, M sound.',
  helpMouse: 'Mouse: left click or wheel turns right, right click turns left.',
  board: 'Puzzle board. Arrow keys choose a piece, Space turns it.',
  sayPiece: '{kind}, column {x}, row {y}, position {turn} of 8', kindMirror: 'Mirror', kindSplitter: 'Half mirror', kindLamp: 'Lamp',
  sayAwake: '{n} of {total} crystals awake',
  unsupportedTitle: 'WebGL2 is not available', unsupported: 'HUZME needs WebGL2 to draw its light. Please try a current browser or switch on hardware acceleration.',
  crashedTitle: 'Something went wrong', crashed: 'The game stopped unexpectedly. Your progress is saved.', reload: 'Reload',
};
export type StringKey = keyof typeof en;

const tr: Record<StringKey, string> = {
  tagline: 'Aynaları çevir, ışığı böl, kristalleri uyandır.',
  journey: 'Yolculuk', journeyNew: 'Yolculuğa başla', journeyAt: 'Bölüm {n} / {total}', journeyDone: '{total} bölümün hepsi çözüldü',
  daily: 'Günün odaları', dailyNote: 'Üç bulmaca, herkese aynı', dailyGoOn: '{n}. odadasın (3 oda)', dailyDone: 'Bugün tamam: {score} puan',
  watch: 'Gece nöbeti', watchNote: 'Kandilin yağı bitene kadar sonsuz oda', watchBest: 'En iyi: {score}',
  how: 'Nasıl oynanır?', sound: 'Ses', motion: 'Sakin hareket', on: 'açık', off: 'kapalı', back: 'Geri', close: 'Kapat', menu: 'Menü',
  chapter1: 'Şafak', chapter2: 'İki Yol', chapter3: 'Tayf', chapter4: 'Buluşma', chapter5: 'Uyuyanlar', chapter6: 'Zincirler',
  level: 'Bölüm {n}', stars: '3 yıldızdan {n}', locked: 'kilitli', unsolved: 'henüz çözülmedi',
  hall: 'Oda {n}/3', hallN: 'Oda {n}', moves: 'Hamle', of: 'en az {n}', score: 'Puan', oil: 'Kandil yağı',
  hint: 'İpucu', reset: 'Baştan', skip: 'Geç (−15 sn)', pause: 'Duraklat', paused: 'Duraklatıldı', resume: 'Devam et', quit: 'Menüye dön',
  dailyHidden: 'Oda gizli, süre durdu.',
  solved: 'Oda aydınlandı', perfect: 'Kusursuz', solvedIn: '{n} hamle', bestIs: '{n} hamlede mümkün', hinted: 'İpucuyla çözüldü: en fazla iki yıldız.',
  next: 'Sonraki oda', again: 'Tekrar', levels: 'Bölümler', finale: 'Tapınağın bütün odalarını aydınlattın. Oynadığın için teşekkürler.',
  watchOver: 'Kandil söndü', dailyOver: 'Günün odaları aydınlandı', points: 'puan', record: 'Yeni rekor!',
  hallsLit: 'Aydınlanan oda', flawless: 'Kusursuz', time: 'Süre', submit: 'Skoru kaydet', practice: 'Alıştırma için tekrar oyna',
  practiceNote: 'Yalnızca günün ilk denemesi sayılır. Yeni odalar 03.00’te (TSİ).', practiceRun: 'Alıştırma: bu tur sayılmaz.',
  gained: '+{n}', oilBack: '+{n} sn yağ',
  tipMirror: 'Aynaya dokununca döner. Işığı kristale ulaştır.',
  tipDrag: 'Aynayı basılı tutup bir düğme gibi de çevirebilirsin.',
  tipSplitter: 'Yarım ayna ışığı hem yansıtır hem geçirir.',
  tipFilter: 'Renkli cam yalnızca kendi rengini geçirir.',
  tipColor: 'Kristalin çevresindeki işaretler istediği renkleri gösterir: üstte kırmızı, sağda yeşil, solda mavi.',
  tipPrism: 'Prizma beyaz ışığı böler: kırmızı sola, mavi sağa kırılır, yeşil düz gider.',
  tipMix: 'Bu kristal birden fazla renk istiyor. Işınları onda buluştur.',
  tipSleeper: 'Kapalı gözler uyuyor. Onlara hiç ışık değmemeli.',
  tipLamp: 'Bu kandil döner bir tablada: onu da çevirebilirsin.',
  tipLink: 'Aynı renkte taşları olan aynalar birlikte döner.',
  helpMoves: 'Aynı parçayı art arda çevirmek tek hamle sayılır. En az hamle üç yıldız getirir.',
  helpDaily: 'Günün odaları: hız ve az hamle puan getirir. İlk denemen sayılır.',
  helpWatch: 'Gece nöbeti: aydınlattığın her oda kandile yağ ekler. Kandil sönünce nöbet biter.',
  helpKeys: 'Klavye: oklar veya N seçer, Boşluk ve Q çevirir, H ipucu, R baştan, Esc duraklat, M ses.',
  helpMouse: 'Fare: sol tık veya tekerlek sağa, sağ tık sola çevirir.',
  board: 'Bulmaca tahtası. Ok tuşları parça seçer, Boşluk çevirir.',
  sayPiece: '{kind}, {x}. sütun, {y}. satır, 8 konumdan {turn}.', kindMirror: 'Ayna', kindSplitter: 'Yarım ayna', kindLamp: 'Kandil',
  sayAwake: '{total} kristalden {n} tanesi uyanık',
  unsupportedTitle: 'WebGL2 kullanılamıyor', unsupported: 'HUZME ışığını çizmek için WebGL2 ister. Güncel bir tarayıcı deneyebilir veya donanım hızlandırmayı açabilirsin.',
  crashedTitle: 'Bir şeyler ters gitti', crashed: 'Oyun beklenmedik şekilde durdu. İlerlemen kayıtlı.', reload: 'Yeniden yükle',
};

const dictionaries: Record<Lang, Record<StringKey, string>> = { en, tr };
const formats: Record<Lang, Intl.NumberFormat> = { en: new Intl.NumberFormat('en-US'), tr: new Intl.NumberFormat('tr-TR') };

export function text(lang: Lang, key: StringKey, vars: Record<string, string | number> = {}): string {
  return dictionaries[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    return typeof v === 'number' ? formats[lang].format(v) : v ?? `{${k}}`;
  });
}

export function clock(ticks: number): string {
  const s = Math.floor(ticks / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
