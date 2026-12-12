import sys, os, cv2
from multiprocessing import Process
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
def work(k, n, out, SC, step):
    import render
    r = render.Renderer(SC)
    for fi in range(k * step, render.NF, n * step):
        p = os.path.join(out, f'f{fi:04d}.png')
        if not os.path.exists(p):
            cv2.imwrite(p, r.frame(fi), [cv2.IMWRITE_PNG_COMPRESSION, 1])
if __name__ == '__main__':
    out, SC, step = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 1
    os.makedirs(out, exist_ok=True)
    n = 4
    ps = [Process(target=work, args=(k, n, out, SC, step)) for k in range(n)]
    [p.start() for p in ps]; [p.join() for p in ps]
