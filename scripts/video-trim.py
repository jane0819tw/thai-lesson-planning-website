#!/usr/bin/env python3
"""剪掉本機影片裡老師標了「終點」的部分，並重算各句時間。

    python3 scripts/video-trim.py <影片 id>            # 剪影片、改 JSON
    python3 scripts/video-trim.py <影片 id> --dry-run  # 只列出要剪哪些

老師在校時模式（/#/video/<id>?edit=1）按「打終點」存檔後，JSON 的句子會多一個 end。
每句 end 到下一句 start（最後一句到影片結尾）之間會剪掉；剪完：
- 後面每句的 start（和逐字時間 t）往前移
- 拿掉所有 end、更新 duration
- 舊影片備份到系統暫存資料夾，路徑會印出來
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def probe(path, stream, entry):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', stream, '-show_entries', f'stream={entry}',
                        '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return r.stdout.strip().strip(',')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    if len(args) != 1:
        sys.exit(__doc__)
    jpath = os.path.join(ROOT, 'data', 'videos', f'{args[0]}.json')
    v = json.load(open(jpath, encoding='utf-8'))
    if not v.get('videoSrc'):
        sys.exit('這支影片不是本機影片（沒有 videoSrc），不能剪')
    src = os.path.join(ROOT, 'public', v['videoSrc'])
    L = v['lines']
    num, den = map(int, probe(src, 'v:0', 'r_frame_rate').split('/'))
    fps = num / den
    dur = float(probe(src, 'v:0', 'duration'))

    # 要剪的區間，對齊到影格
    cuts = []
    for i, l in enumerate(L):
        if 'end' not in l:
            continue
        nxt = L[i + 1]['start'] if i + 1 < len(L) else dur
        a, b = round(l['end'] * fps), round(nxt * fps)
        if b - a < 2:
            continue
        cuts.append((a, b, i))
    if not cuts:
        sys.exit('沒有標終點的句子，不用剪')
    for a, b, i in cuts:
        print(f'第 {i + 1} 句後面：剪掉 {a / fps:.2f}–{b / fps:.2f} 秒（{(b - a) / fps:.2f} 秒）')
    total = sum(b - a for a, b, _ in cuts) / fps
    print(f'共 {len(cuts)} 處、{total:.1f} 秒；影片 {dur:.1f} → {dur - total:.1f} 秒')
    if dry:
        return

    vex = '+'.join(f'between(n,{a},{b - 1})' for a, b, _ in cuts)
    aex = '+'.join(f'(gte(t,{a / fps:.4f}-0.001)*lt(t,{b / fps:.4f}-0.001))' for a, b, _ in cuts)
    sr = 48000
    fc = (f"[0:v]select='not({vex})',setpts=N/({num}/{den})/TB[vo];"
          f"[0:a]aresample={sr},asetnsamples=n={round(sr / fps)}:p=0,aselect='not({aex})',asetpts=N/SR/TB[ao]")
    tmp = os.path.join(tempfile.gettempdir(), f'video-trim-{args[0]}-{int(time.time())}')
    out = tmp + '.new.mp4'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', src, '-filter_complex', fc, '-map', '[vo]', '-map', '[ao]',
                    '-r', f'{num}/{den}', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '128k',
                    '-movflags', '+faststart', out], check=True)
    dv, da = float(probe(out, 'v:0', 'duration')), float(probe(out, 'a:0', 'duration'))
    if abs(dv - da) > 0.15 or abs(dv - (dur - total)) > 0.3:
        sys.exit(f'剪完長度不對（影像 {dv:.2f}、聲音 {da:.2f}、預期 {dur - total:.2f}），沒有改任何檔案：{out}')

    def shift(t):
        return round(t - sum(min(b / fps, t) - a / fps for a, b, _ in cuts if a / fps < t), 2)

    for l in L:
        l.pop('end', None)
        l['start'] = round(shift(l['start']), 1)
        for w in l['words']:
            if 't' in w:
                w['t'] = shift(w['t'])
    assert all(x['start'] < y['start'] for x, y in zip(L, L[1:])), '剪完句子順序亂了'
    v['duration'] = round(dv)

    bak = tmp + '.before.mp4'
    shutil.copy(src, bak)
    shutil.move(out, src)
    with open(jpath, 'w', encoding='utf-8') as f:
        f.write(json.dumps(v, ensure_ascii=False, indent=1) + '\n')
    print(f'完成：{v["videoSrc"]}（{dv:.1f} 秒），JSON 已更新')
    print(f'剪之前的影片備份在 {bak}')


if __name__ == '__main__':
    main()
