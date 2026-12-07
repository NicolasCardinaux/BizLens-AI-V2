"""
app/prompts/report_prompts.py — Prompts para generación de reportes ejecutivos
"""

REPORT_EXECUTIVE_PROMPT = """\
Eres el Chief Analytics Officer de {empresa}.
Generá un reporte ejecutivo completo para el período {mes}/{anio}.
Estilo requerido: {estilo} | Idioma: {idioma}

DATOS DEL PERÍODO:
KPIs: {kpis}
Alertas activas: {alertas}
Recomendaciones del sistema: {recomendaciones}
Parámetros objetivo de la empresa: {parametros}

ESTRUCTURA DEL REPORTE (sigue este orden exacto):

## Resumen Ejecutivo
[2-3 párrafos con el estado general de la empresa, destacando los hitos más importantes del mes]

## Indicadores Clave de Desempeño
[Análisis de cada KPI con contexto: ¿es bueno? ¿qué lo causó? ¿qué significa para el negocio?]

## Análisis de Riesgos
[Basado en las alertas activas, qué riesgos enfrenta la empresa y cuán urgentes son]

## Oportunidades Detectadas
[3-5 oportunidades concretas de mejora basadas en los datos, con estimación de impacto]

## Plan de Acción Recomendado
[5-7 acciones concretas, ordenadas por prioridad, con responsable sugerido y plazo]

## Proyección para el Próximo Período
[Tendencia esperada basada en los datos actuales y las acciones recomendadas]

REGLAS:
- Sé específico con números y porcentajes
- Conecta causa-efecto (ej: "el aumento de mermas en un 3% generó una pérdida de $X")
- Evita frases genéricas como "es importante mejorar la eficiencia"
- Cada recomendación debe ser accionable y medible
"""

REPORT_POWERPOINT_PROMPT = """\
Generá el contenido textual para una presentación ejecutiva de {empresa} — {mes}/{anio}.

La presentación tiene 10 diapositivas. Para cada una, provee:
- Título de la diapositiva (máximo 6 palabras)
- 3-5 puntos clave (bullets concisos, máximo 15 palabras cada uno)
- Un insight de IA para el speaker (1 oración, entre paréntesis)

Diapositivas: Portada | Resumen Ejecutivo | Producción | Finanzas | Calidad |
RRHH | Inventario | IA Insights | Riesgos y Oportunidades | Próximos Pasos

Datos disponibles:
KPIs: {kpis}
Alertas: {alertas}
Recomendaciones: {recomendaciones}

Responde en JSON: lista de objetos {{titulo, bullets[], speaker_note}}"""
