"""
chart_engine.py — BizLens AI Enterprise
Motor de gráficos corporativos en memoria para reportes PPTX/PDF.
Todos los gráficos se generan como bytes en io.BytesIO — nunca se escriben a disco.

Configuración tipográfica obligatoria al importar para evitar □□□ en español
(requiere fonts-dejavu-core instalado en el Dockerfile).
"""
import io
from typing import Dict, List, Optional, Tuple

import matplotlib
import numpy as np

matplotlib.use("Agg")  # Backend sin pantalla — DEBE estar antes de pyplot
import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch

# ── Configuración tipográfica global (anti □□□ para caracteres españoles) ──────
plt.rcParams.update({
    "font.sans-serif":  ["DejaVu Sans", "Liberation Sans", "Arial", "sans-serif"],
    "font.family":      "sans-serif",
    "axes.unicode_minus": False,   # Evita □ para el signo menos
    "figure.dpi":       150,
    "savefig.dpi":      150,
    "savefig.bbox":     "tight",
    "savefig.facecolor": "#0A0E28",
    "figure.facecolor":  "#0A0E28",
})

# ── Paleta corporativa ──────────────────────────────────────────────────────────
C = {
    "bg":       "#0A0E28",  # Navy dark
    "surface":  "#0F172A",  # Slate dark
    "card":     "#1E293B",  # Card bg
    "primary":  "#4F46E5",  # Indigo
    "primary2": "#818CF8",  # Indigo light
    "cyan":     "#06B6D4",
    "success":  "#22C55E",
    "warning":  "#F59E0B",
    "danger":   "#EF4444",
    "neutral":  "#64748B",
    "text":     "#F1F5F9",
    "text_dim": "#94A3B8",
    "grid":     "#1E293B",
}

PALETTE = [C["primary"], C["cyan"], C["success"], C["warning"], C["danger"],
           "#8B5CF6", "#EC4899", "#14B8A6"]


def _base_fig(figsize: Tuple[float, float]) -> Tuple[plt.Figure, plt.Axes]:
    """Crea figura base con estilo corporativo aplicado."""
    fig, ax = plt.subplots(figsize=figsize)
    fig.patch.set_facecolor(C["bg"])
    ax.set_facecolor(C["surface"])
    ax.tick_params(colors=C["text_dim"], labelsize=8)
    ax.spines[:].set_visible(False)
    ax.yaxis.grid(True, linestyle="--", alpha=0.15, color=C["grid"], linewidth=0.7)
    ax.set_axisbelow(True)
    return fig, ax


def _save_and_close(fig: plt.Figure) -> io.BytesIO:
    """Guarda la figura en memoria y cierra para liberar RAM."""
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150, bbox_inches="tight",
                facecolor=C["bg"], edgecolor="none")
    buf.seek(0)
    plt.close(fig)
    return buf


# ── Gráfico 1: Barras simples ───────────────────────────────────────────────────

def make_bar_chart(
    labels: List[str],
    values: List[float],
    title: str,
    color: str = None,
    figsize: Tuple = (7, 3.5),
    unit: str = "",
) -> io.BytesIO:
    """Barras verticales con etiquetas de valor."""
    color = color or C["primary"]
    fig, ax = _base_fig(figsize)

    x = range(len(labels))
    bars = ax.bar(x, values, color=color, edgecolor="none", width=0.6, alpha=0.9)
    ax.set_xticks(list(x))
    ax.set_xticklabels([str(l)[:18] for l in labels], rotation=30, ha="right",
                       fontsize=8, color=C["text_dim"])
    ax.set_title(title, color=C["text"], pad=10, fontsize=11, fontweight="bold")

    max_val = max(values) if values else 1
    for bar, val in zip(bars, values):
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height() + max_val * 0.02,
            f"{val:,.1f}{unit}",
            ha="center", va="bottom", color="white", fontsize=7.5
        )

    return _save_and_close(fig)


# ── Gráfico 2: Barras agrupadas (Real vs Plan / Ingresos vs Costos) ─────────────

def make_bar_grouped(
    labels: List[str],
    series: Dict[str, List[float]],
    title: str,
    figsize: Tuple = (8, 3.5),
    unit: str = "",
) -> io.BytesIO:
    """Barras agrupadas para comparar 2-4 series (ej: Ingresos vs Costos por mes)."""
    fig, ax = _base_fig(figsize)

    n_series = len(series)
    n_groups = len(labels)
    width = 0.7 / n_series
    x = np.arange(n_groups)

    colors = PALETTE[:n_series]
    for i, (serie_name, serie_vals) in enumerate(series.items()):
        offset = (i - n_series / 2 + 0.5) * width
        ax.bar(x + offset, serie_vals, width=width * 0.9,
                      color=colors[i], label=serie_name, alpha=0.9, edgecolor="none")

    ax.set_xticks(list(x))
    ax.set_xticklabels([str(l)[:15] for l in labels], rotation=30, ha="right",
                       fontsize=8, color=C["text_dim"])
    ax.set_title(title, color=C["text"], pad=10, fontsize=11, fontweight="bold")
    ax.legend(fontsize=8, facecolor=C["card"], edgecolor="none",
              labelcolor=C["text_dim"], loc="upper right")

    return _save_and_close(fig)


