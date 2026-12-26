"""Regenerate the offline handwriting with python scripts/subset-long-cang.py LongCang-Regular.ttf (fonttools[woff])."""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
manifest = (root / 'src/data/starryNightManifest.ts').read_text(encoding='utf8')
story = manifest[manifest.index('monologue:'):manifest.index('palette:')]
lines = re.findall(r"(?:text|title|whisper|stamp|recollection):\s*'([^']+)'", story)
# Film-credit, plaque and hero quote share the handwriting stack.
lines += re.findall(r"(?:title|englishTitle|heroQuote|heroQuoteAuthor|plaqueText):\s*'([^']+)'", manifest)
monet = (root / 'src/data/monet.ts').read_text(encoding='utf8')
lines += re.findall(r"(?:title|englishTitle|heroQuote|heroQuoteAuthor|plaqueText):\s*'([^']+)'", monet[:monet.index('monologue:')])
lines += re.findall(r"(?:text|title|whisper|stamp|recollection):\s*'([^']+)'", monet[monet.index('monologue:'):])
lines += re.findall(r"'([^']+)'", monet[monet.index('export const gardenTitles'):])
# Handwritten headings in the UI shell: memory titles, the film-credit title
# and the warm-up text passed to document.fonts.load('... "Long Cang"').
ui = (root / 'src/ui/GameUI.ts').read_text(encoding='utf8')
memory_titles = ui[ui.index('const memories ='):ui.index('};', ui.index('const memories ='))]
lines += re.findall(r"'([^']+)'", memory_titles)
lines += re.findall(r"document\.fonts\.load\([^,]+,\s*'([^']+)'\)", ui)
page = (root / 'index.html').read_text(encoding='utf8')
lines += re.findall(r'class="prelude-title"[^>]*><span>([^<]+)</span>', page)
# Gallery headings that render through the handwriting stack.
lines += ['星夜回廊', '星月夜未寄出的信笺', '星月夜', '睡莲与日本桥']
if not lines:
    raise ValueError('No handwriting found in manifest')
required = set(''.join(lines)+'掬荷露粉莲晨露光门入画处')
charset = required | set('0123456789，。！？、；：“”‘’（）《》【】……—·　')

font = TTFont(sys.argv[1])
# Long Cang supplies a small handwritten bullet but no middle dot for the signature.
for table in font['cmap'].tables:
    if table.isUnicode() and 0x2022 in table.cmap:
        table.cmap.setdefault(0x00B7, table.cmap[0x2022])
options = subset.Options()
options.hinting = False
options.name_IDs += [13, 14]
subsetter = subset.Subsetter(options)
subsetter.populate(text=''.join(sorted(charset)))
subsetter.subset(font)
font.flavor = 'woff2'
out = root / 'public/fonts/LongCang-Regular.woff2'
font.save(out)
coverage = TTFont(out).getBestCmap()
missing = required - set(map(chr, coverage))
if missing:
    raise ValueError(f'Missing handwriting glyphs: {sorted(missing)}')
print(f'{len(coverage)} code points, {out.stat().st_size} bytes')
