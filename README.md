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
El simulador de TPO incluye compraventas ordinarias de vivienda usada en
Canarias, Madrid, Andalucía, Cataluña, Galicia, Castilla-La Mancha, Región de Murcia y Comunitat Valenciana (hasta 1.000.000 €), y compraventas de bienes muebles entre
particulares en Canarias, Cataluña, Galicia y Madrid. En Canarias también se calcula la compraventa ordinaria entre particulares de turismos usados de combustión desde 2025, con el 5,5 % general y las cuotas fijas del artículo 38 ter. El valor de mercado o el obtenido de las tablas oficiales se introduce en el formulario. La vivienda usada se calcula
al tipo general y, en Canarias, incluye el supuesto de vivienda habitual
sin otra vivienda y, en Andalucía, el caso general de vivienda habitual al 6 % y el de menores de 35 años al 3,5 %. En Madrid incluye el supuesto general de bonificación de vivienda habitual del 10 %. Las fechas de cobertura figuran junto al formulario.

En Cataluña se aplica por tramos la tarifa general de vivienda usada del artículo 641-1 del Código tributario de Cataluña, con el cambio del 27/06/2025. Quedan fuera los tipos reducidos, las tarifas de grandes tenedores y los edificios enteros de viviendas. La cuota estimada puede diferir del modelo 600 por el redondeo del tipo medio.

Las reglas del simulador están en `datos/tpo_vivienda.json`. El intervalo de
cada regla delimita los devengos comprobados. Antes de ampliar un intervalo,
compruebe los cambios oficiales, sus fechas de efectos y sus disposiciones
transitorias. Cuando cambie una regla, conserve el intervalo histórico y su
fuente. Genere de nuevo el HTML con `python3 scripts/compilar.py`. Los datos
introducidos se calculan en el navegador y el simulador no los transmite.

El IRPF calcula la cuota íntegra correspondiente a las bases liquidables general y del ahorro para Canarias, Madrid, Andalucía, Galicia y Cataluña en 2024 y 2025, a partir de las partes del mínimo imputables a cada base introducidas por el usuario. Para Cataluña, la escala general del artículo 611-1 del Código tributario de Cataluña cambia con efectos desde el 01/01/2025. Sucesiones y Donaciones calcula tarifa, coeficiente multiplicador, corrección por salto y bonificación por parentesco en Canarias desde la base liquidable. También admite una cuota tributaria previa.

Se admite una estimación de la cuota diferencial de IRPF con deducciones y pagos a cuenta ya determinados. En ISD se incorporan reducciones canarias por parentesco, edad o discapacidad en herencias y el supuesto de donación dineraria única para primera vivienda habitual hasta 24.040 €.

La estimación del IRPF incluye maternidad para un hijo con meses de derecho y abonos anticipados aportados. El ISD canario incluye la vivienda habitual heredada cuyo valor conjunto no supera 200.000 € y seguros de vida elegibles integrados en la base.

El formulario de usufructo permite valorar por separado el usufructo vitalicio o temporal simple y la nuda propiedad al constituirse los derechos, según la Ley 29/1987 y su reglamento.

En Madrid también se calcula Sucesiones y Donaciones desde la base liquidable o la cuota previa para devengos desde el 01/01/2025. Se aplica la tarifa y el coeficiente madrileños, incluida la corrección por salto, y se distingue el cambio de bonificaciones del 01/07/2025. La cobertura excluye la acumulación de adquisiciones. Para el grupo III se simula una cuota enteramente atribuible a bienes y derechos declarados en el plazo que admite el artículo 25.

Andalucía se calcula desde la base liquidable o la cuota previa para devengos desde el 01/01/2025. Se aplican la tarifa, los multiplicadores por parentesco y las bonificaciones de los artículos 37 a 40 de la Ley 5/2021, con la modificación de los requisitos de las donaciones desde el 01/01/2026. La cobertura se limita a donaciones con una sola entrega y sin acumulaciones.