# ── Gráfico 3: Área de márgenes con zona objetivo ──────────────────────────────

def make_area_margins(
    labels: List[str],
    values: List[float],
    title: str,
    target: Optional[float] = None,
    figsize: Tuple = (8, 3),
    unit: str = "%",
) -> io.BytesIO:
    """Área rellena con línea de objetivo opcional."""
    fig, ax = _base_fig(figsize)

    x = range(len(labels))
    color_line = C["success"] if (not target or (values and values[-1] >= target)) else C["warning"]

    ax.fill_between(list(x), values, alpha=0.15, color=color_line)
    ax.plot(list(x), values, color=color_line, linewidth=2, marker="o",
            markersize=4, label="Real")

    if target is not None:
        ax.axhline(target, color=C["warning"], linestyle="--", linewidth=1.2,
                   alpha=0.7, label=f"Objetivo: {target}{unit}")

    ax.set_xticks(list(x))
    ax.set_xticklabels([str(l)[:12] for l in labels], rotation=30, ha="right",
                       fontsize=8, color=C["text_dim"])
    ax.set_title(title, color=C["text"], pad=10, fontsize=11, fontweight="bold")
    ax.legend(fontsize=8, facecolor=C["card"], edgecolor="none",
              labelcolor=C["text_dim"])

    return _save_and_close(fig)


# ── Gráfico 4: Gauge semicircular para OEE / KPIs ──────────────────────────────

def make_gauge_oee(
    value: float,
    target: float = 85.0,
    title: str = "OEE",
    figsize: Tuple = (4, 2.5),
) -> io.BytesIO:
    """
    Gauge semicircular estilo velocímetro para OEE u otro KPI %.
    Verde ≥ target, Amarillo ≥ target-15, Rojo < target-15.
    """
    fig, ax = plt.subplots(figsize=figsize, subplot_kw={"projection": "polar"})
    fig.patch.set_facecolor(C["bg"])
    ax.set_facecolor(C["bg"])

    # Semicircle setup
    ax.set_theta_offset(np.pi)
    ax.set_theta_direction(-1)
    ax.set_thetamin(0)
    ax.set_thetamax(180)

    # Zonas de color (arcos de fondo)
    bad_end = (target - 15) / 100 * np.pi
    warn_end = target / 100 * np.pi

    theta_bad  = np.linspace(0, bad_end, 100)
    theta_warn = np.linspace(bad_end, warn_end, 100)
    theta_good = np.linspace(warn_end, np.pi, 100)

    r_outer, r_inner = 1.0, 0.65
    for theta, col in [(theta_bad, C["danger"]), (theta_warn, C["warning"]), (theta_good, C["success"])]:
        ax.fill_between(theta, r_inner, r_outer, color=col, alpha=0.3)
        ax.plot(theta, [r_outer] * len(theta), color=col, linewidth=3)

    # Aguja
    needle_angle = value / 100 * np.pi
    ax.annotate("", xy=(needle_angle, 0.85), xytext=(needle_angle, 0.0),
                arrowprops=dict(arrowstyle="->", color="white", lw=2.5))

    # Valor central
    ax.text(np.pi / 2, 0.3, f"{value:.1f}%", ha="center", va="center",
            fontsize=16, fontweight="bold", color="white",
            transform=ax.transData)

    ax.set_title(title, color=C["text"], pad=5, fontsize=10, fontweight="bold", y=1.05)
    ax.set_yticks([])
    ax.set_xticks([])
    ax.spines["polar"].set_visible(False)

    return _save_and_close(fig)


# ── Gráfico 5: Torta / Donut ───────────────────────────────────────────────────

def make_pie_chart(
    labels: List[str],
    values: List[float],
    title: str,
    figsize: Tuple = (5, 4),
    donut: bool = True,
) -> io.BytesIO:
    """Torta o donut con leyenda lateral."""
    fig, ax = plt.subplots(figsize=figsize)
    fig.patch.set_facecolor(C["bg"])
    ax.set_facecolor(C["bg"])

    colors = PALETTE[:len(values)]
    wedge_props = {"width": 0.45} if donut else {}
    wedges, texts, autotexts = ax.pie(
        values, labels=None, colors=colors, autopct="%1.1f%%",
        startangle=90, pctdistance=0.8, wedgeprops=wedge_props,
        textprops={"color": "white", "fontsize": 8}
    )
    for at in autotexts:
        at.set_fontsize(8)
        at.set_color("white")

    legend_labels = [f"{l} ({v:,.1f})" for l, v in zip(labels, values)]
    ax.legend(wedges, legend_labels, loc="lower center", bbox_to_anchor=(0.5, -0.15),
              ncol=2, fontsize=7, facecolor=C["card"], edgecolor="none",
              labelcolor=C["text_dim"])
    ax.set_title(title, color=C["text"], pad=10, fontsize=11, fontweight="bold")

    return _save_and_close(fig)


