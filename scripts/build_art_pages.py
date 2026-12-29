"""Generate indexable artwork pages and a sitemap from the gallery's source data."""
import html, json, pathlib, re, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parents[1]
DOMAIN = 'https://paintingwhisper.art/'
def read_array(name, variable):
    match = re.search(r'window\.' + variable + r'\s*=\s*(\[.*\])\s*;', (ROOT / name).read_text(), re.S)
    if not match: raise ValueError(f'Cannot parse {name}')
    return json.loads(match[1])
def esc(value): return html.escape(str(value), quote=True)
def icon(name):
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="icons.svg?v=cinema-20261228-1#'+name+'"></use></svg>'
def main():
    artworks = read_array('data.js', 'ARTWORKS'); quotes = read_array('quotes.js', 'ARTIST_QUOTES')
    template = (ROOT / 'templates/art-shell.html').read_text()
    prefix = template.split('<main id="main">')[0].replace('<head>', '<head>\n<base href="../../">').replace('nav-link is-active','nav-link')
    suffix = template[template.index('<section class="tg-band"'):]
    for script in ('data.js','quotes.js','script.js','config.js','catalog.js'):
        suffix = re.sub(r'<script (?:defer )?src="'+re.escape(script)+r'[^\"]*"></script>\s*', '', suffix)
    urls = [DOMAIN, DOMAIN+'archive.html', DOMAIN+'about.html']
    for i, a in enumerate(artworks):
        key = a['key']
        if not re.fullmatch(r'[a-z0-9_]+', key): raise ValueError('Unsafe artwork key')
        url = DOMAIN+'art/'+key+'/'
        image = a.get('image_file', 'web_images/'+key+'.webp')
        responsive = a.get('responsive_sources', [])
        image_attrs = (' srcset="'+esc(', '.join(v['src']+' '+str(v['width'])+'w' for v in responsive))+'" sizes="(max-width: 760px) calc(100vw - 48px), (max-width: 1100px) 48vw, 600px" width="'+str(a['image_width'])+'" height="'+str(a['image_height'])+'"') if responsive else ''
        if not (ROOT / image).is_file(): raise FileNotFoundError(image)
        title = a['fa']+' — '+a['artist_fa']+' | Painting Whisper'
        head = re.sub(r'<title>.*?</title>', '<title>'+esc(title)+'</title>', prefix)
        head = re.sub(r'<meta name="description"[^>]*>', '<meta name="description" content="'+esc(a['desc_fa'])+'">', head)
        meta = f'<link rel="canonical" href="{url}">\n<meta property="og:type" content="article">\n<meta property="og:url" content="{url}">\n<meta property="og:title" content="{esc(title)}">\n<meta property="og:description" content="{esc(a["desc_fa"])}">\n<meta property="og:image" content="{DOMAIN+image}">\n<meta name="twitter:card" content="summary_large_image">\n'
        schema = {'@context':'https://schema.org','@type':'VisualArtwork','name':a['fa'],'alternateName':a['en'],'creator':{'@type':'Person','name':a['artist_en']},'image':DOMAIN+image,'url':url,'artMedium':a['medium_fa'],'description':a['desc_fa']}
        if a.get('source_url'):schema['citation']=a['source_url']
        head = head.replace('</head>',meta+'<script type="application/ld+json">'+json.dumps(schema,ensure_ascii=False).replace('<','\\u003c')+'</script>\n</head>')
        nationality = a.get('nationality_fa', '')
        nationality_tag = ('<a class="nationality-tag" href="archive.html?v=cinema-20261228-1&amp;nationality='+urllib.parse.quote(nationality)+'" aria-label="فیلتر آرشیو بر اساس ملیت: '+esc(nationality)+'">'+esc(nationality)+'</a>') if nationality else ''
        facts = ''.join('<div class="fact"><dt>'+label+'</dt><dd'+(' class="artist-identity"' if label == 'هنرمند' else '')+'>'+esc(value)+'</dd></div>' for label,value in [('هنرمند',a.get('artist_name_fa',a['artist_fa'])),('سال',a['year_fa']),('تکنیک',a['medium_fa']),('ابعاد',a['dims_fa']),('مجموعهٔ نگهدارنده',a['location_fa'])] if value)
        matching = [q for q in quotes if q.get('artist_en') == a['artist_en']]
        q = (matching or quotes)[i % len(matching or quotes)]
        source = f' · <a href="{esc(a["source_url"])}" target="_blank" rel="noopener noreferrer">منبع: {esc(a.get("source_name", "معرفی تابلو"))}</a>' if a.get('source_url') else ''
        style_tags = ''.join('<a class="chip" href="archive.html?v=cinema-20261228-1&amp;style='+urllib.parse.quote(style)+'" aria-label="فیلتر آرشیو بر اساس سبک: '+esc(style)+'">'+esc(style)+'</a>' for style in a['styles_fa'])
        style_sources = '<details class="style-sources"><summary>منابع سبک</summary><ul>'+''.join('<li><a href="'+esc(source['url'])+'" target="_blank" rel="noopener noreferrer">'+esc(source['title'])+'</a></li>' for source in a.get('style_sources',[]))+'</ul></details>'
        palette = ''.join('<span class="swatch" style="background:'+esc(color)+'" title="'+esc(color)+'"></span>' for color in a['palette'] if re.fullmatch(r'#[0-9a-fA-F]{6}',color))
        main = f'''<main id="main"><section class="feature art-detail"><div class="wrap feature-grid">
<div class="art-frame"><div class="mat"><img src="{esc(image)}"{image_attrs} alt="{esc(a['fa']+'، '+a['artist_fa'])}" decoding="async" fetchpriority="high"></div></div>
<article class="info-card"><h1 class="art-detail-title">{esc(a['fa'])}</h1><p class="title-en" lang="en" dir="ltr">{esc(a['en'])}</p>
<dl class="facts">{facts}</dl><div class="styles-row" aria-label="ملیت و سبک نقاشی">{nationality_tag}{style_tags}</div><p class="desc">{esc(a['desc_fa'])}</p><p class="credit-note">یادداشت تحریریه{source}</p>
<div class="whisper"><span class="whisper-label">زمزمه‌ای از هنرمندان</span><p>«{esc(q['q'])}»</p><p class="quote-credit">— {esc(q['by'])} · ترجمهٔ فارسی · <a href="{esc(q['url'])}" title="{esc(q['source'])}" target="_blank" rel="noopener noreferrer">منبع نقل‌قول</a></p></div>
<div class="palette-row" aria-label="رنگ‌های تابلو"><span>رنگ‌های تابلو</span><div class="swatches">{palette}</div></div><div class="art-actions"><button type="button" class="utility-btn" data-share-key="{key}" data-share-title="{esc(a['fa'])}">{icon("share-2")}اشتراک‌گذاری</button><a class="utility-btn" href="archive.html?v=cinema-20261228-1">{icon("arrow-left")}بازگشت به آرشیو</a></div>{style_sources}</article>
</div></section></main>'''
        target = ROOT/'art'/key/'index.html';target.parent.mkdir(parents=True,exist_ok=True);target.write_text(head+main+suffix)
        urls.append(url)
    (ROOT/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>'+esc(url)+'</loc></url>' for url in urls)+'</urlset>\n')
    (ROOT/'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: '+DOMAIN+'sitemap.xml\n')
    print(f'Generated {len(artworks)} artwork pages; {len(urls)} sitemap URLs')
if __name__ == '__main__': main()
