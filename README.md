# SSL | Actualidad Fiscal

Biblioteca de consulta para el seguimiento de novedades tributarias de España y Canarias. Cada ficha reúne la fuente oficial, su publicación, la vigencia, los afectados y las actuaciones que corresponden al despacho.

## Consultar la biblioteca

Abra `docs/index.html` en el navegador para buscar por palabras, referencia oficial o impuesto. El HTML funciona también sin conexión. Los enlaces a las fuentes oficiales requieren conexión.

## Actualizar las fichas

1. Añada o actualice la ficha en `datos/SSL_Biblioteca_Tributaria.json`. Mantenga su identificador al ampliar una novedad ya registrada. Documente las correcciones y conserve las referencias previas.
2. Registre la fuente oficial, la fecha de publicación, la de verificación y la de aplicación cuando sea determinable. Anote en `pendientes` la cobertura por completar.
3. Ejecute `python3 scripts/compilar.py` y revise el resultado en `docs/index.html`.
4. Incluya el JSON y el HTML compilado en el mismo cambio. El directorio `docs` contiene la versión estática para publicar. Incluya únicamente información apta para consulta pública.

El registro inicial incluye tres fichas contrastadas el 29 de noviembre de 2026. La cobertura pendiente del 25 al 29 de noviembre consta al pie de la biblioteca.

## Códigos del BOE y simulador de TPO

El catálogo de referencias oficiales se mantiene en `datos/catalogo_boe.json`.
El simulador calcula una compraventa ordinaria de vivienda usada en Canarias o
Madrid en 2025 y hasta el 29/11/2026. Incluye el tipo general de ambos
territorios y el tipo del 5 % en Canarias para el supuesto indicado de vivienda
habitual sin otra vivienda. Los demás beneficios y las operaciones especiales
quedan fuera del cálculo.

Las reglas del simulador están en `datos/tpo_vivienda.json`. El intervalo de
cada regla delimita los devengos comprobados. Antes de ampliar un intervalo,
compruebe los cambios oficiales, sus fechas de efectos y sus disposiciones
transitorias. Cuando cambie una regla, conserve el intervalo histórico y su
fuente. Genere de nuevo el HTML con `python3 scripts/compilar.py`. Los datos
introducidos se calculan en el navegador y el simulador no los transmite.