# ── Gráfico 6: Waterfall (cascada de costos) ───────────────────────────────────

def make_waterfall(
    categories: List[str],
    values: List[float],
    title: str,
    figsize: Tuple = (8, 3.5),
    unit: str = "",
) -> io.BytesIO:
    """
    Gráfico de cascada para desglose de costos o variaciones.
    Barras positivas en verde, negativas en rojo.
    """
    fig, ax = _base_fig(figsize)

    running = 0.0
    bottoms = []
    colors = []
    for v in values:
        bottoms.append(running if v >= 0 else running + v)
        colors.append(C["success"] if v >= 0 else C["danger"])
        running += v

    x = range(len(categories))
    bars = ax.bar(list(x), [abs(v) for v in values], bottom=bottoms,
                  color=colors, edgecolor="none", width=0.6, alpha=0.9)

    ax.set_xticks(list(x))
    ax.set_xticklabels([str(c)[:18] for c in categories], rotation=30, ha="right",
                       fontsize=8, color=C["text_dim"])
    ax.set_title(title, color=C["text"], pad=10, fontsize=11, fontweight="bold")

    for bar, val in zip(bars, values):
        sign = "+" if val >= 0 else ""
        ax.text(bar.get_x() + bar.get_width() / 2,
                bar.get_y() + bar.get_height() + abs(max(values, default=1)) * 0.01,
                f"{sign}{val:,.0f}{unit}",
                ha="center", va="bottom", color="white", fontsize=7.5)

    return _save_and_close(fig)


# ── Gráfico 7: Radar / Spider ──────────────────────────────────────────────────

def make_radar(
    categories: List[str],
    values: List[float],
    title: str,
    figsize: Tuple = (5, 4),
    max_val: float = 100.0,
) -> io.BytesIO:
    """Radar chart para visualizar múltiples KPIs en una sola vista."""
    N = len(categories)
    if N < 3:
        # Fallback a barras si hay menos de 3 categorías
        return make_bar_chart(categories, values, title, figsize=figsize)

    angles = [n / float(N) * 2 * np.pi for n in range(N)]
    angles += angles[:1]
    values_plot = list(values) + values[:1]

    fig, ax = plt.subplots(figsize=figsize, subplot_kw={"projection": "polar"})
    fig.patch.set_facecolor(C["bg"])
    ax.set_facecolor(C["surface"])

    ax.set_theta_offset(np.pi / 2)
    ax.set_theta_direction(-1)
    ax.set_xticks(angles[:-1])
    ax.set_xticklabels([c[:12] for c in categories], fontsize=7.5, color=C["text_dim"])
    ax.set_ylim(0, max_val)
    ax.set_yticks([max_val * 0.25, max_val * 0.5, max_val * 0.75, max_val])
    ax.set_yticklabels([], color=C["text_dim"])
    ax.spines["polar"].set_color(C["grid"])
    ax.yaxis.grid(True, color=C["grid"], linewidth=0.5, alpha=0.5)
    ax.xaxis.grid(True, color=C["grid"], linewidth=0.5, alpha=0.3)

    ax.plot(angles, values_plot, color=C["primary"], linewidth=2)
    ax.fill(angles, values_plot, color=C["primary"], alpha=0.15)

    ax.set_title(title, color=C["text"], pad=15, fontsize=11, fontweight="bold")

    return _save_and_close(fig)


# ── Gráfico 8: Línea de tendencia ─────────────────────────────────────────────

def make_line_trend(
    labels: List[str],
    series: Dict[str, List[float]],
    title: str,
    figsize: Tuple = (8, 3),
    unit: str = "",
) -> io.BytesIO:
    """Líneas de tendencia para múltiples series temporales."""
    fig, ax = _base_fig(figsize)

    colors = PALETTE[:len(series)]
    for (name, vals), color in zip(series.items(), colors):
        x = list(range(len(vals)))
        ax.plot(x, vals, color=color, linewidth=2, marker="o", markersize=4, label=name)
        ax.fill_between(x, vals, alpha=0.08, color=color)

    ax.set_xticks(list(range(len(labels))))
    ax.set_xticklabels([str(l)[:12] for l in labels], rotation=30, ha="right",
                       fontsize=8, color=C["text_dim"])
    ax.set_title(title, color=C["text"], pad=10, fontsize=11, fontweight="bold")
    ax.legend(fontsize=8, facecolor=C["card"], edgecolor="none",
              labelcolor=C["text_dim"])

    return _save_and_close(fig)
