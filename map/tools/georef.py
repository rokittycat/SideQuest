"""Poster georeferencing: least-squares affine (and locally weighted affine) between poster pixels and
local metres, with leave-one-out error estimates.  Pure stdlib."""
import math


def _solve3(m, v):
    """Solve a 3x3 linear system by Cramer's rule."""
    def det(a):
        return (a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
                + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]))
    d = det(m)
    if abs(d) < 1e-12:
        raise ValueError("degenerate landmark set")
    out = []
    for k in range(3):
        mk = [row[:] for row in m]
        for i in range(3):
            mk[i][k] = v[i]
        out.append(det(mk) / d)
    return out


def fit_affine(pairs, weights=None):
    """pairs: [((px, py), (x, y)), ...] -> A = (a, b, c, d, e, f): x = a*px + b*py + c, y = d*px + e*py + f."""
    w = weights or [1.0] * len(pairs)
    s = [[0.0] * 3 for _ in range(3)]
    tx, ty = [0.0] * 3, [0.0] * 3
    for ((px, py), (x, y)), wi in zip(pairs, w):
        r = (px, py, 1.0)
        for i in range(3):
            for j in range(3):
                s[i][j] += wi * r[i] * r[j]
            tx[i] += wi * r[i] * x
            ty[i] += wi * r[i] * y
    return tuple(_solve3(s, tx) + _solve3(s, ty))


def apply(A, px, py):
    a, b, c, d, e, f = A
    return a * px + b * py + c, d * px + e * py + f


def residuals(A, pairs):
    return [math.hypot(*(u - v for u, v in zip(apply(A, *p), q))) for p, q in pairs]


def rms(vals):
    return math.sqrt(sum(v * v for v in vals) / len(vals)) if vals else 0.0


def local_affine(pairs, px, py, sigma):
    """Affine fitted with Gaussian weights around (px, py) in poster pixels (moving least squares)."""
    w = [math.exp(-((p[0] - px) ** 2 + (p[1] - py) ** 2) / (2 * sigma * sigma)) + 1e-3 for p, _ in pairs]
    return fit_affine(pairs, w)


def transform(pairs, px, py, sigma=None):
    A = fit_affine(pairs) if sigma is None else local_affine(pairs, px, py, sigma)
    return apply(A, px, py)


def loo_errors(pairs, sigma=None):
    """Leave-one-out: predict each landmark from the others. Honest per-landmark error in metres."""
    out = []
    for i, (p, q) in enumerate(pairs):
        rest = pairs[:i] + pairs[i + 1:]
        x, y = transform(rest, *p, sigma=sigma)
        out.append(math.hypot(x - q[0], y - q[1]))
    return out


def err_at(pairs, loo, px, py, scale_m_per_px):
    """Error estimate at an arbitrary poster point: inverse-distance blend of nearby LOO errors, growing
    with the distance to the nearest landmark (extrapolation is worse than interpolation)."""
    ds = [math.hypot(p[0] - px, p[1] - py) for p, _ in pairs]
    w = [1 / (d + 20) ** 2 for d in ds]
    base = sum(wi * e for wi, e in zip(w, loo)) / sum(w)
    return base + 0.05 * min(ds) * scale_m_per_px
