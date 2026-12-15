"""Generates the demo medicine-pack photos in server/samples/ (synthetic, invented brands).
Usage: python3 tools/make_samples.py   (needs Pillow + opencv-python + numpy)"""
import os, sys, random, json
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', 'server', 'samples')
os.makedirs(OUT, exist_ok=True)
B = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
R = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
f = lambda p, s: ImageFont.truetype(p, s)

PACKS = [
 dict(id='pyrexol500', brand='Pyrexol 500', generic='Paracetamol Tablets IP 500 mg', contains='Each uncoated tablet contains: Paracetamol IP 500 mg', count='10 Tablets', color=(231, 92, 52),
      maker='Medivista Healthcare', city='Bengaluru, Karnataka', lic='KA/DEMO/2045', batch='PX-2609', mfg='09/2026', exp='08/2028', mrp='32.00', tag='Fever and pain relief'),
 dict(id='jancare-metformin500', brand='JanCare Metformin 500', generic='Metformin Hydrochloride Tablets IP 500 mg', contains='Each film coated tablet contains: Metformin Hydrochloride IP 500 mg', count='10 Tablets', color=(34, 150, 94),
      maker='JanCare Generics', city='Ahmedabad, Gujarat', lic='GJ/DEMO/3307', batch='JM-2611', mfg='11/2026', exp='10/2028', mrp='9.00', tag='Schedule H drug. To be sold by retail on the prescription of a Registered Medical Practitioner only'),
 dict(id='statora10', brand='Statora 10', generic='Atorvastatin Calcium Tablets IP 10 mg', contains='Each film coated tablet contains: Atorvastatin Calcium IP equivalent to Atorvastatin 10 mg', count='10 Tablets', color=(98, 84, 214),
      maker='Medivista Healthcare', city='Bengaluru, Karnataka', lic='KA/DEMO/2045', batch='ST-2603', mfg='03/2026', exp='02/2028', mrp='112.00', tag='Schedule H drug. Warning: To be sold by retail on the prescription of a Registered Medical Practitioner only'),
 dict(id='zentrix650', brand='Zentrix 650', generic='Paracetamol Tablets IP 650 mg', contains='Each uncoated tablet contains: Paracetamol IP 650 mg', count='15 Tablets', color=(0, 150, 170),
      maker='Orchid Wellness Pvt. Ltd.', city='Pune, Maharashtra', lic='MH/DEMO/6120', batch='ZX-2607', mfg='07/2026', exp='06/2028', mrp='35.00', tag='Fever and pain relief'),
 dict(id='cetrova10', brand='Cetrova 10', generic='Cetirizine Hydrochloride Tablets IP 10 mg', contains='Each film coated tablet contains: Cetirizine Hydrochloride IP 10 mg', count='10 Tablets', color=(38, 118, 214),
      maker='Brandwell Pharma Ltd', city='Mumbai, Maharashtra', lic='MH/DEMO/1021', batch='CT-2410', mfg='04/2024', exp='03/2025', mrp='28.00', tag='Antiallergic'),
 dict(id='amlorae5', brand='Amlorae 5', generic='Amlodipine Besylate Tablets IP 5 mg', contains='Each uncoated tablet contains: Amlodipine Besylate IP equivalent to Amlodipine 5 mg', count='15 Tablets', color=(214, 70, 140),
      maker='Brandwell Pharma Ltd', city='Mumbai, Maharashtra', lic='MH/DEMO/1021', batch='AM-2608', mfg='08/2026', exp='07/2028', mrp='54.00', tag='Schedule H drug. To be sold by retail on the prescription of a Registered Medical Practitioner only'),
]

def wrap(d, text, font, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=font) <= width: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines

