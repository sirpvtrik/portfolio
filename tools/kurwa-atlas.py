# A Kurwa betűtípusból betűkészlet-kép (raszter) + méretek / alávágás / betűkötések JS-modulként.
# A TTF nem kerül az oldalra; a képből telepíthető betűtípus nem állítható vissza.
import sys, json, random
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
src, out_img, out_js = sys.argv[1], sys.argv[2], sys.argv[3]
S = 160                                   # em-méret a képen (px)
f = TTFont(src)
upm = f['head'].unitsPerEm
cmap = f.getBestCmap()
hmtx = f['hmtx']
sc = S / upm
chars = [chr(c) for c in sorted(cmap) if c >= 0x20 and not (0xE000 <= c <= 0xF8FF) and chr(c) not in '­']
ligs = {'fi': 'fi', 'ft': 'uniF009', 'tt': 'uniF00A'}
g2key = {cmap[ord(c)]: c for c in chars}
for k, g in ligs.items(): g2key[g] = k
# alávágás (GPOS PairPos, 1. és 2. formátum)
kern = {}
gp = f['GPOS'].table
for lk in gp.LookupList.Lookup:
    for st in lk.SubTable:
        if lk.LookupType == 9: st = st.ExtSubTable
        if getattr(st, 'Format', None) == 1 and hasattr(st, 'PairSet'):
            cov = st.Coverage.glyphs
            for i, ps in enumerate(st.PairSet):
                a = cov[i]
                for pr in ps.PairValueRecord:
                    v = getattr(pr.Value1, 'XAdvance', 0) if pr.Value1 else 0
                    if v and a in g2key and pr.SecondGlyph in g2key:
                        kern.setdefault(g2key[a] + '\u0001' + g2key[pr.SecondGlyph], v)
        elif getattr(st, 'Format', None) == 2:
            cov = st.Coverage.glyphs
            cd1 = st.ClassDef1.classDefs if st.ClassDef1 else {}
            cd2 = st.ClassDef2.classDefs if st.ClassDef2 else {}
            for a in cov:
                if a not in g2key: continue
                c1 = cd1.get(a, 0)
                row = st.Class1Record[c1]
                for b in g2key:
                    c2 = cd2.get(b, 0)
                    rec = row.Class2Record[c2]
                    v = getattr(rec.Value1, 'XAdvance', 0) if rec.Value1 else 0
                    if v: kern.setdefault(g2key[a] + '\u0001' + g2key[b], v)
basic = ImageFont.truetype(src, S, layout_engine=ImageFont.Layout.BASIC)
raqm = ImageFont.truetype(src, S, layout_engine=ImageFont.Layout.RAQM)
items = []
for key in chars + list(ligs):
    fnt, feats = (raqm, ['liga']) if key in ligs else (basic, None)
    gname = ligs[key] if key in ligs else cmap[ord(key)]
    adv = hmtx[gname][0] * sc
    bb = fnt.getbbox(key, anchor='ls', features=feats) if feats else fnt.getbbox(key, anchor='ls')
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    items.append({'k': key, 'adv': adv, 'bb': bb, 'w': max(0, w), 'h': max(0, h), 'fnt': fnt, 'feats': feats})
random.seed(7); random.shuffle(items)                  # a kép nem betűminta-sorrendben
P, W = 4, 2048
x = y = rowh = 0
for it in items:
    if it['w'] <= 0 or it['h'] <= 0: it['pos'] = None; continue
    bw, bh = it['w'] + 2 * P, it['h'] + 2 * P
    if x + bw > W: x = 0; y += rowh; rowh = 0
    it['pos'] = (x, y); x += bw; rowh = max(rowh, bh)
H = y + rowh
img = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(img)
for it in items:
    if not it['pos']: continue
    px, py = it['pos']
    ox, oy = it['bb'][0], it['bb'][1]
    kw = {'features': it['feats']} if it['feats'] else {}
    d.text((px + P - ox, py + P - oy), it['k'], font=it['fnt'], fill=255, anchor='ls', **kw)
rgba = Image.merge('RGBA', (Image.new('L', (W, H), 255),) * 3 + (img,))
rgba.save(out_img, 'WEBP', lossless=True, quality=100, method=6)
glyphs = {}
for it in items:
    if it['pos']:
        px, py = it['pos']
        glyphs[it['k']] = [px, py, it['w'] + 2 * P, it['h'] + 2 * P, it['bb'][0] - P, it['bb'][1] - P, round(it['adv'], 2)]
    else:
        glyphs[it['k']] = [0, 0, 0, 0, 0, 0, round(it['adv'], 2)]
kernpx = {k: round(v * sc, 2) for k, v in kern.items()}
hh = f['hhea']
meta = {'em': S, 'asc': round(hh.ascent * sc, 2), 'desc': round(-hh.descent * sc, 2), 'cap': round(f['OS/2'].sCapHeight * sc, 2),
        'glyphs': glyphs, 'kern': kernpx, 'lig': list(ligs)}
with open(out_js, 'w') as fh:
    fh.write('// A Kurwa betűtípus a kipróbáló mezőhöz: betűkészlet-kép (assets/projects/kurwa/type.webp) méretei, alávágás és\n')
    fh.write('// betűkötések (fi, ft, tt). A betűfájl (TTF) nem kerül az oldalra (Patrik: „úgy tedd be, hogy ne lehessen lelopni”);\n')
    fh.write('// a képből telepíthető betűtípus nem állítható vissza. Glyph: [x, y, w, h, ox, oy, adv] (px, em = ' + str(S) + ').\n')
    fh.write('// (Előállítva Patrik kurwa-regular.ttf-jéből, Python + fontTools + Pillow; a kulcsban \\u0001 választja el a párt.)\n')
    fh.write('export const KURWA_TYPE = ' + json.dumps(meta, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('atlas', W, H, 'glyphs', len(glyphs), 'kern pairs', len(kernpx))
