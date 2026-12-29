"""Fetch pinned, freely licensed typewriter fonts for local hosting."""
import hashlib,json,pathlib,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1]
def main():
    for item in json.loads((ROOT/'scripts/type-fonts.json').read_text()):
        target=(ROOT/item['file']).resolve()
        if target.parent!=ROOT/'fonts':raise ValueError('Unsafe font path')
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest()==item['sha256']:continue
        with urllib.request.urlopen(item['url'],timeout=60) as response:data=response.read(500001)
        if len(data)>500000 or hashlib.sha256(data).hexdigest()!=item['sha256']:raise ValueError('Font integrity mismatch')
        target.write_bytes(data);print('Prepared '+target.name)
if __name__=='__main__':main()
