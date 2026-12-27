"""Fetch the seven pinned artwork reproductions used by this static gallery."""
import json, pathlib, time, urllib.request, urllib.parse, urllib.error
ROOT = pathlib.Path(__file__).resolve().parents[1]

def main():
    for key, asset in json.loads((ROOT / 'image-sources.json').read_text()).items():
        url = urllib.parse.urlsplit(asset['url'])
        target = (ROOT / asset['file']).resolve()
        if url.scheme != 'https' or url.hostname not in {'thumb.wikimedia.org', 'upload.wikimedia.org'}:
            raise ValueError(f'Unapproved image host: {key}')
        if target.parent != ROOT / 'web_images' or target.suffix != '.jpg':
            raise ValueError(f'Unsafe asset path: {key}')
        if target.exists() and target.stat().st_size > 30000 and target.read_bytes()[:3] == b'\xff\xd8\xff':
            continue
        for attempt in range(5):
            try:
                request = urllib.request.Request(asset['url'], headers={'User-Agent':'PaintingWhisper/1.0 (https://paintingwhisper.art; artwork gallery)'})
                with urllib.request.urlopen(request, timeout=90) as response:
                    data = response.read(30_000_001)
                if not 30000 < len(data) <= 30_000_000 or data[:3] != b'\xff\xd8\xff':
                    raise ValueError(f'Invalid JPEG: {key}')
                target.parent.mkdir(exist_ok=True)
                temp = target.with_suffix('.tmp'); temp.write_bytes(data); temp.replace(target)
                print(f'Fetched {key}: {len(data)} bytes')
                break
            except urllib.error.HTTPError as error:
                if error.code not in {429,500,502,503,504} or attempt == 4: raise
                time.sleep(3 * (attempt + 1))
if __name__ == '__main__': main()
