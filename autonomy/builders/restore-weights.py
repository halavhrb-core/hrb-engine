"""Join the three ordered private volumes without replacing any existing files."""
from pathlib import Path
import sys, os, hashlib, tempfile

FILE = 'Qwen3-1.7B-Q4_K_M.gguf'
PARTS = ['a436a6f3c76ecdafac3bea270b18102a619b167ecb68356241a8d0e5f7bd91f8',
         '1b99cc55bb80338d16172efe1596bc486f9652ed31d40afd3aaeeb98b4272b70',
         '0d6a45fd75848f546b33c540fa0fc0b61a5ac5fb988d1af837d9c7359a0b9bc9']
MODEL = 'd2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5'

def join(folder):
    output=folder / FILE
    if output.exists() or output.is_symlink():
        raise ValueError("OUTPUT_EXISTS")
    full=hashlib.sha256()
    with tempfile.NamedTemporaryFile(dir=folder) as tmp:
        for i, expected in enumerate(PARTS, 1):
            part=folder / f'{FILE}.part{i:02d}'
            if part.is_symlink() or not part.is_file():
                raise ValueError(f'MISSING_PART_{i}')
            digest=hashlib.sha256()
            with part.open('rb') as source:
                while chunk := source.read(1024*1024):
                    digest.update(chunk)
                    full.update(chunk)
                    tmp.write(chunk)
            if digest.hexdigest()!=expected:
                raise ValueError(f'CHECKSUM_PART_{i}')
        if tmp.tell()!=1282439264 or full.hexdigest()!=MODEL:
            raise ValueError('CHECKSUM_FINAL')
        tmp.flush()
        os.fsync(tmp.fileno())
        os.link(tmp.name,output)
    return full.hexdigest()

if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit("usage: python3 restore-weights.py DIRECTORY")
    print(join(Path(sys.argv[1])))
