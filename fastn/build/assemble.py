"""Inline workflows/lib/docmost-event.js into each *.src.js -> workflows/<slug>.js (the code saved in fastn)."""
import glob, os
W = '/Users/hamzakhattak/docmost-fastn/fastn/workflows/'
lib = open(W + 'lib/docmost-event.js').read()
for src in glob.glob(W + '*.src.js'):
    out = src.replace('.src.js', '.js')
    open(out, 'w').write(open(src).read().replace('//@@LIB@@', lib))
    print('assembled', os.path.basename(out))
