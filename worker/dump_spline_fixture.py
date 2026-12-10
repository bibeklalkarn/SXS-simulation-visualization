"""Reference CubicSpline values from SciPy for tests/sxs/spline.test.ts."""
import json, pathlib
import numpy as np
from scipy.interpolate import CubicSpline
rng = np.random.default_rng(7)
cases = []
for n, uniform in [(4, False), (5, True), (20, False), (200, False), (500, True)]:
    x = np.cumsum(rng.uniform(0.2, 1.5, n)) if not uniform else 0.37 * np.arange(n) + 1.1
    y = np.sin(x) + 0.1 * rng.normal(size=n)
    xq = np.linspace(x[0], x[-1], 61)
    cases.append(dict(x=x.tolist(), y=y.tolist(), xq=xq.tolist(), v=CubicSpline(x, y)(xq).tolist()))
(pathlib.Path(__file__).parent.parent / "contract/fixtures/spline.json").write_text(json.dumps(cases))
