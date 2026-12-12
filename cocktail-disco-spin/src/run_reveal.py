"""Render all reveal frames with N worker processes: python3 run_reveal.py OUTDIR [S] [N]"""
import os, sys, multiprocessing as mp
OUT = sys.argv[1]
S = float(sys.argv[2]) if len(sys.argv) > 2 else None
N = int(sys.argv[3]) if len(sys.argv) > 3 else 4


def work(k):
    import cv2
    cv2.setNumThreads(1)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import reveal as R
    todo = [f for f in range(k, R.NF, N) if not os.path.exists(os.path.join(OUT, f'f{f:04d}.png'))]
    if not todo:
        return
    r = R.Reveal(S or R.S_FINAL)
    for f in todo:
        img = r.frame(f)
        tmp = os.path.join(OUT, f'.f{f:04d}.png')
        cv2.imwrite(tmp, img, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        os.replace(tmp, os.path.join(OUT, f'f{f:04d}.png'))
        print(k, f, flush=True)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    ps = [mp.Process(target=work, args=(k,)) for k in range(N)]
    [p.start() for p in ps]
    [p.join() for p in ps]
    print('done', flush=True)
