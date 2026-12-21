"""Convert spoken spots once, keep the short microphone cues as PCM."""
from pathlib import Path
import json
import subprocess
import imageio_ffmpeg

directory = Path('app/local/assets/air')
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
index = json.loads((directory / 'index.json').read_text(encoding='utf-8'))
stems = [f'{lang}-{group}-{i}' for lang in ('es', 'en')
         for group, captions in index[lang].items() for i in range(len(captions))]
if len(stems) != 64 or len(set(stems)) != len(stems):
    raise RuntimeError('Unexpected number of radio spots')

def run(*args):
    subprocess.run([ffmpeg, '-nostdin', '-v', 'error', '-xerror', *map(str, args)], check=True)

before = after = 0
for name in stems:
    source = directory / f'{name}.wav'
    dest = directory / f'{name}.m4a'
    if source.exists():
        before += source.stat().st_size
        run('-y', '-i', source, '-vn', '-map_metadata', '-1', '-ac', 1, '-ar', 24000,
            '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', dest)
    run('-i', dest, '-map', '0:a:0', '-f', 'null', '-')
    if dest.stat().st_size < 1024:
        raise RuntimeError(f'Empty radio spot: {name}')
    after += dest.stat().st_size
    source.unlink(missing_ok=True)
if len(list(directory.glob('*.wav'))) != 2:
    raise RuntimeError('Check microphone cues')
print(f'OKTEST audio {len(stems)} offline clips, input PCM {before} bytes, output AAC {after} bytes')
