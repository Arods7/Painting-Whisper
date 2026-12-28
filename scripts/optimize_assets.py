"""Build responsive reproductions from project assets; never downloads media."""
import json,pathlib,re
from PIL import Image,ImageOps
from fontTools.ttLib import TTFont
ROOT=pathlib.Path(__file__).resolve().parents[1]

def main():
    for path in (ROOT/'fonts').glob('*.ttf'):
        font=TTFont(path);font.flavor='woff2';font.save(path.with_suffix('.woff2'))
    source=ROOT/'data.js'
    data=json.loads(re.search(r'window\.ARTWORKS\s*=\s*(\[.*\])\s*;',source.read_text(),re.S)[1])
    target=ROOT/'responsive';target.mkdir(exist_ok=True)
    original_total=optimized_total=0
    for a in data:
        key=a['key']
        if not re.fullmatch(r'[a-z0-9_]+',key):raise ValueError('Unsafe artwork key')
        # Original references survive a second local build; generated files are never inputs.
        original=a.get('original_image_file',a.get('image_file','web_images/'+key+'.webp'))
        file=(ROOT/original).resolve()
        if file.parent!=ROOT/'web_images':raise ValueError('Unexpected image directory')
        original_total+=file.stat().st_size
        with Image.open(file) as opened:
            image=ImageOps.exif_transpose(opened).convert('RGB')
            profiles=[];seen=set()
            for size in (640,1280):
                scaled=image.copy();scaled.thumbnail((size,1600),Image.Resampling.LANCZOS)
                if scaled.width in seen:continue
                seen.add(scaled.width)
                path=target/(key+'-'+str(size)+'.webp')
                scaled.save(path,'WEBP',quality=84,method=6)
                profiles.append({'src':str(path.relative_to(ROOT)),'width':scaled.width,'height':scaled.height})
            largest=profiles[-1];optimized_total+=(ROOT/largest['src']).stat().st_size
            a.update(original_image_file=original,image_file=largest['src'],responsive_sources=profiles,image_width=largest['width'],image_height=largest['height'])
    source.write_text('window.ARTWORKS = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n')
    print(json.dumps({'artworks':len(data),'original_bytes':original_total,'largest_responsive_bytes':optimized_total,'reduction_percent':round((1-optimized_total/original_total)*100,1)}))
if __name__=='__main__':main()