def flat(p):
    W, H = 1500, 900
    im = Image.new('RGB', (W, H), (250, 250, 247)); d = ImageDraw.Draw(im)
    c = p['color']
    d.rectangle([0, 0, W, 250], fill=c)
    d.text((60, 40), p['brand'], font=f(B, 112), fill=(255, 255, 255))
    d.text((64, 175), p['generic'], font=f(B, 40), fill=(255, 255, 255))
    d.rounded_rectangle([W-330, 40, W-50, 130], 18, outline=(255, 255, 255), width=5)
    d.text((W-300, 58), p['count'], font=f(B, 44), fill=(255, 255, 255))
    y = 290
    for line in wrap(d, p['contains'], f(R, 40), W-120):
        d.text((60, y), line, font=f(R, 40), fill=(30, 30, 30)); y += 54
    y += 14
    for line in wrap(d, p['tag'], f(B, 32), W-120)[:2]:
        d.text((60, y), line, font=f(B, 32), fill=c); y += 44
    y += 14
    rows = [f"Mfd. by: {p['maker']}, {p['city']}", f"Mfg. Lic. No.: {p['lic']}",
            f"B. No.: {p['batch']}        Mfg. Date: {p['mfg']}        Exp. Date: {p['exp']}",
            f"M.R.P. Rs. {p['mrp']} per strip of {p['count'].split()[0]} tablets (incl. of all taxes)",
            'Store below 30 C. Protect from light and moisture. Keep out of reach of children.']
    for r in rows:
        d.text((60, y), r, font=f(B if r.startswith(('B. No', 'M.R.P')) else R, 36), fill=(25, 25, 25)); y += 62
    d.rectangle([0, H-34, W, H], fill=c)
    return im

def photo(im, seed):
    rnd = random.Random(seed); np.random.seed(seed)
    a = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)
    h, w = a.shape[:2]
    bg = np.full((h + 260, w + 300, 3), (120, 140, 160), np.uint8)       # desk
    noise = np.random.randint(-14, 14, bg.shape[:2] + (1,)).astype(np.int16)
    bg = np.clip(bg.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    off = (150, 130)
    bg[off[1]:off[1]+h, off[0]:off[0]+w] = a
    ang = rnd.uniform(-3.5, 3.5)
    M = cv2.getRotationMatrix2D((bg.shape[1]/2, bg.shape[0]/2), ang, 1.0)
    bg = cv2.warpAffine(bg, M, (bg.shape[1], bg.shape[0]), borderValue=(110, 130, 150))
    s = 0.03
    src = np.float32([[0, 0], [bg.shape[1], 0], [bg.shape[1], bg.shape[0]], [0, bg.shape[0]]])
    dst = src + np.float32([[rnd.uniform(0, w*s), rnd.uniform(0, h*s)], [-rnd.uniform(0, w*s), rnd.uniform(0, h*s)], [-rnd.uniform(0, w*s), -rnd.uniform(0, h*s)], [rnd.uniform(0, w*s), -rnd.uniform(0, h*s)]])
    bg = cv2.warpPerspective(bg, cv2.getPerspectiveTransform(src, dst), (bg.shape[1], bg.shape[0]), borderValue=(110, 130, 150))
    bg = cv2.GaussianBlur(bg, (0, 0), 0.9)
    yy, xx = np.mgrid[0:bg.shape[0], 0:bg.shape[1]]
    light = 0.82 + 0.28 * (xx / bg.shape[1]) - 0.1 * (yy / bg.shape[0])           # uneven lighting
    bg = np.clip(bg * light[..., None], 0, 255).astype(np.uint8)
    bg = np.clip(bg.astype(np.int16) + np.random.normal(0, 5, bg.shape).astype(np.int16), 0, 255).astype(np.uint8)
    bg = cv2.resize(bg, (1400, int(1400 * bg.shape[0] / bg.shape[1])), interpolation=cv2.INTER_AREA)
    return bg

if __name__ == '__main__':
    for i, p in enumerate(PACKS):
        im = flat(p)
        if '--flat' in sys.argv: im.save(f"/tmp/{p['id']}_flat.png")
        cv2.imwrite(os.path.join(OUT, p['id'] + '.jpg'), photo(im, 11 + i), [cv2.IMWRITE_JPEG_QUALITY, 82])
    json.dump([{k: p[k] for k in ('id', 'brand', 'generic')} for p in PACKS], open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
    print('wrote', len(PACKS), 'sample packs to', os.path.abspath(OUT))
