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

## Códigos del BOE y simuladores

El catálogo de referencias oficiales se mantiene en `datos/catalogo_boe.json`.
La biblioteca ofrece cuatro simuladores. Los formularios calculan en el navegador
y no transmiten los datos introducidos.

- **IRPF.** Ejercicios 2024 y 2025 para las 15 comunidades de régimen común y
  estimación de 2026 para Canarias.
  Calcula cuotas íntegras estatal y autonómica de las bases general y del ahorro.
  Admite mínimos ya determinados y calcula el mínimo individual ordinario por edad.
  Si el único rendimiento es un salario ordinario, puede partir de la nómina bruta
  anual y de las cotizaciones deducibles para calcular los gastos generales y
  la reducción por trabajo. La estimación de la cuota diferencial admite deducciones
  y pagos a cuenta ya determinados e incorpora, en el supuesto de salario cubierto,
  la deducción por trabajo del ejercicio cuando proceda. Incluye maternidad para
  un hijo y el régimen de anualidades por alimentos de los artículos 64 y 75.
  El modo de alquiler calcula el rendimiento de un solo inmueble como única
  renta general, el límite de financiación y reparaciones y la reducción por
  vivienda según la fecha del contrato y el supuesto acreditado.
  Para Canarias calcula en 2025 y 2026 las deducciones por edad, discapacidad,
  gastos sanitarios y alquiler de vivienda habitual sin subvenciones. En conjunta
  parte de las bases liquidables y mínimos ya calculados de la unidad familiar.
  El alquiler requiere revisión manual si el gasto agregado entre firmantes
  supera el 10 % de la renta y alguna parte individual no supera ese umbral.
- **TPO.** Incluye la compraventa ordinaria de vivienda usada al tipo general en las
  15 comunidades de régimen común, con tramos marginales o tipo sobre todo el
  importe según la comunidad. Conserva los supuestos de vivienda habitual ya
  incorporados, los bienes muebles ordinarios en Canarias, Cataluña, Galicia y
  Madrid, y los turismos usados de combustión en Canarias. Cubre el préstamo simple,
  el alquiler estable de vivienda, los arrendamientos de inmuebles sujetos y no
  exentos antes de bonificaciones, la fianza personal independiente y la
  constitución onerosa de pensiones en régimen común. En Canarias añade concesiones
  sobre bienes muebles o inmuebles, opciones de compra y subastas inmobiliarias.
  En Canarias, el límite del artículo 31 para vivienda habitual es de 200.000 €
  desde el 01/01/2025. Se incluyen los tipos reducidos aplicables y algunos
  beneficios por juventud, violencia de género, tipo de familia, discapacidad y
  vivienda protegida. En Cataluña, la estimación de la vivienda puede diferir del modelo 600
  por el redondeo del tipo medio.
- **Sucesiones y Donaciones.** Cada operación tiene su propio formulario. Ambos
  comparten tarifa, coeficientes, reglas territoriales y valoración de usufructo y
  nuda propiedad al constituirse los derechos. Se cubren Canarias, Madrid,
  Andalucía, Castilla y León y Galicia, con fechas y requisitos visibles al seleccionar
  el territorio. Castilla y León parte de la base liquidable o de la cuota previa
  e incluye la bonificación del 99 % cuando proceda. En Canarias también se puede
  partir de la base imponible para calcular las reducciones cubiertas por
  parentesco, edad, discapacidad, vivienda habitual heredada, seguro de vida o
  donación dineraria para primera vivienda. También se incluye el prorrateo
  del límite de la vivienda heredada y la reducción por aportaciones a
  patrimonios protegidos. A partir de valores fiscales ya comprobados calcula
  el valor neto de una empresa individual y la parte elegible de participaciones
  no cotizadas de una entidad con patrimonio neto positivo. Las estructuras
  con participadas admiten la introducción manual del valor elegible.
  En Galicia se incluyen las reducciones
  por parentesco y discapacidad en herencias y la elección de tarifa según
  parentesco y formalización en escritura pública de la donación ordinaria.

Cada regla delimita los ejercicios, los devengos y los supuestos contrastados.
Antes de ampliar un período, comprueba las fuentes oficiales, las fechas de
efectos y las disposiciones transitorias. Conserva los intervalos históricos.
Genera el HTML con `python3 scripts/compilar.py`.
